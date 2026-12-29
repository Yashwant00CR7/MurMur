// client/src/components/chat/cards.jsx — what polls, events, contacts, view once and the like look like in a chat
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarPlus, Check, Eye, EyeOff, Loader2, MapPin, MessageSquare, Phone, UserPlus, Video } from "lucide-react";
import Avatar from "../Avatar";
import { Sheet } from "../ui/Sheet";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { useBackClose } from "../../hooks/useBackClose";
import { latestReplies, RSVPS } from "../../utils/rich";
import { haptic } from "../../utils/haptics";
import { saveBlob } from "../../utils/save";
import { toast } from "../../utils/toast";

/** Name and picture of anybody who can appear in this chat. */
export const useWho = () => {
  const { currentUser, activeConversation, activeParticipant, friends } = useChat();
  return (id) => {
    if (id === currentUser?.id) return { id, displayName: "You", avatar: currentUser.avatar };
    return activeConversation?.members?.find((m) => m.id === id) || (activeParticipant?.id === id && activeParticipant) ||
      friends.find((f) => f.id === id) || { id, displayName: "Someone", avatar: "" };
  };
};

const soft = (isMe) => (isMe ? "bg-white/15" : "bg-light-bg dark:bg-dark-bg/60");
const faint = (isMe) => (isMe ? "text-white/75" : "text-light-muted dark:text-dark-muted");

export const PeopleSheet = ({ title, groups, onClose }) => (
  <Sheet title={title} onClose={onClose}>
    {groups.map((g) => (
      <div key={g.title} className="mb-4">
        <p className="text-xs font-bold text-light-muted dark:text-dark-muted mb-1">{g.title} · {g.people.length}</p>
        {g.people.map((p) => (
          <div key={p.id} className="flex items-center gap-3 py-2">
            <Avatar src={p.avatar} alt={p.displayName} size={36} />
            <span className="flex-1 text-sm font-semibold text-light-main dark:text-dark-main truncate">{p.displayName}</span>
            {p.note && <span className="text-xs text-light-muted dark:text-dark-muted">{p.note}</span>}
          </div>
        ))}
        {!g.people.length && <p className="text-xs text-light-muted dark:text-dark-muted py-1">Nobody yet</p>}
      </div>
    ))}
  </Sheet>
);

