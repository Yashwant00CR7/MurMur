// server/controllers/extrasController.js
// Scheduled messages, view once, notes to self, blocking, reporting, chat settings and call links.
import { randomBytes } from "crypto";
import CallLink from "../models/CallLink.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import Report from "../models/Report.js";
import ScheduledMessage from "../models/ScheduledMessage.js";
import User from "../models/User.js";
import { getIO } from "../socket/index.js";
import { clearedAtFor, fail, findChat, idOf, isDirect, visibleIn } from "../services/chats.js";
import { readMessage } from "../services/messages.js";

const MINUTE = 60_000;

// ── Scheduled messages ───────────────────────────────────────────────────────
// GET /api/extras/scheduled
export const listScheduled = async (req) => ({
  scheduled: await ScheduledMessage.find({ user: req.userId }).sort({ sendAt: 1 }).lean()
});

const timeFrom = (value) => {
  const at = new Date(value);
  if (Number.isNaN(at.getTime()) || at.getTime() < Date.now() + MINUTE / 2) throw fail(400, "Pick a time in the future");
  if (at.getTime() > Date.now() + 366 * 24 * 60 * MINUTE) throw fail(400, "That's more than a year away");
  return at;
};

// POST /api/extras/scheduled  { conversationId, message, sendAt }
export const schedule = async (req) => {
  const conv = await findChat(req.body.conversationId, req.userId);
  if (!readMessage(req.body.message)) throw fail(400, "Nothing to send");
  if (await ScheduledMessage.countDocuments({ user: req.userId }) >= 200) throw fail(400, "You have 200 scheduled messages already");
  const { tempId, setTimer, ...message } = req.body.message;
  const scheduled = await ScheduledMessage.create({ user: req.userId, conversationId: conv._id, message, sendAt: timeFrom(req.body.sendAt) });
  return { scheduled };
};

// PATCH /api/extras/scheduled/:id  { sendAt?, content? }
export const reschedule = async (req) => {
  const found = await ScheduledMessage.findOne({ _id: req.params.id, user: req.userId });
  if (!found) throw fail(404, "That message was already sent");
  if (req.body.sendAt) found.sendAt = timeFrom(req.body.sendAt);
  if (typeof req.body.content === "string") {
    const message = { ...found.message, content: req.body.content };
    if (!readMessage(message)) throw fail(400, "Nothing to send");
    found.message = message;
  }
  await found.save();
  return { scheduled: found };
};

// DELETE /api/extras/scheduled/:id
export const unschedule = async (req) => {
  const { deletedCount } = await ScheduledMessage.deleteOne({ _id: req.params.id, user: req.userId });
  if (!deletedCount) throw fail(404, "That message was already sent");
  return {};
};

// ── View once ────────────────────────────────────────────────────────────────
// POST /api/extras/open/:messageId — the file's address, one time per person
export const openOnce = async (req) => {
  const me = req.userId.toString();
  const found = await Message.findById(req.params.messageId).select("+viewOnceUrl");
  if (!found?.viewOnce?.kind || found.deletedForEveryone) throw fail(404, "This message is gone");
  const conv = await findChat(found.conversationId, me);
  if (idOf(found.sender) === me) throw fail(403, "You sent this one, so you can't open it");
  const reader = await User.findById(me).select("clearedChats").lean();
  if (!(await Message.exists({ _id: found._id, ...visibleIn(conv, me, clearedAtFor(reader, conv._id)) }))) throw fail(404, "This message is gone");
  // One atomic step, so two devices can't both open it
  const won = await Message.updateOne({ _id: found._id, "viewOnce.openedBy": { $ne: me } }, { $push: { "viewOnce.openedBy": me } });
  if (!won.modifiedCount || !found.viewOnceUrl) throw fail(410, "You've already opened this");
  const opened = new Set([...(found.viewOnce.openedBy || []).map(idOf), me]);
  const everyone = conv.participants.map(idOf).filter((id) => id !== idOf(found.sender)).every((id) => opened.has(id));
  if (everyone) {
    // Leave time to look at it; the clean-up job then deletes the file itself
    await Message.updateOne({ _id: found._id }, { "viewOnce.forgetAt": new Date(Date.now() + 10 * MINUTE) });
  }
  getIO().to(conv.participants.map((p) => `v2:${idOf(p)}`)).emit("view_once_opened", {
    messageId: found._id.toString(), conversationId: conv._id.toString(), userId: me
  });
  return { url: found.viewOnceUrl, kind: found.viewOnce.kind };
};

