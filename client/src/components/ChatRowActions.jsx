// client/src/components/ChatRowActions.jsx — holding a chat in the list, and swiping it away
import React, { useRef, useState } from "react";
import { Archive, ArchiveRestore, BellOff, Eye, ListPlus, Lock, Unlock, MailOpen, Mail, Pin, PinOff, Star, Trash2 } from "lucide-react";
import { Confirm, Row, Sheet } from "./ui/Sheet";
import { ListsSheet, MuteSheet } from "./chat/ChatSheets";
import { LockSetup } from "./AppLock";
import { useChat } from "../context/ChatContext";
import { getStore, isMuted, toggleFlag, useChatStore } from "../utils/chatStore";
import { haptic } from "../utils/haptics";
import { toast } from "../utils/toast";

export const archiveChat = (id, on) => {
  toggleFlag("archived", id, on);
  toast(on ? "Archived" : "Back in your chats", { label: "Undo", onClick: () => toggleFlag("archived", id, !on) });
};

export const RowSheet = ({ conv, onClose, onOpen }) => {
  const { togglePin, clearChat, markChatRead } = useChat();
  const [sheet, setSheet] = useState(null);
  const { archived, favourite, locked, unread, muted } = useChatStore((s) => s);
  const run = (fn) => () => { fn(); onClose(); };
  const waiting = conv.unreadCount > 0 || unread[conv.id];
  if (sheet === "mute") return <MuteSheet convId={conv.id} onClose={onClose} />;
  if (sheet === "lists") return <ListsSheet convId={conv.id} onClose={onClose} />;
  if (sheet === "lock") return <LockSetup onClose={onClose} onDone={() => { toggleFlag("locked", conv.id, true); toast("Locked. Find it under Locked chats."); }} />;
  if (sheet === "clear") return <Confirm title="Clear this chat?" text={conv.kind === "self" ? "Your notes are gone for good." : "All its messages disappear for you, not for others."} yes="Clear" danger onYes={() => clearChat(conv.id)} onClose={onClose} />;
  return (
    <Sheet title={conv.participant?.displayName} onClose={onClose}>
      <Row icon={Eye} label="Open" onClick={run(onOpen)} />
      <Row icon={waiting ? MailOpen : Mail} label={waiting ? "Mark as read" : "Mark as unread"} onClick={run(() => (waiting ? markChatRead(conv.id) : toggleFlag("unread", conv.id, true)))} />
      <Row icon={conv.pinned ? PinOff : Pin} label={conv.pinned ? "Unpin" : "Pin to the top"} onClick={run(() => togglePin(conv.id))} />
      {conv.kind !== "self" && <Row icon={BellOff} label={isMuted(conv.id, muted) ? "Muted" : "Mute"} onClick={() => setSheet("mute")} />}
      <Row icon={archived[conv.id] ? ArchiveRestore : Archive} label={archived[conv.id] ? "Take out of the archive" : "Archive"} onClick={run(() => archiveChat(conv.id, !archived[conv.id]))} />
      <Row icon={Star} label={favourite[conv.id] ? "Remove from favourites" : "Add to favourites"} onClick={run(() => toggleFlag("favourite", conv.id))} />
      <Row icon={ListPlus} label="Add to a list" onClick={() => setSheet("lists")} />
      <Row icon={locked[conv.id] ? Unlock : Lock} label={locked[conv.id] ? "Unlock chat" : "Lock chat"} onClick={() => (getStore().lock ? run(() => toggleFlag("locked", conv.id))() : setSheet("lock"))} />
      <Row icon={Trash2} danger label="Clear chat" onClick={() => setSheet("clear")} />
    </Sheet>
  );
};

/** Hold for more, swipe right to archive. Swiping left still changes the tab. */
export const ChatRow = ({ onOpen, onHold, onSwipe, swipeIcon: Icon = Archive, className, children }) => {
  const [dx, setDx] = useState(0);
  const g = useRef({});
  const stop = () => clearTimeout(g.current.timer);
  const start = (e) => {
    const t = e.touches[0];
    g.current = { x: t.clientX, y: t.clientY, dx: 0, held: false };
    g.current.timer = setTimeout(() => { g.current.held = true; haptic.medium(); onHold(); }, 480);
  };
  const move = (e) => {
    const t = e.touches[0];
    const x = t.clientX - g.current.x, y = t.clientY - g.current.y;
    if (Math.abs(x) > 8 || Math.abs(y) > 8) stop();
    if (g.current.held || !onSwipe || g.current.x < 24) return;
    if (!g.current.on && (x < 14 || Math.abs(y) > x)) { if (Math.abs(y) > 12) g.current.x = -1e4; return; }
    g.current.on = true;
    const next = Math.max(0, Math.min(120, x - 14));
    if (next > 76 && g.current.dx <= 76) haptic.light();
    g.current.dx = next;
    setDx(next);
  };
  const end = (e) => {
    stop();
    if (g.current.on || g.current.held) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }
    if (g.current.on && g.current.dx > 76) onSwipe();
    g.current = {};
    setDx(0);
  };
  return (
    <div className="relative">
      {dx > 0 && <span className="absolute inset-y-0.5 left-0 rounded-2xl dusk-fill flex items-center pl-5" style={{ width: dx + 16, opacity: Math.min(1, dx / 76) }}><Icon className="w-5 h-5" /></span>}
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen(e)} onContextMenu={(e) => { e.preventDefault(); if (!g.current.held) { stop(); g.current.held = true; onHold(); } }}
        onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={end}
        className={className} style={{ transform: dx ? `translateX(${dx}px)` : undefined, WebkitTouchCallout: "none" }}>
        {children}
      </div>
    </div>
  );
};