export const PollCard = ({ poll, message, isMe }) => {
  const { vote, activeConversation, currentUser } = useChat();
  const who = useWho();
  const [open, setOpen] = useState(false);
  const votes = latestReplies(activeConversation?.allMessages || [], message.id, "vote");
  const mine = votes[currentUser?.id]?.numbers || [];
  const voters = poll.options.map((_, i) => Object.keys(votes).filter((id) => votes[id].numbers.includes(i + 1)));
  const people = Object.values(votes).filter((v) => v.numbers.length).length;
  const ready = /^[0-9a-f]{24}$/.test(message.id);

  const pick = (n) => {
    if (!ready) return;
    haptic.light();
    const next = mine.includes(n) ? mine.filter((x) => x !== n) : poll.multi ? [...mine, n] : [n];
    vote(activeConversation.id, message, next);
  };

  return (
    <div className="w-[260px] max-w-full py-1">
      <p className="font-bold leading-snug break-words">{poll.question}</p>
      <p className={`text-[11px] mb-2 ${faint(isMe)}`}>{poll.multi ? "Pick one or more" : "Pick one"}</p>
      <div className="space-y-2">
        {poll.options.map((option, i) => {
          const on = mine.includes(i + 1);
          const share = people ? (voters[i].length / people) * 100 : 0;
          return (
            <button key={i} type="button" aria-pressed={on} onClick={(e) => { e.stopPropagation(); pick(i + 1); }} className="block w-full text-left">
              <span className="flex items-center gap-2">
                <span className={`w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center border-2 ${on ? (isMe ? "bg-white border-white text-[#3B2A8C]" : "bg-primary border-primary text-white") : isMe ? "border-white/60" : "border-light-muted/60 dark:border-dark-muted/60"}`}>
                  {on && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span className="flex-1 text-sm break-words min-w-0">{option}</span>
                <span className={`text-xs font-semibold ${faint(isMe)}`}>{voters[i].length || ""}</span>
              </span>
              <span className={`block h-1.5 rounded-full mt-1 ml-7 overflow-hidden ${soft(isMe)}`}>
                <span className={`block h-full rounded-full transition-[width] duration-300 ${isMe ? "bg-white" : "bg-primary dark:bg-secondary"}`} style={{ width: `${share}%` }} />
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" disabled={!people} onClick={(e) => { e.stopPropagation(); setOpen(true); }} className={`w-full mt-3 pt-2 border-t text-xs font-bold ${isMe ? "border-white/20" : "border-light-border dark:border-dark-border text-primary dark:text-secondary"} disabled:opacity-60`}>
        {people ? "See who voted" : "No votes yet"}
      </button>
      {open && <PeopleSheet title={poll.question} onClose={() => setOpen(false)} groups={poll.options.map((o, i) => ({ title: o, people: voters[i].map(who) }))} />}
    </div>
  );
};

const calendarFile = (event) => {
  const z = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const esc = (s) => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MurMur//EN", "BEGIN:VEVENT", `UID:${+event.start}@murmur`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(event.start)}`,
    `DTEND:${z(new Date(+event.start + 3600000))}`, `SUMMARY:${esc(event.name)}`, event.place && `LOCATION:${esc(event.place)}`, event.details && `DESCRIPTION:${esc(event.details)}`,
    "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
};

export const EventCard = ({ event, message, isMe }) => {
  const { answerEvent, activeConversation, currentUser } = useChat();
  const who = useWho();
  const [open, setOpen] = useState(false);
  const answers = latestReplies(activeConversation?.allMessages || [], message.id, "rsvp");
  const mine = answers[currentUser?.id]?.answer;
  const by = (a) => Object.keys(answers).filter((id) => answers[id].answer === a);
  const ready = /^[0-9a-f]{24}$/.test(message.id);
  const past = +event.start < Date.now() - 3600000;

  const save = () => saveBlob(new Blob([calendarFile(event)], { type: "text/calendar" }), `${event.name.replace(/[^\w ]/g, "").trim().slice(0, 40) || "event"}.ics`);

  return (
    <div className="w-[260px] max-w-full py-1">
      <div className="flex gap-3">
        <div className={`w-12 rounded-xl flex-shrink-0 text-center py-1.5 self-start ${soft(isMe)}`}>
          <p className="text-[10px] font-bold uppercase">{event.start.toLocaleDateString([], { month: "short" })}</p>
          <p className="font-display text-xl leading-none font-extrabold">{event.start.getDate()}</p>
        </div>
        <div className="min-w-0">
          <p className="font-bold leading-snug break-words">{event.name}</p>
          <p className={`text-xs ${faint(isMe)}`}>{event.start.toLocaleDateString([], { weekday: "long" })}, {event.start.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{past && " · over"}</p>
          {event.place && <p className={`text-xs mt-1 flex items-start gap-1 ${faint(isMe)}`}><MapPin className="w-3 h-3 mt-0.5 flex-shrink-0" />{event.place}</p>}
          {event.call && <p className={`text-xs mt-1 flex items-center gap-1 ${faint(isMe)}`}>{event.call === "video" ? <Video className="w-3 h-3" /> : <Phone className="w-3 h-3" />}MurMur {event.call} call</p>}
        </div>
      </div>
      {event.details && <p className="text-sm mt-2 whitespace-pre-wrap break-words">{event.details}</p>}
      {!past && (
        <div className="grid grid-cols-3 gap-1.5 mt-3">
          {Object.entries(RSVPS).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={mine === key} disabled={!ready} onClick={(e) => { e.stopPropagation(); haptic.light(); answerEvent(activeConversation.id, message, key); }}
              className={`py-1.5 rounded-xl text-xs font-bold ${mine === key ? (isMe ? "bg-white text-[#3B2A8C]" : "bg-primary text-white") : soft(isMe)}`}>
              {label.replace(/^\S+ /u, "")}
            </button>
          ))}
        </div>
      )}
      <div className={`flex items-center justify-between mt-2.5 pt-2 border-t text-xs font-bold ${isMe ? "border-white/20" : "border-light-border dark:border-dark-border text-primary dark:text-secondary"}`}>
        <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>{by("going").length} going</button>
        <button type="button" onClick={(e) => { e.stopPropagation(); save(); }} className="flex items-center gap-1"><CalendarPlus className="w-3.5 h-3.5" /> Calendar</button>
      </div>
      {open && <PeopleSheet title={event.name} onClose={() => setOpen(false)} groups={[["going", "Going"], ["maybe", "Maybe"], ["no", "Can't go"]].map(([k, title]) => ({ title, people: by(k).map(who) }))} />}
    </div>
  );
};

export const ContactCard = ({ contact, isMe }) => {
  const { friends, currentUser, sendFriendRequest, startChatWithUser, getFriendshipStatus } = useChat();
  const [user, setUser] = useState(() => friends.find((f) => f.username === contact.username) || null);
  const [busy, setBusy] = useState(false);
  const isSelf = contact.username === currentUser?.username;
  const status = user ? getFriendshipStatus(user.id) : "none";

  const act = async () => {
    setBusy(true);
    try {
      let person = user;
      if (!person) {
        const { users = [] } = await api.get(`/users/search?q=${encodeURIComponent(contact.username)}`);
        person = users.find((u) => u.username === contact.username);
        if (!person) return toast("Couldn't find that person");
        person = { ...person, id: person.id || person._id, avatar: person.avatar || person.profilePicture };
        setUser(person);
      }
      if (getFriendshipStatus(person.id) === "friends") {
        const id = await startChatWithUser(person);
        if (id) window.dispatchEvent(new CustomEvent("murmur-open-chat", { detail: id }));
      } else {
        const r = await sendFriendRequest(person);
        toast(r.success ? "Friend request sent" : r.error);
      }
    } catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="w-[230px] max-w-full py-1">
      <div className="flex items-center gap-3">
        <Avatar src={user?.avatar} alt={contact.displayName} size={44} />
        <div className="min-w-0"><p className="font-bold truncate">{contact.displayName}</p><p className={`text-xs truncate ${faint(isMe)}`}>@{contact.username}</p></div>
      </div>
      {!isSelf && (
        <button type="button" disabled={busy || status === "sent"} onClick={(e) => { e.stopPropagation(); act(); }}
          className={`w-full mt-3 pt-2 border-t text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 ${isMe ? "border-white/20" : "border-light-border dark:border-dark-border text-primary dark:text-secondary"}`}>
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : status === "friends" ? <><MessageSquare className="w-3.5 h-3.5" /> Message</> : status === "sent" ? "Request sent" : <><UserPlus className="w-3.5 h-3.5" /> Add friend</>}
        </button>
      )}
    </div>
  );
};

const LABEL = { image: "Photo", video: "Video", voice: "Voice message" };

export const ViewOnceCard = ({ message, isMe }) => {
  const { currentUser, activeConversation } = useChat();
  const [shown, setShown] = useState(null);
  const [busy, setBusy] = useState(false);
  const { kind, openedBy } = message.viewOnce;
  const others = openedBy.filter((id) => id !== message.senderId).length;
  const done = isMe ? others > 0 : openedBy.includes(currentUser?.id);

  const open = async () => {
    if (isMe || done || busy) return;
    setBusy(true);
    try { setShown((await api.post(`/extras/open/${message.id}`)).url); }
    catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" disabled={isMe || done} onClick={(e) => { e.stopPropagation(); open(); }} className="flex items-center gap-2.5 py-1 pr-2 text-left">
        <span className={`w-8 h-8 rounded-full flex items-center justify-center border-2 ${done ? "border-dashed opacity-60" : ""} ${isMe ? "border-white/70" : "border-primary text-primary dark:border-secondary dark:text-secondary"}`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : done ? <EyeOff className="w-4 h-4" /> : <span className="text-sm font-extrabold">1</span>}
        </span>
        <span>
          <span className={`block text-sm font-semibold ${done ? "opacity-70" : ""}`}>{LABEL[kind]}</span>
          <span className={`block text-[11px] ${faint(isMe)}`}>{done ? (isMe && activeConversation?.isGroup ? `Opened by ${others}` : "Opened") : isMe ? "Can be opened once" : "Tap to open, once"}</span>
        </span>
      </button>
      {shown && <OnceViewer url={shown} kind={kind} onClose={() => setShown(null)} />}
    </>
  );
};

const OnceViewer = ({ url, kind, onClose }) => {
  useBackClose(true, onClose);
  // The Android app can block screenshots while this is open
  useEffect(() => {
    window.MurMurNative?.secure?.(true);
    return () => window.MurMurNative?.secure?.(false);
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[84] bg-black flex flex-col items-center justify-center p-4 select-none" onContextMenu={(e) => e.preventDefault()}>
      <p className="absolute top-5 text-white/70 text-xs flex items-center gap-1.5"><Eye className="w-4 h-4" /> Disappears when you close it</p>
      {kind === "image" && <img src={url} alt="" draggable={false} className="max-w-full max-h-[80vh] object-contain rounded-xl pointer-events-none" />}
      {kind === "video" && <video src={url} autoPlay controls controlsList="nodownload" disablePictureInPicture className="max-w-full max-h-[80vh] rounded-xl" />}
      {kind === "voice" && <audio src={url} autoPlay controls controlsList="nodownload" />}
      <button type="button" onClick={onClose} className="absolute bottom-8 px-6 py-3 rounded-full bg-white text-black text-sm font-bold">Close</button>
    </div>, document.body
  );
};

/** Round video: plays silently in place, tap for sound from the start. */
export const VideoNote = ({ src }) => {
  const ref = useRef(null);
  const [loud, setLoud] = useState(false);
  const [progress, setProgress] = useState(0);
  const toggle = (e) => {
    e.stopPropagation();
    const v = ref.current;
    if (!v) return;
    if (!loud) { v.currentTime = 0; v.muted = false; v.loop = false; v.play().catch(() => {}); setLoud(true); }
    else { v.muted = true; v.loop = true; v.play().catch(() => {}); setLoud(false); }
  };
  return (
    <button type="button" onClick={toggle} aria-label={loud ? "Stop sound" : "Play with sound"} className="relative block w-52 h-52 rounded-full overflow-hidden p-1"
      style={{ background: `conic-gradient(var(--grad-from) ${progress}%, rgba(127,127,150,.35) 0)` }}>
      <video ref={ref} src={src} muted autoPlay loop playsInline preload="metadata" className="w-full h-full rounded-full object-cover"
        onTimeUpdate={(e) => setProgress(loud && e.target.duration ? (e.target.currentTime / e.target.duration) * 100 : 0)}
        onEnded={(e) => { e.target.muted = true; e.target.loop = true; e.target.play().catch(() => {}); setLoud(false); }} />
    </button>
  );
};

export const StatusQuote = ({ status, isMe, mine }) => (
  <div className={`mb-2 rounded-xl px-3 py-2 border-l-[3px] flex items-center gap-2 min-w-[180px] ${isMe ? "bg-white/25 border-white/90" : "bg-primary/10 dark:bg-primary/20 border-primary"}`}>
    <div className="flex-1 min-w-0">
      <p className={`text-[11px] font-bold ${isMe ? "text-white" : "text-primary dark:text-secondary"}`}>{mine ? "Your status" : "Status"}</p>
      <p className={`text-xs truncate ${faint(isMe)}`}>{status.text || { image: "📷 Photo", video: "🎬 Video", voice: "🎤 Voice" }[status.type]}</p>
    </div>
    {status.type === "image" && <img src={status.mediaUrl} alt="" className="w-9 h-9 rounded-lg object-cover" />}
  </div>
);
