// End-to-end test of groups, communities, channels, status, view once, scheduling, blocking and group calls.
// In-memory MongoDB, the real server, several people. Never touches production data.
// Run: npm run test:groups
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { spawn } from "child_process";
import { io as ioc } from "socket.io-client";
import path from "path";
import { fileURLToPath } from "url";
import User from "../models/User.js";
import Message from "../models/Message.js";
import Conversation from "../models/Conversation.js";
import FriendRequest from "../models/FriendRequest.js";
import ScheduledMessage from "../models/ScheduledMessage.js";
import Status from "../models/Status.js";
import Report from "../models/Report.js";

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.E2E_PORT || 5071);
const BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, passed = 0;
const check = (what, ok, got = "") => {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what}${ok ? "" : `  -> got: ${typeof got === "string" ? got : JSON.stringify(got)}`}`);
};

const mongo = await MongoMemoryServer.create();
const uri = mongo.getUri("murmur_groups");
await mongoose.connect(uri);
const log = [];
const server = spawn(process.execPath, ["server.js"], {
  cwd: SERVER_DIR, stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, PORT: String(PORT), MONGO_URI: uri, JWT_SECRET: "groups-test", NODE_ENV: "development",
    GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_CALLBACK_URL: "http://localhost/x",
    CLOUDINARY_URL: "", CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "" }
});
server.stdout.on("data", (d) => log.push(String(d)));
server.stderr.on("data", (d) => log.push(String(d)));

const call = async (who, method, p, body) => {
  const res = await fetch(`${BASE}/api${p}`, {
    method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${who.token}` },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};
const connect = (who, v = 2) => new Promise((resolve, reject) => {
  const s = ioc(BASE, { auth: { token: who.token, ...(v && { v }) }, transports: ["websocket"], reconnection: false, forceNew: true });
  s.got = [];
  s.onAny((ev, data) => s.got.push({ ev, data, at: Date.now() }));
  s.on("new_message", (m) => { if (!s.asleep && (m.sender?._id || m.sender) !== who.id) s.emit("message_delivery_ack", { messageId: m._id, conversationId: m.conversationId }); });
  s.once("connect", () => resolve(s)); s.once("connect_error", reject);
});
const wait = async (s, ev, ok = () => true, ms = 3000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) {
    const hit = s.got.find((e) => e.ev === ev && ok(e.data));
    if (hit) return hit.data;
  }
  return null;
};
const send = (s, conversationId, content, extra = {}) => s.timeout(4000).emitWithAck("send_message", { conversationId, content, tempId: Math.random(), ...extra });
const ask = (s, ev, data) => s.timeout(4000).emitWithAck(ev, data);
const texts = async (who, id) => ((await call(who, "GET", `/messages/${id}`)).messages || []).map((m) => m.content);
const listed = async (who, id, v = 2) => (await call(who, "GET", `/conversations${v ? `?v=${v}` : ""}`)).conversations?.find((c) => c._id === id);

