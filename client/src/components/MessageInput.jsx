// client/src/components/MessageInput.jsx
import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Send, Smile, Paperclip, Mic, Image as ImageIcon, FileText, X, AlertCircle, Square, MapPin,
  Camera, BarChart3, CalendarDays, Contact, Sticker, Video, Clock, Lock, Pause, Play, ChevronLeft, ChevronUp
} from "lucide-react";
import EmojiPicker, { Theme as EmojiTheme } from "emoji-picker-react";
import { useChat } from "../context/ChatContext";
import { useTheme } from "../context/ThemeContext";
import LocationShareModal from "./LocationShareModal";
import { useBackClose } from "../hooks/useBackClose";
import { haptic } from "../utils/haptics";
import { triggerRipple } from "../utils/ripple";
import { HOOT_TEXT } from "../utils/moments";
import { getStore, setDraft, useChatStore } from "../utils/chatStore";
import { useFeature } from "../utils/features";
import { previewOf } from "../utils/rich";
import { asMessage, shrinkPhoto, uploadFile } from "../utils/upload";
import { toast } from "../utils/toast";
import { ContactForm, EventForm, PollForm, ScheduleSheet } from "./chat/Forms";
import { useVoice } from "./chat/useVoice";
import CameraScreen from "./chat/CameraScreen";
import MediaEditor from "./chat/MediaEditor";
import StickerPanel from "./chat/StickerPanel";
import Avatar from "./Avatar";
import Owl from "./Owl";

const ACCEPT_MEDIA = "image/*,video/mp4,video/webm";
const ACCEPT_FILE  = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.rtf,.txt,.csv,.zip,.epub";
const TYPES = {
  pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", txt: "text/plain", csv: "text/csv", rtf: "application/rtf", zip: "application/zip"
};
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const EVERYONE = "everyone";

const HOOT_COOLDOWN_MS = 2500;

