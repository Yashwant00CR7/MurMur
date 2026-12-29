// client/src/components/AwakeRow.jsx
import React, { useState } from "react";
import { Plus } from "lucide-react";
import Avatar from "./Avatar";
import StatusComposer from "./status/StatusComposer";
import StatusViewer from "./status/StatusViewer";
import { useChat } from "../context/ChatContext";
import { useStatus } from "../context/StatusContext";
import { auraVars } from "../utils/aura";
import { haptic } from "../utils/haptics";

/** A ring with one piece for each status; the ones you've seen fade. */
const Ring = ({ items, children }) => {
  const n = Math.min(items.length, 20);
  const gap = n > 1 ? 4 : 0;
  const len = 100 / n;
  return (
    <span className="relative block p-[3px]">
      <svg viewBox="0 0 36 36" className="absolute inset-0 w-full h-full -rotate-90" aria-hidden="true">
        {items.slice(-n).map((s, i) => (
          <circle key={s.id} cx="18" cy="18" r="17" fill="none" strokeWidth="1.8" strokeLinecap="round" pathLength="100"
            stroke={s.seen ? "currentColor" : "#FF9124"} className={s.seen ? "text-light-border dark:text-dark-border" : ""}
            strokeDasharray={`${len - gap} ${100 - len + gap}`} strokeDashoffset={-(i * len + gap / 2)} />
        ))}
      </svg>
      <span className="relative block">{children}</span>
    </span>
  );
};

/** Friends as a row of glowing faces: a new status first, then whoever is online. */
const AwakeRow = ({ friends, onPick }) => {
  const { currentUser } = useChat();
  const { on, rings, mine } = useStatus();
  const [open, setOpen] = useState(null); // { key } of the status on screen, or "new"
  if (!friends.length && !on) return null;

  const withStatus = new Set(rings.map((r) => r.userId));
  const rest = friends.filter((f) => !withStatus.has(f.id)).sort((a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline)));
  const online = new Set(friends.filter((f) => f.isOnline).map((f) => f.id));
  const awake = online.size;
  const all = mine ? [{ ...mine, key: mine.key }] : [];
  const face = (key, name, avatar, bright, wrap, label, onClick) => (
    <button key={key} type="button" onClick={() => { haptic.light(); onClick(); }} aria-label={label} className="tap-scale w-[60px] flex-shrink-0 flex flex-col items-center gap-1.5">
      {wrap(<Avatar src={avatar} alt={name} size={50} />)}
      <span className={`w-full truncate text-center text-[11px] font-medium ${bright ? "text-light-main dark:text-dark-main" : "text-light-muted dark:text-dark-muted"}`}>{name.split(" ")[0]}</span>
    </button>
  );

  return (
    <section aria-label="Friends">
      <p className="px-4 text-[11px] font-semibold text-light-muted dark:text-dark-muted">
        {!friends.length ? "Your status" : awake > 0 ? `${awake} awake now` : "Everyone's asleep"}
      </p>
      <div className="flex gap-3 px-4 pt-2 pb-1 overflow-x-auto no-scrollbar">
        {on && (
          <div className="relative flex-shrink-0">
            {face("me", "You", currentUser?.avatar, true, (a) => (mine ? <Ring items={mine.items.map((s) => ({ ...s, seen: false }))}>{a}</Ring> : <span className="p-[3px]">{a}</span>), mine ? "My status" : "Add a status", () => setOpen(mine ? { key: mine.key, own: true } : "new"))}
            <button type="button" aria-label="Add to my status" onClick={() => setOpen("new")} className="dusk-fill absolute right-0 top-[34px] w-[22px] h-[22px] rounded-full flex items-center justify-center ring-2 ring-light-surface dark:ring-dark-sidebar"><Plus className="w-3.5 h-3.5" /></button>
          </div>
        )}
        {rings.map((r) => face(r.key, r.name, r.avatar, r.fresh || online.has(r.userId), (a) => (
          <span className={r.muted ? "opacity-50" : ""}><Ring items={r.items}>{a}</Ring></span>
        ), `${r.name}'s status${r.fresh ? ", new" : ""}`, () => setOpen({ key: r.key })))}
        {rest.map((f) => face(f.id, f.displayName, f.avatar, f.isOnline, (a) => (
          <span className={f.isOnline ? "aura-ring" : "p-[3px] opacity-50"} style={auraVars(f.displayName)}>{a}</span>
        ), `Chat with ${f.displayName}${f.isOnline ? ", online" : ""}`, () => onPick(f)))}
      </div>
      {open === "new" && <StatusComposer onClose={() => setOpen(null)} />}
      {open?.key && <StatusViewer rings={open.own ? all : rings} start={open.key} onClose={() => setOpen(null)} />}
    </section>
  );
};

export default AwakeRow;
