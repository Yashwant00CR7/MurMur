// client/src/components/chat/ChatSheets.jsx — small sheets about one chat
import React, { useState } from "react";
import { BellOff, Bell, Check, Download, FileText, ListPlus, Loader2, Plus, Timer } from "lucide-react";
import { MainButton, Row, Sheet, fieldClass } from "../ui/Sheet";
import api from "../../api/client";
import { mapMessage, useChat } from "../../context/ChatContext";
import { currentTimer, isMuted, muteChat, updateStore, useChatStore } from "../../utils/chatStore";
import { hasFeature } from "../../utils/features";
import { DURATIONS, previewOf } from "../../utils/rich";
import { saveBlob } from "../../utils/save";
import { toast } from "../../utils/toast";

export const MuteSheet = ({ convId, onClose }) => {
  const muted = isMuted(convId, useChatStore((s) => s.muted));
  const pick = (ms) => { muteChat(convId, ms); toast(ms === null ? "Notifications are back on" : "Muted"); onClose(); };
  return (
    <Sheet title="Mute notifications" subtitle="Nobody is told. You still get the messages." onClose={onClose}>
      {muted && <Row icon={Bell} label="Unmute" onClick={() => pick(null)} />}
      <Row icon={BellOff} label="8 hours" onClick={() => pick(8 * 3600000)} />
      <Row icon={BellOff} label="1 week" onClick={() => pick(7 * 86400000)} />
      <Row icon={BellOff} label="Always" onClick={() => pick(0)} />
    </Sheet>
  );
};

export const timerOf = (conv, timers) => (hasFeature("disappearing") ? conv.disappearSecs || 0 : currentTimer(conv.id, timers));

export const TimerSheet = ({ conv, onClose }) => {
  const { setTimer } = useChat();
  const now = timerOf(conv, useChatStore((s) => s.timers));
  const pick = (secs) => { if (secs !== now) setTimer(conv.id, secs); onClose(); };
  return (
    <Sheet title="Disappearing messages" onClose={onClose}
      subtitle={hasFeature("disappearing")
        ? "New messages are deleted for everyone after this time. Someone can still copy, save or screenshot them first."
        : "New messages are hidden in this app after this time. MurMur's server keeps its copy for now, and older apps still show them."}>
      {[{ secs: 0, label: "Off" }, ...DURATIONS].map((d) => (
        <Row key={d.secs} icon={Timer} label={d.label} onClick={() => pick(d.secs)} right={d.secs === now && <Check className="w-5 h-5 text-primary dark:text-secondary" />} />
      ))}
    </Sheet>
  );
};

export const ListsSheet = ({ convId, onClose }) => {
  const lists = useChatStore((s) => s.lists);
  const [name, setName] = useState("");
  const toggle = (id) => updateStore((s) => ({ lists: s.lists.map((l) => (l.id !== id ? l : { ...l, convIds: l.convIds.includes(convId) ? l.convIds.filter((c) => c !== convId) : [...l.convIds, convId] })) }));
  const add = () => {
    const clean = name.trim().slice(0, 30);
    if (!clean) return;
    updateStore((s) => ({ lists: [...s.lists, { id: `l${Date.now()}`, name: clean, convIds: [convId] }] }));
    setName("");
  };
  return (
    <Sheet title="Lists" subtitle="Lists show up as filters above your chats. Only you see them." onClose={onClose}>
      {lists.map((l) => <Row key={l.id} icon={ListPlus} label={l.name} hint={`${l.convIds.length} ${l.convIds.length === 1 ? "chat" : "chats"}`} onClick={() => toggle(l.id)} right={l.convIds.includes(convId) && <Check className="w-5 h-5 text-primary dark:text-secondary" />} />)}
      <div className="flex gap-2 pt-2">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="New list, like Family" maxLength={30} className={fieldClass} />
        <button type="button" onClick={add} disabled={!name.trim()} aria-label="Create list" className="dusk-fill w-11 flex-shrink-0 rounded-2xl flex items-center justify-center disabled:opacity-40"><Plus className="w-5 h-5" /></button>
      </div>
    </Sheet>
  );
};

/** Every message of a chat, oldest first. */
export const wholeChat = async (convId, onCount) => {
  let all = [];
  let before = "";
  for (;;) {
    const { messages = [] } = await api.get(`/messages/${convId}?limit=50${before && `&before=${encodeURIComponent(before)}`}`);
    all = [...messages, ...all];
    onCount?.(all.length);
    if (messages.length < 50) return all.map(mapMessage);
    before = messages[0].createdAt;
  }
};

export const ExportSheet = ({ conv, onClose }) => {
  const { currentUser } = useChat();
  const [count, setCount] = useState(null);
  const run = async () => {
    setCount(0);
    try {
      const list = await wholeChat(conv.id, setCount);
      const name = conv.participant.displayName;
      const lines = list.map((m) => {
        const when = new Date(m.createdAtMs).toLocaleString([], { dateStyle: "short", timeStyle: "short" });
        const what = m.deletedForEveryone ? "(deleted)" : m.viewOnce ? "(view once)" : m.mediaUrl ? `${previewOf(m.type, m.text, m.originalFileName)} ${m.mediaUrl}${m.text ? `\n${m.text}` : ""}` : m.text || previewOf(m.type, "");
        return m.type === "system" ? `${when} - ${m.text}` : `${when} - ${m.senderId === currentUser.id ? currentUser.displayName : m.senderName || name}: ${what}`;
      });
      await saveBlob(new Blob([`MurMur chat: ${name}\n\n${lines.join("\n")}\n`], { type: "text/plain" }), `MurMur chat with ${name.replace(/[\\/:*?"<>|]/g, "")}.txt`);
      onClose();
    } catch (err) { toast(err.message); setCount(null); }
  };
  return (
    <Sheet title="Export chat" subtitle="A text file with every message. Photos, videos and files are listed as links." onClose={onClose}
      footer={<MainButton disabled={count !== null} onClick={run}>{count === null ? <span className="inline-flex items-center gap-2"><Download className="w-4 h-4" /> Export</span> : <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {count} messages…</span>}</MainButton>}>
      <div className="flex justify-center py-4 text-primary dark:text-secondary"><FileText className="w-12 h-12" /></div>
    </Sheet>
  );
};
