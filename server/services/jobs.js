// server/services/jobs.js
// Work that happens on a clock: sending scheduled messages and deleting what has expired.
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import ScheduledMessage from "../models/ScheduledMessage.js";
import Status from "../models/Status.js";
import { getIO } from "../socket/index.js";
import { findChat } from "./chats.js";
import { sendMessage } from "./messages.js";
import { destroyMedia } from "../utils/media.js";

export const sendDue = async () => {
  for (;;) {
    // Taking it out first means a message can never be sent twice
    const due = await ScheduledMessage.findOneAndDelete({ sendAt: { $lte: new Date() } }, { sort: { sendAt: 1 } });
    if (!due) return;
    const about = { id: due._id.toString(), conversationId: due.conversationId.toString() };
    try {
      await sendMessage(await findChat(due.conversationId, due.user), due.user, due.message);
      getIO().to(`v2:${due.user}`).emit("scheduled_sent", about);
    } catch (err) {
      getIO().to(`v2:${due.user}`).emit("scheduled_failed", { ...about, message: err.expected ? err.message : "It couldn't be sent" });
    }
  }
};

export const deleteExpired = async () => {
  const now = new Date();
  const old = await Message.find({ expiresAt: { $lte: now } }).select("+viewOnceUrl mediaUrl conversationId").limit(500).lean();
  if (old.length) {
    const ids = old.map((m) => m._id);
    await Message.deleteMany({ _id: { $in: ids } });
    await Conversation.updateMany({ lastMessage: { $in: ids } }, { lastMessage: null });
    // A forwarded message shares its file with the original, so keep files something still points to
    for (const url of new Set(old.flatMap((m) => [m.mediaUrl, m.viewOnceUrl]).filter(Boolean))) {
      if (!(await Message.exists({ $or: [{ mediaUrl: url }, { viewOnceUrl: url }] }))) await destroyMedia(url);
    }
  }
  const opened = await Message.find({ "viewOnce.forgetAt": { $lte: now } }).select("+viewOnceUrl").limit(200).lean();
  for (const m of opened) {
    await Message.updateOne({ _id: m._id }, { $unset: { viewOnceUrl: 1, "viewOnce.forgetAt": 1 } });
    if (!(await Message.exists({ viewOnceUrl: m.viewOnceUrl }))) await destroyMedia(m.viewOnceUrl);
  }
  const statuses = await Status.find({ expiresAt: { $lte: now } }).select("mediaUrl").limit(500).lean();
  if (statuses.length) {
    await Status.deleteMany({ _id: { $in: statuses.map((s) => s._id) } });
    for (const s of statuses) await destroyMedia(s.mediaUrl);
  }
};

const every = (ms, job) => {
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await job(); } catch (err) { console.error("[jobs]", err.message); } finally { busy = false; }
  }, ms).unref();
};

export const startJobs = () => {
  every(5_000, sendDue);
  every(60_000, deleteExpired);
};