// ── Notes to self ────────────────────────────────────────────────────────────
// POST /api/extras/self
export const selfChat = async (req) => {
  const conv = (await Conversation.findOne({ kind: "self", participants: req.userId })) ||
    (await Conversation.create({ kind: "self", participants: [req.userId] }));
  await conv.populate("participants", "displayName username profilePicture bio");
  return { conversation: conv };
};

// ── Message info ─────────────────────────────────────────────────────────────
// GET /api/extras/info/:messageId — who has received and read my message in a group
export const messageInfo = async (req) => {
  const message = await Message.findOne({ _id: req.params.messageId, sender: req.userId }).lean();
  if (!message) throw fail(404, "Message not found");
  const conv = await findChat(message.conversationId, req.userId);
  if (isDirect(conv) || conv.kind === "self") return { status: message.status };
  await conv.populate("members.user", "displayName username profilePicture");
  const others = conv.members.filter((m) => m.user && idOf(m.user) !== req.userId.toString() && m.joinedAt <= message.createdAt);
  const who = (m) => ({ id: idOf(m.user), displayName: m.user.displayName, avatar: m.user.profilePicture });
  return {
    read:      others.filter((m) => m.seenAt >= message.createdAt).map(who),
    delivered: others.filter((m) => m.seenAt < message.createdAt && m.deliveredAt >= message.createdAt).map(who),
    waiting:   others.filter((m) => m.deliveredAt < message.createdAt).map(who)
  };
};

// ── Blocking and reporting ───────────────────────────────────────────────────
// GET /api/extras/blocked
export const listBlocked = async (req) => {
  const me = await User.findById(req.userId).select("blockedUsers").populate("blockedUsers", "displayName username profilePicture").lean();
  return { blocked: (me?.blockedUsers || []).map((u) => ({ id: idOf(u), displayName: u.displayName, username: u.username, avatar: u.profilePicture })) };
};

// PUT /api/extras/blocked/:userId  { on }
export const setBlocked = async (req) => {
  const other = req.params.userId;
  if (other === req.userId.toString()) throw fail(400, "You can't block yourself");
  if (!(await User.exists({ _id: other }))) throw fail(404, "User not found");
  await User.updateOne({ _id: req.userId }, { [req.body.on === true ? "$addToSet" : "$pull"]: { blockedUsers: other } });
  getIO().to(`v2:${req.userId}`).emit("blocked_changed", { userId: other, on: req.body.on === true });
  return {};
};

// POST /api/extras/report  { userId?, conversationId?, reason }
export const report = async (req) => {
  const { userId, conversationId, reason = "" } = req.body;
  let messages = [];
  if (conversationId) {
    const conv = await findChat(conversationId, req.userId);
    messages = await Message.find({ ...visibleIn(conv, req.userId), ...(userId && { sender: userId }) })
      .sort({ createdAt: -1 }).limit(5).select("sender content messageType mediaUrl createdAt").lean();
  } else if (!userId) throw fail(400, "Nothing to report");
  await Report.create({ reporter: req.userId, user: userId, conversationId, reason: String(reason).slice(0, 500), messages });
  return {};
};

// ── Chat settings that follow the account ────────────────────────────────────
// GET /api/extras/prefs
export const readPrefs = async (req) => {
  const me = await User.findById(req.userId).select("chatPrefs chatPrefsAt").lean();
  return { prefs: me?.chatPrefs || null, at: me?.chatPrefsAt || null };
};

// PUT /api/extras/prefs  { prefs }
export const writePrefs = async (req) => {
  const { prefs } = req.body;
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) throw fail(400, "Nothing to save");
  if (JSON.stringify(prefs).length > 90_000) throw fail(413, "Too many chat settings to save");
  const at = new Date();
  await User.updateOne({ _id: req.userId }, { $set: { chatPrefs: prefs, chatPrefsAt: at } });
  getIO().to(`v2:${req.userId}`).emit("prefs_changed", { at });
  return { at };
};

// ── Call links ───────────────────────────────────────────────────────────────
// POST /api/extras/call-links  { type }
export const makeCallLink = async (req) => {
  const link = await CallLink.create({
    code: randomBytes(12).toString("base64url"), owner: req.userId, type: req.body.type === "voice" ? "voice" : "video"
  });
  return { link: { code: link.code, type: link.type } };
};

// GET /api/extras/call-links/:code
export const readCallLink = async (req) => {
  const link = await CallLink.findOne({ code: String(req.params.code) }).populate("owner", "displayName profilePicture").lean();
  if (!link) throw fail(404, "This call link doesn't work any more");
  return { link: { code: link.code, type: link.type, owner: link.owner } };
};
