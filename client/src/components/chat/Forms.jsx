// client/src/components/chat/Forms.jsx — new poll, event, contact, scheduled message
import React, { useCallback, useEffect, useState } from "react";
import { Clock, Pencil, Trash2, X } from "lucide-react";
import { Label, MainButton, PickList, Sheet, ToggleRow, fieldClass } from "../ui/Sheet";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { contactText, eventText, POLL_MAX, pollText } from "../../utils/rich";
import { toast } from "../../utils/toast";

const two = (n) => String(n).padStart(2, "0");
export const localStamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
const soon = (hours) => { const d = new Date(Date.now() + hours * 3600000); d.setMinutes(0, 0, 0); return localStamp(d); };

export const PollForm = ({ onSend, onClose }) => {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const unique = new Set(filled.map((o) => o.toLowerCase())).size === filled.length;
  const change = (i, v) => setOptions((list) => {
    const next = list.map((o, n) => (n === i ? v : o));
    if (i === list.length - 1 && v && list.length < POLL_MAX) next.push("");
    return next;
  });
  return (
    <Sheet tall title="New poll" onClose={onClose}
      footer={<MainButton disabled={!question.trim() || filled.length < 2 || !unique} onClick={() => { onSend(pollText({ question, options: filled, multi })); onClose(); }}>{unique ? "Send poll" : "Two answers are the same"}</MainButton>}>
      <Label>Question</Label>
      <input autoFocus value={question} maxLength={200} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask something" className={fieldClass} />
      <Label>Answers</Label>
      <div className="space-y-2">
        {options.map((o, i) => (
          <div key={i} className="relative">
            <input value={o} maxLength={100} onChange={(e) => change(i, e.target.value)} placeholder={i < 2 ? `Answer ${i + 1}` : "Add another"} className={`${fieldClass} pr-10`} />
            {options.length > 2 && o && <button type="button" aria-label="Remove answer" onClick={() => setOptions((l) => l.filter((_, n) => n !== i))} className="absolute right-3 top-1/2 -translate-y-1/2 text-light-muted dark:text-dark-muted"><X className="w-4 h-4" /></button>}
          </div>
        ))}
      </div>
      <div className="-mx-3 mt-2"><ToggleRow label="People can pick more than one" on={multi} onChange={setMulti} /></div>
    </Sheet>
  );
};

export const EventForm = ({ onSend, onClose }) => {
  const [e, setE] = useState({ name: "", start: soon(24), place: "", details: "", call: "" });
  const set = (k) => (x) => setE({ ...e, [k]: x.target.value });
  const start = new Date(e.start);
  const ok = e.name.trim() && !Number.isNaN(+start) && +start > Date.now();
  return (
    <Sheet tall title="New event" onClose={onClose} footer={<MainButton disabled={!ok} onClick={() => { onSend(eventText({ ...e, start })); onClose(); }}>{e.name.trim() && !ok ? "Pick a time in the future" : "Send event"}</MainButton>}>
      <Label>What</Label><input autoFocus value={e.name} maxLength={100} onChange={set("name")} placeholder="Dinner, trip, call…" className={fieldClass} />
      <Label>When</Label><input type="datetime-local" value={e.start} min={localStamp(new Date())} onChange={set("start")} className={fieldClass} />
      <Label>Where</Label><input value={e.place} maxLength={150} onChange={set("place")} placeholder="Optional" className={fieldClass} />
      <Label>MurMur call</Label>
      <select value={e.call} onChange={set("call")} className={fieldClass}><option value="">No call</option><option value="voice">Voice call</option><option value="video">Video call</option></select>
      <Label>Details</Label><textarea rows={3} value={e.details} maxLength={800} onChange={set("details")} placeholder="Optional" className={`${fieldClass} resize-none`} />
    </Sheet>
  );
};

export const ContactForm = ({ onSend, onClose }) => {
  const { friends, currentUser } = useChat();
  const [picked, setPicked] = useState([]);
  const people = [{ ...currentUser, displayName: currentUser.displayName }, ...friends];
  return (
    <Sheet tall title="Share a contact" onClose={onClose} footer={<MainButton disabled={!picked.length} onClick={() => { people.filter((p) => picked.includes(p.id)).forEach((p) => onSend(contactText(p))); onClose(); }}>Send</MainButton>}>
      <PickList items={people.map((p) => ({ id: p.id, name: p.id === currentUser.id ? `${p.displayName} (you)` : p.displayName, avatar: p.avatar, hint: `@${p.username}` }))} picked={picked}
        onToggle={(id) => setPicked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))} />
    </Sheet>
  );
};

const nice = (at) => new Date(at).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Pick when `message` goes out, and see what is waiting already. */
export const ScheduleSheet = ({ conversationId, message, onDone, onClose }) => {
  const [list, setList] = useState([]);
  const [at, setAt] = useState(soon(1.5));
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get("/extras/scheduled").then((r) => setList((r.scheduled || []).filter((s) => String(s.conversationId?._id || s.conversationId) === conversationId))).catch(() => {}), [conversationId]);
  useEffect(() => { load(); }, [load]);
  const when = new Date(at);
  const ok = +when > Date.now() + 30_000;
  const save = async () => {
    setBusy(true);
    try {
      if (editing) { await api.patch(`/extras/scheduled/${editing}`, { sendAt: when.toISOString() }); setEditing(null); load(); }
      else { await api.post("/extras/scheduled", { conversationId, message, sendAt: when.toISOString() }); toast(`Will be sent ${nice(when)}`); onDone?.(); onClose(); }
    } catch (err) { toast(err.message); }
    setBusy(false);
  };
  const drop = async (id) => { try { await api.delete(`/extras/scheduled/${id}`); load(); } catch (err) { toast(err.message); } };
  return (
    <Sheet title={message ? "Send later" : "Scheduled messages"} onClose={onClose} footer={(message || editing) && <MainButton disabled={!ok || busy} onClick={save}>{!ok ? "Pick a time in the future" : editing ? "Change time" : `Send ${nice(when)}`}</MainButton>}>
      {(message || editing) && <>
        <Label>When</Label>
        <input type="datetime-local" value={at} min={localStamp(new Date())} onChange={(e) => setAt(e.target.value)} className={fieldClass} />
      </>}
      {list.length > 0 && <Label>Waiting to be sent</Label>}
      {list.map((s) => (
        <div key={s._id || s.id} className="flex items-center gap-2 py-2">
          <Clock className="w-4 h-4 text-primary dark:text-secondary flex-shrink-0" />
          <span className="flex-1 min-w-0"><span className="block text-sm text-light-main dark:text-dark-main truncate">{s.message?.content || s.content || "Photo, video or file"}</span><span className="block text-xs text-light-muted dark:text-dark-muted">{nice(s.sendAt)}</span></span>
          <button type="button" aria-label="Change time" onClick={() => { setEditing(s._id || s.id); setAt(localStamp(new Date(s.sendAt))); }} className="p-2 text-light-muted dark:text-dark-muted"><Pencil className="w-4 h-4" /></button>
          <button type="button" aria-label="Don't send" onClick={() => drop(s._id || s.id)} className="p-2 text-rose-500"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
      {!list.length && !message && <p className="py-8 text-center text-sm text-light-muted dark:text-dark-muted">Nothing is waiting. Write a message, then hold the send button.</p>}
    </Sheet>
  );
};
