// server/services/messages.js
// Creating a message and telling everybody about it, for every kind of chat.
import Message from "../models/Message.js";
import Conversation from "../models/Conversation.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import Status from "../models/Status.js";
import { sendPushToUser } from "../utils/push.js";
import { dispatchWebhook } from "../utils/webhook.js";
import { getIO, isUserOnline } from "../socket/index.js";
import { blocks, fail, idOf, isAdmin, isDirect, isMutedFor, memberOf, roomsOf } from "./chats.js";

// A connected device that hasn't acknowledged a message by then is treated as asleep → push
const DELIVERY_ACK_WAIT_MS = 4_000;
const MEDIA_TYPES = ["image", "video", "file", "voice"];
const REPLY_TYPES = ["text", ...MEDIA_TYPES];
const TIMERS = [0, 86400, 7 * 86400, 90 * 86400];
const isId = (v) => /^[0-9a-f]{24}$/i.test(String(v));

// Never opened? Then the file goes after this long
const VIEW_ONCE_DAYS = 14;
const VIEW_ONCE_LABEL = { image: "📷 View once photo", video: "🎬 View once video", voice: "🎤 View once voice message" };

/** A message as clients may see it. */
export const toPayload = (message) => {
  const plain = message.toObject ? message.toObject() : { ...message };
  delete plain.viewOnceUrl;
  delete plain.hiddenFor;
  if (!plain.viewOnce?.kind) delete plain.viewOnce;
  if (!plain.statusReply?.type) delete plain.statusReply;
  return plain;
};

export const previewOf = (m) => {
  if (m.messageType === "voice") return "🎤 Voice message";
  if (m.messageType === "image") return "📷 Image";
  if (m.messageType === "video") return "🎬 Video";
  if (m.messageType === "location") return "📍 Location";
  if (m.messageType === "file") return "📎 File";
  const text = m.content || "";
  return text.length > 60 ? text.slice(0, 60) + "…" : text;
};

const replySnapshot = (raw) => raw?.messageId && isId(raw.messageId) ? {
  messageId:   raw.messageId,
  senderId:    isId(raw.senderId) ? raw.senderId : undefined,
  senderName:  String(raw.senderName || "").slice(0, 100),
  content:     String(raw.content || "").slice(0, 500),
  messageType: REPLY_TYPES.includes(raw.messageType) ? raw.messageType : "text",
  mediaUrl:    typeof raw.mediaUrl === "string" ? raw.mediaUrl : undefined
} : undefined;

const locationOf = (raw) => ({
  lat:       raw.lat,
  lng:       raw.lng,
  label:     String(raw.label || "").slice(0, 300),
  accuracy:  typeof raw.accuracy === "number" ? raw.accuracy : undefined,
  isLive:    Boolean(raw.isLive),
  duration:  typeof raw.duration === "number" ? raw.duration : undefined,
  expiresAt: raw.expiresAt ? new Date(raw.expiresAt) : undefined,
  stopped:   false
});

/** The stored fields for what a client asked to send, or null if it isn't a valid message. */
export const readMessage = (raw = {}) => {
  const type = raw.messageType && raw.messageType !== "text" ? raw.messageType : "text";
  const content = typeof raw.content === "string" ? raw.content.trim() : "";
  if (content.length > 2000) return null;
  const extra = {
    ...(raw.forwarded === true && { forwarded: true }),
    ...(raw.silent === true && { silent: true }),
    ...(replySnapshot(raw.replyTo) && { replyTo: replySnapshot(raw.replyTo) })
  };
  if (type === "text") return content ? { messageType: "text", content, ...extra } : null;
  if (type === "location") {
    const l = raw.locationData;
    if (typeof l?.lat !== "number" || typeof l?.lng !== "number") return null;
    return { messageType: type, content, locationData: locationOf(l), ...extra };
  }
  if (!MEDIA_TYPES.includes(type) || typeof raw.mediaUrl !== "string" || !raw.mediaUrl) return null;
  if (raw.viewOnce === true && type !== "file") {
    // Stored as text, so an app that doesn't know view once shows a line instead of the file
    return { messageType: "text", content: VIEW_ONCE_LABEL[type], viewOnce: { kind: type, openedBy: [], forgetAt: new Date(Date.now() + VIEW_ONCE_DAYS * 86_400_000) }, viewOnceUrl: raw.mediaUrl, ...extra };
  }
  return {
    messageType: type, content, mediaUrl: raw.mediaUrl,
    originalFileName: raw.originalFileName, fileSize: raw.fileSize, mimeType: raw.mimeType,
    ...(type === "voice" && raw.voiceDuration != null && { voiceDuration: raw.voiceDuration }),
    ...extra
  };
};

const assertMaySend = async (conv, userId) => {
  if (isDirect(conv)) {
    const other = conv.participants.map(idOf).find((id) => id !== userId);
    if (!other) throw fail(410, "This person's account is gone");
    if (await blocks(userId, other)) throw fail(403, "Unblock this person to message them");
  } else if (conv.kind === "community") {
    throw fail(400, "Write in one of the community's groups");
  } else if (["group", "channel"].includes(conv.kind) && conv.settings?.send === "admins" && !isAdmin(conv, userId)) {
    throw fail(403, "Only admins can send messages here");
  }
};

