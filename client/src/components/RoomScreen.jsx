// client/src/components/RoomScreen.jsx — group calls: ringing, the call itself, and the small version of it
import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Hand, Mic, MicOff, PhoneOff, Phone, RotateCcw, Smile, Video, VideoOff, X } from "lucide-react";
import Avatar from "./Avatar";
import { useAuth } from "../context/AuthContext";
import { useRooms } from "../context/RoomContext";
import { startRinging } from "../utils/ring";

const useClock = (since) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** Everyone's sound plays from here, so it goes on while the call is small. */
const Sound = ({ stream }) => {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) { ref.current.srcObject = stream; ref.current.play().catch(() => {}); } }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
};

const useTalking = (stream) => {
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    if (!stream?.getAudioTracks().length) return;
    let ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const meter = ctx.createAnalyser();
    meter.fftSize = 256;
    ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(meter);
    const data = new Uint8Array(meter.frequencyBinCount);
    const t = setInterval(() => { meter.getByteFrequencyData(data); setTalking(data.reduce((a, b) => a + b, 0) / data.length > 18); }, 250);
    return () => { clearInterval(t); ctx.close().catch(() => {}); };
  }, [stream]);
  return talking;
};

const Tile = ({ person, stream, mine, mirror, emoji }) => {
  const ref = useRef(null);
  const talking = useTalking(stream) && !person.muted;
  const shown = person.video && stream?.getVideoTracks().length > 0;
  useEffect(() => { if (shown && ref.current && ref.current.srcObject !== stream) { ref.current.srcObject = stream; ref.current.play().catch(() => {}); } }, [stream, shown]);
  return (
    <div data-room-tile={person.userId} className={`relative rounded-3xl overflow-hidden bg-white/10 flex items-center justify-center min-h-0 transition-shadow ${talking ? "ring-[3px] ring-emerald-400" : ""}`}>
      {shown ? <video ref={ref} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" style={mirror ? { transform: "scaleX(-1)" } : undefined} /> : <Avatar src={person.avatar} alt={person.name} size={84} />}
      <span className="absolute bottom-2 left-2 px-2.5 py-1 rounded-full bg-black/45 text-white text-xs font-semibold flex items-center gap-1.5 max-w-[85%]">
        {person.muted && <MicOff className="w-3 h-3 flex-shrink-0" />}<span className="truncate">{mine ? "You" : person.name}</span>
      </span>
      {person.hand && <span className="absolute top-2 right-2 text-2xl">✋</span>}
      {emoji.map((e) => <span key={e.id} className="absolute bottom-10 text-5xl animate-insta-pop">{e.emoji}</span>)}
    </div>
  );
};

const Btn = ({ onClick, on, label, children, danger }) => (
  <button type="button" onClick={onClick} aria-label={label} title={label} aria-pressed={on}
    className={`w-[52px] h-[52px] rounded-full flex items-center justify-center flex-shrink-0 active:scale-95 transition-all ${danger ? "bg-rose-500 text-white" : on ? "bg-white/90 text-gray-900" : "bg-white/15 text-white"}`}>{children}</button>
);

const Room = () => {
  const r = useRooms();
  const { authUser } = useAuth();
  const { room, streams, local, me } = r;
  const time = useClock(room.startedAt);
  const [showEmoji, setShowEmoji] = useState(false);
  const everyone = room.people.map((p) => (p.userId === authUser.id ? { ...p, ...me } : p)).sort((a, b) => Number(a.userId === authUser.id) - Number(b.userId === authUser.id));
  const n = everyone.length;

  return (
    <>
      {Object.entries(streams).map(([id, s]) => <Sound key={id} stream={s} />)}
      {r.minimised ? (
        <button type="button" onClick={() => r.setMinimised(false)} className="fixed z-[82] left-1/2 -translate-x-1/2 flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-600 text-white text-[13px] font-semibold shadow-xl max-w-[90vw]" style={{ top: "calc(68px + env(safe-area-inset-top, 0px))" }}>
          <Phone className="w-4 h-4" /><span className="truncate">{room.name}</span><span className="tabular-nums">{time}</span>
        </button>
      ) : (
        <div className="fixed inset-0 z-[90] flex flex-col bg-gradient-to-br from-[#1A1D2B] via-[#232840] to-[#2A3047]" style={{ paddingTop: "max(12px, env(safe-area-inset-top))", paddingBottom: "max(18px, env(safe-area-inset-bottom))" }}>
          <div className="flex items-center gap-2 px-3 pb-3 text-white">
            <button type="button" aria-label="Make the call small" onClick={() => r.setMinimised(true)} className="p-2 rounded-full bg-white/10"><ChevronDown className="w-5 h-5" /></button>
            <div className="flex-1 min-w-0 text-center"><p className="font-bold truncate">{room.name}</p><p className="text-xs text-white/60 tabular-nums">{n === 1 ? "Waiting for others…" : time}</p></div>
            <span className="w-9" />
          </div>
          <div className={`flex-1 min-h-0 grid gap-2 px-3 auto-rows-fr ${n <= 2 ? "grid-cols-1 md:grid-cols-2" : n <= 4 ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3"}`}>
            {everyone.map((p) => <Tile key={p.userId} person={p} mine={p.userId === authUser.id} mirror={p.userId === authUser.id && me.facing === "user"} stream={p.userId === authUser.id ? local : streams[p.userId]} emoji={r.emojis.filter((e) => e.userId === p.userId)} />)}
          </div>
          {r.knocks.map((k) => (
            <div key={k.userId} className="mx-3 mt-3 flex items-center gap-3 p-2.5 rounded-2xl bg-white/15 text-white">
              <Avatar src={k.avatar} alt={k.name} size={36} /><span className="flex-1 min-w-0 text-sm font-semibold truncate">{k.name} wants to join</span>
              <button type="button" aria-label={`Let ${k.name} in`} onClick={() => r.admit(k.userId, true)} className="w-9 h-9 rounded-full bg-emerald-500 flex items-center justify-center"><Check className="w-5 h-5" /></button>
              <button type="button" aria-label={`Turn ${k.name} away`} onClick={() => r.admit(k.userId, false)} className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center"><X className="w-5 h-5" /></button>
            </div>
          ))}
          {showEmoji && <div className="flex justify-center gap-1 pt-3 text-3xl">{["👍", "❤️", "😂", "😮", "👏", "🎉"].map((e) => <button key={e} type="button" onClick={() => { r.sendEmoji(e); setShowEmoji(false); }} className="p-1.5">{e}</button>)}</div>}
          <div className="flex items-center justify-center gap-2.5 px-3 pt-4 flex-wrap">
            <Btn label={me.muted ? "Unmute" : "Mute"} on={me.muted} onClick={r.toggleMute}>{me.muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}</Btn>
            <Btn label={me.video ? "Turn camera off" : "Turn camera on"} on={!me.video} onClick={r.toggleCamera}>{me.video ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}</Btn>
            {me.video && <Btn label="Flip camera" onClick={r.flip}><RotateCcw className="w-5 h-5" /></Btn>}
            <Btn label={me.hand ? "Put hand down" : "Raise hand"} on={me.hand} onClick={r.raiseHand}><Hand className="w-5 h-5" /></Btn>
            <Btn label="React" on={showEmoji} onClick={() => setShowEmoji((v) => !v)}><Smile className="w-5 h-5" /></Btn>
            <Btn label="Leave call" danger onClick={r.leaveRoom}><PhoneOff className="w-6 h-6" /></Btn>
          </div>
        </div>
      )}
    </>
  );
};

const RoomScreen = () => {
  const { room, ringing, waiting, enterRoom, ignoreRing, leaveRoom } = useRooms();
  useEffect(() => (ringing ? startRinging() : undefined), [ringing?.roomId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (room) return <Room />;
  if (waiting) {
    return (
      <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-5 bg-gradient-to-br from-[#1A1D2B] via-[#232840] to-[#2A3047] text-white p-6 text-center">
        <span className="w-9 h-9 border-4 border-white/70 border-t-transparent rounded-full animate-spin" />
        <p className="font-bold">Waiting to be let in…</p>
        <Btn label="Cancel" danger onClick={leaveRoom}><PhoneOff className="w-6 h-6" /></Btn>
      </div>
    );
  }
  if (!ringing) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div className="relative w-full sm:max-w-xs bg-[#1e2535] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col items-center pt-8 pb-8 px-6">
        <Avatar src={ringing.photo} alt={ringing.name} size={80} className="ring-4 ring-white/20 rounded-full mb-4" />
        <p className="text-sm font-medium text-white/60">Group {ringing.type} call</p>
        <h2 className="text-2xl font-bold text-white text-center">{ringing.name}</h2>
        <p className="text-sm text-white/60 mt-1 mb-6">{ringing.callerName} is calling</p>
        <div className="flex justify-around w-full">
          <Btn label="Not now" danger onClick={ignoreRing}><PhoneOff className="w-6 h-6" /></Btn>
          <button type="button" aria-label="Join call" onClick={() => enterRoom(ringing)} className="w-[52px] h-[52px] rounded-full bg-emerald-500 text-white flex items-center justify-center">{ringing.type === "video" ? <Video className="w-6 h-6" /> : <Phone className="w-6 h-6" />}</button>
        </div>
      </div>
    </div>
  );
};
export default RoomScreen;
