// client/src/components/status/StatusViewer.jsx — full screen; tap to go on, hold to pause
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BellOff, Eye, Loader2, Mic, MoreVertical, Send, Trash2, X } from "lucide-react";
import Avatar from "../Avatar";
import { Row, Sheet } from "../ui/Sheet";
import FormattedText from "../chat/FormattedText";
import { useBackClose } from "../../hooks/useBackClose";
import { useChat } from "../../context/ChatContext";
import { useStatus } from "../../context/StatusContext";
import api from "../../api/client";
import { toggleFlag, useChatStore } from "../../utils/chatStore";
import { haptic } from "../../utils/haptics";
import { toast } from "../../utils/toast";
import { styleOf } from "./styles";

const EMOJIS = ["❤️", "😂", "😮", "😢", "👏", "🔥", "🎉", "💯"];
const ago = (at) => { const m = Math.round((Date.now() - new Date(at)) / 60000); return m < 1 ? "Just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

const Viewers = ({ status, onClose }) => {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/status/${status.id}/viewers`).then((r) => setList(r.viewers)).catch((err) => { toast(err.message); onClose(); }); }, [status.id, status.viewCount, onClose]);
  return (
    <Sheet title="Seen by" subtitle="People who turned read receipts off aren't listed." onClose={onClose} z={96}>
      {!list && <Loader2 className="w-6 h-6 mx-auto my-6 animate-spin text-primary" />}
      {list?.length === 0 && <p className="py-6 text-center text-sm text-light-muted dark:text-dark-muted">Nobody yet</p>}
      {list?.map((v) => (
        <div key={v.user._id} className="flex items-center gap-3 py-2">
          <Avatar src={v.user.profilePicture} alt={v.user.displayName} size={40} />
          <span className="flex-1 text-sm font-semibold text-light-main dark:text-dark-main truncate">{v.user.displayName}</span>
          {v.emoji && <span className="text-xl">{v.emoji}</span>}
        </div>
      ))}
    </Sheet>
  );
};

const StatusViewer = ({ rings, start, onClose }) => {
  useBackClose(true, onClose);
  const { markSeen, react, remove } = useStatus();
  const { chatWith, sendMessage } = useChat();
  const statusMuted = useChatStore((s) => s.statusMuted);
  const [who, setWho] = useState(start);
  const ring = rings.find((r) => r.key === who);
  const [at, setAt] = useState(() => Math.max(0, ring?.items.findIndex((s) => !s.seen) ?? 0));
  const [done, setDone] = useState(0);       // how much of this one has played, 0 to 1
  const [held, setHeld] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [text, setText] = useState("");
  const [writing, setWriting] = useState(false);
  const [ready, setReady] = useState(false);
  const media = useRef(null);
  const s = ring?.items[Math.min(at, ring.items.length - 1)];
  const paused = held || Boolean(sheet) || writing;

  const next = useCallback(() => {
    if (!ring) return onClose();
    if (at < ring.items.length - 1) return setAt(at + 1);
    const i = rings.findIndex((r) => r.key === who);
    const after = rings[i + 1];
    if (!after) return onClose();
    setWho(after.key);
    setAt(Math.max(0, after.items.findIndex((x) => !x.seen)));
  }, [at, ring, rings, who, onClose]);
  const back = () => {
    if (at > 0) return setAt(at - 1);
    const i = rings.findIndex((r) => r.key === who);
    if (i > 0) { setWho(rings[i - 1].key); setAt(0); } else setDone(0);
  };

  useEffect(() => { if (!ring) onClose(); }, [ring, onClose]);
  useEffect(() => { setDone(0); setReady(s?.type === "text"); if (s) markSeen(s); }, [s?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Words and pictures stay 6 seconds; sound and video as long as they last
  useEffect(() => {
    if (!s || paused || !ready || ["video", "voice"].includes(s.type)) return;
    const long = s.type === "text" ? Math.min(12000, 4000 + s.text.length * 40) : 6000;
    const t = setInterval(() => setDone((d) => Math.min(1, d + 50 / long)), 50);
    return () => clearInterval(t);
  }, [s?.id, paused, ready]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (done >= 1) next(); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const m = media.current; if (!m) return; if (paused) m.pause(); else m.play?.().catch(() => {}); }, [paused, ready, s?.id]);

  // Hold to pause, tap the sides to move, pull down to close
  const touch = useRef(null);
  const down = (e) => { touch.current = { x: e.clientX, y: e.clientY, at: Date.now() }; setHeld(true); };
  const up = (e) => {
    const t = touch.current;
    touch.current = null;
    setHeld(false);
    if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    if (dy > 90 && dy > Math.abs(dx)) return onClose();
    if (dy < -70 && -dy > Math.abs(dx) && s.own) return setSheet("viewers");
    if (Math.abs(dx) > 60) { const i = rings.findIndex((r) => r.key === who) + (dx < 0 ? 1 : -1); if (rings[i]) { setWho(rings[i].key); setAt(0); } else if (dx < 0) onClose(); return; }
    if (Date.now() - t.at < 280) (e.clientX < window.innerWidth * 0.3 ? back : next)();
  };
  useEffect(() => {
    const key = (e) => { if (writing || sheet) return; if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") back(); if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!s) return null;
  const authorId = (s.user?._id || s.user)?.toString();
  const answer = async () => {
    const value = text.trim();
    if (!value) return;
    try {
      sendMessage(await chatWith(authorId), { type: "text", text: value, statusReply: { statusId: s.id, type: s.type, text: s.text, mediaUrl: s.mediaUrl } });
      setText(""); setWriting(false); document.activeElement?.blur(); toast("Sent");
    } catch (err) { toast(err.message); }
  };
  const progress = (e) => { const m = e.currentTarget; if (m.duration && Number.isFinite(m.duration)) setDone(Math.min(0.999, m.currentTime / m.duration)); };

  return createPortal(
    <div className="fixed inset-0 z-[84] bg-black flex flex-col select-none" role="dialog" aria-label={`${ring.name}'s status`}
      onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
      <div className="absolute inset-0" style={["text", "voice"].includes(s.type) ? { background: styleOf(s.style) } : undefined} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { touch.current = null; setHeld(false); }} onContextMenu={(e) => e.preventDefault()}>
        {s.type === "text" && <div className="w-full h-full flex items-center justify-center p-8"><p className={`font-display font-extrabold text-white text-center whitespace-pre-wrap break-words ${s.text.length < 80 ? "text-4xl" : s.text.length < 250 ? "text-2xl" : "text-lg"}`}><FormattedText text={s.text} isMe /></p></div>}
        {s.type === "image" && <img key={s.id} src={s.mediaUrl} alt="" draggable={false} onLoad={() => setReady(true)} onError={() => setReady(true)} className="w-full h-full object-contain" />}
        {s.type === "video" && <video key={s.id} ref={media} src={s.mediaUrl} autoPlay playsInline onLoadedData={() => setReady(true)} onTimeUpdate={progress} onEnded={next} className="w-full h-full object-contain" />}
        {s.type === "voice" && <div className="w-full h-full flex flex-col items-center justify-center gap-6"><Avatar src={s.user.profilePicture} alt={s.author} size={110} /><Mic className="w-9 h-9 text-white animate-pulse" /><audio key={s.id} ref={media} src={s.mediaUrl} autoPlay onLoadedData={() => setReady(true)} onTimeUpdate={progress} onEnded={next} /></div>}
        {!ready && <Loader2 className="absolute left-1/2 top-1/2 -ml-4 -mt-4 w-8 h-8 text-white animate-spin" />}
      </div>

      <div className={`relative px-3 pb-6 bg-gradient-to-b from-black/60 to-transparent transition-opacity ${held ? "opacity-0" : ""}`} style={{ paddingTop: "max(10px, env(safe-area-inset-top))" }}>
        <div className="flex gap-1 mb-3">
          {ring.items.map((x, i) => <span key={x.id} className="flex-1 h-[3px] rounded-full bg-white/35 overflow-hidden"><span className="block h-full bg-white" style={{ width: `${(i < at ? 1 : i === at ? done : 0) * 100}%` }} /></span>)}
        </div>
        <div className="flex items-center gap-3 text-white">
          <Avatar src={ring.avatar} alt={ring.name} size={38} />
          <div className="flex-1 min-w-0"><p className="text-sm font-bold truncate">{s.own && !s.group ? "My status" : ring.name}</p><p className="text-xs text-white/75">{s.group && `${s.author} · `}{ago(s.createdAt)}</p></div>
          {(s.own || ring.userId) && <button type="button" aria-label="More" onClick={() => setSheet("more")} className="p-2"><MoreVertical className="w-5 h-5" /></button>}
          <button type="button" aria-label="Close" onClick={onClose} className="p-2"><X className="w-6 h-6" /></button>
        </div>
      </div>

      <div className={`relative mt-auto px-4 pt-8 bg-gradient-to-t from-black/70 to-transparent transition-opacity ${held ? "opacity-0" : ""}`} style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
        {s.type !== "text" && s.text && <p className="text-center text-white text-[15px] mb-4 whitespace-pre-wrap break-words">{s.text}</p>}
        {s.own ? (
          <button type="button" onClick={() => setSheet("viewers")} className="mx-auto flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 text-white text-sm font-semibold"><Eye className="w-4 h-4" /> {s.viewCount || 0}</button>
        ) : <>
          {writing && <div className="flex justify-between mb-3 text-3xl">{EMOJIS.map((e) => <button key={e} type="button" onPointerDown={(ev) => { ev.preventDefault(); haptic.success(); react(s, e).catch((err) => toast(err.message)); toast(`${e} sent`); setWriting(false); document.activeElement?.blur(); }}>{e}</button>)}</div>}
          <div className="flex items-center gap-2">
            <input value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setWriting(true)} onBlur={() => setTimeout(() => setWriting(false), 150)} onKeyDown={(e) => e.key === "Enter" && answer()} maxLength={2000} placeholder={s.myEmoji ? `You sent ${s.myEmoji}` : "Reply or react…"} className="flex-1 min-w-0 px-4 py-3 rounded-full bg-white/15 text-white placeholder:text-white/70 text-base outline-none" />
            {text.trim() && <button type="button" aria-label="Send reply" onPointerDown={(e) => { e.preventDefault(); answer(); }} className="dusk-fill w-12 h-12 rounded-full flex items-center justify-center"><Send className="w-5 h-5" /></button>}
          </div>
        </>}
      </div>

      {sheet === "viewers" && <Viewers status={s} onClose={() => setSheet(null)} />}
      {sheet === "more" && (
        <Sheet title={s.own ? "My status" : ring.name} onClose={() => setSheet(null)} z={96}>
          {s.own ? <Row icon={Trash2} danger label="Delete for everyone" onClick={() => { setSheet(null); remove(s).catch((err) => toast(err.message)); }} />
            : <Row icon={BellOff} label={statusMuted[ring.userId] ? `Show ${ring.name}'s status first again` : `Mute ${ring.name}'s status`} hint="It moves to the end and stops glowing" onClick={() => { toggleFlag("statusMuted", ring.userId); setSheet(null); }} />}
        </Sheet>
      )}
    </div>, document.body
  );
};
export default StatusViewer;
