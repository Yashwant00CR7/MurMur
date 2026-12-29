// client/src/utils/rich.js
// Polls, events, contacts, pins and the disappearing timer travel as ordinary text
// messages with a fixed wording. The server needs no change, and an older MurMur
// simply shows readable text.

const two = (n) => String(n).padStart(2, "0");

export const POLL_MAX = 12;
export const DURATIONS = [
  { secs: 86400, label: "24 hours" },
  { secs: 7 * 86400, label: "7 days" },
  { secs: 90 * 86400, label: "90 days" },
];
export const PIN_DURATIONS = [
  { secs: 86400, label: "24 hours" },
  { secs: 7 * 86400, label: "7 days" },
  { secs: 30 * 86400, label: "30 days" },
];

const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim();

// ── Writing ───────────────────────────────────────────────────────────────────
export const pollText = ({ question, options, multi }) =>
  [`📊 Poll: ${oneLine(question)}`, ...options.map((o, i) => `${i + 1}. ${oneLine(o)}`), multi ? "(pick any)" : "(pick one)"].join("\n");

export const voteText = (numbers) =>
  numbers.length ? `🗳️ Voted for ${[...numbers].sort((a, b) => a - b).join(", ")}` : "🗳️ Took back their vote";

const stamp = (d) => {
  const off = -d.getTimezoneOffset();
  const zone = `${off < 0 ? "-" : "+"}${two(Math.floor(Math.abs(off) / 60))}:${two(Math.abs(off) % 60)}`;
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())} (UTC${zone})`;
};
export const eventText = ({ name, start, place, details, call }) =>
  [`📅 Event: ${oneLine(name)}`, `🕒 ${stamp(start)}`, place && `📍 ${oneLine(place)}`, call && `📞 MurMur ${call} call`, details?.trim() && `📝 ${details.trim()}`]
    .filter(Boolean).join("\n");

export const RSVPS = { going: "🙋 Going", maybe: "🤔 Maybe", no: "🙅 Can't go" };

export const contactText = (u) => `👤 Contact: ${oneLine(u.displayName)} (@${u.username})`;

export const pinText = (secs) => `📌 Pinned a message for ${PIN_DURATIONS.find((d) => d.secs === secs)?.label || "7 days"}`;
export const UNPIN_TEXT = "📌 Unpinned a message";

export const timerText = (secs) =>
  secs ? `⏳ Disappearing messages on: ${DURATIONS.find((d) => d.secs === secs).label}` : "⏳ Disappearing messages off";

const FORWARD = "↪️ Forwarded\n";
export const markForwarded = (text) => {
  const body = stripForward(text || "");
  return (FORWARD + body).slice(0, 2000).trim();
};
export const isForwarded = (text) => (text || "").startsWith(FORWARD.trim() + "\n") || (text || "") === FORWARD.trim();
export const stripForward = (text) => (isForwarded(text) ? text.slice(FORWARD.length) : text || "");

// ── Reading ───────────────────────────────────────────────────────────────────
const parse = (text) => {
  const lines = text.split("\n");
  const head = lines[0];

  if (head.startsWith("📊 Poll: ")) {
    const rule = lines[lines.length - 1];
    if (rule !== "(pick any)" && rule !== "(pick one)") return null;
    const options = lines.slice(1, -1).map((l, i) => (l.startsWith(`${i + 1}. `) ? l.slice(`${i + 1}. `.length) : null));
    if (options.length < 2 || options.some((o) => o === null)) return null;
    return { kind: "poll", question: head.slice("📊 Poll: ".length), options, multi: rule === "(pick any)" };
  }
  if (lines.length === 1) {
    if (head === voteText([])) return { kind: "vote", numbers: [] };
    const vote = head.match(/^🗳️ Voted for (\d+(?:, \d+)*)$/u);
    if (vote) return { kind: "vote", numbers: vote[1].split(", ").map(Number) };
    const answer = Object.entries(RSVPS).find(([, t]) => t === head);
    if (answer) return { kind: "rsvp", answer: answer[0] };
    const contact = head.match(/^👤 Contact: (.+) \(@([a-z0-9_]{3,30})\)$/u);
    if (contact) return { kind: "contact", displayName: contact[1], username: contact[2] };
    const pin = PIN_DURATIONS.find((d) => head === pinText(d.secs));
    if (pin) return { kind: "pin", secs: pin.secs };
    if (head === UNPIN_TEXT) return { kind: "unpin" };
    const timer = [0, ...DURATIONS.map((d) => d.secs)].find((s) => head === timerText(s));
    if (timer !== undefined) return { kind: "timer", secs: timer };
    return null;
  }
  if (head.startsWith("📅 Event: ")) {
    const when = lines[1].match(/^🕒 (\d{4}-\d\d-\d\d) (\d\d:\d\d) \(UTC([+-]\d\d:\d\d)\)$/u);
    const start = when && new Date(`${when[1]}T${when[2]}:00${when[3]}`);
    if (!start || Number.isNaN(start.getTime())) return null;
    const event = { kind: "event", name: head.slice("📅 Event: ".length), start };
    let rest = lines.slice(2);
    if (rest[0]?.startsWith("📍 ")) event.place = rest.shift().slice("📍 ".length);
    const call = rest[0]?.match(/^📞 MurMur (voice|video) call$/u);
    if (call) { event.call = call[1]; rest.shift(); }
    if (rest[0]?.startsWith("📝 ")) event.details = rest.join("\n").slice("📝 ".length);
    return event;
  }
  return null;
};

const cache = new Map();
/** The special meaning of a text message, or null for an ordinary one. */
export const richOf = (text) => {
  if (!text || !/^(📊|🗳️|📅|🙋|🤔|🙅|👤|📌|⏳)/u.test(text)) return null;
  if (!cache.has(text)) {
    if (cache.size > 500) cache.clear();
    cache.set(text, parse(text));
  }
  return cache.get(text);
};

/** Votes, answers, and pins only mean something as a reply to the thing they are about. */
export const richOfMessage = (m) => {
  if (m.type && m.type !== "text") return null;
  const rich = richOf(m.text);
  if (rich && ["vote", "rsvp", "pin", "unpin"].includes(rich.kind) && !m.replyTo?.messageId) return null;
  return rich;
};

/** One line that describes a message, for the chat list, notifications and quotes. */
export const previewOf = (type, text, fileName) => {
  if (type === "image") return isSticker(fileName) ? "💟 Sticker" : "📷 Photo";
  if (type === "video") return isVideoNote(fileName) ? "🎥 Video message" : "🎬 Video";
  if (type === "voice") return "🎤 Voice message";
  if (type === "file" || type === "document") return `📎 ${fileName || "Document"}`;
  if (type === "location") return "📍 Location";
  if (type === "call") return "📞 Call";
  const clean = stripForward(text);
  const rich = richOf(clean);
  if (rich?.kind === "poll") return `📊 ${rich.question}`;
  if (rich?.kind === "event") return `📅 ${rich.name}`;
  if (rich?.kind === "contact") return `👤 ${rich.displayName}`;
  return plain(clean).replace(/\s+/g, " ").trim();
};

/** Takes the *bold* style marks out. */
export const plain = (text) =>
  (text || "")
    .replace(/```([\s\S]+?)```/g, "$1")
    .replace(/(^|[\s([{"'])([*_~`])(?=\S)([^\n]*?\S)\2(?=$|[\s.,!?;:)\]}"'])/gm, "$1$3");

// ── Files with a special look ─────────────────────────────────────────────────
export const STICKER_FILE = "murmur-sticker.webp";
export const isSticker = (name) => name === STICKER_FILE;
export const isVideoNote = (name) => /^murmur-video-note\.(webm|mp4)$/.test(name || "");

// ── Vote and answer counting ──────────────────────────────────────────────────
/** The latest vote or answer each person gave to one poll or event. */
export const latestReplies = (messages, targetId, kind) => {
  const latest = {};
  for (const m of messages) {
    if (m.replyTo?.messageId !== targetId || m.deletedForEveryone) continue;
    const rich = richOfMessage(m);
    if (rich?.kind === kind) latest[m.senderId] = { ...rich, messageId: m.id };
  }
  return latest;
};
