// client/src/components/MessageItem.jsx
import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Check, CheckCheck, Play, Pause,
  FileText, Download, Trash2, Maximize2,
  AlertCircle, Loader2, CornerUpLeft, Pencil, Ban,
  Phone, Video, PhoneMissed, PhoneIncoming, PhoneOutgoing, MoreHorizontal, SmilePlus, Star, Forward, Clock, RotateCw, ChevronDown
} from "lucide-react";
import Avatar from "./Avatar";
import MediaLightbox from "./MediaLightbox";
import LocationMessageBubble from "./LocationMessageBubble";
import Owl from "./Owl";
import MessageMenu, { canEdit, DeleteSheet } from "./chat/MessageMenu";
import FormattedText from "./chat/FormattedText";
import { ContactCard, EventCard, PollCard, StatusQuote, VideoNote, ViewOnceCard } from "./chat/cards";
import EmojiPicker, { Theme as EmojiTheme } from "emoji-picker-react";
import { Sheet } from "./ui/Sheet";
import { useChat, bubbleStyle, quoteOf, statusIn } from "../context/ChatContext";
import { isHoot, isJumboEmoji } from "../utils/moments";
import { isSticker, isVideoNote, previewOf, richOfMessage } from "../utils/rich";
import { useChatStore } from "../utils/chatStore";
import { useFeature } from "../utils/features";
import { auraFor } from "../utils/aura";
import { useBackClose } from "../hooks/useBackClose";
import { haptic } from "../utils/haptics";

const REACTIONS = ["❤️","😂","😍","😮","😢","👍","🙏","🔥","🎉","👎"];
const QUICK_REACTIONS = ["👍","❤️","😂","😮","😢","🙏"];

const FILE_ICONS = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOC",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLS",
  "text/plain": "TXT"
};

const formatBytes = (bytes) => {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const fmtTime = (s) => {
  if (!s || !isFinite(s) || isNaN(s)) return "0:00";
  const secs = Math.floor(s);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
};

const SPEEDS = [1, 1.5, 2];

// Bar heights are decorative, but steady for each message
const barsFor = (id = "") => {
  let seed = 7;
  for (const ch of id) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: 30 }, (_, i) => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return 24 + ((seed >>> 16) % 52) * (0.6 + 0.4 * Math.sin((i / 29) * Math.PI)) + 12;
  });
};

