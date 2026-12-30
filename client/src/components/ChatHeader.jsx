// client/src/components/ChatHeader.jsx
import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft, MoreVertical, Palette, Trash2, BellOff, Timer,
  AlertTriangle, Image, Phone, Video, Search, Pin, PinOff
} from "lucide-react";
import Avatar from "./Avatar";
import ChatInfo from "./chat/ChatInfo";
import { MuteSheet, TimerSheet, timerOf } from "./chat/ChatSheets";
import { jumpTo } from "./MessageList";
import ChatSearch from "./ChatSearch";
import { useChat } from "../context/ChatContext";
import { useCall } from "../context/CallContext";
import { useBackClose } from "../hooks/useBackClose";
import { isMuted, useChatStore } from "../utils/chatStore";
import { useFeature } from "../utils/features";
import { useRooms } from "../context/RoomContext";

const formatLastSeen = (lastSeenAt) => {
  if (!lastSeenAt) return "Recently";
  const diff = Date.now() - new Date(lastSeenAt).getTime();
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins < 1)   return "Just now";
  if (mins < 60)  return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7)   return `${days}d ago`;
  return new Date(lastSeenAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

const lastSeenText = (at) => (at ? `Last seen ${formatLastSeen(at)}` : "Offline");

const ChatHeader = ({ participant, onBack, onToggleThemeCustomizer }) => {
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [sheet, setSheet]                 = useState(null);
  const [showMenu, setShowMenu]           = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [showSearch, setShowSearch]       = useState(false);
  const { clearChat, togglePin, activeConversationId, activeConversation, typingIndicators } = useChat();
  const { startCall, activeCall } = useCall();
  const { startRoom, room } = useRooms();
  const groupCalls = useFeature("groupCalls");
  const muted = isMuted(activeConversationId, useChatStore((s) => s.muted));
  const timers = useChatStore((s) => s.timers);
  const menuRef = useRef(null);
  const group = Boolean(activeConversation?.isGroup);
  const direct = activeConversation?.kind === "direct";
  const canCall = direct || (activeConversation?.kind === "group" && groupCalls);
  const call = (type) => (direct ? startCall(participant.id, participant.displayName, participant.avatar, type) : startRoom(activeConversation, type));

  useBackClose(showClearConfirm, () => setShowClearConfirm(false));
  useBackClose(showSearch, () => setShowSearch(false));

  const typing = typingIndicators[activeConversationId];
  const isTyping = Boolean(typing);
  const typist = group && activeConversation.members.find((m) => m.id === typing)?.displayName.split(" ")[0];

  useEffect(() => {
    if (!showMenu) return;
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setShowMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showMenu]);

  if (!participant) return null;

  return (
    <>
      {/* ── Top bar ─────────────────────────────────────────────────── */}
      <div
        className="px-3 md:px-5 bg-light-surface/85 dark:bg-dark-sidebar/80 backdrop-blur-xl border-b border-light-border/60 dark:border-dark-border/60 flex items-center justify-between select-none flex-shrink-0 z-10"
        style={{
          minHeight: "calc(62px + env(safe-area-inset-top, 0px))",
          paddingTop: "env(safe-area-inset-top, 0px)"
        }}
      >
        {/* Left */}
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              onClick={onBack}
              aria-label="Back to chats"
              className="md:hidden p-2 -ml-1 rounded-xl text-light-muted dark:text-dark-muted hover:bg-light-bg dark:hover:bg-dark-bg active:scale-90 transition-all flex-shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfoPanel(true)}
            className="flex items-center gap-2.5 min-w-0 group text-left"
          >
            <Avatar
              src={participant.avatar}
              alt={participant.displayName}
              size={38}
              isOnline={participant.isOnline}
              showStatus={direct}
            />
            <div className="min-w-0">
              <h3 className="font-display text-[17px] leading-tight font-extrabold text-light-main dark:text-dark-main group-hover:text-primary dark:group-hover:text-secondary transition-colors truncate">
                {participant.displayName}
              </h3>
              <p className="text-[11px] text-light-muted dark:text-dark-muted flex items-center gap-1 leading-tight">
                {isTyping ? (
                  <span className="text-primary dark:text-secondary font-medium animate-pulse">{typist ? `${typist} is typing…` : "typing…"}</span>
                ) : (
                  <>
                    {direct && <span className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${participant.isOnline ? "bg-emerald-400" : "bg-slate-400"}`} />}
                    <span className="truncate">{!direct ? participant.statusText : participant.isOnline ? "Active now" : lastSeenText(participant.lastSeenAt)}</span>
                    {muted && <BellOff className="w-3 h-3 flex-shrink-0" aria-label="Muted" />}
                    {timerOf(activeConversation, timers) > 0 && <Timer className="w-3 h-3 flex-shrink-0" aria-label="Disappearing messages are on" />}
                  </>
                )}
              </p>
            </div>
          </button>
        </div>

        {/* Right */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          {/* Search */}
          <button
            onClick={() => setShowSearch((v) => !v)}
            className={`p-2 rounded-xl transition-colors ${
              showSearch
                ? "bg-primary/15 text-primary"
                : "text-light-muted dark:text-dark-muted hover:text-primary hover:bg-light-bg dark:hover:bg-dark-bg"
            }`}
            title="Search"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Voice call button */}
          {canCall && <button
            onClick={() => call("voice")}
            disabled={!!activeCall || !!room}
            className="p-2 rounded-xl text-light-muted dark:text-dark-muted hover:text-emerald-500 hover:bg-light-bg dark:hover:bg-dark-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title="Voice Call"
          >
            <Phone className="w-5 h-5" />
          </button>}

          {/* Video call button */}
          {canCall && <button
            onClick={() => call("video")}
            disabled={!!activeCall || !!room}
            className="p-2 rounded-xl text-light-muted dark:text-dark-muted hover:text-indigo-400 hover:bg-light-bg dark:hover:bg-dark-bg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title="Video Call"
          >
            <Video className="w-5 h-5" />
          </button>}

          {onToggleThemeCustomizer && (
            <button
              onClick={onToggleThemeCustomizer}
              className="hidden sm:block p-2 rounded-xl text-light-muted dark:text-dark-muted hover:text-primary hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
              title="Chat Theme"
            >
              <Palette className="w-5 h-5" />
            </button>
          )}

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowMenu(!showMenu)}
              className={`p-2 rounded-xl transition-colors ${
                showMenu
                  ? "bg-light-bg dark:bg-dark-bg text-primary"
                  : "text-light-muted dark:text-dark-muted hover:text-primary hover:bg-light-bg dark:hover:bg-dark-bg"
              }`}
            >
              <MoreVertical className="w-5 h-5" />
            </button>

            {showMenu && (
              <div className="absolute right-0 top-full mt-1 w-44 bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-2xl shadow-soft-lg py-1 z-30">
                <button
                  onClick={() => { setShowInfoPanel(true); setShowMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors text-left"
                >
                  <Image className="w-4 h-4 text-primary" />
                  {group ? "Group Info" : "Conversation Info"}
                </button>
                {[{ id: "mute", icon: BellOff, label: muted ? "Muted" : "Mute", on: activeConversation?.kind !== "self" },
                  { id: "timer", icon: Timer, label: "Disappearing", on: activeConversation?.kind !== "channel" && (!group || activeConversation.isAdmin || activeConversation.settings.edit !== "admins") }].filter((x) => x.on).map(({ id, icon: Icon, label }) => (
                  <button key={id} onClick={() => { setSheet(id); setShowMenu(false); }} className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors text-left">
                    <Icon className="w-4 h-4 text-primary" />
                    {label}
                  </button>
                ))}
                {onToggleThemeCustomizer && (
                  <button
                    onClick={() => { onToggleThemeCustomizer(); setShowMenu(false); }}
                    className="sm:hidden w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors text-left"
                  >
                    <Palette className="w-4 h-4 text-primary" />
                    Chat Theme
                  </button>
                )}
                <button
                  onClick={() => { togglePin(activeConversationId); setShowMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors text-left"
                >
                  {activeConversation?.pinned
                    ? <><PinOff className="w-4 h-4 text-amber-500" /> Unpin Chat</>
                    : <><Pin className="w-4 h-4 text-amber-500" /> Pin Chat</>
                  }
                </button>
                <div className="my-1 h-px bg-light-border/60 dark:bg-dark-border/60 mx-2" />
                <button
                  onClick={() => { setShowClearConfirm(true); setShowMenu(false); }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors text-left"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear Chat
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Chat Search bar ─────────────────────────────────────────── */}
      {showSearch && (
        <ChatSearch
          conversationId={activeConversationId}
          onNavigate={jumpTo}
          onClose={() => setShowSearch(false)}
        />
      )}

      {showInfoPanel && (
        <ChatInfo conv={activeConversation} participant={participant} lastSeen={participant.isOnline ? "Online" : lastSeenText(participant.lastSeenAt)}
          onClose={() => setShowInfoPanel(false)} onClear={() => { setShowInfoPanel(false); setShowClearConfirm(true); }} />
      )}
      {sheet === "mute" && <MuteSheet convId={activeConversationId} onClose={() => setSheet(null)} />}
      {sheet === "timer" && <TimerSheet conv={activeConversation} onClose={() => setSheet(null)} />}

      {/* ── Clear Chat confirm ───────────────────────────────────────── */}
      {showClearConfirm && createPortal(
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[85] flex items-center justify-center p-4" onClick={() => setShowClearConfirm(false)}>
          <div className="bg-light-surface dark:bg-dark-surface rounded-3xl max-w-sm w-full p-5 shadow-soft-lg space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-900/30 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-500" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-light-main dark:text-dark-main">Clear Chat?</h3>
                <p className="text-xs text-light-muted dark:text-dark-muted mt-1 leading-relaxed">
                  All messages {group ? "in" : "with"} <strong>{participant.displayName}</strong> disappear for you{activeConversation?.kind === "self" ? "" : ", not for others"}. This can't be undone.
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-light-border dark:border-dark-border text-xs font-semibold text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { clearChat(activeConversationId); setShowClearConfirm(false); onBack?.(); }}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold transition-colors"
              >
                Clear Chat
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </>
  );
};

export default ChatHeader;
