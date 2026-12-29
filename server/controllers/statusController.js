// server/controllers/statusController.js
import Status from "../models/Status.js";
import User from "../models/User.js";
import { getIO } from "../socket/index.js";
import { fail, findChat, friendIdsOf, idOf } from "../services/chats.js";
import { destroyMedia } from "../utils/media.js";

const DAY = 86_400_000;
const WHO = "displayName username profilePicture";

const audienceOf = async (status) => {
  const ownerId = idOf(status.user);
  if (status.group) {
    const conv = await findChat(status.group, ownerId).catch(() => null);
    return conv ? conv.participants.map(idOf).filter((id) => id !== ownerId) : [];
  }
  const listed = new Set(status.people.map(idOf));
  const owner = await User.findById(ownerId).select("blockedUsers").lean();
  const blocked = new Set((owner?.blockedUsers || []).map(idOf));
  return (await friendIdsOf(ownerId)).filter((id) =>
    !blocked.has(id) && (status.audience === "friends" || (status.audience === "only") === listed.has(id)));
};

const canSee = async (status, userId) =>
  idOf(status.user) === userId.toString() || (await audienceOf(status)).includes(userId.toString());

const view = (status, userId) => {
  const mine = idOf(status.user) === userId.toString();
  const seen = status.viewers.find((v) => idOf(v.user) === userId.toString());
  return {
    id: status._id.toString(), user: status.user, type: status.type, text: status.text, mediaUrl: status.mediaUrl,
    style: status.style, group: status.group, createdAt: status.createdAt, expiresAt: status.expiresAt,
    seen: Boolean(seen), myEmoji: seen?.emoji,
    ...(mine && { viewCount: status.viewers.length, audience: status.audience })
  };
};

const live = async (req) => {
  const status = await Status.findOne({ _id: req.params.id, expiresAt: { $gt: new Date() } });
  if (!status || !(await canSee(status, req.userId))) throw fail(404, "This status has expired");
  return status;
};

// GET /api/status — mine and everybody's I may see, oldest first
export const listStatus = async (req) => {
  const now = { $gt: new Date() };
  const friends = await friendIdsOf(req.userId);
  const found = await Status.find({ expiresAt: now, $or: [{ user: { $in: [...friends, req.userId] } }, { group: { $ne: null } }] })
    .sort({ createdAt: 1 }).limit(500);
  const shown = [];
  for (const s of found) if (await canSee(s, req.userId)) shown.push(s);
  await Status.populate(shown, { path: "user", select: WHO });
  return { statuses: shown.filter((s) => s.user).map((s) => view(s, req.userId)) };
};

// POST /api/status  { type, text, mediaUrl, style, audience, people, group }
export const postStatus = async (req) => {
  const { type, mediaUrl, style, audience = "friends", people = [], group } = req.body;
  const text = String(req.body.text || "").trim().slice(0, 700);
  if (!["text", "image", "video", "voice"].includes(type)) throw fail(400, "Unknown kind of status");
  if (type === "text" ? !text : typeof mediaUrl !== "string" || !mediaUrl) throw fail(400, "Nothing to post");
  if (!["friends", "except", "only"].includes(audience)) throw fail(400, "Unknown audience");
  if (group) await findChat(group, req.userId);
  const status = await Status.create({
    user: req.userId, type, text, style: style && String(style).slice(0, 40), mediaUrl: type === "text" ? undefined : mediaUrl,
    audience, people: Array.isArray(people) ? people.slice(0, 1000) : [], group: group || undefined,
    expiresAt: new Date(Date.now() + DAY)
  });
  await status.populate("user", WHO);
  const rooms = (await audienceOf(status)).map((id) => `v2:${id}`);
  if (rooms.length) getIO().to(rooms).emit("status_posted", view(status, "nobody"));
  getIO().to(`v2:${req.userId}`).emit("status_posted", view(status, req.userId));
  return { status: view(status, req.userId) };
};

// POST /api/status/:id/view  { emoji?, hide? } — hide: my read receipts are off, so don't tell them
export const viewStatus = async (req) => {
  const status = await live(req);
  const me = req.userId.toString();
  if (idOf(status.user) === me) return {};
  const emoji = typeof req.body.emoji === "string" && [...req.body.emoji].length <= 8 ? req.body.emoji : undefined;
  if (req.body.hide === true && !emoji) return {};
  const seen = status.viewers.find((v) => idOf(v.user) === me);
  if (seen) { if (emoji) seen.emoji = emoji; else return {}; } else status.viewers.push({ user: me, emoji });
  await status.save();
  getIO().to(`v2:${idOf(status.user)}`).emit("status_viewed", { id: status._id.toString(), viewCount: status.viewers.length, emoji, userId: me });
  return {};
};

// GET /api/status/:id/viewers
export const statusViewers = async (req) => {
  const status = await Status.findOne({ _id: req.params.id, user: req.userId }).populate("viewers.user", WHO).lean();
  if (!status) throw fail(404, "This status has expired");
  return { viewers: status.viewers.filter((v) => v.user).reverse() };
};

// DELETE /api/status/:id
export const deleteStatus = async (req) => {
  const status = await Status.findOne({ _id: req.params.id, user: req.userId });
  if (!status) throw fail(404, "This status has expired");
  const rooms = [...(await audienceOf(status)), req.userId].map((id) => `v2:${id}`);
  await status.deleteOne();
  destroyMedia(status.mediaUrl);
  getIO().to(rooms).emit("status_deleted", { id: req.params.id });
  return {};
};