const MessageInput = ({ conversationId, draft }) => {
  const { sendMessage, startTyping, stopTyping, replyingTo, clearReplyingTo, activeConversation, currentUser } = useChat();
  const { isDark } = useTheme();
  const [text, setText] = useState(() => getStore().drafts[conversationId] || "");
  const [showEmojis, setShowEmojis] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [sheet, setSheet] = useState(null);           // which sheet or full screen is open
  const [editing, setEditing] = useState(null);       // photos and videos being looked at before sending
  const [queue, setQueue] = useState([]);             // files on their way: [{ id, name, progress, error, job }]
  const [pendingVoice, setPendingVoice] = useState(null); // { file, duration, url }
  const [voiceOnce, setVoiceOnce] = useState(false);
  const [scheduling, setScheduling] = useState(null);
  const [mention, setMention] = useState(null);       // { from, query } while a name is being typed after @
  const enterSends = useChatStore((s) => s.enterSends);
  const canOnce = useFeature("viewOnce") && activeConversation?.kind !== "self";
  const canSchedule = useFeature("scheduled");
  const group = activeConversation?.kind === "group";
  useBackClose(sheet === "location", () => setSheet(null));
  useBackClose(showAttachMenu, () => setShowAttachMenu(false));

  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const typingTimerRef = useRef(null);
  const emojiPickerRef = useRef(null);
  const emojiButtonRef = useRef(null);
  const cancels = useRef({});
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(typingTimerRef.current); }; }, []);

  // An icebreaker was picked: put it in the box to edit, never send it straight away
  useEffect(() => {
    if (!draft) return;
    setText(draft.text);
    textareaRef.current?.focus();
  }, [draft]);

  // What you were writing stays there when you leave the chat
  const textNow = useRef(text);
  textNow.current = text;
  useEffect(() => {
    const t = setTimeout(() => setDraft(conversationId, text), 400);
    return () => clearTimeout(t);
  }, [text, conversationId]);
  useEffect(() => () => setDraft(conversationId, textNow.current), [conversationId]);

  // Something shared into MurMur from another app, for this chat
  useEffect(() => {
    const take = () => {
      const shared = window.__murmurShared;
      if (!shared || shared.convId !== conversationId) return;
      window.__murmurShared = null;
      if (shared.text) setText(shared.text);
      if (shared.files?.length) setEditing(shared.files);
    };
    take();
    window.addEventListener("murmur-shared", take);
    return () => window.removeEventListener("murmur-shared", take);
  }, [conversationId]);

  const lastHootRef = useRef(0);
  const sendHoot = () => {
    if (Date.now() - lastHootRef.current < HOOT_COOLDOWN_MS) return;
    lastHootRef.current = Date.now();
    haptic.success();
    sendMessage(conversationId, { type: "text", text: HOOT_TEXT });
  };

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 120) + "px";
      el.style.overflowY = el.scrollHeight > 120 ? "auto" : "hidden";
    }
  }, [text]);

  // Close emoji picker on outside click
  useEffect(() => {
    if (!showEmojis) return;
    const handler = (e) => {
      if (
        emojiPickerRef.current && !emojiPickerRef.current.contains(e.target) &&
        emojiButtonRef.current && !emojiButtonRef.current.contains(e.target)
      ) {
        setShowEmojis(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showEmojis]);

  /** Put `piece` in place of the text from `from` to `to`, with the cursor behind it. */
  const splice = useCallback((piece, from, to) => {
    const el = textareaRef.current;
    setText((t) => t.slice(0, from) + piece + t.slice(to));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + piece.length, from + piece.length);
    });
  }, []);
  const insertEmoji = useCallback(({ emoji }) => {
    const el = textareaRef.current;
    splice(emoji, el?.selectionStart ?? textNow.current.length, el?.selectionEnd ?? textNow.current.length);
  }, [splice]);

  // ── @mentions ──────────────────────────────────────────────────────────────
  const lookForMention = (value, caret) => {
    const m = group && value.slice(0, caret).match(/(?:^|\s)@([\p{L}\p{N}_.-]*)$/u);
    setMention(m ? { from: caret - m[1].length - 1, to: caret, query: m[1].toLowerCase() } : null);
  };
  const others = group ? activeConversation.members.filter((m) => m.id !== currentUser?.id) : [];
  const mayCallAll = group && (activeConversation.isAdmin || activeConversation.memberCount <= 32);
  const matches = mention ? [
    ...(mayCallAll && EVERYONE.startsWith(mention.query) ? [{ id: EVERYONE, displayName: EVERYONE }] : []),
    ...others.filter((m) => m.displayName.toLowerCase().split(" ").some((w) => w.startsWith(mention.query)) || m.username?.toLowerCase().startsWith(mention.query))
  ].slice(0, 6) : [];
  const pickMention = (m) => { splice(`@${m.displayName} `, mention.from, mention.to); setMention(null); };
  const mentionsIn = (t) => {
    if (!group || !t.includes("@")) return {};
    const mentions = others.filter((m) => t.includes(`@${m.displayName}`)).map((m) => m.id);
    return { mentions, ...(mayCallAll && new RegExp(`(^|\\s)@${EVERYONE}\\b`).test(t) && { mentionsAll: true }) };
  };

  const handleTextChange = (e) => {
    setText(e.target.value);
    lookForMention(e.target.value, e.target.selectionStart);
    startTyping(conversationId);
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => stopTyping(conversationId), 2000);
  };

  const afterSend = () => {
    clearTimeout(typingTimerRef.current);
    stopTyping(conversationId);
    clearReplyingTo();
    setText("");
    setDraft(conversationId, "");
    setMention(null);
    setShowEmojis(false);
  };

  // ── Files ──────────────────────────────────────────────────────────────────
  const triggerFileInput = (accept) => {
    setShowAttachMenu(false);
    fileInputRef.current.accept = accept;
    fileInputRef.current.click();
  };

  const takeFiles = (list) => {
    const files = [];
    for (const f of list) {
      const ext = f.name.split(".").pop().toLowerCase();
      const type = f.type || TYPES[ext] || "";
      if (type.startsWith("video/") && !["video/mp4", "video/webm"].includes(type)) { toast("Only MP4 and WebM videos can be sent"); continue; }
      if (f.size > (type.startsWith("video/") ? 50 : type.startsWith("image/") ? 40 : 20) * 1048576) { toast(`${f.name} is too big`); continue; }
      files.push(f.type === type ? f : new File([f], f.name, { type }));
    }
    if (files.length) setEditing(files.slice(0, 30));
  };

  const patch = (id, change) => alive.current && setQueue((q) => q.map((x) => (x.id === id ? { ...x, ...change } : x)));
  const upload = async (item) => {
    const { job } = item;
    patch(item.id, { error: "", progress: 0 });
    try {
      let { file } = job;
      if (file.type.startsWith("image/") && !job.asIs) file = await shrinkPhoto(file, getStore().hdMedia);
      const result = await uploadFile(file, conversationId, {
        onProgress: (progress) => patch(item.id, { progress }),
        onStart: (cancel) => { cancels.current[item.id] = cancel; }
      });
      sendMessage(conversationId, { ...asMessage(result), ...job.extra });
      if (alive.current) setQueue((q) => q.filter((x) => x.id !== item.id));
      return true;
    } catch (err) {
      if (err.message === "Upload cancelled") { if (alive.current) setQueue((q) => q.filter((x) => x.id !== item.id)); }
      else { patch(item.id, { error: err.message }); if (!alive.current) toast(`${item.name} wasn't sent: ${err.message}`); }
      return false;
    } finally { delete cancels.current[item.id]; }
  };
  /** Send files one after the other, so they arrive in order. */
  const sendFiles = async (jobs) => {
    const items = jobs.map((job) => ({ id: `${Date.now()}-${Math.random()}`, name: job.label || job.file.name, progress: 0, error: "", job }));
    setQueue((q) => [...q, ...items]);
    for (const item of items) await upload(item);
  };

  const sendEdited = (items, { once }) => {
    haptic.success();
    const quote = replyingTo;
    sendFiles(items.map(({ file, caption }, i) => ({ file, extra: { text: caption, ...mentionsIn(caption), ...(once && { viewOnce: true }), ...(i === 0 && quote && { replyTo: quote }) } })));
    clearReplyingTo();
  };
  const sendVoice = ({ file, duration, url }, once = false) => {
    haptic.success();
    URL.revokeObjectURL(url);
    sendFiles([{ file, label: "Voice message", extra: { voiceDuration: duration, replyTo: replyingTo, ...(once && { viewOnce: true }) } }]);
    clearReplyingTo();
    setPendingVoice(null);
    setVoiceOnce(false);
  };
  const sendText = (value) => sendMessage(conversationId, { type: "text", text: value, replyTo: replyingTo });

  const handleSubmit = () => {
    const value = text.trim();
    if (!value) return;
    if (value.length > 2000) return toast(`That's ${value.length - 2000} letters too long for one message`);
    haptic.success();
    sendMessage(conversationId, { type: "text", text: value, replyTo: replyingTo, ...mentionsIn(value) });
    afterSend();
  };

  const handleKeyDown = (e) => {
    if (matches.length && ["Enter", "Tab"].includes(e.key)) { e.preventDefault(); return pickMention(matches[0]); }
    if (mention && e.key === "Escape") return setMention(null);
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && enterSends) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Hold the send button: send later
  const holdRef = useRef(null);
  const held = useRef(false);
  const schedule = () => {
    const value = text.trim();
    if (!canSchedule || !value) return;
    held.current = true;
    haptic.medium();
    setScheduling({ content: value, ...(replyingTo && { replyTo: replyingTo }), ...mentionsIn(value) });
  };

  // ── Voice: tap to record and listen first, hold to send when you let go ────
  const directRef = useRef(false);
  const voice = useVoice((clip) => (directRef.current ? sendVoice(clip) : setPendingVoice(clip)));
  const [hold, setHold] = useState(null); // { dx, dy } while the finger is down
  const recording = voice.state !== "idle";

  const pressMic = (e) => {
    if (e.button > 0 || recording) return;
    e.preventDefault();
    haptic.light();
    const from = { x: e.clientX, y: e.clientY };
    let holding = false;
    let over = false;
    directRef.current = false;
    const started = voice.start();
    const timer = setTimeout(() => { holding = true; setHold({ dx: 0, dy: 0 }); haptic.medium(); }, 280);
    const end = () => {
      over = true;
      clearTimeout(timer);
      setHold(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", drop);
    };
    const move = (ev) => {
      if (!holding) return;
      const dx = Math.min(0, ev.clientX - from.x), dy = Math.min(0, ev.clientY - from.y);
      if (dx < -110) { end(); haptic.heavy(); voice.cancel(); return; }
      if (dy < -80) { end(); haptic.medium(); return; } // locked: goes on without the finger
      setHold({ dx, dy });
    };
    const up = () => {
      const send = holding;
      end();
      // A short tap, or a phone still asking for permission, keeps recording
      if (send) started.then((ok) => { if (ok) { directRef.current = true; voice.stop(); } });
    };
    const drop = () => { if (!over) end(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", drop);
  };

  const dropVoice = () => { if (pendingVoice) URL.revokeObjectURL(pendingVoice.url); setPendingVoice(null); setVoiceOnce(false); };

  const isEmpty = !text.trim() && !pendingVoice;
  const canSend = !isEmpty;

  const attachments = [
    ["Photos & videos", ImageIcon, "bg-pink-500/10 text-pink-500", () => triggerFileInput(ACCEPT_MEDIA)],
    ["Camera", Camera, "bg-rose-500/10 text-rose-500", () => setSheet("camera")],
    ["Video message", Video, "bg-violet-500/10 text-violet-500", () => setSheet("round")],
    ["Sticker", Sticker, "bg-amber-500/10 text-amber-500", () => setSheet("stickers")],
    ["Document", FileText, "bg-indigo-500/10 text-indigo-500", () => triggerFileInput(ACCEPT_FILE)],
    ["Location", MapPin, "bg-emerald-500/10 text-emerald-500", () => setSheet("location")],
    ["Contact", Contact, "bg-sky-500/10 text-sky-500", () => setSheet("contact")],
    ["Poll", BarChart3, "bg-teal-500/10 text-teal-500", () => setSheet("poll")],
    ["Event", CalendarDays, "bg-orange-500/10 text-orange-500", () => setSheet("event")],
    ...(canSchedule ? [["Scheduled", Clock, "bg-slate-500/10 text-slate-500", () => setSheet("scheduled")]] : [])
  ];

  return (
    <div
      className="px-2 py-2 md:px-4 md:py-3 bg-light-surface/85 dark:bg-dark-sidebar/80 backdrop-blur-xl border-t border-light-border/60 dark:border-dark-border/60 relative flex-shrink-0"
      style={{ paddingBottom: "max(8px, env(safe-area-inset-bottom, 8px))" }}
    >
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { const list = [...e.target.files]; e.target.value = ""; takeFiles(list); }}
      />

      {/* Full Emoji Picker */}
      {showEmojis && (
        <div
          ref={emojiPickerRef}
          className="absolute bottom-full left-0 mb-2 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <EmojiPicker
            onEmojiClick={insertEmoji}
            theme={isDark ? EmojiTheme.DARK : EmojiTheme.LIGHT}
            searchPlaceholder="Search emojis…"
            width={Math.min(340, window.innerWidth - 24)}
            height={380}
            lazyLoadEmojis
            skinTonesDisabled={false}
          />
        </div>
      )}

      {/* Attachment Menu */}
      {showAttachMenu && <>
        <div className="fixed inset-0 z-10" onClick={() => setShowAttachMenu(false)} />
        <div className="absolute bottom-full left-4 mb-2 p-2 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-soft-lg grid grid-cols-2 gap-1 w-[310px] max-w-[calc(100vw-32px)] animate-in fade-in slide-in-from-bottom-2 duration-150 z-20 text-xs font-semibold">
          {attachments.map(([label, Icon, tint, onClick]) => (
            <button
              key={label}
              type="button"
              onClick={() => { setShowAttachMenu(false); onClick(); }}
              className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-light-bg dark:hover:bg-dark-bg text-light-main dark:text-dark-main text-left transition-colors"
            >
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${tint}`}>
                <Icon className="w-4 h-4" />
              </div>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </>}

      {sheet === "location" && <LocationShareModal conversationId={conversationId} onClose={() => setSheet(null)} />}
      {sheet === "camera" && <CameraScreen onClose={() => setSheet(null)} onDone={(file) => { setSheet(null); setEditing([file]); }} />}
      {sheet === "round" && <CameraScreen round onClose={() => setSheet(null)} onDone={(file) => { setSheet(null); haptic.success(); sendFiles([{ file, label: "Video message", extra: { replyTo: replyingTo } }]); clearReplyingTo(); }} />}
      {sheet === "stickers" && <StickerPanel conversationId={conversationId} onClose={() => setSheet(null)} onSend={(m) => { sendMessage(conversationId, { ...m, replyTo: replyingTo }); clearReplyingTo(); }} />}
      {sheet === "poll" && <PollForm onSend={sendText} onClose={() => setSheet(null)} />}
      {sheet === "event" && <EventForm onSend={sendText} onClose={() => setSheet(null)} />}
      {sheet === "contact" && <ContactForm onSend={sendText} onClose={() => setSheet(null)} />}
      {sheet === "scheduled" && <ScheduleSheet conversationId={conversationId} onClose={() => setSheet(null)} />}
      {scheduling && <ScheduleSheet conversationId={conversationId} message={scheduling} onDone={afterSend} onClose={() => { setScheduling(null); held.current = false; }} />}
      {editing && <MediaEditor files={editing} onceAllowed={canOnce} onSend={sendEdited} onClose={() => setEditing(null)} />}

      {/* Names after an @ */}
      {matches.length > 0 && (
        <div className="absolute bottom-full left-2 right-2 md:left-4 md:right-auto md:w-80 mb-2 p-1.5 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-soft-lg z-20">
          {matches.map((m, i) => (
            <button key={m.id} type="button" onPointerDown={(e) => { e.preventDefault(); pickMention(m); }} className={`w-full flex items-center gap-3 p-2 rounded-xl text-left ${i === 0 ? "bg-light-bg dark:bg-dark-bg" : ""}`}>
              {m.id === EVERYONE ? <span className="w-8 h-8 rounded-full bg-primary/10 text-primary dark:text-secondary flex items-center justify-center font-bold">@</span> : <Avatar src={m.avatar} alt={m.displayName} size={32} />}
              <span className="text-sm font-semibold text-light-main dark:text-dark-main truncate">{m.displayName}</span>
            </button>
          ))}
        </div>
      )}

      {/* Reply Preview Panel */}
      {replyingTo && (
        <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-2xl bg-light-bg dark:bg-dark-bg border border-light-border/60 dark:border-dark-border/60">
          <div className="flex-1 min-w-0 border-l-[3px] border-primary/70 pl-2">
            <p className="text-[11px] font-bold text-primary dark:text-secondary truncate">
              Replying to {replyingTo.senderName}
            </p>
            <p className="text-xs text-light-muted dark:text-dark-muted truncate">{previewOf(replyingTo.messageType || "text", replyingTo.content, replyingTo.originalFileName)}</p>
          </div>
          <button
            type="button"
            onClick={clearReplyingTo}
            className="p-1 rounded-lg text-light-muted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors flex-shrink-0 mt-0.5"
            title="Cancel reply"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Files on their way */}
      {queue.map((q) => (
        <div key={q.id} className="mb-2 px-3 py-2 rounded-2xl bg-light-bg dark:bg-dark-bg border border-light-border/60 dark:border-dark-border/60">
          <div className="flex items-center gap-2">
            <p className="flex-1 min-w-0 text-xs font-semibold text-light-main dark:text-dark-main truncate">{q.name}</p>
            {q.error
              ? <button type="button" onClick={() => upload(q)} className="px-2 py-1 text-xs font-bold text-primary dark:text-secondary">Try again</button>
              : <span className="text-[11px] tabular-nums text-light-muted dark:text-dark-muted">{q.progress}%</span>}
            <button type="button" aria-label={`Don't send ${q.name}`} onClick={() => (cancels.current[q.id] ? cancels.current[q.id]() : setQueue((l) => l.filter((x) => x.id !== q.id)))} className="p-1 text-light-muted hover:text-rose-500"><X className="w-4 h-4" /></button>
          </div>
          {q.error ? <p className="text-[11px] text-rose-500 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {q.error}</p>
            : <div className="mt-1 h-1.5 rounded-full bg-light-border dark:bg-dark-border overflow-hidden"><div className="h-full bg-primary rounded-full transition-all duration-200" style={{ width: `${q.progress}%` }} /></div>}
        </div>
      ))}

      {/* Mic problems */}
      {voice.error && (
        <p className="mb-2 text-xs text-rose-500 flex items-center gap-1.5 px-1">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" /> {voice.error}
        </p>
      )}

      {/* Listen before you send */}
      {pendingVoice && (
        <div className="mb-3 p-3 rounded-2xl bg-light-bg dark:bg-dark-bg border border-light-border/60 dark:border-dark-border/60">
          <div className="flex items-center gap-2">
            <audio src={pendingVoice.url} controls className="flex-1 min-w-0 h-10" />
            {canOnce && <button type="button" aria-pressed={voiceOnce} aria-label="Play once" title="They can play it only once" onClick={() => { setVoiceOnce(!voiceOnce); toast(voiceOnce ? "They can play it again" : "They can play it only once"); }} className={`w-9 h-9 rounded-full text-sm font-extrabold flex-shrink-0 border-2 ${voiceOnce ? "dusk-fill border-transparent" : "border-dashed border-light-muted dark:border-dark-muted text-light-muted dark:text-dark-muted"}`}>1</button>}
            <button
              type="button"
              onClick={dropVoice}
              className="p-1.5 rounded-lg text-light-muted hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors flex-shrink-0"
              title="Discard"
              aria-label="Discard"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] text-light-muted dark:text-dark-muted mt-1">{clock(pendingVoice.duration)} · tap Send to deliver</p>
        </div>
      )}

      {/* Recording without a finger on the button */}
      {recording && !hold ? (
        <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
          <button type="button" onClick={voice.cancel} className="flex-shrink-0 p-1.5 rounded-lg text-rose-400 hover:text-rose-600 transition-colors" title="Cancel" aria-label="Cancel recording">
            <X className="w-4 h-4" />
          </button>
          <div className="flex-1 flex items-center justify-center gap-[2px] h-9 overflow-hidden">
            {voice.bars.map((h, i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-rose-500 dark:bg-rose-400 origin-center"
                style={{ height: `${h}%`, transition: "height 60ms ease-out", opacity: 0.55 + (h / 100) * 0.45 }}
              />
            ))}
          </div>
          <span className="text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums flex-shrink-0 min-w-[36px] text-right">{clock(voice.seconds)}</span>
          <button type="button" onClick={voice.pause} aria-label={voice.state === "paused" ? "Go on recording" : "Pause"} className="flex-shrink-0 w-8 h-8 rounded-full text-rose-500 flex items-center justify-center">
            {voice.state === "paused" ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4 fill-current" />}
          </button>
          <button
            type="button"
            onClick={() => { directRef.current = false; voice.stop(); }}
            className="flex-shrink-0 w-8 h-8 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center transition-colors shadow-soft"
            title="Stop and listen"
            aria-label="Stop recording"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
          <button type="button" onClick={() => { directRef.current = true; voice.stop(); }} aria-label="Send voice message" className="dusk-fill flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"><Send className="w-4 h-4" /></button>
        </div>
      ) : (
        <div className="relative flex items-end gap-1 md:gap-2">
          {/* Finger on the button: slide left to drop it, up to let go */}
          {hold && (
            <div className="absolute inset-0 z-10 flex items-center gap-3 px-3 rounded-2xl bg-light-surface dark:bg-dark-sidebar pointer-events-none">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-sm font-bold tabular-nums text-light-main dark:text-dark-main">{clock(voice.seconds)}</span>
              <span className="flex-1 flex items-center justify-center gap-1 text-[13px] text-light-muted dark:text-dark-muted" style={{ transform: `translateX(${hold.dx * 0.6}px)`, opacity: 1 + hold.dx / 130 }}><ChevronLeft className="w-4 h-4" /> Slide to cancel</span>
              <span className="dusk-fill w-14 h-14 -my-2 rounded-full flex items-center justify-center" style={{ transform: `translate(${hold.dx * 0.4}px, ${hold.dy * 0.4}px)` }}><Mic className="w-6 h-6" /></span>
              <span className="absolute right-5 bottom-[72px] px-2 py-2.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-soft-lg flex flex-col items-center gap-1 text-light-muted dark:text-dark-muted" style={{ transform: `translateY(${hold.dy * 0.3}px)` }}><Lock className="w-4 h-4" /><ChevronUp className="w-3.5 h-3.5" /></span>
            </div>
          )}
          {/* Attachment Toggle */}
          <button
            type="button"
            onClick={() => { haptic.light(); setShowAttachMenu(!showAttachMenu); setShowEmojis(false); }}
            className={`tap-scale p-2 md:p-2.5 rounded-full transition-all flex-shrink-0 ${
              showAttachMenu
                ? "bg-primary text-white"
                : "text-light-muted dark:text-dark-muted hover:text-light-main dark:hover:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg"
            }`}
            title="Attach file, photo or video"
            aria-label="Attach media"
          >
            <Paperclip className="w-5 h-5" />
          </button>

          {/* Emoji Toggle — desktop only (mobile uses system keyboard emoji) */}
          <button
            ref={emojiButtonRef}
            type="button"
            onClick={() => { setShowEmojis(!showEmojis); setShowAttachMenu(false); }}
            className={`hidden md:flex p-2.5 rounded-xl transition-colors flex-shrink-0 ${
              showEmojis
                ? "bg-primary text-white"
                : "text-light-muted dark:text-dark-muted hover:text-light-main dark:hover:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg"
            }`}
            title="Choose emoji"
          >
            <Smile className="w-5 h-5" />
          </button>

          {/* Multiline Textarea */}
          <textarea
            ref={textareaRef}
            value={text}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            onSelect={(e) => mention && lookForMention(e.target.value, e.target.selectionStart)}
            onBlur={() => setMention(null)}
            onPaste={(e) => { const files = [...e.clipboardData.files]; if (files.length) { e.preventDefault(); takeFiles(files); } }}
            placeholder={activeConversation?.kind === "self" ? "Note to self…" : "Message…"}
            rows={1}
            className="flex-1 py-2.5 px-4 rounded-[22px] bg-light-bg dark:bg-dark-surface border border-light-border/60 dark:border-dark-border text-base md:text-sm text-light-main dark:text-dark-main placeholder:text-light-muted dark:placeholder:text-dark-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all resize-none overflow-hidden leading-relaxed"
            style={{ minHeight: "42px", maxHeight: "120px" }}
          />

          {/* Voice Record Button */}
          {!pendingVoice && (
            <button
              type="button"
              onPointerDown={pressMic}
              onKeyDown={(e) => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); directRef.current = false; voice.start(); } }}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: "none" }}
              className="tap-scale p-2 md:p-2.5 rounded-full text-light-muted dark:text-dark-muted hover:text-primary dark:hover:text-secondary hover:bg-light-bg dark:hover:bg-dark-surface transition-colors flex-shrink-0"
              title="Tap to record, or hold and let go to send"
              aria-label="Record a voice message"
            >
              <Mic className="w-5 h-5" />
            </button>
          )}

          {/* Nothing typed: the send button becomes a hoot, a one-tap "thinking of you" */}
          {isEmpty ? (
            <button
              type="button"
              onClick={sendHoot}
              className="tap-scale w-[42px] h-[42px] rounded-full bg-[#FFB23E]/20 flex items-center justify-center flex-shrink-0"
              title="Send a hoot"
              aria-label="Send a hoot"
            >
              <Owl size={26} still />
            </button>
          ) : (
          <button
            type="button"
            onPointerDown={() => { held.current = false; clearTimeout(holdRef.current); holdRef.current = setTimeout(schedule, 500); }}
            onPointerUp={() => clearTimeout(holdRef.current)}
            onPointerLeave={() => clearTimeout(holdRef.current)}
            // Without this, letting go would press whatever the sheet put under the finger
            onTouchEnd={(e) => { if (held.current && e.cancelable) e.preventDefault(); }}
            onContextMenu={(e) => { e.preventDefault(); clearTimeout(holdRef.current); if (!held.current) schedule(); }}
            onClick={(e) => {
              if (held.current) return;
              triggerRipple(e);
              if (pendingVoice) sendVoice(pendingVoice, voiceOnce); else handleSubmit();
            }}
            disabled={!canSend}
            className={`ripple-surface w-[42px] h-[42px] rounded-full transition-all flex items-center justify-center flex-shrink-0 ${
              canSend
                ? "dusk-fill active:scale-90"
                : "bg-light-border dark:bg-dark-border text-light-muted dark:text-dark-muted cursor-not-allowed"
            }`}
            title={canSchedule ? "Send (hold to send later)" : "Send Message"}
            aria-label="Send message"
          >
            <Send className="w-5 h-5" />
          </button>
          )}
        </div>
      )}
    </div>
  );
};

export default MessageInput;
