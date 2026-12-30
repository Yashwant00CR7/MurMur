// client/src/components/MessageList.jsx
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback } from "react";
import MessageItem from "./MessageItem";
import { useChat } from "../context/ChatContext";
import { ChevronDown, Loader2 } from "lucide-react";
import Avatar from "./Avatar";
import Owl from "./Owl";
import MomentCanvas from "./MomentCanvas";
import { HOOT_TEXT } from "../utils/moments";
import { richOfMessage } from "../utils/rich";
import { toast } from "../utils/toast";
import { haptic } from "../utils/haptics";

const TypingIndicator = ({ participant }) => (
  <div className="flex items-end gap-2 my-2.5">
    {participant && <Avatar src={participant.avatar} alt={participant.displayName} size={32} />}
    <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-[#EEEEF3] dark:bg-dark-received shadow-soft-sm flex items-center gap-1.5">
      <span
        className="w-2 h-2 rounded-full bg-light-muted dark:bg-dark-muted opacity-70 animate-bounce"
        style={{ animationDelay: "0ms" }}
      />
      <span
        className="w-2 h-2 rounded-full bg-light-muted dark:bg-dark-muted opacity-70 animate-bounce"
        style={{ animationDelay: "150ms" }}
      />
      <span
        className="w-2 h-2 rounded-full bg-light-muted dark:bg-dark-muted opacity-70 animate-bounce"
        style={{ animationDelay: "300ms" }}
      />
    </div>
  </div>
);

const ICEBREAKERS = [
  "What's the best thing that happened today?",
  "Song you have on repeat right now?",
  "Tea, coffee, or neither?",
];

/** Scrolls to a message anywhere in the open chat, loading older ones if needed. */
export const jumpTo = (messageId) => window.dispatchEvent(new CustomEvent("murmur-jump", { detail: messageId }));

const standsAlone = (m) => !m || ["call", "system"].includes(m.type) || ["pin", "unpin", "timer"].includes(richOfMessage(m)?.kind);

const MessageList = ({ messages = [], participant, customBubbleColor, onPickIcebreaker, onTimer }) => {
  const { currentUser, activeConversation, activeConversationId, typingIndicators, messagesLoading, sendMessage, loadOlder, openedUnread } = useChat();
  const conv = activeConversation;
  const mayPost = !(conv?.isGroup && conv.settings?.send === "admins" && !conv.isAdmin);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [newBelow, setNewBelow] = useState(0);
  const listRef = useRef(messages);
  listRef.current = messages;
  const scrollRef = useRef(null);
  const bottomRef = useRef(null);
  const contentRef = useRef(null);
  const nearBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const typingId = typingIndicators[activeConversationId];
  const isTyping = Boolean(typingId);
  const typist = conv?.isGroup ? conv.members.find((m) => m.id === typingId) : participant;

  // Where the unread messages begin, fixed at the moment the chat opens
  const dividerRef = useRef(undefined);
  if (dividerRef.current === undefined && messages.length && !messagesLoading) {
    const theirs = messages.filter((m) => m.senderId !== currentUser.id && !m.silent && m.type !== "system");
    dividerRef.current = openedUnread ? theirs[Math.max(0, theirs.length - openedUnread)]?.id || null : null;
  }

  const older = useCallback(async () => {
    setLoadingOlder(true);
    const found = await loadOlder(activeConversationId);
    setLoadingOlder(false);
    return found;
  }, [loadOlder, activeConversationId]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 160);
    nearBottomRef.current = distanceFromBottom < 160;
    if (nearBottomRef.current) setNewBelow(0);
    placeRef.current = { top: el.scrollTop, height: el.scrollHeight };
    if (el.scrollTop < 300 && !conv?.olderDone && !loadingOlder && settledRef.current) older();
  }, [conv?.olderDone, loadingOlder, older]);

  const hasMessages = messages.length > 0;
  const placeRef = useRef({ top: 0, height: 0 });
  const settledRef = useRef(false);
  const firstId = messages[0]?.id;
  const last = messages[messages.length - 1];
  const edgesRef = useRef({});

  // Older messages appear above without moving what is being read; new ones scroll into view
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !last) return;
    const before = edgesRef.current;
    edgesRef.current = { firstId, lastId: last.id, count: messages.length };
    if (!before.lastId) {
      const divider = dividerRef.current && el.querySelector("[data-unread-divider]");
      if (divider) { divider.scrollIntoView({ block: "start" }); nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160; }
      else el.scrollTop = el.scrollHeight;
      setTimeout(() => { settledRef.current = true; }, 400);
    } else if (before.firstId !== firstId && messages.length > before.count) {
      el.scrollTop = placeRef.current.top + el.scrollHeight - placeRef.current.height;
    } else if (before.lastId !== last.id && messages.length >= before.count) {
      if (nearBottomRef.current || last.senderId === currentUser.id) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      else setNewBelow((n) => n + 1);
    }
    placeRef.current = { top: el.scrollTop, height: el.scrollHeight };
  }, [firstId, last?.id, messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const jump = useCallback(async (messageId) => {
    const find = () => scrollRef.current?.querySelector(`[data-message-id="${messageId}"]`);
    for (let page = 0; page < 40 && !find(); page++) {
      if (!(await older())) break;
      await new Promise((r) => setTimeout(r, 60));
    }
    const el = find();
    if (!el) return toast("That message isn't here any more");
    nearBottomRef.current = false;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.animate([{ backgroundColor: "rgba(122,90,240,0.35)" }, { backgroundColor: "transparent" }], { duration: 1600, easing: "ease-out" });
  }, [older]);

  useEffect(() => {
    const onJump = (e) => jump(e.detail);
    window.addEventListener("murmur-jump", onJump);
    return () => window.removeEventListener("murmur-jump", onJump);
  }, [jump]);

  // Someone reading the newest messages keeps seeing them when the keyboard opens
  // or a picture finishes loading; someone reading older ones is left where they are.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !contentRef.current) return;
    const observer = new ResizeObserver(() => {
      if (nearBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, [hasMessages, activeConversationId]);

  const scrollToBottom = useCallback(() => {
    haptic.light();
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (isTyping && el && nearBottomRef.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [isTyping]);

  // Group messages by date
  const grouped = useMemo(() => messages.reduce((acc, msg) => {
    const dateKey = msg.date || "Today";
    if (!acc[dateKey]) acc[dateKey] = [];
    acc[dateKey].push(msg);
    return acc;
  }, {}), [messages]);

  // Empty state when conversation has no messages
  if (messages.length === 0 && !isTyping) {
    if (messagesLoading) return <div className="flex-1" />;
    const firstName = participant?.displayName?.split(" ")[0] || "your friend";
    return (
      <div className="relative flex-1 overflow-y-auto flex flex-col items-center justify-center px-6 py-10 text-center select-none">
        <Owl size={112} />
        <h3 className="font-display text-2xl font-extrabold text-light-main dark:text-dark-main mt-5">
          {conv?.kind === "self" ? "Notes to yourself" : !mayPost ? "Nothing here yet" : `Break the ice with ${conv?.isGroup ? participant.displayName : firstName}`}
        </h3>
        {conv?.kind === "self" && <p className="text-sm text-light-muted dark:text-dark-muted mt-2 max-w-xs">Save links, lists and photos here. Nobody else sees this chat.</p>}
        {conv?.kind !== "self" && mayPost && <div className="flex flex-col items-center gap-2 mt-5">
          {ICEBREAKERS.map((line) => (
            <button
              key={line}
              type="button"
              onClick={() => { haptic.light(); onPickIcebreaker?.(line); }}
              className="tap-scale px-4 py-2.5 rounded-full bg-light-surface/80 dark:bg-dark-surface/80 border border-light-border dark:border-dark-border text-sm font-medium text-light-main dark:text-dark-main hover:border-primary"
            >
              {line}
            </button>
          ))}
          <button
            type="button"
            onClick={() => { haptic.success(); sendMessage(activeConversationId, { type: "text", text: HOOT_TEXT }); }}
            className="tap-scale px-4 py-2.5 rounded-full bg-[#FFB23E] text-[#2A1A00] text-sm font-bold"
          >
            Just send a hoot
          </button>
        </div>}
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col overflow-hidden">
      <MomentCanvas messages={messages} currentUserId={currentUser.id} />
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-hidden px-4 md:px-8 py-4"
      >
        {loadingOlder && <Loader2 className="w-5 h-5 mx-auto mb-2 animate-spin text-primary" aria-label="Loading older messages" />}
        <div ref={contentRef} className="space-y-4">
        {Object.entries(grouped).map(([date, dateMessages]) => (
          <div key={date} className="space-y-1">
            {/* Date Separator Pill */}
            <div className="flex items-center justify-center my-4">
              <span className="px-3 py-1 rounded-full bg-light-surface/80 dark:bg-dark-surface/80 border border-light-border/60 dark:border-dark-border/60 text-[11px] font-semibold text-light-muted dark:text-dark-muted shadow-soft-sm backdrop-blur-sm select-none">
                {date}
              </span>
            </div>

            {dateMessages.map((msg, idx) => {
              const prev = dateMessages[idx - 1];
              const next = dateMessages[idx + 1];
              const isFirstInGroup = standsAlone(prev) || prev.senderId !== msg.senderId || msg.id === dividerRef.current;
              const isLastInGroup = standsAlone(next) || next.senderId !== msg.senderId;
              return (
                <React.Fragment key={msg.id}>
                {msg.id === dividerRef.current && (
                  <div data-unread-divider className="flex items-center gap-3 py-3 text-[11px] font-bold text-primary dark:text-secondary">
                    <span className="flex-1 h-px bg-primary/30" />{openedUnread} unread<span className="flex-1 h-px bg-primary/30" />
                  </div>
                )}
                <MessageItem
                  onJump={jump}
                  onTimer={onTimer}
                  message={msg}
                  isMe={msg.senderId === currentUser.id}
                  participant={participant}
                  customBubbleColor={customBubbleColor}
                  isFirstInGroup={isFirstInGroup}
                  isLastInGroup={isLastInGroup}
                />
                </React.Fragment>
              );
            })}
          </div>
        ))}

        {/* Typing Indicator */}
        {isTyping && (
          <TypingIndicator participant={typist} />
        )}

        <div ref={bottomRef} />
        </div>
      </div>

      {/* Android-style Scroll-to-Bottom FAB */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Scroll to latest messages"
          className="tap-scale animate-android-sheet absolute bottom-4 right-4 z-20 w-10 h-10 rounded-full bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-lg flex items-center justify-center text-primary dark:text-secondary hover:bg-light-bg dark:hover:bg-dark-bg"
        >
          <ChevronDown className="w-5 h-5" />
          {newBelow > 0 && <span className="dusk-fill absolute -top-2 -right-1 min-w-[20px] px-1 rounded-full text-[11px] font-bold text-center">{newBelow}</span>}
        </button>
      )}
    </div>
  );
};

export default MessageList;
