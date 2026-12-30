// server/services/leaveAll.js
import Conversation from "../models/Conversation.js";
import CallLink from "../models/CallLink.js";
import Message from "../models/Message.js";
import ScheduledMessage from "../models/ScheduledMessage.js";
import Status from "../models/Status.js";
import User from "../models/User.js";
import { idOf } from "./chats.js";

/**
 * What a deleted account leaves behind outside one-to-one chats. Groups stay for everyone
 * else; a group nobody is left in goes away with its messages.
 */
export const leaveAll = async (userId) => {
  const id = userId.toString();
  for (const conv of await Conversation.find({ participants: id, kind: { $ne: null, $nin: ["direct"] } })) {
    conv.participants = conv.participants.filter((p) => idOf(p) !== id);
    if (!conv.participants.length) {
      await Message.deleteMany({ conversationId: conv._id });
      await conv.deleteOne();
      continue;
    }
    conv.members = conv.members.filter((m) => idOf(m.user) !== id);
    if (!conv.members.some((m) => m.role === "owner")) {
      (conv.members.find((m) => m.role === "admin") || conv.members[0]).role = "owner";
    }
    await conv.save();
  }
  await Promise.all([
    Conversation.updateMany({ joinRequests: id }, { $pull: { joinRequests: id } }),
    Status.deleteMany({ user: id }),
    ScheduledMessage.deleteMany({ user: id }),
    CallLink.deleteMany({ owner: id }),
    User.updateMany({ blockedUsers: id }, { $pull: { blockedUsers: id } })
  ]);
};

