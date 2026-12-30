// client/src/components/ChatPrefs.jsx — the parts of Settings about chats, locking and blocking
import React, { useState } from "react";
import { Archive, Ban, CornerDownLeft, Image as ImageIcon, Lock, Type, KeyRound } from "lucide-react";
import Avatar from "./Avatar";
import { Row, Sheet, ToggleRow } from "./ui/Sheet";
import { LockSetup, UnlockSheet } from "./AppLock";
import { useChat } from "../context/ChatContext";
import { isBlocked, updateStore, useChatStore } from "../utils/chatStore";
import { toast } from "../utils/toast";

const Card = ({ title, text, children }) => (
  <div className="p-6 md:p-8 rounded-3xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-soft">
    <h3 className="text-lg font-bold text-light-main dark:text-dark-main">{title}</h3>
    <p className="text-xs text-light-muted dark:text-dark-muted mt-0.5 mb-3">{text}</p>
    <div className="-mx-3">{children}</div>
  </div>
);

export const ChatPrefs = () => {
  const { enterSends, keepArchived, hdMedia, textSize } = useChatStore((s) => s);
  return (
    <Card title="Chats" text="How writing and reading works.">
      <div className="px-3 py-3 flex items-center gap-3.5">
        <Type className="w-5 h-5 text-primary dark:text-secondary" />
        <span className="flex-1 text-sm font-semibold text-light-main dark:text-dark-main">Message size</span>
        <div className="flex gap-1">
          {[["s", "Small", 12], ["m", "Normal", 14], ["l", "Large", 17], ["xl", "Largest", 20]].map(([id, label, px]) => (
            <button key={id} type="button" aria-label={label} aria-pressed={textSize === id} onClick={() => updateStore({ textSize: id })} style={{ fontSize: px }}
              className={`w-9 h-9 rounded-xl font-bold ${textSize === id ? "bg-primary text-white" : "bg-light-bg dark:bg-dark-bg text-light-main dark:text-dark-main"}`}>A</button>
          ))}
        </div>
      </div>
      <ToggleRow icon={CornerDownLeft} label="Enter sends the message" hint="Off: Enter starts a new line" on={enterSends} onChange={(v) => updateStore({ enterSends: v })} />
      <ToggleRow icon={ImageIcon} label="Send photos in HD" hint="Sharper, but slower and uses more data" on={hdMedia} onChange={(v) => updateStore({ hdMedia: v })} />
      <ToggleRow icon={Archive} label="Keep chats archived" hint="Off: a new message brings the chat back" on={keepArchived} onChange={(v) => updateStore({ keepArchived: v })} />
    </Card>
  );
};

export const LockPrefs = () => {
  const lock = useChatStore((s) => s.lock);
  const locked = useChatStore((s) => s.locked);
  const blocked = useChatStore((s) => s.blocked);
  const { friends, conversations, blockPerson } = useChat();
  const [sheet, setSheet] = useState(null);
  const ids = Object.keys(blocked).filter((id) => isBlocked(id, blocked));
  const personOf = (id) => friends.find((f) => f.id === id) || conversations.find((c) => c.participantId === id)?.participant || { displayName: "Someone", avatar: "" };
  const forget = () => { updateStore({ lock: null, locked: {} }); toast("PIN removed. Locked chats are back in your list."); };
  return (
    <>
      <Card title="App lock" text="A 6-digit PIN on this device. It keeps people who pick up your phone out of MurMur.">
        <ToggleRow icon={Lock} label="Lock the whole app" on={Boolean(lock?.app)} onChange={(on) => (!lock ? setSheet("new") : on ? updateStore({ lock: { ...lock, app: true } }) : setSheet("off"))} />
        {lock?.app && (
          <div className="px-3 py-2 flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-light-main dark:text-dark-main">Lock after leaving</span>
            <select value={lock.after} onChange={(e) => updateStore({ lock: { ...lock, after: Number(e.target.value) } })} className="py-1.5 px-3 rounded-xl bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border text-xs font-semibold text-light-main dark:text-dark-main">
              <option value={0}>Right away</option><option value={1}>1 minute</option><option value={30}>30 minutes</option>
            </select>
          </div>
        )}
        {lock && <Row icon={KeyRound} label="Remove the PIN" hint={Object.keys(locked).length ? `Also unlocks ${Object.keys(locked).length} locked chats` : undefined} onClick={() => setSheet("remove")} />}
      </Card>
      <Card title="Blocked people" text={ids.length ? "They can't reach you." : "You haven't blocked anyone. You can from a chat's info."}>
        {ids.map((id) => {
          const p = personOf(id);
          return <Row key={id} icon={Ban} label={p.displayName} onClick={() => setSheet({ id, p })} right={<span className="text-xs font-bold text-primary dark:text-secondary">Unblock</span>} />;
        })}
      </Card>
      {sheet === "new" && <LockSetup app onClose={() => setSheet(null)} onDone={() => toast("MurMur is locked with your PIN from now on")} />}
      {sheet === "off" && <UnlockSheet title="Turn off app lock" onOpen={() => updateStore({ lock: { ...lock, app: false } })} onClose={() => setSheet(null)} />}
      {sheet === "remove" && <UnlockSheet title="Remove the PIN" onOpen={forget} onClose={() => setSheet(null)} />}
      {sheet?.id && (
        <Sheet title={`Unblock ${sheet.p.displayName}?`} onClose={() => setSheet(null)}>
          <div className="flex items-center gap-3 pb-3"><Avatar src={sheet.p.avatar} alt={sheet.p.displayName} size={44} /><p className="text-sm text-light-muted dark:text-dark-muted">They can message and call you again.</p></div>
          <Row icon={Ban} label="Unblock" onClick={() => blockPerson(sheet.id, false).then(() => { toast("Unblocked"); setSheet(null); }).catch((err) => toast(err.message))} />
        </Sheet>
      )}
    </>
  );
};
