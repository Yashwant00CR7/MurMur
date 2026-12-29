// client/src/components/status/StatusComposer.jsx
import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Check, Image as ImageIcon, Loader2, Mic, Palette, PenLine, Send, Square, Users, X } from "lucide-react";
import { MainButton, PickList, Row, Sheet } from "../ui/Sheet";
import CameraScreen from "../chat/CameraScreen";
import MediaEditor from "../chat/MediaEditor";
import { useVoice } from "../chat/useVoice";
import { useBackClose } from "../../hooks/useBackClose";
import { useChat } from "../../context/ChatContext";
import { useStatus } from "../../context/StatusContext";
import { getStore, updateStore, useChatStore } from "../../utils/chatStore";
import { toast } from "../../utils/toast";
import { shrinkPhoto, uploadFile } from "../../utils/upload";
import { STYLES, styleOf } from "./styles";

const AudienceSheet = ({ onClose }) => {
  const { friends } = useChat();
  const statusFor = useChatStore((s) => s.statusFor);
  const [mode, setMode] = useState(statusFor.audience);
  const [people, setPeople] = useState(statusFor.people);
  const save = () => { updateStore({ statusFor: { audience: mode, people: mode === "friends" ? [] : people } }); onClose(); };
  return (
    <Sheet tall={mode !== "friends"} title="Who can see your status" subtitle="Counts for what you post from now on." onClose={onClose} z={84} footer={<MainButton disabled={mode === "only" && !people.length} onClick={save}>Save</MainButton>}>
      {[["friends", "All my friends"], ["except", "My friends except…"], ["only", "Only…"]].map(([id, label]) => <Row key={id} label={label} onClick={() => { setMode(id); if (id !== mode) setPeople([]); }} right={mode === id && <Check className="w-5 h-5 text-primary dark:text-secondary" />} />)}
      {mode !== "friends" && <div className="pt-2"><PickList items={friends.map((f) => ({ id: f.id, name: f.displayName, avatar: f.avatar, hint: `@${f.username}` }))} picked={people} onToggle={(id) => setPeople((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} empty="No friends yet" /></div>}
    </Sheet>
  );
};

const useAudienceLabel = () => {
  const { audience, people } = useChatStore((s) => s.statusFor);
  return audience === "friends" ? "All my friends" : `${audience === "only" ? "Only" : "Everyone except"} ${people.length} ${people.length === 1 ? "friend" : "friends"}`;
};

const Words = ({ onClose }) => {
  useBackClose(true, onClose);
  const { post } = useStatus();
  const [text, setText] = useState("");
  const [style, setStyle] = useState("dusk");
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState(null);
  const rec = useVoice(setVoice);
  const keys = Object.keys(STYLES);
  const send = async () => {
    setBusy(true);
    try {
      if (voice) { const up = await uploadFile(voice.file, null, { purpose: "status" }); await post({ type: "voice", mediaUrl: up.mediaUrl, style }); }
      else await post({ type: "text", text, style });
      toast("Posted. It's gone in 24 hours.");
      onClose();
    } catch (err) { toast(err.message); setBusy(false); }
  };
  const round = "w-12 h-12 rounded-full bg-white/20 text-white flex items-center justify-center";
  return createPortal(
    <div className="fixed inset-0 z-[82] flex flex-col" style={{ background: styleOf(style) }} role="dialog" aria-label="New status">
      <div className="flex justify-between p-4" style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}>
        <button type="button" aria-label="Close" onClick={onClose} className={round}><X className="w-5 h-5" /></button>
        <button type="button" aria-label="Change colour" onClick={() => setStyle(keys[(keys.indexOf(style) + 1) % keys.length])} className={round}><Palette className="w-5 h-5" /></button>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        {voice ? <div className="w-full max-w-sm flex items-center gap-2"><audio src={voice.url} controls className="flex-1 min-w-0" /><button type="button" aria-label="Discard" onClick={() => setVoice(null)} className={round}><X className="w-5 h-5" /></button></div>
          : rec.state !== "idle" ? <p className="font-display text-5xl font-extrabold text-white tabular-nums">{Math.floor(rec.seconds / 60)}:{String(rec.seconds % 60).padStart(2, "0")}</p>
          : <textarea autoFocus value={text} maxLength={700} rows={5} onChange={(e) => setText(e.target.value)} placeholder="What's going on?" className="w-full bg-transparent text-center text-white placeholder:text-white/60 font-display text-3xl font-extrabold outline-none resize-none" />}
      </div>
      {rec.error && <p className="text-center text-white text-sm pb-2 px-6">{rec.error}</p>}
      <div className="flex items-center justify-between p-4" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
        <span className="text-white/80 text-sm">{text.length > 600 && `${700 - text.length} left`}</span>
        {text.trim() || voice
          ? <button type="button" aria-label="Post" disabled={busy} onClick={send} className="w-14 h-14 rounded-full bg-white text-black flex items-center justify-center">{busy ? <Loader2 className="w-6 h-6 animate-spin" /> : <Send className="w-6 h-6" />}</button>
          : <button type="button" aria-label={rec.state === "idle" ? "Record your voice" : "Stop"} onClick={() => (rec.state === "idle" ? rec.start() : rec.stop())} className="w-14 h-14 rounded-full bg-white text-black flex items-center justify-center">{rec.state === "idle" ? <Mic className="w-6 h-6" /> : <Square className="w-5 h-5 fill-current" />}</button>}
      </div>
    </div>, document.body
  );
};

const StatusComposer = ({ onClose, initial = null }) => {
  const { post, mine } = useStatus();
  const [step, setStep] = useState(initial ? "edit" : "menu");
  const [files, setFiles] = useState(initial);
  const input = useRef(null);
  const label = useAudienceLabel();
  const sending = useRef(false);

  const sendAll = async (items) => {
    sending.current = true;
    toast(items.length === 1 ? "Posting…" : `Posting ${items.length}…`);
    try {
      for (const { file, kind, caption } of items) {
        const up = await uploadFile(kind === "image" ? await shrinkPhoto(file, getStore().hdMedia) : file, null, { purpose: "status" });
        await post({ type: kind, mediaUrl: up.mediaUrl, text: caption });
      }
      toast("Posted. It's gone in 24 hours.");
    } catch (err) { toast(err.message); }
  };

  if (step === "words") return <Words onClose={onClose} />;
  if (step === "camera") return <CameraScreen onClose={onClose} onDone={(f) => { setFiles([f]); setStep("edit"); }} />;
  if (step === "edit") return <MediaEditor files={files} sendLabel="Post" onSend={sendAll} onClose={onClose} />;
  if (step === "who") return <AudienceSheet onClose={() => setStep("menu")} />;
  return (
    <Sheet title={mine ? "Add to your status" : "Your status"} subtitle="Friends can see it for 24 hours." onClose={onClose}>
      <Row icon={PenLine} label="Words or voice" onClick={() => setStep("words")} />
      <Row icon={ImageIcon} label="Photos & videos" onClick={() => input.current.click()} />
      <Row icon={Camera} label="Camera" onClick={() => setStep("camera")} />
      <Row icon={Users} label="Who can see it" hint={label} onClick={() => setStep("who")} />
      <input ref={input} type="file" multiple accept="image/*,video/mp4,video/webm" className="hidden" onChange={(e) => {
        const list = [...e.target.files].filter((f) => f.type.startsWith("image/") || ["video/mp4", "video/webm"].includes(f.type)).slice(0, 10);
        e.target.value = "";
        if (list.length) { setFiles(list); setStep("edit"); } else toast("Pick photos, or MP4 or WebM videos");
      }} />
    </Sheet>
  );
};
export default StatusComposer;
