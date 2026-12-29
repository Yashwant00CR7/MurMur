// server/services/chats.js
// Who is in a chat, what they may do there, and what they may see.
import Conversation, { DIRECT } from "../models/Conversation.js";
import FriendRequest from "../models/FriendRequest.js";
import User from "../models/User.js";

export const MAX_GROUP = 256;

export const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode, expected: true });

export const isDirect = (conv) => !conv.kind || conv.kind === "direct";
export const idOf = (ref) => (ref?._id || ref)?.toString();
export const memberOf = (conv, userId) => conv.members?.find((m) => idOf(m.user) === userId.toString());
export const isAdmin = (conv, userId) => ["owner", "admin"].includes(memberOf(conv, userId)?.role);

/** Socket rooms of everyone in a chat. Apps that predate groups never hear about them. */
export const roomsOf = (conv) =>
  conv.participants.map((p) => `${isDirect(conv) ? "user" : "v2"}:${idOf(p)}`);

export const findChat = async (id, userId) => {
  const conv = /^[0-9a-f]{24}$/i.test(String(id)) && (await Conversation.findOne({ _id: id, participants: userId }));
  if (!conv) throw fail(404, "Conversation not found");
  return conv;
};

export const findDirect = (a, b) =>
  Conversation.findOne({ kind: DIRECT, participants: { $all: [a, b], $size: 2 } });

/** Everything `userId` may see in a chat: not cleared, hidden, expired, or from before they joined. */
export const visibleIn = (conv, userId, clearedAt) => {
  const member = memberOf(conv, userId);
  const after = [clearedAt, member && conv.kind === "group" && !conv.settings?.history && member.joinedAt]
    .filter(Boolean).map((d) => new Date(d).getTime());
  return {
    conversationId: conv._id,
    hiddenFor: { $ne: userId },
    $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    ...(after.length && { createdAt: { $gte: new Date(Math.max(...after)) } })
  };
};

export const clearedAtFor = (user, convId) =>
  user?.clearedChats?.find((c) => idOf(c.conversationId) === convId.toString())?.clearedAt;

export const friendIdsOf = async (userId) => {
  const rows = await FriendRequest.find({ status: "accepted", $or: [{ sender: userId }, { receiver: userId }] })
    .select("sender receiver").lean();
  return rows.map((r) => (idOf(r.sender) === userId.toString() ? idOf(r.receiver) : idOf(r.sender)));
};

/** Does `userId` block `otherId`? */
export const blocks = async (userId, otherId) =>
  Boolean(await User.exists({ _id: userId, blockedUsers: otherId }));

export const isMutedFor = (prefs, convId) => {
  const until = prefs?.muted?.[convId];
  return until === 0 || until > Date.now();
};