const VoicePlayer = ({ message, isMe }) => {
  const audioRef = useRef(null);
  const [isPlaying,   setIsPlaying]   = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration,    setDuration]    = useState(
    typeof message.voiceDuration === "number" ? message.voiceDuration : 0
  );
  const [speedIdx, setSpeedIdx] = useState(0);  // index into SPEEDS
  const speed = SPEEDS[speedIdx];
  const bars = useMemo(() => barsFor(message.id), [message.id]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime  = () => setCurrentTime(audio.currentTime);
    const onLoad  = () => { if (isFinite(audio.duration)) setDuration(audio.duration); };
    const onEnded = () => { setIsPlaying(false); setCurrentTime(0); };
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onLoad);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onLoad);
      audio.removeEventListener("ended", onEnded);
    };
  }, []);

  // Apply speed change without restarting — preserves current position
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.playbackRate = speed;
  }, [speed]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) { audio.pause(); setIsPlaying(false); }
    else           { audio.play().then(() => setIsPlaying(true)).catch(() => {}); }
  };

  const seek = (e) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect    = e.currentTarget.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const pct     = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.currentTime = pct * duration;
    setCurrentTime(audio.currentTime);
  };

  const cycleSpeed = (e) => {
    e.stopPropagation();
    setSpeedIdx((i) => (i + 1) % SPEEDS.length);
  };

  const pct = duration ? (currentTime / duration) * 100 : 0;

  return (
    <div className="flex items-center gap-3 py-1 min-w-[200px]">
      <audio ref={audioRef} src={message.mediaUrl} preload="metadata" />
      <button
        type="button"
        onClick={toggle}
        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all flex-shrink-0 ${
          isMe
            ? "bg-white/20 hover:bg-white/30 text-white"
            : "bg-primary/10 dark:bg-primary/20 text-primary dark:text-secondary hover:bg-primary/20"
        }`}
      >
        {isPlaying
          ? <Pause className="w-4 h-4 fill-current" />
          : <Play  className="w-4 h-4 fill-current ml-0.5" />}
      </button>

      {/* Waveform doubles as the seek bar */}
      <div className="flex-1 flex items-center gap-[2px] h-8 cursor-pointer" onClick={seek} onTouchStart={seek}>
        {bars.map((h, i) => (
          <span
            key={i}
            className={`flex-1 min-w-[2px] rounded-full transition-opacity ${isMe ? "bg-white" : "bg-primary dark:bg-secondary"}`}
            style={{ height: `${h}%`, opacity: (i / bars.length) * 100 < pct ? 1 : 0.35 }}
          />
        ))}
      </div>

      {/* Time */}
      <span className={`text-xs font-medium flex-shrink-0 ${isMe ? "text-white/80" : "text-light-muted dark:text-dark-muted"}`}>
        {fmtTime(isPlaying || currentTime > 0 ? currentTime : duration)}
      </span>

      {/* Speed toggle */}
      <button
        type="button"
        onClick={cycleSpeed}
        title="Playback speed"
        className={`text-[11px] font-bold px-1.5 py-0.5 rounded-lg flex-shrink-0 transition-all ${
          isMe
            ? speed !== 1 ? "bg-white/30 text-white" : "bg-white/15 text-white/70 hover:bg-white/25 hover:text-white"
            : speed !== 1 ? "bg-primary/20 text-primary dark:text-secondary" : "bg-transparent text-light-muted dark:text-dark-muted hover:bg-primary/10 hover:text-primary"
        }`}
      >
        {speed === 1 ? "1×" : `${speed}×`}
      </button>
    </div>
  );
};

// ── Call message bubble ───────────────────────────────────────────────────────
const fmtDuration = (s) => {
  if (!s || s < 1) return null;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), sec = s % 60;
  return sec > 0 ? `${m}m ${sec}s` : `${m}m`;
};

const CallMessage = ({ message, isMe, onCallback }) => {
  const cd = message.callData || {};
  const isVideo   = cd.callType === "video";
  const isMissed  = cd.status === "missed" || cd.status === "declined";
  const isIncoming = !isMe; // from receiver's perspective

  let Icon, label, color;
  if (isMissed) {
    Icon  = PhoneMissed;
    color = "text-rose-400";
    label = cd.status === "declined" ? "Declined" : (isIncoming ? "Missed call" : "No answer");
  } else if (cd.status === "completed") {
    Icon  = isIncoming ? PhoneIncoming : PhoneOutgoing;
    color = "text-emerald-400";
    label = isIncoming ? "Incoming call" : "Outgoing call";
  } else {
    Icon  = Phone;
    color = "opacity-60";
    label = "Call";
  }

  if (isMe) color = "text-white"; // sits on the coloured bubble

  const dur = fmtDuration(cd.duration);

  return (
    <div
      className={`flex items-center gap-3 py-1 pr-1 min-w-[180px] ${
        isMe ? "flex-row-reverse" : ""
      }`}
    >
      <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
        isMissed
          ? (isMe ? "bg-white/20" : "bg-rose-500/20")
          : (isMe ? "bg-white/20" : "bg-emerald-500/20")
      }`}>
        {isVideo
          ? <Video className={`w-4 h-4 ${color}`} />
          : <Icon className={`w-4 h-4 ${color}`} />}
      </div>
      <div className="flex-1">
        <p className={`text-xs font-semibold ${isMe ? "text-white" : isMissed ? "text-rose-500 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
          {label}
          {!isVideo && " · Voice"}
          {isVideo && " · Video"}
        </p>
        {dur && (
          <p className="text-[10px] opacity-60 mt-0.5">{dur}</p>
        )}
      </div>
    </div>
  );
};

const TEXT_SIZES = { s: "13px", m: "15px", l: "17px", xl: "20px" };

/** A line in the middle of the chat: "Asha added Ravi", "Ravi pinned a message"… */
const Notice = ({ id, children, onClick }) => (
  <div className="flex justify-center my-2 px-6" data-message-id={id}>
    <button type="button" disabled={!onClick} onClick={onClick} className="px-3 py-1.5 rounded-2xl bg-light-surface/80 dark:bg-dark-surface/80 text-[12px] leading-snug font-medium text-light-muted dark:text-dark-muted text-center break-words max-w-full">
      {children}
    </button>
  </div>
);

const MessageItem = (props) => {
  const { message, isMe } = props;
  const { selectedIds, toggleSelected, currentUser } = useChat();
  const rich = message.deletedForEveryone ? null : richOfMessage(message);
  const who = isMe ? "You" : message.senderName || props.participant?.displayName || "Someone";
  if (message.type === "system") {
    // "Asha added Ravi" reads "You added Ravi" for Asha
    const mine = currentUser?.displayName;
    return <Notice id={message.id}>{isMe && mine && message.text.startsWith(`${mine} `) ? `You ${message.text.slice(mine.length + 1)}` : message.text}</Notice>;
  }
  if (rich?.kind === "pin" || rich?.kind === "unpin") {
    return <Notice id={message.id} onClick={() => props.onJump(message.replyTo.messageId)}>📌 {who} {rich.kind === "pin" ? "pinned" : "unpinned"} “{previewOf(message.replyTo.messageType, message.replyTo.content).slice(0, 60)}”</Notice>;
  }
  if (rich?.kind === "timer") {
    return <Notice id={message.id} onClick={props.onTimer}>⏳ {who} {rich.secs ? `turned on disappearing messages. New ones go after ${{ 86400: "24 hours", 604800: "7 days", 7776000: "90 days" }[rich.secs]}.` : "turned off disappearing messages."}</Notice>;
  }
  if (!selectedIds.length) return <Bubble {...props} rich={rich} />;
  const on = selectedIds.includes(message.id);
  return (
    <div
      role="checkbox" aria-checked={on} tabIndex={0}
      onClick={() => { haptic.light(); toggleSelected(message.id); }}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggleSelected(message.id); } }}
      className={`relative -mx-4 px-4 md:-mx-8 md:px-8 pl-11 cursor-pointer transition-colors ${on ? "bg-primary/15" : ""}`}
    >
      <span className={`absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center ${on ? "dusk-fill" : "border-2 border-light-muted/50 dark:border-dark-muted/50"}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
      <div className="pointer-events-none"><Bubble {...props} rich={rich} /></div>
    </div>
  );
};

