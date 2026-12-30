// server/controllers/groupController.js
// Groups, communities and channels. All three are conversations with a member list.
import { randomBytes } from "crypto";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { getIO } from "../socket/index.js";
import { sendSystem } from "../services/messages.js";
import { MAX_GROUP, fail, findChat, friendIdsOf, idOf, isAdmin, memberOf, roomsOf } from "../services/chats.js";

const PEOPLE = "displayName username profilePicture bio isOnline";
const KINDS = ["group", "community", "channel"];
const newCode = () => randomBytes(12).toString("base64url");
const nameOf = async (id) => (await User.findById(id).select("displayName").lean())?.displayName || "Someone";
const clean = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);

/** A group as one of its members may see it. */
export const groupView = (conv, userId) => {
  const plain = conv.toObject ? conv.toObject() : { ...conv };
  const admin = isAdmin(conv, userId);
  const view = {
    ...plain,
    myRole: memberOf(conv, userId)?.role,
    memberCount: plain.members?.length || plain.participants.length
  };
  if (!admin) delete view.joinRequests;
  if (!admin && (conv.kind === "channel" || conv.settings?.approve)) delete view.inviteCode;
  if (conv.kind === "channel" && !admin) {
    // Followers don't see each other
    const mine = (p) => idOf(p) === userId.toString();
    view.members = plain.members.filter((m) => mine(m.user) || m.role !== "member");
    view.participants = plain.participants.filter(mine);
  }
  return view;
};

const populated = (conv) => conv.populate([
  { path: "participants", select: PEOPLE },
  { path: "joinRequests", select: PEOPLE },
  { path: "lastMessage", select: "content messageType status createdAt sender deletedForEveryone" }
]);

/** Tell every member what the group looks like now. */
const announce = async (conv) => {
  await populated(conv);
  const io = getIO();
  for (const p of conv.participants) {
    io.to(`v2:${idOf(p)}`).emit("group_updated", groupView(conv, idOf(p)));
  }
};

const findGroup = async (req, { admin } = {}) => {
  const conv = await findChat(req.params.id, req.userId);
  if (!KINDS.includes(conv.kind)) throw fail(400, "That isn't a group");
  if (admin && !isAdmin(conv, req.userId)) throw fail(403, "Only admins can do that");
  return conv;
};

const addPeople = (conv, ids, role = "member") => {
  for (const id of ids) {
    if (memberOf(conv, id)) continue;
    conv.participants.push(id);
    conv.members.push({ user: id, role });
    if (conv.joinRequests?.length) conv.joinRequests = conv.joinRequests.filter((r) => idOf(r) !== id);
  }
};

const dropPerson = (conv, id) => {
  conv.participants = conv.participants.filter((p) => idOf(p) !== id);
  conv.members = conv.members.filter((m) => idOf(m.user) !== id);
  // Somebody must be able to run the group
  if (conv.members.length && !conv.members.some((m) => m.role === "owner")) {
    (conv.members.find((m) => m.role === "admin") || conv.members[0]).role = "owner";
  }
};

const assertRoom = (conv, extra) => {
  if (conv.kind !== "channel" && conv.participants.length + extra > MAX_GROUP * (conv.kind === "community" ? 8 : 1)) {
    throw fail(400, `This group is full (${MAX_GROUP} people)`);
  }
};

