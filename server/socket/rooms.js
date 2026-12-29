// server/socket/rooms.js
// Calls with more than two people, and calls joined by link. Everyone connects to everyone
// directly; the server only passes the introductions along.
import { randomUUID } from "crypto";
import CallLink from "../models/CallLink.js";
import User from "../models/User.js";
import { findChat, idOf, isDirect, isMutedFor } from "../services/chats.js";
import { sendSystem } from "../services/messages.js";
import { sendPushToUser } from "../utils/push.js";

export const MAX_IN_ROOM = 8;
const RING_MS = 45_000;
const GRACE_MS = 10_000;

// roomId → { id, conversationId, code, type, ownerId, startedAt, people: Map(userId → person), waiting: Map, leaving: Map }
const rooms = new Map();

const describe = (room) => ({
  roomId: room.id, conversationId: room.conversationId, code: room.code, type: room.type, name: room.name,
  photo: room.photo, startedAt: room.startedAt, ownerId: room.ownerId,
  people: [...room.people.values()].map(({ socketId, ...p }) => p)
});

export const roomOf = (userId) => [...rooms.values()].find((r) => r.people.has(userId));

export const registerRooms = (io, socket, { inCall }) => {
  const userId = socket.userId;
  const answer = (ack, value) => typeof ack === "function" && ack(value);

  const audience = (room) =>
    room.members ? room.members.map((id) => `v2:${id}`) : [...room.people.keys(), ...room.waiting.keys()].map((id) => `v2:${id}`);
  const tellAll = (room) => io.to(audience(room)).emit("room_state", describe(room));

  const enter = async (room) => {
    const me = await User.findById(userId).select("displayName profilePicture").lean();
    const before = room.people.get(userId);
    if (before && before.socketId !== socket.id) io.to(before.socketId).emit("room_left", { roomId: room.id, reason: "elsewhere" });
    clearTimeout(room.leaving.get(userId));
    room.leaving.delete(userId);
    room.waiting.delete(userId);
    room.people.set(userId, { userId, name: me?.displayName || "Someone", avatar: me?.profilePicture || "", joinedAt: Date.now(), socketId: socket.id });
    // Stop the ringing on my other devices
    socket.to(`v2:${userId}`).emit("room_answered", { roomId: room.id });
    tellAll(room);
    return describe(room);
  };

  const leave = (room, reason) => {
    if (!room.people.delete(userId)) return;
    clearTimeout(room.leaving.get(userId));
    room.leaving.delete(userId);
    if (room.people.size) {
      if (room.ownerId === userId) room.ownerId = room.people.keys().next().value;
      return tellAll(room);
    }
    clearTimeout(room.ring);
    rooms.delete(room.id);
    io.to(audience(room)).emit("room_ended", { roomId: room.id, conversationId: room.conversationId, reason });
    if (room.conv) {
      const minutes = Math.round((Date.now() - room.startedAt) / 60_000);
      const kind = room.type === "video" ? "Video" : "Voice";
      sendSystem(room.conv, room.startedBy, room.answered ? `${kind} call ended · ${minutes || "under 1"} min` : `${kind} call · nobody joined`).catch(() => {});
    }
  };

  // Start a call in a group, or join the one already going on
  socket.on("room_start", async ({ conversationId, type = "voice", quiet = false } = {}, ack) => {
    try {
      if (inCall(userId) || roomOf(userId)) return answer(ack, { error: "You are already in a call." });
      const conv = await findChat(conversationId, userId);
      if (isDirect(conv) || !["group"].includes(conv.kind)) return answer(ack, { error: "Group calls work in groups." });
      const running = [...rooms.values()].find((r) => r.conversationId === conv._id.toString());
      if (running) {
        if (running.people.size >= MAX_IN_ROOM) return answer(ack, { error: `This call is full (${MAX_IN_ROOM} people).` });
        running.answered = true;
        return answer(ack, { room: await enter(running) });
      }
      const room = {
        id: randomUUID(), conversationId: conv._id.toString(), conv, name: conv.name, photo: conv.photo,
        type: type === "video" ? "video" : "voice", ownerId: userId, startedBy: userId, startedAt: Date.now(),
        members: conv.participants.map(idOf), people: new Map(), waiting: new Map(), leaving: new Map(), answered: false
      };
      rooms.set(room.id, room);
      const state = await enter(room);
      answer(ack, { room: state });
      // A quiet start is a voice chat: a banner in the group, nobody's phone rings
      if (!quiet) ring(room, state).catch(() => {});
    } catch (err) {
      answer(ack, { error: err.expected ? err.message : "Couldn't start the call." });
    }
  });

  const ring = async (room, state) => {
    const caller = room.people.get(userId)?.name || "Someone";
    const others = room.members.filter((id) => id !== userId);
    const people = await User.find({ _id: { $in: others } }).select("pushSubscriptions chatPrefs.muted blockedUsers");
    for (const person of people) {
      const id = person._id.toString();
      if (isMutedFor(person.chatPrefs, room.conversationId) || person.blockedUsers?.some((b) => idOf(b) === userId)) continue;
      if (inCall(id) || roomOf(id)) continue;
      const devices = await io.in(`v2:${id}`).fetchSockets();
      io.to(`v2:${id}`).emit("room_ringing", { ...state, callerName: caller });
      if (!devices.length && person.pushSubscriptions?.length) {
        sendPushToUser(person, {
          type: "incoming_call", title: `Incoming group ${room.type} call`, body: `${caller} is calling ${room.name}`,
          icon: room.photo || "/icons/icon-192.png", callId: room.id, url: `/dashboard/chat?conv=${room.conversationId}`
        }).catch(() => {});
      }
    }
    room.ring = setTimeout(() => io.to(others.map((id) => `v2:${id}`)).emit("room_answered", { roomId: room.id }), RING_MS);
  };

  // Join by link. Whoever made the link gets asked first, unless they aren't in the call.
  socket.on("room_join_link", async ({ code } = {}, ack) => {
    try {
      if (inCall(userId) || roomOf(userId)) return answer(ack, { error: "You are already in a call." });
      const link = await CallLink.findOne({ code: String(code) }).populate("owner", "displayName blockedUsers").lean();
      if (!link?.owner) return answer(ack, { error: "This call link doesn't work any more." });
      const ownerId = idOf(link.owner);
      if (link.owner.blockedUsers?.some((b) => idOf(b) === userId)) return answer(ack, { error: "You can't join this call." });
      let room = [...rooms.values()].find((r) => r.code === link.code);
      if (!room) {
        room = {
          id: randomUUID(), code: link.code, type: link.type, name: `${link.owner.displayName}'s call`, ownerId: ownerId === userId ? userId : null,
          startedBy: userId, startedAt: Date.now(), people: new Map(), waiting: new Map(), leaving: new Map(), answered: true
        };
      }
      if (room.people.size >= MAX_IN_ROOM) return answer(ack, { error: `This call is full (${MAX_IN_ROOM} people).` });
      if (ownerId !== userId && !room.people.has(ownerId)) return answer(ack, { error: `${link.owner.displayName} hasn't opened this call yet.` });
      rooms.set(room.id, room);
      if (ownerId === userId) { room.ownerId = userId; return answer(ack, { room: await enter(room) }); }
      const me = await User.findById(userId).select("displayName profilePicture").lean();
      room.waiting.set(userId, { userId, name: me?.displayName || "Someone", avatar: me?.profilePicture || "", socketId: socket.id });
      io.to(room.people.get(ownerId).socketId).emit("room_knock", { roomId: room.id, userId, name: me?.displayName, avatar: me?.profilePicture });
      answer(ack, { waiting: true, roomId: room.id });
    } catch {
      answer(ack, { error: "Couldn't join the call." });
    }
  });

  socket.on("room_admit", ({ roomId, userId: guest, ok } = {}) => {
    const room = rooms.get(roomId);
    const person = room?.waiting.get(guest);
    if (!person || room.people.get(userId)?.socketId !== socket.id) return;
    if (ok === true && room.people.size < MAX_IN_ROOM) {
      person.admitted = true;
      io.to(person.socketId).emit("room_admitted", { roomId });
    } else {
      room.waiting.delete(guest);
      io.to(person.socketId).emit("room_refused", { roomId });
    }
  });

  // The admitted guest, or somebody whose connection dropped, steps in
  socket.on("room_enter", async ({ roomId } = {}, ack) => {
    const room = rooms.get(roomId);
    const allowed = room && (room.waiting.get(userId)?.admitted || room.people.has(userId) || room.members?.includes(userId));
    if (!allowed) return answer(ack, { error: "This call has ended." });
    if (inCall(userId)) return answer(ack, { error: "You are already in a call." });
    if (room.people.size >= MAX_IN_ROOM && !room.people.has(userId)) return answer(ack, { error: `This call is full (${MAX_IN_ROOM} people).` });
    if (room.conversationId && !room.people.has(userId)) {
      try { await findChat(room.conversationId, userId); } catch { return answer(ack, { error: "You're not in this group." }); }
      room.answered = true;
    }
    answer(ack, { room: await enter(room) });
  });

  socket.on("room_leave", ({ roomId } = {}) => {
    const room = rooms.get(roomId);
    room?.waiting.delete(userId);
    if (room?.people.get(userId)?.socketId === socket.id) leave(room);
  });

  // Offers, answers and network candidates between two people in the same call
  socket.on("room_signal", ({ roomId, to, data } = {}) => {
    const room = rooms.get(roomId);
    const other = room?.people.get(to);
    if (!other || room.people.get(userId)?.socketId !== socket.id) return;
    io.to(other.socketId).emit("room_signal", { roomId, from: userId, data });
  });

  // Muted, camera off, hand up, a reaction
  socket.on("room_me", ({ roomId, muted, video, hand, emoji } = {}) => {
    const room = rooms.get(roomId);
    const me = room?.people.get(userId);
    if (me?.socketId !== socket.id) return;
    if (typeof muted === "boolean") me.muted = muted;
    if (typeof video === "boolean") me.video = video;
    if (typeof hand === "boolean") me.hand = hand;
    if (typeof emoji === "string" && [...emoji].length <= 8) {
      for (const p of room.people.values()) io.to(p.socketId).emit("room_emoji", { roomId, userId, emoji });
    }
    tellAll(room);
  });

  // Which of my groups have a call going on (asked after connecting)
  socket.on("room_list", (_, ack) => answer(ack, { rooms: [...rooms.values()].filter((r) => r.members?.includes(userId)).map(describe) }));

  socket.on("disconnect", () => {
    for (const room of rooms.values()) {
      if (room.waiting.get(userId)?.socketId === socket.id) room.waiting.delete(userId);
      if (room.people.get(userId)?.socketId !== socket.id) continue;
      room.leaving.set(userId, setTimeout(() => {
        if (room.people.get(userId)?.socketId === socket.id) leave(room, "disconnected");
      }, GRACE_MS));
    }
  });
};
