// client/src/components/ConversationList.jsx
import React, { useEffect, useState } from "react";
import {
  Search, Pin, Image as ImageIcon, Mic, FileText, X,
  MessageSquarePlus, Loader2, UserRound, Phone, Check, CheckCheck, Clock, Archive, ArchiveRestore, ArrowLeft, BellOff,
  Link2, Lock, Megaphone, BookOpen, Radio, Send, Users, Star
} from "lucide-react";
import Avatar from "./Avatar";
import PullToRefresh from "./PullToRefresh";
import AwakeRow from "./AwakeRow";
import Owl from "./Owl";
import { isHoot } from "../utils/moments";
import { ChatRow, RowSheet, archiveChat } from "./ChatRowActions";
import BroadcastSheet from "./BroadcastSheet";
import { NewCallLink } from "./CallLinkSheet";
import { UnlockSheet } from "./AppLock";
import StarredSheet from "./chat/StarredSheet";
import CommunitySheet from "./groups/CommunitySheet";
import { BroadcastEditor, NewGroupSheet } from "./groups/GroupForms";
import { jumpTo } from "./MessageList";
import api from "../api/client";
import { isMuted, useChatStore } from "../utils/chatStore";
import { useFeature } from "../utils/features";
import { previewOf } from "../utils/rich";
import { toast } from "../utils/toast";
import { statusIn, useChat } from "../context/ChatContext";
import { haptic } from "../utils/haptics";
import { triggerRipple } from "../utils/ripple";

const greeting = () => {
  const h = new Date().getHours();
  if (h < 5)  return "Still up";
  if (h < 12) return "Morning";
  if (h < 17) return "Afternoon";
  if (h < 21) return "Evening";
  return "Night owl hours";
};

// "14:05" today, then "Yesterday", "Tue", "3 Dec"
const listTime = (item) => {
  if (!item.updatedAtMs) return item.updatedAt;
  const d = new Date(item.updatedAtMs);
  const midnight = new Date().setHours(0, 0, 0, 0);
  if (item.updatedAtMs >= midnight) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (item.updatedAtMs >= midnight - 86400000) return "Yesterday";
  if (item.updatedAtMs >= midnight - 6 * 86400000) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
};