/** Validate, store and deliver a message. Throws an error with a statusCode when it isn't allowed. */
export const sendMessage = async (conv, userId, raw) => {
  userId = userId.toString();
  const fields = readMessage(raw);
  if (!fields) throw fail(400, "Nothing to send");
  await assertMaySend(conv, userId);

  const direct = isDirect(conv);
  const receiver = direct ? conv.participants.map(idOf).find((id) => id !== userId) : undefined;
  const blocked = receiver && (await blocks(receiver, userId));

  if (!direct && Array.isArray(raw.mentions)) {
    const here = new Set(conv.participants.map(idOf));
    const mentions = raw.mentions.map(String).filter((id) => here.has(id) && id !== userId).slice(0, 50);
    if (mentions.length) fields.mentions = mentions;
    if (raw.mentionsAll === true && (conv.participants.length <= 32 || isAdmin(conv, userId))) fields.mentionsAll = true;
  }
  if (isId(raw.statusReply?.statusId) && direct) {
    const status = await Status.findOne({ _id: raw.statusReply.statusId, user: receiver, expiresAt: { $gt: new Date() } }).lean();
    if (status) fields.statusReply = { statusId: status._id, type: status.type, text: status.text, mediaUrl: status.mediaUrl };
  }
  // The timer covers messages sent after it was changed, never the notice itself
  const changesTimer = TIMERS.includes(raw.setTimer) && conv.kind !== "channel" &&
    (conv.kind !== "group" || conv.settings?.edit !== "admins" || isAdmin(conv, userId));
  if (!changesTimer && conv.disappearSecs) fields.expiresAt = new Date(Date.now() + conv.disappearSecs * 1000);

  const message = await Message.create({
    ...fields, sender: userId, receiver, conversationId: conv._id, status: "sent",
    ...(blocked && { hiddenFor: [receiver] })
  });
  await Conversation.updateOne({ _id: conv._id }, {
    ...(!fields.silent && !blocked && { lastMessage: message._id, lastMessageAt: message.createdAt }),
    ...(changesTimer && { disappearSecs: raw.setTimer })
  });
  if (!direct && memberOf(conv, userId)) {
    await Conversation.updateOne({ _id: conv._id, "members.user": userId }, {
      $max: { "members.$.readAt": message.createdAt, "members.$.seenAt": message.createdAt, "members.$.deliveredAt": message.createdAt }
    });
  }
  await message.populate("sender", "displayName username profilePicture");
  await publish(conv, message, { tempId: raw.tempId, onlyTo: blocked ? userId : null });
  return message;
};

/** A line such as "Asha added Ravi" in a group. */
export const sendSystem = async (conv, userId, content) => {
  const message = await Message.create({ sender: userId, conversationId: conv._id, content: content.slice(0, 2000), messageType: "system", silent: true, status: "sent" });
  await Conversation.updateOne({ _id: conv._id }, { lastMessage: message._id, lastMessageAt: message.createdAt });
  await message.populate("sender", "displayName username profilePicture");
  getIO().to(roomsOf(conv)).emit("new_message", { ...toPayload(message), tempId: null });
  return message;
};

const publish = async (conv, message, { tempId, onlyTo }) => {
  const io = getIO();
  const payload = { ...toPayload(message), tempId: tempId ?? null };
  // Every device of everyone in the chat, once each. In a one-to-one chat the status stays "sent"
  // until a recipient device acknowledges with message_delivery_ack.
  io.to(onlyTo ? `user:${onlyTo}` : roomsOf(conv)).emit("new_message", payload);
  if (!onlyTo) dispatchWebhook("message.created", payload).catch(() => {});
  if (onlyTo || message.silent || conv.kind === "self") return;
  notify(conv, message).catch(() => {});
};

const notify = async (conv, message) => {
  const direct = isDirect(conv);
  const convId = conv._id.toString();
  const senderId = idOf(message.sender);
  const from = message.sender?.displayName || "Someone";
  const preview = previewOf(message);
  const body = direct || conv.kind === "channel" ? preview : `${from}: ${preview}`;
  const targets = conv.participants.map(idOf).filter((id) => id !== senderId);
  const people = await User.find({ _id: { $in: targets } }).select("pushSubscriptions chatPrefs.muted blockedUsers");
  const named = new Set((message.mentions || []).map(idOf));

  const push = (user) => sendPushToUser(user, {
    type:           "new_message",
    title:          direct ? from : conv.name,
    body,
    icon:           (direct ? message.sender?.profilePicture : conv.photo) || "/icons/icon-192.png",
    conversationId: convId,
    url:            `/dashboard/chat?conv=${convId}`
  });

  const waiting = [];
  for (const user of people) {
    const id = user._id.toString();
    const mentioned = message.mentionsAll || named.has(id);
    if (isMutedFor(user.chatPrefs, convId) && !mentioned) continue;
    if (!direct && user.blockedUsers?.some((b) => idOf(b) === senderId)) continue;
    if (direct) {
      const notif = await Notification.create({
        recipient: id, sender: senderId, type: "new_message", message: `${from}: ${preview}`, relatedId: convId
      });
      await notif.populate("sender", "displayName username profilePicture");
      getIO().to(`user:${id}`).emit("notification", { ...notif.toObject(), conversationId: convId });
    }
    if (!user.pushSubscriptions?.length) continue;
    if (isUserOnline(id)) waiting.push(user);
    else push(user).catch(() => {});
  }
  if (!waiting.length) return;

  // Push when no device will show it: connected, but asleep (no ack)
  setTimeout(async () => {
    try {
      if (direct) {
        if (await Message.exists({ _id: message._id, status: "sent" })) await push(waiting[0]);
        return;
      }
      const now = await Conversation.findById(convId).select("members").lean();
      for (const user of waiting) {
        const member = now && memberOf(now, user._id);
        if (member && member.deliveredAt < message.createdAt) push(user).catch(() => {});
      }
    } catch { /* non-fatal */ }
  }, DELIVERY_ACK_WAIT_MS);
};