const Bubble = ({ message, rich, onJump, isMe, participant, customBubbleColor, isFirstInGroup = true, isLastInGroup = true }) => {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showAllReactions, setShowAllReactions] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(message.text || "");
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [heartBurst, setHeartBurst] = useState(false);
  const [openPickerBelow, setOpenPickerBelow] = useState(false);
  const longPressTimer  = useRef(null);
  const swipeStartRef   = useRef(null);
  const swipeOffsetRef  = useRef(0);
  const swipeSnappedRef = useRef(false);
  const lastTapRef      = useRef(0);
  const pickerRef       = useRef(null);
  const pickerParentRef = useRef(null);
  const editTextareaRef = useRef(null);
  const { editMessage, reactToMessage, activeConversationId, activeConversation, currentUser, setReplyingTo, stopLiveLocationTracking, retryMessage } = useChat();
  const [showMenu, setShowMenu] = useState(false);
  const [showEveryEmoji, setShowEveryEmoji] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const starred = useChatStore((s) => Boolean(s.starred[message.id]));
  const textSize = useChatStore((s) => s.textSize);
  const anyEmoji = useFeature("groups");
  const inGroup = Boolean(activeConversation?.isGroup);
  const author = inGroup && !isMe
    ? { displayName: message.senderName, avatar: message.senderAvatar }
    : participant;
  const status = statusIn(activeConversation, message, currentUser?.id);
  const names = useMemo(() => (inGroup ? ["all", ...activeConversation.members.map((m) => m.displayName)].filter((n) => message.text?.includes(`@${n}`)) : []), [inGroup, activeConversation?.members, message.text]);
  const mayReply = !(inGroup && activeConversation.settings?.send === "admins" && !activeConversation.isAdmin);
  const startReply = () => setReplyingTo(quoteOf({ ...message, senderName: isMe ? currentUser?.displayName : author?.displayName }));

  useBackClose(lightboxOpen, () => setLightboxOpen(false));
  useBackClose(showReactionPicker, () => { setShowReactionPicker(false); setShowAllReactions(false); });

  // Close picker on outside click/tap (mobile long-press state)
  useEffect(() => {
    if (!showReactionPicker) return;
    const handler = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setShowReactionPicker(false);
        setShowAllReactions(false);
      }
    };
    // pointerdown, not mousedown: lifting the finger after a long press can fire a
    // late mousedown, which would close the menu it just opened
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, [showReactionPicker]);

  // Reset expanded state when pill hides
  useEffect(() => {
    if (!isHovered && !showReactionPicker) setShowAllReactions(false);
  }, [isHovered, showReactionPicker]);

  // Double-tap / double-click ❤️ reaction toggle (Insta touch feel)
  const triggerDoubleTapHeart = useCallback(() => {
    if (isEditing || message.deletedForEveryone || message.status === "sending") return;
    haptic.success();
    reactToMessage(activeConversationId, message.id, "❤️");
    setHeartBurst(true);
    setTimeout(() => setHeartBurst(false), 650);
  }, [isEditing, message.deletedForEveryone, message.status, message.id, activeConversationId, reactToMessage]);

  const updatePickerPlacement = useCallback(() => {
    const rect = pickerParentRef.current?.getBoundingClientRect();
    setOpenPickerBelow(Boolean(rect && rect.top < 175));
  }, []);

  // Mobile long-press + live swipe-right-to-reply + double-tap ❤️
  const handleTouchStart = useCallback((e) => {
    setIsHovered(false);
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, moved: false };
    swipeOffsetRef.current = 0;
    swipeSnappedRef.current = false;
    longPressTimer.current = setTimeout(() => {
      swipeStartRef.current = null;
      swipeOffsetRef.current = 0;
      setSwipeOffset(0);
      haptic.medium();
      updatePickerPlacement();
      setShowReactionPicker(true);
      setShowAllReactions(false);
    }, 450);
  }, [updatePickerPlacement]);

  const handleTouchMove = useCallback((e) => {
    if (!swipeStartRef.current) return;
    const dx = e.touches[0].clientX - swipeStartRef.current.x;
    const dy = Math.abs(e.touches[0].clientY - swipeStartRef.current.y);

    if (Math.abs(dx) > 8 || dy > 8) {
      clearTimeout(longPressTimer.current);
      swipeStartRef.current.moved = true;
    }
    if (dy > 20) {
      swipeStartRef.current = null;
      swipeOffsetRef.current = 0;
      setSwipeOffset(0);
      return;
    }
    if (dx > 6 && dx > dy * 1.2) {
      const next = Math.min(68, dx * 0.78);
      swipeOffsetRef.current = next;
      setSwipeOffset(next);
      if (next >= 42 && !swipeSnappedRef.current) {
        swipeSnappedRef.current = true;
        haptic.medium();
      } else if (next < 42 && swipeSnappedRef.current) {
        swipeSnappedRef.current = false;
      }
    }
  }, []);

  const handleTouchEnd = useCallback((e) => {
    clearTimeout(longPressTimer.current);
    // A swipe to the left opens the menu
    const began = swipeStartRef.current;
    const dx = began ? e.changedTouches[0].clientX - began.x : 0;
    if (dx < -60 && Math.abs(e.changedTouches[0].clientY - began.y) < 30) {
      swipeStartRef.current = null;
      haptic.medium();
      setShowMenu(true);
      return;
    }
    const start = swipeStartRef.current;
    const finalSwipe = swipeOffsetRef.current;
    swipeStartRef.current = null;
    swipeOffsetRef.current = 0;
    setSwipeOffset(0);

    if (finalSwipe >= 42) {
      if (mayReply) startReply();
      return;
    }

    if (start && !start.moved) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        triggerDoubleTapHeart();
      } else {
        lastTapRef.current = now;
      }
    }
  }, [setReplyingTo, message, isMe, currentUser, participant, triggerDoubleTapHeart, mayReply]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleReact = useCallback((emoji) => {
    haptic.light();
    reactToMessage(activeConversationId, message.id, emoji);
    setShowReactionPicker(false);
    setShowAllReactions(false);
  }, [reactToMessage, activeConversationId, message.id]);

  const scrollToMessage = onJump;

  // Edit handlers
  const handleStartEdit = useCallback(() => {
    setEditText(message.text || "");
    setIsEditing(true);
  }, [message.text]);

  const handleSaveEdit = useCallback(() => {
    const trimmed = editText.trim();
    if (!trimmed || trimmed === message.text) { setIsEditing(false); return; }
    editMessage(activeConversationId, message.id, trimmed);
    setIsEditing(false);
  }, [editText, message.text, message.id, editMessage, activeConversationId]);

  const handleCancelEdit = useCallback(() => {
    setEditText(message.text || "");
    setIsEditing(false);
  }, [message.text]);

  const handleEditKeyDown = (e) => {
    if (e.key === "Escape") { handleCancelEdit(); return; }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSaveEdit(); }
  };

  // Auto-resize + focus edit textarea
  useEffect(() => {
    if (!isEditing || !editTextareaRef.current) return;
    const el = editTextareaRef.current;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [isEditing]);

  useEffect(() => {
    if (!isEditing || !editTextareaRef.current) return;
    const el = editTextareaRef.current;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [editText, isEditing]);

  // Group reactions: { "❤️": ["uid1","uid2"], ... }
  const grouped = (message.reactions || []).reduce((acc, r) => {
    acc[r.emoji] = acc[r.emoji] || [];
    acc[r.emoji].push(r.userId);
    return acc;
  }, {});
  const myReaction = (message.reactions || []).find(r => r.userId === currentUser?.id)?.emoji;

  const isSending = message.status === "sending";
  const isFailed = message.status === "failed";
  const isText = (!message.type || message.type === "text") && !message.viewOnce && !rich;
  const sticker = message.type === "image" && isSticker(message.originalFileName);
  const videoNote = message.type === "video" && isVideoNote(message.originalFileName);
  const hoot = isText && isHoot(message.text);
  // Hoots and one-to-three-emoji messages stand on their own, without a bubble
  const bare = sticker || videoNote || (isText && !isEditing && !message.replyTo && !message.statusReply && !message.forwarded && (hoot || isJumboEmoji(message.text)));
  const corners = isMe
    ? `${isFirstInGroup ? "" : "rounded-tr-md"} ${isLastInGroup ? "rounded-br-sm" : "rounded-br-md"}`
    : `${isFirstInGroup ? "" : "rounded-tl-md"} ${isLastInGroup ? "rounded-bl-sm" : "rounded-bl-md"}`;

  // ── Call message (distinct timeline entry) ────────────────────────────────
  if (message.type === "call") {
    return (
      <div
        className="flex justify-center my-3"
        data-message-id={message.id}
      >
        <div className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl max-w-[280px] shadow-soft-sm ${
          isMe
            ? "text-white rounded-br-sm"
            : "bg-light-surface dark:bg-dark-received text-light-main dark:text-dark-main rounded-bl-sm"
        }`}
          style={isMe ? bubbleStyle(customBubbleColor) : undefined}
        >
          <CallMessage message={message} isMe={isMe} />
          <span className={`text-[10px] flex-shrink-0 self-end mb-0.5 ${
            isMe ? "text-white/60" : "text-light-muted dark:text-dark-muted"
          }`}>
            {message.timestamp}
          </span>
        </div>
      </div>
    );
  }

  // ── Deleted-for-everyone placeholder (WhatsApp-style) ─────────────────────
  if (message.deletedForEveryone) {
    return (
      <div className={`flex items-end gap-2 my-2.5 ${isMe ? "justify-end" : "justify-start"}`} data-message-id={message.id}>
        {!isMe && (
          <Avatar src={author?.avatar} alt={author?.displayName} size={32} className="mb-1" />
        )}
        <div className={`max-w-[85%] sm:max-w-[70%] md:max-w-[60%] flex flex-col ${isMe ? "items-end" : "items-start"}`}>
          <div className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs italic select-none ${
            isMe
              ? "text-light-muted dark:text-dark-muted border border-light-border dark:border-dark-border rounded-br-sm"
              : "bg-light-surface dark:bg-dark-received text-light-main/55 dark:text-dark-main/55 rounded-bl-sm"
          }`} >
            <Ban className="w-3.5 h-3.5 flex-shrink-0 opacity-70" />
            <span>{message.byAdmin ? "An admin deleted this message" : isMe ? "You deleted this message" : "This message was deleted"}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex items-end gap-2 ${isLastInGroup ? "mb-2.5" : "mb-0.5"} ${isFirstInGroup ? "mt-2" : "mt-0"} relative group animate-bubble-pop ${isMe ? "justify-end" : "justify-start"}`} data-message-id={message.id}>
      {/* Live swipe-to-reply feedback indicator */}
      {swipeOffset > 8 && (
        <div
          className="absolute left-1 top-1/2 w-8 h-8 rounded-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border text-primary dark:text-secondary flex items-center justify-center pointer-events-none shadow-soft-sm"
          style={{
            opacity: Math.min(1, swipeOffset / 42),
            transform: `translateY(-50%) scale(${Math.min(1, 0.65 + swipeOffset / 90)})`
          }}
        >
          <CornerUpLeft className="w-4 h-4" />
        </div>
      )}

      {/* Participant Avatar for incoming messages (shown on last message in group like Insta DM) */}
      {!isMe && (
        isLastInGroup ? (
          <Avatar
            src={author?.avatar}
            alt={author?.displayName}
            size={32}
            className="mb-1"
          />
        ) : (
          <div className="w-8 flex-shrink-0" />
        )
      )}

      <div
        className={`max-w-[85%] sm:max-w-[70%] md:max-w-[60%] flex flex-col ${isMe ? "items-end" : "items-start"}`}
        style={{
          transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
          transition: swipeOffset ? "none" : "transform 180ms ease-out"
        }}
      >
        {/* The Message Bubble */}
        <div
          ref={pickerParentRef}
          className="relative"
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse" && window.matchMedia?.("(hover: hover)")?.matches) {
              updatePickerPlacement();
              setIsHovered(true);
            }
          }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") setIsHovered(false); }}
          onDoubleClick={triggerDoubleTapHeart}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onTouchMove={handleTouchMove}
        >
          {/* Floating ❤️ heart burst on double tap */}
          {heartBurst && (
            <div className="absolute inset-0 z-40 flex items-center justify-center pointer-events-none animate-heart-pop">
              <span className="text-3xl drop-shadow-lg">❤️</span>
            </div>
          )}

          {/* Emoji reaction picker — floats above/below bubble on mouse hover / mobile long-press */}
          <div
            ref={pickerRef}
            className={`absolute z-30 ${openPickerBelow ? "top-full mt-2" : "bottom-full mb-2"} ${isMe ? "right-0" : "left-0"} transition-opacity duration-150 ${
              !isEditing && (isHovered || showReactionPicker)
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
          >
            <div className={`flex flex-col gap-1.5 items-stretch ${showReactionPicker ? "animate-insta-pop" : ""}`}>
              <div className="flex flex-wrap w-max max-w-[86vw] items-center gap-0.5 px-2 py-1.5 rounded-[26px] bg-[#262629] dark:bg-[#1C1C20] shadow-2xl border border-white/10 backdrop-blur-md">
                {(showAllReactions ? REACTIONS : QUICK_REACTIONS).map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleReact(emoji); }}
                    className={`text-xl w-9 h-9 flex items-center justify-center rounded-full transition-all duration-150 hover:scale-125 hover:bg-white/15 ${
                      myReaction === emoji ? "bg-white/20 scale-110" : ""
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setShowAllReactions((v) => !v); }}
                  className="w-8 h-8 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white text-sm font-bold transition-all"
                  title={showAllReactions ? "Show less" : "More reactions"}
                >
                  {showAllReactions ? "✕" : "+"}
                </button>
                {showAllReactions && anyEmoji && (
                  <button type="button" aria-label="Any emoji" onClick={(e) => { e.stopPropagation(); setShowReactionPicker(false); setShowEveryEmoji(true); }} className="w-8 h-8 flex items-center justify-center rounded-full bg-white/10 text-white">
                    <SmilePlus className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Mobile long-press quick actions (Reply / Edit / Unsend) */}
              {showReactionPicker && (
                <div className={`flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-[#262629] dark:bg-[#1C1C20] border border-white/10 shadow-2xl text-xs font-semibold text-white animate-insta-pop ${isMe ? "self-end" : "self-start"}`}>
                  {mayReply && <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      startReply();
                      setShowReactionPicker(false);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/10"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5" /> Reply
                  </button>}
                  {canEdit(message, isMe) && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setShowReactionPicker(false); handleStartEdit(); }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/10"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
                  {!isSending && (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setShowReactionPicker(false); setShowDeleteConfirm(true); }}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  )}
                  <button type="button" onClick={(e) => { e.stopPropagation(); setShowReactionPicker(false); setShowMenu(true); }} className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/10">
                    <MoreHorizontal className="w-3.5 h-3.5" /> More
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Side action bar: reply + edit + delete — appears beside bubble on desktop hover */}
          {!isEditing && (
            <div
              className={`hidden md:flex absolute top-1 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-20 ${
                isMe ? "right-full mr-1.5" : "left-full ml-1.5"
              }`}
            >
              <button
                type="button"
                disabled={!mayReply}
                onClick={() => startReply()}
                className="p-1.5 rounded-lg bg-light-surface/90 dark:bg-dark-surface/90 text-light-muted dark:text-dark-muted hover:text-primary hover:bg-primary/10 dark:hover:bg-primary/20 shadow-soft-sm transition-colors"
                title="Reply"
              >
                <CornerUpLeft className="w-3.5 h-3.5" />
              </button>
              {canEdit(message, isMe) && (
                <button
                  type="button"
                  onClick={handleStartEdit}
                  className="p-1.5 rounded-lg bg-light-surface/90 dark:bg-dark-surface/90 text-light-muted dark:text-dark-muted hover:text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-900/30 shadow-soft-sm transition-colors"
                  title="Edit message"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              {!isSending && (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="p-1.5 rounded-lg bg-light-surface/90 dark:bg-dark-surface/90 text-light-muted dark:text-dark-muted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 shadow-soft-sm transition-colors"
                  title="Delete message"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button type="button" onClick={() => setShowMenu(true)} title="More" aria-label="More" className="p-1.5 rounded-lg bg-light-surface/90 dark:bg-dark-surface/90 text-light-muted dark:text-dark-muted hover:text-primary shadow-soft-sm transition-colors">
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div
            className={`relative transition-all select-none ${
              bare ? "px-1" : `px-3.5 py-2 rounded-[20px] shadow-soft-sm ${corners}`
            } ${
              isSending ? "opacity-95" : ""
            } ${
              bare
                ? "text-light-main dark:text-dark-main"
                : isMe
                ? "text-white"
                : "bg-light-surface dark:bg-dark-received text-light-main dark:text-dark-main"
            }`}
            style={{ fontSize: TEXT_SIZES[textSize] || TEXT_SIZES.m, ...(!bare && isMe ? bubbleStyle(customBubbleColor) : undefined) }}
          >
            {inGroup && !isMe && isFirstInGroup && activeConversation.kind !== "channel" && (
              <p className="text-[12px] font-bold leading-tight mb-0.5 truncate" style={{ color: `color-mix(in srgb, ${auraFor(message.senderName).a} 62%, currentColor)` }}>{message.senderName}</p>
            )}
            {message.forwarded && <p className={`text-[11px] italic flex items-center gap-1 mb-0.5 ${isMe && !bare ? "text-white/75" : "text-light-muted dark:text-dark-muted"}`}><Forward className="w-3 h-3" /> Forwarded</p>}
            {message.statusReply && <StatusQuote status={message.statusReply} isMe={isMe} mine={!isMe} />}
            {message.viewOnce && <ViewOnceCard message={message} isMe={isMe} />}
            {rich?.kind === "poll" && <PollCard poll={rich} message={message} isMe={isMe} />}
            {rich?.kind === "event" && <EventCard event={rich} message={message} isMe={isMe} />}
            {rich?.kind === "contact" && <ContactCard contact={rich} isMe={isMe} />}
            {sticker && <img src={message.mediaUrl} alt="Sticker" className="w-36 h-36 object-contain" draggable={false} />}
            {videoNote && <VideoNote src={message.mediaUrl} />}
            {/* ── Quoted reply preview ─────────────────────────────────── */}
            {message.replyTo && (
              <div
                onClick={(e) => { e.stopPropagation(); scrollToMessage(message.replyTo.messageId); }}
                className={`mb-2 cursor-pointer rounded-xl px-3 py-2 border-l-[3px] transition-colors min-w-[180px] ${
                  isMe
                    ? "bg-white/25 border-white/90 hover:bg-white/35"
                    : "bg-primary/10 dark:bg-primary/20 border-primary hover:bg-primary/15 dark:hover:bg-primary/28"
                }`}
              >
                <p className={`text-[11px] font-bold leading-tight truncate ${
                  isMe ? "text-white" : "text-primary dark:text-secondary"
                }`}>
                  {message.replyTo.senderId === currentUser?.id ? "You" : message.replyTo.senderName}
                </p>
                <p className={`text-xs truncate mt-0.5 leading-tight ${
                  isMe ? "text-white/75" : "text-light-muted dark:text-dark-muted"
                }`}>
                  {message.replyTo.messageType === "image"    ? "📷 Photo"
                   : message.replyTo.messageType === "video"    ? "🎬 Video"
                   : message.replyTo.messageType === "voice"    ? "🎤 Voice"
                   : message.replyTo.messageType === "file"     ? "📎 Document"
                   : message.replyTo.messageType === "location" ? "📍 Location"
                   : (message.replyTo.content?.length > 70
                       ? message.replyTo.content.slice(0, 70) + "…"
                       : message.replyTo.content) || ""}
                </p>
              </div>
            )}

            {/* ── Image Message ───────────────────────────────────────── */}
            {message.type === "image" && !sticker && (
              <div className="space-y-2 mb-1">
                <div
                  className="relative overflow-hidden rounded-xl cursor-pointer group/img"
                  onClick={() => !imgError && setLightboxOpen(true)}
                >
                  {!imgLoaded && !imgError && (
                    <div className="w-56 h-40 flex items-center justify-center bg-black/10 rounded-xl">
                      <Loader2 className="w-6 h-6 animate-spin text-white/60" />
                    </div>
                  )}
                  {imgError ? (
                    <div className="w-56 h-32 flex flex-col items-center justify-center gap-2 bg-black/10 rounded-xl">
                      <AlertCircle className="w-6 h-6 text-white/60" />
                      <span className="text-xs text-white/60">Image unavailable</span>
                    </div>
                  ) : (
                    <img
                      src={message.mediaUrl}
                      alt={message.originalFileName || "Shared image"}
                      onLoad={() => setImgLoaded(true)}
                      onError={() => setImgError(true)}
                      className={`max-w-xs max-h-72 w-full object-cover rounded-xl transition-all duration-200 group-hover/img:brightness-90 ${
                        imgLoaded ? "opacity-100" : "opacity-0 absolute inset-0"
                      }`}
                    />
                  )}
                  {imgLoaded && !imgError && (
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/img:opacity-100 transition-opacity">
                      <div className="p-2 rounded-full bg-black/40 text-white">
                        <Maximize2 className="w-5 h-5" />
                      </div>
                    </div>
                  )}
                </div>
                {message.text && (
                  <p className="pt-1 leading-snug whitespace-pre-wrap break-words"><FormattedText text={message.text} names={names} isMe={isMe} /></p>
                )}
              </div>
            )}

            {/* ── Video Message ───────────────────────────────────────── */}
            {message.type === "video" && !videoNote && (
              <div className="space-y-2 mb-1">
                <div className="overflow-hidden rounded-xl max-w-xs">
                  <video
                    src={message.mediaUrl}
                    controls
                    preload="metadata"
                    className="w-full max-h-56 rounded-xl bg-black/20"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Your browser does not support this video format.
                  </video>
                </div>
                {message.text && (
                  <p className="pt-1 leading-snug whitespace-pre-wrap break-words"><FormattedText text={message.text} names={names} isMe={isMe} /></p>
                )}
              </div>
            )}

            {/* ── Voice Note Message ──────────────────────────────────── */}
            {message.type === "voice" && (
              <VoicePlayer message={message} isMe={isMe} />
            )}

            {/* ── File / Document Message ─────────────────────────────── */}
            {message.type === "file" || message.type === "document" ? (
              <div className="space-y-2 py-1">
                <div
                  className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                    isMe
                      ? "bg-white/10 border-white/20"
                      : "bg-light-surface/60 dark:bg-dark-surface/60 border-light-border/60 dark:border-dark-border/60"
                  }`}
                >
                  <div className={`p-2 rounded-lg flex-shrink-0 ${isMe ? "bg-white/20" : "bg-primary/10 text-primary dark:text-secondary"}`}>
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="flex-1 min-w-0 pr-2">
                    <p className="font-semibold text-xs truncate">
                      {message.originalFileName || message.fileName || "Document"}
                    </p>
                    <p className={`text-[10px] mt-0.5 ${isMe ? "text-white/70" : "text-light-muted dark:text-dark-muted"}`}>
                      {FILE_ICONS[message.mimeType] || "FILE"}
                      {message.fileSize ? ` · ${formatBytes(message.fileSize)}` : ""}
                    </p>
                  </div>
                  {message.mediaUrl && (
                    <a
                      href={message.mediaUrl}
                      download={message.originalFileName || message.fileName || "document"}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className={`p-1.5 rounded-lg flex-shrink-0 ${
                        isMe ? "hover:bg-white/20" : "hover:bg-black/5 dark:hover:bg-white/5"
                      }`}
                      title="Download file"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  )}
                </div>
                {message.text && <p className="pt-0.5 leading-snug whitespace-pre-wrap break-words"><FormattedText text={message.text} names={names} isMe={isMe} /></p>}
              </div>
            ) : null}

            {/* ── Location Message ────────────────────────────────────── */}
            {message.type === "location" && (
              <LocationMessageBubble
                message={message}
                isMe={isMe}
                conversationId={message.conversationId || activeConversationId}
                onStop={stopLiveLocationTracking}
              />
            )}

            {/* ── Plain Text Message ──────────────────────────────────── */}
            {isText && (
              isEditing ? (
                <div>
                  <textarea
                    ref={editTextareaRef}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    className={`w-full bg-transparent resize-none focus:outline-none text-[15px] leading-relaxed ${
                      isMe ? "text-white placeholder:text-white/40" : "text-light-main dark:text-dark-main"
                    }`}
                    style={{ minHeight: "24px", minWidth: "180px" }}
                  />
                  <div className="flex items-center justify-end gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      className={`text-xs px-2 py-0.5 rounded-lg transition-colors ${
                        isMe ? "text-white/60 hover:text-white hover:bg-white/10" : "text-light-muted hover:text-light-main hover:bg-black/5 dark:hover:bg-white/5"
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      disabled={!editText.trim() || editText.trim() === message.text}
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded-lg transition-colors disabled:opacity-40 ${
                        isMe ? "bg-white/20 hover:bg-white/30 text-white" : "bg-primary/15 hover:bg-primary/25 text-primary dark:text-secondary"
                      }`}
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                hoot ? (
                  <div className="flex flex-col items-center px-4 pt-3 pb-1">
                    <span className="relative w-24 h-24 flex items-center justify-center">
                      <span className="hoot-wave" />
                      <span className="hoot-wave" />
                      <Owl size={84} still className="hoot-owl relative" />
                    </span>
                    <p className="text-[13px] font-semibold mt-2">
                      {isMe ? "You hooted" : `${author?.displayName?.split(" ")[0] || "They"} hooted${inGroup ? "" : " at you"}`}
                    </p>
                  </div>
                ) : bare ? (
                  <p className="text-[52px] leading-[1.15] whitespace-pre-wrap">{message.text}</p>
                ) : (
                  <p className="leading-snug whitespace-pre-wrap break-words">
                    <FormattedText text={expanded || message.text.length < 900 ? message.text : `${message.text.slice(0, 780)}…`} names={names} isMe={isMe} />
                    {!expanded && message.text.length >= 900 && <button type="button" onClick={(e) => { e.stopPropagation(); setExpanded(true); }} className="font-bold ml-1 underline underline-offset-2">Read more</button>}
                    {/* keeps room on the last line for the time, which sits in the corner */}
                    <span
                      className={`invisible inline-block h-3 whitespace-nowrap text-[10px] pl-2.5 after:content-[attr(data-time)] ${isMe ? "pr-5" : "pr-0.5"}`}
                      data-time={`${starred ? "★  " : ""}${message.expiresAtMs ? "◷  " : ""}${message.editedAt ? "edited  " : ""}${message.timestamp}`}
                      aria-hidden="true"
                    />
                  </p>
                )
              )
            )}

            {/* Timestamp + status */}
            <div
              className={`flex items-center gap-1 text-[10px] select-none ${
                bare ? (hoot ? "justify-center" : isMe ? "justify-end" : "justify-start")
                  : isText && !isEditing ? "absolute right-3 bottom-1.5" : "justify-end mt-1"
              } ${
                isMe && !bare ? "text-white/80" : "text-light-muted dark:text-dark-muted"
              }`}
            >
              {isSending && <Loader2 className="w-3 h-3 animate-spin" />}
              {starred && <Star className="w-3 h-3 fill-current" aria-label="Starred" />}
              {message.expiresAtMs > 0 && <Clock className="w-3 h-3" aria-label="Disappears" />}
              {message.editedAt && <span className="italic opacity-60">edited</span>}
              <span>{message.timestamp}</span>
              {isMe && !isSending && !isFailed && activeConversation?.kind !== "self" && activeConversation?.kind !== "channel" && (
                <span>
                  {status === "read" ? (
                    <CheckCheck className={`w-3.5 h-3.5 ${bare ? "text-sky-500" : "text-[#8FE3FF]"}`} />
                  ) : status === "delivered" ? (
                    <CheckCheck className="w-3.5 h-3.5 opacity-70" />
                  ) : (
                    <Check className="w-3.5 h-3.5 opacity-70" />
                  )}
                </span>
              )}
            </div>
          </div>

        </div>

        {isFailed && (
          <button type="button" onClick={() => retryMessage(activeConversationId, message)} className="mt-1 flex items-center gap-1 text-xs font-semibold text-rose-500"><RotateCw className="w-3 h-3" /> Not sent. Tap to try again</button>
        )}

        {/* Reaction bar */}
        {Object.keys(grouped).length > 0 && (
          <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? "justify-end" : "justify-start"}`}>
            {Object.entries(grouped).map(([emoji, userIds]) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleReact(emoji)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border transition-all hover:scale-105 ${
                  myReaction === emoji
                    ? "bg-primary/15 border-primary/40 text-primary dark:text-secondary"
                    : "bg-light-surface dark:bg-dark-surface border-light-border dark:border-dark-border text-light-muted dark:text-dark-muted hover:border-primary/40"
                }`}
                title={myReaction === emoji ? "Remove reaction" : "React"}
              >
                <span>{emoji}</span>
                {userIds.length > 1 && <span>{userIds.length}</span>}
              </button>
            ))}
          </div>
        )}

        {showDeleteConfirm && <DeleteSheet messages={[message]} onClose={() => setShowDeleteConfirm(false)} />}
        {showMenu && <MessageMenu message={message} isMe={isMe} onClose={() => setShowMenu(false)} onEdit={handleStartEdit} />}
        {showEveryEmoji && (
          <Sheet title="React" onClose={() => setShowEveryEmoji(false)}>
            <EmojiPicker width="100%" height={380} theme={document.documentElement.classList.contains("dark") ? EmojiTheme.DARK : EmojiTheme.LIGHT} lazyLoadEmojis onEmojiClick={(e) => { handleReact(e.emoji); setShowEveryEmoji(false); }} />
          </Sheet>
        )}
      </div>

      {/* Full-screen lightbox */}
      {lightboxOpen && (
        <MediaLightbox
          src={message.mediaUrl}
          type={message.type === "video" ? "video" : "image"}
          fileName={message.originalFileName || message.fileName}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};

export default MessageItem;