const ConversationList = ({ onSelectChat }) => {
  const {
    conversations,
    activeConversationId,
    friends,
    typingIndicators,
    startChatWithUser,
    loadConversations,
    conversationsLoading,
    currentUser,
    addConversation
  } = useChat();
  const canGroup = useFeature("groups");
  const canSelf = useFeature("self");
  const canLink = useFeature("callLinks");
  const [place, setPlace] = useState(null);   // null, "archive" or "locked"
  const [sheet, setSheet] = useState(null);
  const [held, setHeld] = useState(null);     // the chat whose menu is open
  // Locked chats close again as soon as the app is out of sight
  useEffect(() => {
    const hide = () => document.hidden && setPlace((p) => (p === "locked" ? null : p));
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const jumpInto = (convId, messageId) => { onSelectChat?.(convId); setTimeout(() => jumpTo(messageId), 700); };

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  // ── New-message friend search (client-side, friends only) ───────────────────
  const [showNewChat, setShowNewChat] = useState(false);
  const [userQuery, setUserQuery] = useState("");

  const friendResults = userQuery.trim()
    ? friends.filter((f) =>
        f.displayName.toLowerCase().includes(userQuery.toLowerCase()) ||
        f.username.toLowerCase().includes(userQuery.toLowerCase())
      )
    : friends;

  const handleSelectNewUser = async (friend) => {
    setShowNewChat(false);
    setUserQuery("");
    const convId = await startChatWithUser(friend);
    if (onSelectChat) onSelectChat(convId);
  };

  const closeNewChat = () => {
    setShowNewChat(false);
    setUserQuery("");
  };

  // ── Build conversation items ─────────────────────────────────────────────────
  const conversationItems = conversations
    .map((conv) => {
      // Real API conversations embed participant; mock ones link to friends list
      const friend = conv.participant || friends.find((f) => f.id === conv.participantId);
      if (!friend) return null;
      const lastMsg = conv.lastMessage || (conv.messages && conv.messages[conv.messages.length - 1]);
      return { ...conv, friend, lastMessage: lastMsg };
    })
    .filter(Boolean);

  const store = useChatStore((s) => s);
  const q = searchQuery.trim().toLowerCase();
  const waiting = (i) => i.unreadCount > 0 || Boolean(store.unread[i.id]);
  // A new message brings a chat back from the archive, unless you asked for it to stay
  const isArchived = (i) => Boolean(store.archived[i.id]) && (store.keepArchived || !i.unreadCount);

  const sorted = [...conversationItems].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
  });
  const open = sorted.filter((i) => !store.locked[i.id]);
  const lockedChats = sorted.filter((i) => store.locked[i.id]);
  const archivedChats = open.filter(isArchived);
  const lists = [
    { id: "all", label: "All" }, { id: "unread", label: "Unread" }, { id: "pinned", label: "Pinned" },
    ...(Object.keys(store.favourite).length ? [{ id: "favourite", label: "Favourites" }] : []),
    ...(open.some((i) => i.isGroup && i.kind !== "channel") ? [{ id: "groups", label: "Groups" }] : []),
    ...(open.some((i) => i.kind === "channel") ? [{ id: "channels", label: "Channels" }] : []),
    ...store.lists.map((l) => ({ id: l.id, label: l.name, list: l }))
  ];
  const tab = lists.find((l) => l.id === activeTab) || lists[0];

  const filtered = place === "locked" ? lockedChats : place === "archive" ? archivedChats : open.filter((item) => {
    if (q) return item.friend.displayName.toLowerCase().includes(q) || item.friend.username?.toLowerCase().includes(q);
    if (isArchived(item)) return false;
    if (tab.list) return tab.list.convIds.includes(item.id);
    if (tab.id === "unread") return waiting(item);
    if (tab.id === "pinned") return item.pinned;
    if (tab.id === "favourite") return store.favourite[item.id];
    if (tab.id === "groups") return item.isGroup && item.kind !== "channel";
    if (tab.id === "channels") return item.kind === "channel";
    return true;
  });
  const unreadCount = open.filter((i) => waiting(i) && !isArchived(i)).length;

  // Messages in any chat (asked from the server, one chat after the other)
  const [found, setFound] = useState([]);
  const [looking, setLooking] = useState(false);
  const chatIds = open.map((i) => i.id).slice(0, 30).join();
  useEffect(() => {
    setFound([]);
    if (q.length < 3) return setLooking(false);
    let gone = false;
    setLooking(true);
    const t = setTimeout(async () => {
      const ids = chatIds.split(",").filter(Boolean);
      const search = (id) => api.get(`/messages/search/${id}?q=${encodeURIComponent(q)}&limit=5`).then((r) => (r.messages || []).map((m) => ({ ...m, convId: id }))).catch(() => []);
      for (let i = 0; i < ids.length && !gone; i += 5) {
        const got = (await Promise.all(ids.slice(i, i + 5).map(search))).flat();
        if (!gone && got.length) setFound((f) => [...f, ...got].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 40));
      }
      if (!gone) setLooking(false);
    }, 450);
    return () => { gone = true; clearTimeout(t); };
  }, [q, chatIds]);

  const openItem = (item) => (item.kind === "community" ? setSheet({ community: item.id }) : onSelectChat?.(item.id));
  const pickNew = (fn) => () => { closeNewChat(); fn(); };
  const toSelf = async () => {
    try { onSelectChat?.(addConversation((await api.post("/extras/self")).conversation)); } catch (err) { toast(err.message); }
  };
  const create = [
    ...(canGroup ? [["New group", Users, () => setSheet({ make: "group" })], ["New community", Megaphone, () => setSheet({ make: "community" })], ["New channel", Radio, () => setSheet({ make: "channel" })]] : []),
    ["New broadcast list", Send, () => setSheet({ make: "broadcast" })],
    ...(canSelf ? [["Notes to self", BookOpen, toSelf]] : []),
    ...(canLink ? [["Call link", Link2, () => setSheet({ make: "call" })]] : [])
  ];

  const MessageTick = ({ status }) => {
    if (["read", "seen"].includes(status)) return <CheckCheck className="w-3.5 h-3.5 text-sky-500 flex-shrink-0" />;
    if (status === "delivered") return <CheckCheck className="w-3.5 h-3.5 text-light-muted dark:text-dark-muted flex-shrink-0" />;
    if (status === "sending") return <Clock className="w-3 h-3 text-light-muted dark:text-dark-muted flex-shrink-0" />;
    return <Check className="w-3.5 h-3.5 text-light-muted dark:text-dark-muted flex-shrink-0" />;
  };

  const renderMessagePreview = (msg, item) => {
    const typing = typingIndicators[item.id];
    if (typing) {
      const who = item.isGroup && item.members.find((m) => m.id === typing)?.displayName.split(" ")[0];
      return (
        <span className="text-primary dark:text-secondary font-medium animate-pulse text-xs">
          {who ? `${who} is typing…` : "typing…"}
        </span>
      );
    }
    const draft = store.drafts[item.id];
    if (draft && activeConversationId !== item.id) return <span className="truncate"><span className="text-rose-500 font-semibold">Draft: </span>{draft}</span>;
    if (item.kind === "community") return <span className="truncate">Tap to see its groups</span>;
    if (!msg || store.hidden[msg.id]) return null;

    const isMine = msg.senderId && msg.senderId === currentUser?.id;
    const system = msg.type === "system";
    const author = item.isGroup && item.kind !== "channel" && !isMine && !system && item.members.find((m) => m.id === msg.senderId)?.displayName.split(" ")[0];
    const icon = { image: ImageIcon, voice: Mic, file: FileText, document: FileText, call: Phone }[msg.type];
    let content;
    if (icon) {
      const Icon = icon;
      const words = { image: previewOf("image", "", msg.originalFileName).replace(/^\S+ /, ""), voice: "Voice note", call: "Call" }[msg.type] || "Document";
      content = (
        <span className="flex items-center gap-1 text-light-muted dark:text-dark-muted">
          <Icon className="w-3.5 h-3.5 text-primary flex-shrink-0" /> <span className="truncate">{msg.text && msg.type === "image" ? msg.text : words}</span>
        </span>
      );
    } else if (isHoot(msg.text)) {
      content = <span className="text-amber-600 dark:text-amber-300 font-medium">🦉 {isMine ? "You hooted" : "Hooted at you"}</span>;
    } else {
      const mine = system && isMine && msg.text?.startsWith(`${currentUser?.displayName} `);
      content = <span className="truncate">{mine ? `You ${msg.text.slice(currentUser.displayName.length + 1)}` : previewOf(msg.type, msg.text, msg.originalFileName)}</span>;
    }

    return (
      <span className="flex items-center gap-1 min-w-0 overflow-hidden">
        {isMine && !system && item.kind !== "self" && <MessageTick status={statusIn(item, msg, currentUser?.id)} />}
        {author && <span className="flex-shrink-0">{author}:</span>}
        <span className="truncate min-w-0">{content}</span>
      </span>
    );
  };

  const placeRow = (Icon, label, count, onClick) => (
    <button key={label} type="button" onClick={onClick} className="w-full flex items-center gap-3.5 px-3 py-2.5 rounded-2xl text-left hover:bg-light-bg dark:hover:bg-dark-surface">
      <span className="w-12 flex justify-center"><Icon className="w-5 h-5 text-primary dark:text-secondary" /></span>
      <span className="flex-1 text-[15px] font-semibold text-light-main dark:text-dark-main">{label}</span>
      {count > 0 && <span className="text-xs font-bold text-primary dark:text-secondary">{count}</span>}
    </button>
  );

  return (
    <div className="w-full md:w-80 lg:w-96 bg-light-surface dark:bg-dark-sidebar border-r border-light-border/70 dark:border-dark-border/70 flex flex-col h-full flex-shrink-0 select-none">
      {/* Top Header */}
      <div className="px-4 pt-5 pb-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="font-display text-[26px] leading-tight font-extrabold text-light-main dark:text-dark-main truncate">
              {greeting()}, {currentUser?.displayName?.split(" ")[0]}
            </h2>
            <p className="text-[13px] text-light-muted dark:text-dark-muted">
              {unreadCount > 0
                ? `${unreadCount} ${unreadCount === 1 ? "chat is" : "chats are"} waiting for you`
                : "You're all caught up"}
            </p>
          </div>
          {/* New Message button */}
          <button
            onClick={() => setShowNewChat((v) => !v)}
            className="dusk-fill tap-scale flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center"
            title="New Message"
            aria-label="New message"
            aria-expanded={showNewChat}
          >
            {showNewChat ? <X className="w-5 h-5" /> : <MessageSquarePlus className="w-5 h-5" />}
          </button>
        </div>

        {/* New-message friend search panel */}
        {showNewChat && (
          <div className="animate-in fade-in slide-in-from-top-2 duration-150 space-y-2">
            <div className="relative">
              <Search className="w-4 h-4 text-light-muted dark:text-dark-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search friends…"
                className="w-full pl-10 pr-9 py-2 rounded-xl bg-light-bg dark:bg-dark-bg border border-primary/50 text-base md:text-sm text-light-main dark:text-dark-main placeholder:text-light-muted dark:placeholder:text-dark-muted focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all"
              />
              <button
                onClick={closeNewChat}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-light-muted hover:text-light-main"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!userQuery && (
              <div className="grid grid-cols-2 gap-1.5">
                {create.map(([label, Icon, fn]) => (
                  <button key={label} type="button" onClick={pickNew(fn)} className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-light-bg dark:bg-dark-bg text-xs font-semibold text-light-main dark:text-dark-main text-left"><Icon className="w-4 h-4 text-primary dark:text-secondary flex-shrink-0" />{label}</button>
                ))}
              </div>
            )}

            {/* Friend results */}
            <div className="bg-light-bg dark:bg-dark-bg rounded-xl border border-light-border/60 dark:border-dark-border/60 overflow-hidden max-h-52 overflow-y-auto">
              {friends.length === 0 ? (
                <div className="py-4 text-center text-xs text-light-muted dark:text-dark-muted">
                  Add friends first to start a conversation
                </div>
              ) : friendResults.length === 0 ? (
                <div className="py-4 text-center text-xs text-light-muted dark:text-dark-muted">
                  No friends match &quot;{userQuery}&quot;
                </div>
              ) : (
                friendResults.map((friend) => (
                  <button
                    key={friend.id}
                    onClick={() => handleSelectNewUser(friend)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-light-surface dark:hover:bg-dark-surface transition-colors text-left"
                  >
                    {friend.avatar ? (
                      <img
                        src={friend.avatar}
                        alt={friend.displayName}
                        className="w-9 h-9 rounded-full object-cover flex-shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <UserRound className="w-5 h-5 text-primary" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-light-main dark:text-dark-main truncate">
                        {friend.displayName}
                      </p>
                      <p className="text-xs text-light-muted dark:text-dark-muted truncate">
                        @{friend.username}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-light-muted dark:text-dark-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chats and messages..."
            className="w-full pl-10 pr-9 py-2.5 rounded-full bg-light-bg dark:bg-dark-surface border border-transparent text-base md:text-sm text-light-main dark:text-dark-main placeholder:text-light-muted dark:placeholder:text-dark-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-light-muted hover:text-light-main"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filters */}
        {place ? (
          <button type="button" onClick={() => setPlace(null)} className="flex items-center gap-2 py-1 text-[15px] font-bold text-light-main dark:text-dark-main"><ArrowLeft className="w-5 h-5" /> {place === "archive" ? "Archived" : "Locked chats"}</button>
        ) : (
        <div className="flex gap-2 text-[13px] font-semibold overflow-x-auto no-scrollbar -mx-4 px-4">
          {lists.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              aria-pressed={tab.id === t.id}
              className={`px-3.5 py-1.5 rounded-full transition-colors whitespace-nowrap flex-shrink-0 ${
                tab.id === t.id
                  ? "bg-light-main dark:bg-dark-main text-white dark:text-dark-bg"
                  : "bg-light-bg dark:bg-dark-surface text-light-muted dark:text-dark-muted hover:text-light-main dark:hover:text-dark-main"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        )}
      </div>

      {/* Conversation Item List */}
      <PullToRefresh
        onRefresh={loadConversations}
        className="flex-1 overflow-y-auto px-2 pb-[96px] md:pb-3"
      >
        {!searchQuery && !showNewChat && !place && tab.id === "all" && <>
          <div className="-mx-2 pb-2">
            <AwakeRow friends={friends} onPick={handleSelectNewUser} />
          </div>
          {lockedChats.length > 0 && placeRow(Lock, "Locked chats", 0, () => setSheet({ unlock: true }))}
          {archivedChats.length > 0 && placeRow(Archive, "Archived", archivedChats.filter(waiting).length, () => setPlace("archive"))}
          {Object.keys(store.starred).length > 0 && placeRow(Star, "Starred messages", 0, () => setSheet({ starred: true }))}
          {store.broadcasts.map((b) => <React.Fragment key={b.id}>{placeRow(Megaphone, b.name, 0, () => setSheet({ broadcast: b.id }))}</React.Fragment>)}
        </>}
        {conversationsLoading ? (
          <div className="flex items-center justify-center py-12 gap-2 text-light-muted dark:text-dark-muted">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span className="text-sm">Loading chats…</span>
          </div>
        ) : filtered.length === 0 && (found.length || looking) ? null : filtered.length === 0 ? (
          <div className="p-8 text-center text-light-muted dark:text-dark-muted">
            <Owl size={84} className="mx-auto mb-4" />
            <p className="text-sm font-semibold text-light-main dark:text-dark-main">
              {conversations.length === 0
                ? "No conversations yet"
                : searchQuery ? "Nothing matches that" : tab.id === "unread" ? "Nothing unread" : tab.id === "pinned" ? "No pinned chats" : "Nothing here yet"}
            </p>
            <p className={`text-xs mt-1 ${conversations.length === 0 ? "" : "hidden"}`}>
              Click the{" "}
              <span className="text-primary font-semibold">
                <MessageSquarePlus className="w-3.5 h-3.5 inline" />
              </span>{" "}
              button to find someone to chat with.
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const isSelected   = activeConversationId === item.id;
            const isTypingNow  = typingIndicators[item.id] || false;
            return (
              <ChatRow
                key={item.id}
                onOpen={(e) => {
                  triggerRipple(e);
                  haptic.light();
                  openItem(item);
                }}
                onHold={() => setHeld(item)}
                onSwipe={place === "locked" ? undefined : () => archiveChat(item.id, !isArchived(item))}
                swipeIcon={place === "archive" ? ArchiveRestore : Archive}
                className={`ripple-surface flex items-center gap-3.5 px-3 py-3 rounded-2xl cursor-pointer transition-colors relative active:scale-[0.985] ${
                  isSelected
                    ? "bg-primary/15 dark:bg-primary/20"
                    : "bg-light-surface dark:bg-dark-sidebar hover:bg-light-bg dark:hover:bg-dark-surface"
                }`}
              >
                <Avatar
                  src={item.friend.avatar}
                  alt={item.friend.displayName}
                  size={48}
                  isOnline={item.friend.isOnline}
                  showStatus={item.kind === "direct"}
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`text-[15px] truncate text-light-main dark:text-dark-main ${
                        waiting(item) ? "font-bold" : "font-semibold"
                      }`}
                    >
                      {item.friend.displayName}
                    </span>
                    <span className="text-[11px] text-light-muted dark:text-dark-muted flex-shrink-0 ml-2">
                      {listTime(item)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className={`truncate text-[13px] flex-1 min-w-0 ${
                      item.unreadCount > 0
                        ? "text-light-main dark:text-dark-main font-medium"
                        : "text-light-muted dark:text-dark-muted"
                    }`}>
                      {renderMessagePreview(item.lastMessage, item)}
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {isMuted(item.id, store.muted) && <BellOff className="w-3.5 h-3.5 text-light-muted dark:text-dark-muted" aria-label="Muted" />}
                      {item.pinned && <Pin className="w-3.5 h-3.5 text-primary fill-primary/30" />}
                      {isTypingNow && !item.unreadCount ? (
                        <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                      ) : item.unreadCount > 0 ? (
                        <span className="dusk-fill min-w-[22px] text-center px-1.5 py-0.5 rounded-full text-[11px] font-bold">
                          {item.unreadCount}
                        </span>
                      ) : store.unread[item.id] ? <span className="dusk-fill w-3 h-3 rounded-full" aria-label="Marked as unread" /> : null}
                    </div>
                  </div>
                </div>
              </ChatRow>
            );
          })
        )}
        {q.length >= 3 && (found.length > 0 || looking) && (
          <div className="pt-3">
            <p className="px-3 pb-1 text-xs font-bold text-light-muted dark:text-dark-muted flex items-center gap-2">Messages {looking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}</p>
            {found.map((m) => {
              const conv = open.find((i) => i.id === m.convId);
              return conv && (
                <button key={m._id || m.id} type="button" onClick={() => jumpInto(m.convId, m._id || m.id)} className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-light-bg dark:hover:bg-dark-surface">
                  <span className="flex justify-between gap-2"><span className="text-sm font-semibold text-light-main dark:text-dark-main truncate">{conv.friend.displayName}</span><span className="text-[11px] text-light-muted dark:text-dark-muted flex-shrink-0">{new Date(m.createdAt).toLocaleDateString([], { day: "numeric", month: "short" })}</span></span>
                  <span className="block text-[13px] text-light-muted dark:text-dark-muted truncate">{previewOf(m.messageType, m.content, m.originalFileName)}</span>
                </button>
              );
            })}
          </div>
        )}
      </PullToRefresh>

      {held && <RowSheet conv={conversationItems.find((c) => c.id === held.id) || held} onOpen={() => openItem(held)} onClose={() => setHeld(null)} />}
      {["group", "community", "channel"].includes(sheet?.make) && <NewGroupSheet kind={sheet.make} onClose={() => setSheet(null)} />}
      {sheet?.make === "broadcast" && <BroadcastEditor onClose={() => setSheet(null)} onDone={(b) => setTimeout(() => setSheet({ broadcast: b.id }), 60)} />}
      {sheet?.make === "call" && <NewCallLink onClose={() => setSheet(null)} />}
      {sheet?.broadcast && <BroadcastSheet id={sheet.broadcast} onClose={() => setSheet(null)} />}
      {sheet?.community && <CommunitySheet id={sheet.community} onClose={() => setSheet(null)} />}
      {sheet?.starred && <StarredSheet onClose={() => setSheet(null)} onJump={(m) => { setSheet(null); setTimeout(() => jumpInto(m.convId, m.id), 60); }} />}
      {sheet?.unlock && <UnlockSheet onOpen={() => setPlace("locked")} onClose={() => setSheet(null)} />}
    </div>
  );
};

export default ConversationList;