try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* not up yet */ }
    if (i > 100) throw new Error("server did not start\n" + log.join(""));
    await sleep(200);
  }
  const person = async (displayName) => {
    const username = displayName.toLowerCase();
    await User.create({ displayName, username, email: `${username}@e2e.test`, password: "password123", onboardingCompleted: true });
    const res = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: username, password: "password123" }) });
    const { token, user } = await res.json();
    return { token, id: user._id, displayName };
  };
  const [ann, ben, cat, dan] = await Promise.all(["Ann", "Ben", "Cat", "Dan"].map(person));
  await FriendRequest.create([[ann, ben], [ann, cat], [ben, cat]].map(([a, b]) => ({ sender: a.id, receiver: b.id, status: "accepted" })));
  const [a, b, c, d] = await Promise.all([ann, ben, cat, dan].map((p) => connect(p)));
  const old = await connect(ben, 0); // an app from before groups

  // ── One-to-one still works, and an old document without `kind` is found ──
  const direct = (await call(ann, "POST", "/conversations", { participantId: ben.id })).conversation;
  await Conversation.collection.updateOne({ _id: new mongoose.Types.ObjectId(direct._id) }, { $unset: { kind: 1 } });
  const again = (await call(ann, "POST", "/conversations", { participantId: ben.id })).conversation;
  check("A chat from before the update is reused, not duplicated", again._id === direct._id, again._id);
  check("Old chat still listed for an old app", Boolean(await listed(ben, direct._id, 0)));
  await send(a, direct._id, "hi ben");
  check("Old app gets one-to-one messages", Boolean(await wait(old, "new_message", (m) => m.content === "hi ben")));

  // ── Groups ──
  const made = await call(ann, "POST", "/groups", { name: "Trip", memberIds: [ben.id, cat.id, dan.id] });
  const g = made.conversation?._id;
  check("Create a group; someone who isn't a friend isn't added", made.conversation?.memberCount === 3, made);
  check("Members hear about it live", Boolean(await wait(b, "group_updated", (x) => x._id === g)));
  check("An old app never hears of the group", !(await wait(old, "group_updated", () => true, 400)) && !(await listed(ben, g, 0)));
  check("A new app lists it with my role", (await listed(ben, g))?.myRole === "member", await listed(ben, g));
  const sent = await send(a, g, "who's in?", { mentions: [ben.id, dan.id] });
  const got = await wait(c, "new_message", (m) => m.content === "who's in?");
  check("Group message reaches members", sent.ok && Boolean(got), sent);
  check("Mentions only name members", got?.mentions?.length === 1 && got.mentions[0] === ben.id, got?.mentions);
  check("Old app didn't get the group message", !old.got.some((e) => e.data?.content === "who's in?"));
  check("Outsider gets nothing", !d.got.some((e) => e.data?.content === "who's in?"));
  check("Unread count is per person", (await listed(ben, g))?.unreadCount === 1 && (await listed(ann, g))?.unreadCount === 0, [(await listed(ben, g))?.unreadCount, (await listed(ann, g))?.unreadCount]);
  await send(b, g, "🗳️ Voted for 1", { silent: true });
  check("A vote doesn't count as unread", (await listed(cat, g))?.unreadCount === 1, (await listed(cat, g))?.unreadCount);
  b.emit("mark_message_seen", { conversationId: g });
  check("Reading tells the group", Boolean(await wait(a, "group_progress", (x) => x.userId === ben.id && new Date(x.seenAt) >= new Date(got.createdAt))));
  c.emit("mark_message_seen", { conversationId: g, quiet: true });
  await sleep(300);
  const info = await call(ann, "GET", `/extras/info/${got._id}`);
  check("Message info: Ben read it, Cat (receipts off) only received it", info.read?.map((x) => x.displayName).join() === "Ben" && info.delivered?.map((x) => x.displayName).join() === "Cat", info);
  check("Cat's unread count still went down", (await listed(cat, g))?.unreadCount === 0);
  check("Only the sender sees message info", (await call(ben, "GET", `/extras/info/${got._id}`)).status === 404);

  check("Outsider can't read the group", (await call(dan, "GET", `/messages/${g}`)).status === 403);
  check("Outsider can't write", (await send(d, g, "let me in")).ok === false);
  check("Member can't make admins", (await call(ben, "PATCH", `/groups/${g}/members/${cat.id}`, { role: "admin" })).status === 403);
  check("Member can't change settings", (await call(ben, "PATCH", `/groups/${g}`, { settings: { send: "admins" } })).status === 403);
  await call(ann, "PATCH", `/groups/${g}`, { settings: { send: "admins" }, name: "Goa trip" });
  const refused = await send(b, g, "but why");
  check("Admins-only sending holds, and says why", refused.ok === false && /admins/.test(refused.message), refused);
  check("Renaming leaves a line in the chat", (await texts(cat, g)).some((t) => /changed the name to “Goa trip”/.test(t)));
  await call(ann, "PATCH", `/groups/${g}/members/${ben.id}`, { role: "admin" });
  check("A new admin can write", (await send(b, g, "admin now")).ok);
  await call(ann, "PATCH", `/groups/${g}`, { settings: { send: "everyone" } });
  await send(c, g, "something rude");
  const rude = await Message.findOne({ content: "something rude" });
  a.emit("delete_message", { messageId: rude.id });
  check("An admin can delete someone's message", (await wait(b, "message_deleted", (x) => x.messageId === rude.id))?.byAdmin === true);
  c.emit("delete_message", { messageId: got._id });
  await sleep(300);
  check("A member can't delete someone else's", !(await Message.findById(got._id)).deletedForEveryone);
  b.emit("react_message", { messageId: got._id, emoji: "🦉" });
  check("Any emoji works as a reaction", (await wait(c, "message_reaction", (x) => x.messageId === got._id))?.reactions[0].emoji === "🦉");
  b.got.length = 0;
  a.emit("react_message", { messageId: got._id, emoji: "<b>" });
  a.emit("react_message", { messageId: got._id, emoji: "🦉🦉" });
  check("Text or two emoji don't", !(await wait(b, "message_reaction", () => true, 400)));

  // ── Invite links ──
  const code = (await listed(ann, g)).inviteCode;
  await call(ann, "PATCH", `/groups/${g}`, { settings: { approve: true } });
  check("With approval on, members don't see the link", !(await listed(cat, g)).inviteCode);
  check("Joining asks first", (await call(dan, "POST", `/groups/invite/${code}`)).asked === true);
  check("Asking doesn't let you read", (await call(dan, "GET", `/messages/${g}`)).status === 403);
  check("Admins see the request", (await listed(ann, g)).joinRequests?.[0]?.displayName === "Dan");
  check("Members don't", !(await listed(cat, g)).joinRequests);
  await call(ben, "POST", `/groups/${g}/requests/${dan.id}`, { accept: true });
  const danSees = await texts(dan, g);
  check("Accepted; earlier messages stay hidden", danSees.length > 0 && !danSees.includes("who's in?"), danSees);
  await call(ann, "PATCH", `/groups/${g}`, { settings: { history: true } });
  check("Sharing history shows them", (await texts(dan, g)).includes("who's in?"));
  await call(ann, "POST", `/groups/${g}/invite`);
  check("The old link stops working", (await call(dan, "GET", `/groups/invite/${code}`)).status === 404);
  await call(ann, "DELETE", `/groups/${g}/members/${dan.id}`);
  check("Removed people are told and shut out", Boolean(await wait(d, "group_removed")) && (await call(dan, "GET", `/messages/${g}`)).status === 403);
  check("The creator can't be removed", (await call(ben, "DELETE", `/groups/${g}/members/${ann.id}`)).status === 403);

  // ── View once ──
  await send(a, g, "", { messageType: "image", mediaUrl: "https://files.example/secret.jpg", viewOnce: true });
  const once = await wait(b, "new_message", (m) => m.viewOnce?.kind === "image");
  const raw = JSON.stringify([once, (await call(cat, "GET", `/messages/${g}`)).messages, await listed(cat, g)]);
  check("View once never carries the address", Boolean(once) && !raw.includes("secret.jpg"));
  check("The sender can't open it", (await call(ann, "POST", `/extras/open/${once._id}`)).status === 403);
  check("An outsider can't open it", (await call(dan, "POST", `/extras/open/${once._id}`)).status === 404);
  const both = await Promise.all([call(ben, "POST", `/extras/open/${once._id}`), call(ben, "POST", `/extras/open/${once._id}`)]);
  check("Two devices at once: exactly one opens it", both.filter((x) => x.url).length === 1 && both.some((x) => x.status === 410), both.map((x) => x.status));
  check("The sender sees it was opened", Boolean(await wait(a, "view_once_opened", (x) => x.userId === ben.id)));

  // ── Disappearing messages ──
  await send(a, direct._id, "⏳ Disappearing messages on: 24 hours", { setTimer: 86400 });
  await send(a, direct._id, "this one goes");
  const gone = await Message.findOne({ content: "this one goes" });
  const notice = await Message.findOne({ content: /Disappearing/ });
  check("Messages after the timer expire, the notice doesn't", Boolean(gone.expiresAt) && !notice.expiresAt);
  await Message.updateOne({ _id: gone._id }, { expiresAt: new Date(Date.now() - 1000) });
  check("Expired messages are gone at once", !(await texts(ben, direct._id)).includes("this one goes"));
  check("…from the chat list too", (await listed(ben, direct._id))?.lastMessage?.content !== "this one goes");
  await send(a, direct._id, "⏳ off", { setTimer: 0 });
  await send(a, direct._id, "this one stays");
  check("Turning it off works", !(await Message.findOne({ content: "this one stays" })).expiresAt);

  // ── Scheduled ──
  const later = await call(ann, "POST", "/extras/scheduled", { conversationId: g, message: { content: "good morning" }, sendAt: new Date(Date.now() + 120_000) });
  check("Schedule a message", later.status === 200 && (await call(ann, "GET", "/extras/scheduled")).scheduled.length === 1, later);
  check("Not in the past", (await call(ann, "POST", "/extras/scheduled", { conversationId: g, message: { content: "x" }, sendAt: new Date(0) })).status === 400);
  check("Not into someone else's chat", (await call(dan, "POST", "/extras/scheduled", { conversationId: g, message: { content: "x" }, sendAt: new Date(Date.now() + 120_000) })).status === 404);
  check("Nobody else can cancel it", (await call(ben, "DELETE", `/extras/scheduled/${later.scheduled._id}`)).status === 404);
  await ScheduledMessage.updateOne({ _id: later.scheduled._id }, { sendAt: new Date(Date.now() - 1000) });
  check("It arrives on time", Boolean(await wait(b, "new_message", (m) => m.content === "good morning", 8000)));
  await sleep(5500);
  check("…exactly once", (await Message.countDocuments({ content: "good morning" })) === 1);

  // ── Status ──
  const post = await call(ann, "POST", "/status", { type: "text", text: "At the beach", audience: "except", people: [cat.id] });
  check("Status reaches friends", Boolean(await wait(b, "status_posted", (s) => s.text === "At the beach")), post);
  const sees = async (who) => (await call(who, "GET", "/status")).statuses.some((s) => s.text === "At the beach");
  check("…but not the person left out, nor strangers", (await sees(ben)) && !(await sees(cat)) && !(await sees(dan)));
  const sid = (await call(ann, "GET", "/status")).statuses[0].id;
  check("Someone left out can't view it by id", (await call(cat, "POST", `/status/${sid}/view`, {})).status === 404);
  await call(ben, "POST", `/status/${sid}/view`, { emoji: "🔥" });
  const viewers = (await call(ann, "GET", `/status/${sid}/viewers`)).viewers;
  check("I see who viewed it and their reaction", viewers?.[0]?.user.displayName === "Ben" && viewers[0].emoji === "🔥", viewers);
  check("Only I can see the viewers", (await call(ben, "GET", `/status/${sid}/viewers`)).status === 404);
  check("Only I can delete it", (await call(ben, "DELETE", `/status/${sid}`)).status === 404);
  await send(b, direct._id, "looks great", { statusReply: { statusId: sid } });
  check("Replying to a status quotes it", (await wait(a, "new_message", (m) => m.content === "looks great"))?.statusReply?.text === "At the beach");
  await Status.updateOne({ _id: sid }, { expiresAt: new Date(Date.now() - 1) });
  check("After a day it's gone", !(await sees(ben)));

  // ── Communities and channels ──
  const com = (await call(ann, "POST", "/groups", { kind: "community", name: "Flats", memberIds: [ben.id] })).conversation;
  const news = (await call(ann, "GET", "/conversations?v=2")).conversations.find((x) => x.name === "Announcements");
  check("A community comes with an announcements group", Boolean(news) && Boolean(await listed(ben, news._id)));
  check("Members can't post announcements", (await send(b, news._id, "hey")).ok === false);
  check("Link a group I run", (await call(ann, "POST", `/groups/${com._id}/groups`, { groupId: g })).status === 200);
  check("Its members join the community", Boolean(await listed(cat, com._id)) && Boolean(await listed(cat, news._id)));
  await call(cat, "DELETE", `/groups/${com._id}/members/${cat.id}`);
  check("Leaving the community leaves its groups", !(await listed(cat, com._id)) && !(await listed(cat, g)) && !(await listed(cat, news._id)));
  const ch = (await call(ann, "POST", "/groups", { kind: "channel", name: "Ann's news" })).conversation;
  const found = (await call(dan, "GET", "/groups/channels?q=ann")).channels[0];
  await call(dan, "POST", `/groups/invite/${found.code}`);
  await call(ben, "POST", `/groups/invite/${found.code}`);
  const seen = await listed(dan, ch._id);
  check("Followers don't see each other", seen.memberCount === 3 && !JSON.stringify(seen).includes(ben.id), seen);
  check("Followers can't post", (await send(d, ch._id, "spam")).ok === false);
  await send(a, ch._id, "issue one");
  check("Followers get posts", Boolean(await wait(d, "new_message", (m) => m.content === "issue one")));

  // ── Blocking and reporting ──
  await call(ben, "PUT", `/extras/blocked/${ann.id}`, { on: true });
  b.got.length = 0; old.got.length = 0;
  check("Someone blocked can still press send", (await send(a, direct._id, "are you there")).ok);
  check("…but it never arrives", !(await wait(b, "new_message", (m) => m.content === "are you there", 500)) && !(await texts(ben, direct._id)).includes("are you there"));
  check("…and stays on one tick", (await Message.findOne({ content: "are you there" })).status === "sent");
  check("I can't message someone I blocked", (await send(b, direct._id, "x")).ok === false);
  a.got.length = 0; a.emit("call_initiate", { recipientId: ben.id, type: "voice" });
  check("Their call doesn't ring", Boolean(await wait(a, "call_calling")) && !(await wait(b, "call_incoming", () => true, 700)));
  await call(ben, "PUT", `/extras/blocked/${ann.id}`, { on: false });
  check("Unblocking doesn't bring the lost message back", !(await texts(ben, direct._id)).includes("are you there"));
  check("Reports keep the last messages", (await call(ben, "POST", "/extras/report", { userId: ann.id, conversationId: direct._id, reason: "test" })).status === 200 && (await Report.findOne()).messages.length > 0);

  // ── Settings, notes to self ──
  await call(ann, "PUT", "/extras/prefs", { prefs: { archived: { [g]: true } } });
  check("Chat settings follow the account", (await call(ann, "GET", "/extras/prefs")).prefs?.archived?.[g] === true);
  const self = (await call(ann, "POST", "/extras/self")).conversation;
  await send(a, self._id, "buy milk");
  check("Notes to self", (await texts(ann, self._id)).join() === "buy milk" && (await call(ann, "POST", "/extras/self")).conversation._id === self._id);

  // ── Group calls ──
  await sleep(300);
  const start = await ask(a, "room_start", { conversationId: g, type: "video" });
  check("Start a group call", start.room?.people.length === 1, start);
  check("It rings the others", (await wait(b, "room_ringing"))?.callerName === "Ann");
  const join = await ask(b, "room_enter", { roomId: start.room.roomId });
  check("Join it", join.room?.people.length === 2, join);
  a.emit("room_signal", { roomId: start.room.roomId, to: ben.id, data: { sdp: "x" } });
  check("Connection details reach the other person", (await wait(b, "room_signal"))?.from === ann.id);
  check("An outsider can't enter", Boolean((await ask(d, "room_enter", { roomId: start.room.roomId })).error));
  b.got.length = 0;
  d.emit("room_signal", { roomId: start.room.roomId, to: ben.id, data: {} });
  check("…or send anything into it", !(await wait(b, "room_signal", () => true, 400)));
  a.emit("room_me", { roomId: start.room.roomId, hand: true, muted: true });
  check("Raise a hand", Boolean(await wait(b, "room_state", (r) => r.people.some((p) => p.userId === ann.id && p.hand && p.muted))));
  a.emit("room_leave", { roomId: start.room.roomId }); b.emit("room_leave", { roomId: start.room.roomId });
  check("The call ends when everyone leaves", Boolean(await wait(a, "room_ended")));
  const link = (await call(ann, "POST", "/extras/call-links", { type: "video" })).link;
  check("A link call needs its owner", Boolean((await ask(d, "room_join_link", { code: link.code })).error));
  const mine = await ask(a, "room_join_link", { code: link.code });
  const knock = await ask(d, "room_join_link", { code: link.code });
  check("Guests wait to be let in", knock.waiting === true && (await wait(a, "room_knock"))?.name === "Dan", knock);
  check("Waiting isn't being in", Boolean((await ask(d, "room_enter", { roomId: mine.room.roomId })).error));
  a.emit("room_admit", { roomId: mine.room.roomId, userId: dan.id, ok: true });
  await wait(d, "room_admitted");
  check("Let in", (await ask(d, "room_enter", { roomId: mine.room.roomId })).room?.people.length === 2);

  // ── Deleting an account must not take a group with it ──
  const gone2 = await call(ann, "DELETE", "/users/me", { password: "password123" });
  const left = await Conversation.findById(g);
  check("Deleting an account keeps the group for the others", gone2.status === 200 && left && !left.participants.some((p) => String(p) === ann.id), gone2);
  check("…and somebody still runs it", left?.members.some((m) => m.role === "owner"));

  const errors = log.join("").split("\n").filter((l) => /error/i.test(l) && !/Cloudinary|VAPID/i.test(l));
  check("No errors in the server log", errors.length === 0, errors.slice(0, 5).join(" | "));
} catch (err) {
  failed++;
  console.log("STOPPED", err, log.slice(-10).join(""));
}
console.log(`\n${passed} passed, ${failed} failed`);
server.kill();
await mongoose.disconnect();
await mongo.stop();
process.exit(failed ? 1 : 0);
