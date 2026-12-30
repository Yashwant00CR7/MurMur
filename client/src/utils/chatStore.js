// client/src/utils/chatStore.js
// Things you decide about your own chats (archive, mute, stars, drafts, lock…).
// The server has nowhere to keep them, so they live on this device, per account.
import { useSyncExternalStore } from "react";

const EMPTY = {
  archived: {},     // convId -> true
  muted: {},        // convId -> time it ends (ms); Infinity is stored as 0
  favourite: {},    // convId -> true
  unread: {},       // convId -> true, "mark as unread"
  locked: {},       // convId -> true
  lists: [],        // [{ id, name, convIds }]
  drafts: {},       // convId -> text
  starred: {},      // messageId -> snapshot of the message
  hidden: {},       // messageId -> time, "delete for me"
  blocked: {},      // userId -> [{ from, to }]
  pinEvents: {},    // convId -> { eventId: { target, until, preview, at } }
  timers: {},       // convId -> [{ id, at, secs }], disappearing messages
  broadcasts: [],   // [{ id, name, userIds }]
  stickers: [],     // [url], favourites
  stickerUrls: {},  // built-in sticker id -> uploaded url
  statusMuted: {},  // userId -> true, their status goes to the end and stops glowing
  statusFor: { audience: "friends", people: [] },
  recentStatus: {}, // status id -> true, seen while read receipts are off
  keepArchived: true,
  enterSends: true,
  textSize: "m",
  hdMedia: false,
  lock: null,       // { salt, hash, app: bool, after: minutes }
};

const keyFor = (uid) => `murmur-chat-store-${uid}`;
let uid = null;
let state = EMPTY;
const listeners = new Set();

export const setStoreUser = (id) => {
  if (!id || id === uid) return;
  uid = id;
  try { state = { ...EMPTY, ...JSON.parse(localStorage.getItem(keyFor(id)) || "{}") }; }
  catch { state = EMPTY; }
  listeners.forEach((l) => l());
};

export const getStore = () => state;

/** Merge a patch, or the patch a function returns for the current state. */
export const updateStore = (patch) => {
  const next = typeof patch === "function" ? patch(state) : patch;
  if (!next) return;
  state = { ...state, ...next };
  if (uid) {
    try { localStorage.setItem(keyFor(uid), JSON.stringify(state)); }
    catch (e) { console.warn("Couldn't save chat settings", e); }
  }
  listeners.forEach((l) => l());
};

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** `pick` must return a stored value as it is, not build a new object. */
export const useChatStore = (pick) => useSyncExternalStore(subscribe, () => pick(state));
export const onStoreChange = subscribe;

const without = (map, key) => { const next = { ...map }; delete next[key]; return next; };

/** Turn a per-chat flag on or off; returns what it is now. */
export const toggleFlag = (name, id, on = !state[name][id]) => {
  updateStore((s) => ({ [name]: on ? { ...s[name], [id]: true } : without(s[name], id) }));
  return on;
};

// ── Mute ──────────────────────────────────────────────────────────────────────
export const isMuted = (convId, muted = state.muted) =>
  convId in muted && (muted[convId] === 0 || muted[convId] > Date.now());
export const muteChat = (convId, ms) =>
  updateStore((s) => ({ muted: ms === null ? without(s.muted, convId) : { ...s.muted, [convId]: ms ? Date.now() + ms : 0 } }));

// ── Drafts ────────────────────────────────────────────────────────────────────
export const setDraft = (convId, text) => {
  if ((state.drafts[convId] || "") === (text.trim() ? text : "")) return;
  updateStore((s) => ({ drafts: text.trim() ? { ...s.drafts, [convId]: text } : without(s.drafts, convId) }));
};

// ── Delete for me ─────────────────────────────────────────────────────────────
export const hideMessages = (ids) =>
  updateStore((s) => {
    const hidden = { ...s.hidden };
    ids.forEach((id) => { hidden[id] = Date.now(); });
    const starred = { ...s.starred };
    ids.forEach((id) => delete starred[id]);
    const keys = Object.keys(hidden);
    if (keys.length > 8000) keys.sort((a, b) => hidden[a] - hidden[b]).slice(0, keys.length - 8000).forEach((k) => delete hidden[k]);
    return { hidden, starred };
  });

// ── Stars ─────────────────────────────────────────────────────────────────────
export const setStarred = (messages, convId, chatName, on) =>
  updateStore((s) => {
    const starred = { ...s.starred };
    for (const m of messages) {
      if (on) {
        starred[m.id] = {
          id: m.id, convId, chatName, senderId: m.senderId, type: m.type, text: m.text,
          mediaUrl: m.mediaUrl, originalFileName: m.originalFileName, createdAtMs: m.createdAtMs, at: Date.now(),
        };
      } else delete starred[m.id];
    }
    return { starred };
  });

// ── Block (on this device: hides what they send, silences and declines calls) ─
export const isBlocked = (userId, blocked = state.blocked) =>
  Boolean(blocked[userId]?.some((r) => !r.to));
export const setBlocked = (userId, on) =>
  updateStore((s) => {
    const ranges = (s.blocked[userId] || []).map((r) => (r.to ? r : { ...r, to: on ? undefined : Date.now() }));
    if (on && !ranges.some((r) => !r.to)) ranges.push({ from: Date.now() });
    return { blocked: { ...s.blocked, [userId]: ranges } };
  });
export const sentWhileBlocked = (senderId, at, blocked = state.blocked) =>
  Boolean(at && blocked[senderId]?.some((r) => at >= r.from && (!r.to || at <= r.to)));

// ── Pins (both people see them: they travel as messages, see rich.js) ─────────
export const activePins = (convId, pinEvents = state.pinEvents) => {
  const latest = {};
  for (const e of Object.values(pinEvents[convId] || {})) {
    if (!latest[e.target] || latest[e.target].at < e.at) latest[e.target] = e;
  }
  return Object.values(latest).filter((e) => e.until > Date.now()).sort((a, b) => b.at - a.at).slice(0, 3);
};

// ── Disappearing messages ─────────────────────────────────────────────────────
export const currentTimer = (convId, timers = state.timers) => {
  const list = timers[convId] || [];
  return list.length ? list[list.length - 1].secs : 0;
};
/** When a message disappears, or 0. Only ever set for messages sent after the timer was turned on. */
export const expiresAt = (convId, message, timers = state.timers) => {
  const list = timers[convId];
  if (!list?.length || !message.createdAtMs || list.some((t) => t.id === message.id)) return 0;
  let secs = 0;
  for (const t of list) if (t.at < message.createdAtMs) secs = t.secs;
  return secs ? message.createdAtMs + secs * 1000 : 0;
};