/** Only people who are friends with `userId` can be added directly; anyone else joins by link. */
const friendsAmong = async (userId, ids) => {
  const friends = new Set(await friendIdsOf(userId));
  const blockers = await User.find({ _id: { $in: ids }, blockedUsers: userId }).select("_id").lean();
  const no = new Set(blockers.map(idOf));
  return [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter((id) => friends.has(id) && !no.has(id));
};

const joinCommunity = async (group, ids) => {
  if (!group.community) return;
  const community = await Conversation.findById(group.community);
  if (!community) return;
  addPeople(community, ids);
  await community.save();
  const news = await Conversation.findOne({ community: community._id, kind: "group", "settings.send": "admins", name: "Announcements" });
  if (news && !news._id.equals(group._id)) { addPeople(news, ids); await news.save(); await announce(news); }
  await announce(community);
};

// POST /api/groups  { kind, name, description, photo, memberIds, settings }
export const createGroup = async (req) => {
  const { kind = "group", memberIds = [], settings = {} } = req.body;
  const name = clean(req.body.name, 100);
  if (!KINDS.includes(kind)) throw fail(400, "Unknown kind of group");
  if (!name) throw fail(400, "Give it a name");
  const people = kind === "channel" ? [] : await friendsAmong(req.userId, memberIds);

  const make = (extra) => {
    const conv = new Conversation({
      participants: [], members: [], inviteCode: newCode(), kind, name,
      description: clean(req.body.description, 1000), photo: clean(req.body.photo, 500),
      settings: {
        send: kind === "group" && settings.send !== "admins" ? "everyone" : "admins",
        edit: kind === "group" && settings.edit !== "admins" ? "everyone" : "admins",
        add:  kind === "group" && settings.add !== "admins" ? "everyone" : "admins",
        approve: settings.approve === true, history: kind !== "group" || settings.history === true
      },
      ...extra
    });
    addPeople(conv, [req.userId.toString()], "owner");
    addPeople(conv, people);
    return conv;
  };
  const conv = make();
  assertRoom(conv, 0);
  await conv.save();
  const mine = await nameOf(req.userId);
  if (kind === "community") {
    const news = make({ kind: "group", name: "Announcements", description: undefined, community: conv._id,
      settings: { send: "admins", edit: "admins", add: "admins", approve: false, history: true } });
    await news.save();
    await announce(news);
    await sendSystem(news, req.userId, `${mine} created the community “${name}”`);
  }
  await announce(conv);
  if (kind !== "community") await sendSystem(conv, req.userId, `${mine} created ${kind === "channel" ? "the channel" : "the group"} “${name}”`);
  return { conversation: groupView(conv, req.userId) };
};

// PATCH /api/groups/:id  { name, description, photo, settings }
export const updateGroup = async (req) => {
  const conv = await findGroup(req);
  const admin = isAdmin(conv, req.userId);
  if (!admin && conv.settings.edit === "admins") throw fail(403, "Only admins can change this");
  const mine = await nameOf(req.userId);
  const said = [];
  const { name, description, photo, settings } = req.body;
  if (name !== undefined && clean(name, 100) !== conv.name) {
    if (!clean(name, 100)) throw fail(400, "Give it a name");
    conv.name = clean(name, 100);
    said.push(`${mine} changed the name to “${conv.name}”`);
  }
  if (description !== undefined && clean(description, 1000) !== (conv.description || "")) {
    conv.description = clean(description, 1000);
    said.push(`${mine} changed the description`);
  }
  if (photo !== undefined && clean(photo, 500) !== (conv.photo || "")) {
    conv.photo = clean(photo, 500);
    said.push(`${mine} changed the picture`);
  }
  if (settings && typeof settings === "object") {
    if (!admin) throw fail(403, "Only admins can change the settings");
    if (conv.kind === "group") {
      for (const key of ["send", "edit", "add"]) {
        if (["everyone", "admins"].includes(settings[key])) conv.settings[key] = settings[key];
      }
      if (typeof settings.history === "boolean") conv.settings.history = settings.history;
    }
    if (typeof settings.approve === "boolean") conv.settings.approve = settings.approve;
  }
  await conv.save();
  await announce(conv);
  if (conv.kind !== "community") for (const line of said) await sendSystem(conv, req.userId, line);
  return { conversation: groupView(conv, req.userId) };
};

// POST /api/groups/:id/members  { userIds }
export const addMembers = async (req) => {
  const conv = await findGroup(req);
  if (conv.kind === "channel") throw fail(400, "People follow a channel with its link");
  if (conv.settings.add === "admins" && !isAdmin(conv, req.userId)) throw fail(403, "Only admins can add people");
  const ids = (await friendsAmong(req.userId, req.body.userIds)).filter((id) => !memberOf(conv, id));
  if (!ids.length) throw fail(400, "You can only add your friends. Send anyone else the invite link.");
  assertRoom(conv, ids.length);
  addPeople(conv, ids);
  await conv.save();
  await joinCommunity(conv, ids);
  await announce(conv);
  const names = await Promise.all(ids.map(nameOf));
  if (conv.kind !== "community") await sendSystem(conv, req.userId, `${await nameOf(req.userId)} added ${names.join(", ")}`);
  return { conversation: groupView(conv, req.userId) };
};

// DELETE /api/groups/:id/members/:userId   (yourself = leave)
export const removeMember = async (req) => {
  const conv = await findGroup(req);
  const target = req.params.userId;
  const leaving = target === req.userId.toString();
  const theirs = memberOf(conv, target);
  if (!theirs) throw fail(404, "They aren't in this group");
  if (!leaving && !isAdmin(conv, req.userId)) throw fail(403, "Only admins can remove people");
  if (!leaving && theirs.role === "owner") throw fail(403, "The person who created the group can't be removed");

  // Leaving a community means leaving its groups too
  const all = conv.kind === "community"
    ? [conv, ...(await Conversation.find({ community: conv._id, participants: target }))] : [conv];
  const name = await nameOf(target);
  const mine = await nameOf(req.userId);
  for (const c of all) {
    dropPerson(c, target);
    getIO().to(`v2:${target}`).emit("group_removed", { conversationId: c._id.toString() });
    getIO().in(`user:${target}`).socketsLeave(`conv:${c._id}`);
    if (!c.participants.length) {
      await Message.deleteMany({ conversationId: c._id });
      await c.deleteOne();
      continue;
    }
    await c.save();
    await announce(c);
    if (c.kind === "group") await sendSystem(c, req.userId, leaving ? `${name} left` : `${mine} removed ${name}`);
  }
  return {};
};

// PATCH /api/groups/:id/members/:userId  { role: "admin" | "member" }
export const setRole = async (req) => {
  const conv = await findGroup(req, { admin: true });
  const member = memberOf(conv, req.params.userId);
  if (!member) throw fail(404, "They aren't in this group");
  if (member.role === "owner") throw fail(403, "The person who created the group stays an admin");
  if (!["admin", "member"].includes(req.body.role)) throw fail(400, "Unknown role");
  member.role = req.body.role;
  await conv.save();
  await announce(conv);
  if (conv.kind === "group") {
    const name = await nameOf(req.params.userId);
    await sendSystem(conv, req.userId, member.role === "admin" ? `${name} is now an admin` : `${name} is no longer an admin`);
  }
  return { conversation: groupView(conv, req.userId) };
};

// POST /api/groups/:id/invite  — a new link; the old one stops working
export const resetInvite = async (req) => {
  const conv = await findGroup(req, { admin: true });
  conv.inviteCode = newCode();
  await conv.save();
  await announce(conv);
  return { inviteCode: conv.inviteCode };
};

const findInvite = async (code) => {
  const conv = await Conversation.findOne({ inviteCode: String(code), kind: { $in: KINDS } });
  if (!conv) throw fail(404, "This invite link doesn't work any more");
  return conv;
};

// GET /api/groups/invite/:code
export const readInvite = async (req) => {
  const conv = await findInvite(req.params.code);
  return {
    invite: {
      id: conv._id.toString(), kind: conv.kind, name: conv.name, description: conv.description, photo: conv.photo,
      memberCount: conv.participants.length, approve: Boolean(conv.settings.approve),
      joined: Boolean(memberOf(conv, req.userId)),
      asked: Boolean(conv.joinRequests?.some((r) => idOf(r) === req.userId.toString()))
    }
  };
};

const letIn = async (conv, id) => {
  assertRoom(conv, 1);
  addPeople(conv, [id]);
  await conv.save();
  await joinCommunity(conv, [id]);
  if (conv.kind === "community") {
    const news = await Conversation.findOne({ community: conv._id, name: "Announcements", "settings.send": "admins" });
    if (news && !memberOf(news, id)) { addPeople(news, [id]); await news.save(); await announce(news); }
  }
  await announce(conv);
};

// POST /api/groups/invite/:code
export const joinByInvite = async (req) => {
  const conv = await findInvite(req.params.code);
  const me = req.userId.toString();
  if (!memberOf(conv, me)) {
    if (conv.settings.approve) {
      if (!conv.joinRequests?.some((r) => idOf(r) === me)) {
        conv.joinRequests = [...(conv.joinRequests || []), me];
        await conv.save();
        await announce(conv);
      }
      return { asked: true };
    }
    await letIn(conv, me);
    if (conv.kind === "group") await sendSystem(conv, me, `${await nameOf(me)} joined with the invite link`);
  } else await populated(conv);
  return { conversation: groupView(conv, me) };
};

// POST /api/groups/:id/requests/:userId  { accept }
export const answerRequest = async (req) => {
  const conv = await findGroup(req, { admin: true });
  const id = req.params.userId;
  if (!conv.joinRequests?.some((r) => idOf(r) === id)) throw fail(404, "That request is gone");
  if (req.body.accept === true) {
    await letIn(conv, id);
    if (conv.kind === "group") await sendSystem(conv, req.userId, `${await nameOf(id)} joined`);
  } else {
    conv.joinRequests = conv.joinRequests.filter((r) => idOf(r) !== id);
    await conv.save();
    await announce(conv);
  }
  return { conversation: groupView(conv, req.userId) };
};

// GET /api/groups/:id/groups — the groups in a community
export const communityGroups = async (req) => {
  const conv = await findGroup(req);
  if (conv.kind !== "community") throw fail(400, "That isn't a community");
  const groups = await Conversation.find({ community: conv._id }).sort({ createdAt: 1 });
  return {
    groups: groups.map((g) => ({
      id: g._id.toString(), name: g.name, photo: g.photo, description: g.description, memberCount: g.participants.length,
      joined: Boolean(memberOf(g, req.userId)), asked: Boolean(g.joinRequests?.some((r) => idOf(r) === req.userId.toString()))
    }))
  };
};

// POST /api/groups/:id/groups  { groupId, remove } — put one of my groups in the community, or take it out
export const linkGroup = async (req) => {
  const community = await findGroup(req, { admin: true });
  if (community.kind !== "community") throw fail(400, "That isn't a community");
  const group = await findChat(req.body.groupId, req.userId);
  if (group.kind !== "group" || !isAdmin(group, req.userId)) throw fail(403, "You need to be an admin of that group");
  if (group.community && !group.community.equals(community._id)) throw fail(409, "That group is already in another community");
  if (req.body.remove === true) {
    if (group.name === "Announcements" && group.settings.send === "admins") throw fail(400, "The announcements group stays");
    group.community = undefined;
    await group.save();
  } else {
    group.community = community._id;
    await group.save();
    await joinCommunity(group, group.participants.map(idOf));
  }
  await announce(group);
  return {};
};

// POST /api/groups/:id/groups/:groupId/join — a community member joins one of its groups
export const joinCommunityGroup = async (req) => {
  const community = await findGroup(req);
  const group = await Conversation.findOne({ _id: req.params.groupId, community: community._id });
  if (!group) throw fail(404, "That group isn't in this community");
  const me = req.userId.toString();
  if (memberOf(group, me)) { await populated(group); return { conversation: groupView(group, me) }; }
  if (group.settings.approve) {
    if (!group.joinRequests?.some((r) => idOf(r) === me)) {
      group.joinRequests = [...(group.joinRequests || []), me];
      await group.save();
      await announce(group);
    }
    return { asked: true };
  }
  await letIn(group, me);
  await sendSystem(group, me, `${await nameOf(me)} joined from the community`);
  return { conversation: groupView(group, me) };
};

// GET /api/groups/channels?q= — channels anyone can find and follow
export const findChannels = async (req) => {
  const q = String(req.query.q || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const channels = await Conversation.find({ kind: "channel", ...(q && { name: { $regex: q, $options: "i" } }) })
    .sort({ lastMessageAt: -1 }).limit(30);
  return {
    channels: channels.map((c) => ({
      id: c._id.toString(), name: c.name, photo: c.photo, description: c.description,
      memberCount: c.participants.length, code: c.inviteCode, joined: Boolean(memberOf(c, req.userId))
    }))
  };
};
