// client/src/context/ChatContext.jsx
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSocket } from "./SocketContext";
import api from "../api/client";
import { getNotifSettings } from "../pages/Settings";
import { setActiveConvId, setChats } from "../utils/activeConv";
import { native, syncNativePrefs } from "../utils/native";
import { hasFeature, loadFeatures, useFeature } from "../utils/features";
import { getStore, updateStore, setStoreUser, useChatStore, toggleFlag, hideMessages, expiresAt, sentWhileBlocked, setBlocked, isBlocked } from "../utils/chatStore";
import { startPrefsSync } from "../utils/prefsSync";
import { toast } from "../utils/toast";
import { isForwarded, markForwarded, pinText, previewOf, richOfMessage, stripForward, timerText, UNPIN_TEXT, voteText, RSVPS } from "../utils/rich";

export const ChatContext = createContext();

// Stored value that means "use the theme gradient" (kept from the first version)
export const DEFAULT_BUBBLE = "#50638F";
export const bubbleStyle = (color) =>
  color && color.toUpperCase() !== DEFAULT_BUBBLE
    ? { backgroundColor: color }
    : { backgroundImage: "linear-gradient(135deg, var(--grad-from), var(--grad-to))" };

export const PRESET_BUBBLE_COLORS = [
  { id: "default",  name: "Match my theme",   color: DEFAULT_BUBBLE },
  { id: "indigo",   name: "Royal Indigo",     color: "#6366F1" },
  { id: "violet",   name: "Electric Violet",  color: "#7657F6" },
  { id: "rose",     name: "Soft Blush",       color: "#EC4899" },
  { id: "emerald",  name: "Fresh Mint",       color: "#10B981" },
  { id: "amber",    name: "Warm Amber",       color: "#F59E0B" },
  { id: "cyan",     name: "Sky Cyan",         color: "#0EA5E9" }
];

export const PRESET_WALLPAPERS = [
  { id: "none",           name: "Their Colours",   bgClass: "bg-light-bg dark:bg-dark-bg",                                                                                                                                                                                       preview: "#F1F0F6" },
  { id: "mesh-soft",      name: "Soft Lavender",   bgClass: "bg-gradient-to-br from-[#EAE6F8] via-[#F4F3FB] to-[#E3E8F8] dark:from-[#1C1636] dark:via-[#100D1E] dark:to-[#1A1B3A]",                                                                                             preview: "linear-gradient(135deg, #EAE6F8, #E3E8F8)" },
  { id: "gradient-sunset", name: "Pastel Dusk",    bgClass: "bg-gradient-to-tr from-[#FBE8E8] via-[#F6EEFA] to-[#E5ECF9] dark:from-[#321A2C] dark:via-[#15101F] dark:to-[#12203A]",                                                                                             preview: "linear-gradient(135deg, #FBE8E8, #E5ECF9)" },
  { id: "dots-minimal",   name: "Subtle Grid",     bgClass: "bg-light-bg dark:bg-dark-bg bg-[radial-gradient(#CBD5E1_1px,transparent_1px)] dark:bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:16px_16px]",                                                   preview: "#F1F0F6 radial-gradient(#94a3b8 1px, transparent 1px) 0 0 / 12px 12px" },
  { id: "dark-mesh",      name: "Midnight Flow",   bgClass: "bg-gradient-to-br from-[#1C2237] via-[#161B29] to-[#252E4A]",                                                                                                                                                       preview: "linear-gradient(135deg, #1C2237, #252E4A)" }
];

// ── Helpers ──────────────────────────────────────────────────────────────────

const formatMessageDate = (dateStr) => {
  const d = new Date(dateStr);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", {
    month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" })
  });
};

export const mapMessage = (msg) => ({
  id:               (msg._id || msg.id)?.toString(),
  senderId:         (msg.sender?._id || msg.sender)?.toString(),
  senderName:       msg.sender?.displayName || "",
  senderAvatar:     msg.sender?.profilePicture || "",
  type:             msg.messageType || "text",
  text:             stripForward(msg.content || ""),
  forwarded:        Boolean(msg.forwarded) || isForwarded(msg.content),
  silent:           Boolean(msg.silent),
  mentions:         (msg.mentions || []).map(String),
  mentionsAll:      Boolean(msg.mentionsAll),
  viewOnce:         msg.viewOnce?.kind ? { kind: msg.viewOnce.kind, openedBy: (msg.viewOnce.openedBy || []).map(String) } : null,
  statusReply:      msg.statusReply?.type ? msg.statusReply : null,
  expiresAtMs:      msg.expiresAt ? new Date(msg.expiresAt).getTime() : 0,
  timestamp:        new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  date:             formatMessageDate(msg.createdAt),
  createdAtMs:      new Date(msg.createdAt).getTime(),
  status:           msg.status === "seen" ? "read" : msg.status,
  // Media fields
  mediaUrl:         msg.mediaUrl         || null,
  originalFileName: msg.originalFileName || null,
  fileSize:         msg.fileSize         || null,
  mimeType:         msg.mimeType         || null,
  // Legacy fields kept for backward compat with old mock messages
  fileName:         msg.fileName        || msg.originalFileName || null,
  voiceDuration:    msg.voiceDuration   || null,
  reactions:        (msg.reactions || []).map(r => ({
    userId: (r.userId?._id || r.userId)?.toString(),
    emoji:  r.emoji
  })),
  replyTo: msg.replyTo?.messageId ? {
    messageId:   msg.replyTo.messageId?.toString(),
    senderId:    msg.replyTo.senderId?.toString(),
    senderName:  msg.replyTo.senderName  || "",
    content:     msg.replyTo.content     || "",
    messageType: msg.replyTo.messageType || "text",
    mediaUrl:    msg.replyTo.mediaUrl    || null
  } : null,
  editedAt:           msg.editedAt           || null,
  deletedForEveryone: msg.deletedForEveryone || false,
  callData:           msg.callData           || null,
  locationData:       msg.locationData       || null
});

const DEFAULT_AVATAR = "";

const mapPerson = (p) => ({
  id:          (p._id || p.id || p)?.toString(),
  displayName: p.displayName || "Someone",
  username:    p.username || "",
  avatar:      p.profilePicture || p.avatar || DEFAULT_AVATAR,
  bio:         p.bio || "",
  isOnline:    p.isOnline || false,
  lastSeenAt:  p.lastSeenAt || null,
  statusText:  p.isOnline ? "Active now" : "Offline"
});

const lastMessageOf = (raw) =>
  raw && typeof raw === "object" && raw.createdAt
    ? {
        id:        raw._id?.toString(),
        text:      raw.deletedForEveryone ? "🚫 Deleted message" : raw.content || "",
        type:      raw.deletedForEveryone ? "text" : raw.messageType || "text",
        timestamp: new Date(raw.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        atMs:      new Date(raw.createdAt).getTime(),
        status:    raw.status || "sent",
        originalFileName: raw.originalFileName || null,
        senderId:  (raw.sender?._id || raw.sender)?.toString() || null
      }
    : null;

const GROUP_KINDS = ["group", "community", "channel"];

const describeGroup = (c) =>
  c.kind === "channel" ? `${c.memberCount} ${c.memberCount === 1 ? "follower" : "followers"}`
    : c.kind === "community" ? "Community"
    : `${c.memberCount} ${c.memberCount === 1 ? "person" : "people"}`;

const mapConversation = (conv, currentUserId) => {
  const kind = conv.kind || "direct";
  const me = currentUserId?.toString();
  const id = (conv._id || conv.id)?.toString();
  const people = (conv.participants || []).map((p) => (typeof p === "object" && p.displayName ? mapPerson(p) : { id: (p?._id || p)?.toString() }));
  const isGroup = GROUP_KINDS.includes(kind);
  const lastAt = conv.lastMessageAt || conv.updatedAt || conv.createdAt;

  let extra;
  let participant;
  let participantId = null;
  if (isGroup) {
    const byId = new Map(people.map((p) => [p.id, p]));
    const members = (conv.members || []).map((m) => {
      const uid = (m.user?._id || m.user)?.toString();
      return { displayName: "Someone", avatar: "", username: "", ...byId.get(uid), id: uid, role: m.role,
        joinedAtMs: +new Date(m.joinedAt), deliveredAtMs: +new Date(m.deliveredAt), seenAtMs: +new Date(m.seenAt) };
    });
    const memberCount = conv.memberCount || members.length;
    const myRole = conv.myRole || members.find((m) => m.id === me)?.role;
    extra = {
      members, memberCount, myRole, isAdmin: ["owner", "admin"].includes(myRole),
      name: conv.name, description: conv.description || "", settings: conv.settings || {}, inviteCode: conv.inviteCode || null,
      community: conv.community?.toString() || null, joinRequests: (conv.joinRequests || []).map(mapPerson)
    };
    participant = { id, displayName: conv.name, username: "", avatar: conv.photo || "", bio: conv.description || "", isOnline: false, statusText: describeGroup({ kind, memberCount }) };
  } else if (kind === "self") {
    participant = { ...(people[0] || {}), id: me, displayName: "Notes to self", isOnline: false, statusText: "Only you can see this" };
  } else {
    const other = people.find((p) => p.id !== me);
    if (!other) return null;
    participantId = other.id;
    participant = other.displayName ? other : null;
  }

  return {
    id, kind, isGroup, participantId, participant, ...extra,
    disappearSecs: conv.disappearSecs || 0,
    pinned:       conv.pinned || false,
    unreadCount:  conv.unreadCount || 0,
    updatedAt:    lastAt ? new Date(lastAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Just now",
    updatedAtMs:  lastAt ? new Date(lastAt).getTime() : 0,
    messages:     [],   // populated on demand via messages state
    lastMessage:  lastMessageOf(conv.lastMessage)
  };
};

/** What a reply carries about the message it answers. */
export const quoteOf = (m, myName) => ({
  messageId: m.id, senderId: m.senderId, senderName: m.senderName || myName || "Someone",
  content: m.type && m.type !== "text" ? m.text || "" : previewOf("text", m.text), messageType: m.type || "text", mediaUrl: m.mediaUrl || null
});

/** Sent, delivered or read. In a group: only when everybody has it. */
export const statusIn = (conversation, message, myId) => {
  if (!conversation?.isGroup || !["sent", "delivered", "read", "seen"].includes(message?.status)) return message?.status;
  const at = message.createdAtMs || message.atMs;
  const others = conversation.members.filter((m) => m.id !== myId && m.joinedAtMs <= at);
  if (conversation.kind === "channel" || !others.length) return "sent";
  if (others.every((m) => m.seenAtMs >= at)) return "read";
  return others.every((m) => m.deliveredAtMs >= at) ? "delivered" : "sent";
};

// Votes and answers are counted on their poll or event instead of shown
const isTally = (m) => ["vote", "rsvp"].includes(richOfMessage(m)?.kind);

let lastTempId = 0;
const newTempId = () => { lastTempId = Math.max(lastTempId + 1, Date.now() * 100); return lastTempId; };

// Is an ID a MongoDB ObjectId (24 hex chars)?
const isObjectId = (id) => typeof id === "string" && /^[0-9a-f]{24}$/.test(id);

// ── Provider ──────────────────────────────────────────────────────────────────

export const ChatProvider = ({ children, initialUser }) => {
  const { socket, onlineUserIds } = useSocket();

  // ── Current user ────────────────────────────────────────────────────────────
  const [currentUser, setCurrentUser] = useState(() => {
    if (initialUser) return initialUser;
    try {
      const saved = localStorage.getItem("murmur-profile");
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });

  useEffect(() => {
    if (initialUser) {
      setCurrentUser(initialUser);
      try { localStorage.setItem("murmur-profile", JSON.stringify(initialUser)); }
      catch (e) { console.warn("Failed syncing profile", e); }
    }
  }, [initialUser?.id]);

  setStoreUser(currentUser?.id);
  const hidden = useChatStore((st) => st.hidden);
  const timers = useChatStore((st) => st.timers);
  const blockedPeople = useChatStore((st) => st.blocked);
  const canSyncPrefs = useFeature("prefs");
  const canBlock = useFeature("block");
  useEffect(() => { loadFeatures(); }, []);

  // Messages picked for forwarding, starring or deleting together
  const [selectedIds, setSelectedIds] = useState([]);
  const toggleSelected = useCallback((id) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), []);
  const clearSelected = useCallback(() => setSelectedIds([]), []);

  // ── Real-API conversations + messages (seeded from localStorage cache for instant load) ──
  const [conversations, setConversations] = useState(() => {
    try {
      const uid = initialUser?.id;
      if (!uid) return [];
      const cached = localStorage.getItem(`murmur-cache-convs-${uid}`);
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [messages, setMessages] = useState({});               // { convId: Message[] }
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [typingIndicators, setTypingIndicators] = useState({}); // { convId: boolean }
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const clearReplyingTo = useCallback(() => setReplyingTo(null), []);

  const socketRef = useRef(socket);
  socketRef.current = socket;
  const [openedUnread, setOpenedUnread] = useState(0); // how many were waiting when the chat was opened
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  useEffect(() => { setChats(conversations); syncNativePrefs(); }, [conversations]);
  const typingClearRef = useRef({});

  // Read receipts off: older servers have no quiet way to say it, so nothing is sent
  const markSeen = useCallback((conversationId) => {
    const quiet = !getNotifSettings().readReceipts;
    if (quiet && !hasFeature("prefs")) return;
    socketRef.current?.emit("mark_message_seen", { conversationId, ...(quiet && { quiet: true }) });
  }, []);

  /** Mark a chat as read without opening it. */
  const markChatRead = useCallback((conversationId) => {
    if (getStore().unread[conversationId]) toggleFlag("unread", conversationId, false);
    setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)));
    markSeen(conversationId);
  }, [markSeen]);

  // Pins and the disappearing timer are messages; remember what they say
  const noteSpecials = useCallback((convId, list) => {
    const pins = {};
    const found = [];
    for (const m of list) {
      const rich = m.deletedForEveryone ? null : richOfMessage(m);
      if (rich?.kind === "pin" || rich?.kind === "unpin") {
        pins[m.id] = {
          target: m.replyTo.messageId, at: m.createdAtMs, by: m.senderId, until: rich.kind === "pin" ? m.createdAtMs + rich.secs * 1000 : 0,
          preview: previewOf(m.replyTo.messageType, m.replyTo.content), from: m.replyTo.senderName
        };
      } else if (rich?.kind === "timer") found.push({ id: m.id, at: m.createdAtMs, secs: rich.secs });
    }
    if (!found.length && !Object.keys(pins).length) return;
    updateStore((st) => {
      const known = (st.timers[convId] || []).filter((t) => !found.some((f) => f.id === t.id));
      return {
        pinEvents: { ...st.pinEvents, [convId]: { ...st.pinEvents[convId], ...pins } },
        timers: { ...st.timers, [convId]: [...known, ...found].sort((a, b) => a.at - b.at).slice(-20) }
      };
    });
  }, []);

  // Ref so async socket callbacks always read the latest active conv id
  const activeConversationIdRef = useRef(activeConversationId);
  useEffect(() => {
    activeConversationIdRef.current = activeConversationId;
  }, [activeConversationId]);

  // ── Friend system state (seeded from localStorage cache, synced from API) ────
  const [friends, setFriends] = useState(() => {
    try {
      const uid = initialUser?.id;
      if (!uid) return [];
      const cached = localStorage.getItem(`murmur-cache-friends-${uid}`);
      return cached ? JSON.parse(cached) : [];
    } catch { return []; }
  });
  const [friendRequests, setFriendRequests] = useState([]);
  const [sentRequests, setSentRequests] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(false);

  // ── Chat theme customization (persisted) ─────────────────────────────────────
  const [chatCustomization, setChatCustomization] = useState(() => {
    try {
      const saved = localStorage.getItem("murmur-chat-theme");
      return saved ? JSON.parse(saved) : { bubbleColor: DEFAULT_BUBBLE, wallpaperId: "none", customWallpaperUrl: "" };
    } catch { return { bubbleColor: DEFAULT_BUBBLE, wallpaperId: "none", customWallpaperUrl: "" }; }
  });

  // ── Persist localStorage (friends/theme) ─────────────────────────────────────
  useEffect(() => {
    try { localStorage.setItem("murmur-chat-theme", JSON.stringify(chatCustomization)); }
    catch (e) { console.warn("Failed saving chat customization", e); }
  }, [chatCustomization]);

  useEffect(() => {
    try { localStorage.setItem("murmur-profile", JSON.stringify(currentUser)); }
    catch (e) { console.warn("Failed saving user profile", e); }
  }, [currentUser]);

  useEffect(() => (socket && canSyncPrefs ? startPrefsSync(socket) : undefined), [socket, canSyncPrefs, currentUser?.id]);

  // The server's block list is the real one; the copy here is what the screens read
  useEffect(() => {
    if (!socket || !canBlock) return;
    const sync = () => api.get("/extras/blocked").then(({ blocked }) => {
      const ids = new Set(blocked.map((b) => b.id));
      ids.forEach((id) => { if (!isBlocked(id)) setBlocked(id, true); });
      Object.keys(getStore().blocked).forEach((id) => { if (isBlocked(id) && !ids.has(id)) setBlocked(id, false); });
    }).catch(() => {});
    sync();
    socket.on("blocked_changed", sync);
    return () => socket.off("blocked_changed", sync);
  }, [socket, canBlock]);

  // Friends/requests are now backed by the API — no localStorage persistence needed

  // ── Load conversations from API ───────────────────────────────────────────────
  const loadConversations = useCallback(async () => {
    if (!currentUser?.id) return;
    // Only show spinner when we have nothing cached yet
    if (conversations.length === 0) setConversationsLoading(true);
    try {
      const data = await api.get("/conversations?v=2");
      const mapped = (data.conversations || [])
        .map((c) => mapConversation(c, currentUser.id))
        .filter(Boolean);
      setConversations(mapped);
      // Tell the groups we have received what was sent while we were away
      mapped.forEach((c) => {
        if (c.isGroup && c.unreadCount && c.lastMessage?.id) {
          socketRef.current?.emit("message_delivery_ack", { messageId: c.lastMessage.id, conversationId: c.id });
        }
      });
      try {
        localStorage.setItem(`murmur-cache-convs-${currentUser.id}`, JSON.stringify(mapped));
      } catch {}
    } catch (err) {
      console.error("[ChatContext] loadConversations:", err.message);
    } finally {
      setConversationsLoading(false);
    }
  }, [currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // ── Load friends & requests from API ──────────────────────────────────────────
  const loadFriends = useCallback(async () => {
    if (!currentUser?.id) return;
    if (friends.length === 0) setFriendsLoading(true);
    try {
      const [friendsData, receivedData, sentData] = await Promise.all([
        api.get("/friends"),
        api.get("/friends/requests/received"),
        api.get("/friends/requests/sent")
      ]);
      const apiFriends  = friendsData.friends || [];
      const apiRequests = receivedData.requests || [];
      const apiSent     = sentData.requests || [];

      setFriends(apiFriends);
      try {
        localStorage.setItem(`murmur-cache-friends-${currentUser.id}`, JSON.stringify(apiFriends));
      } catch {}
      // Merge: keep any socket-added entries the API might not yet know about
      setFriendRequests((prev) => {
        const ids = new Set(apiRequests.map((r) => r.id));
        const socketOnly = prev.filter((r) => !ids.has(r.id));
        return [...apiRequests, ...socketOnly];
      });
      setSentRequests((prev) => {
        const ids = new Set(apiSent.map((r) => r.id));
        const socketOnly = prev.filter((r) => !ids.has(r.id));
        return [...apiSent, ...socketOnly];
      });
    } catch (err) {
      console.error("[ChatContext] loadFriends:", err.message);
    } finally {
      setFriendsLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  // ── Sync online status (conversations + friends) from socket ─────────────────
  useEffect(() => {
    setConversations((prev) =>
      prev.map((c) => {
        if (!c.participant) return c;
        const isNowOnline = onlineUserIds.has(c.participant.id);
        if (c.participant.isOnline === isNowOnline) return c;
        return {
          ...c,
          participant: {
            ...c.participant,
            isOnline:   isNowOnline,
            statusText: isNowOnline ? "Active now" : "Offline"
          }
        };
      })
    );
    setFriends((prev) =>
      prev.map((f) => {
        const isNowOnline = onlineUserIds.has(f.id);
        if (f.isOnline === isNowOnline) return f;
        return { ...f, isOnline: isNowOnline, statusText: isNowOnline ? "Active now" : "Offline" };
      })
    );
  }, [onlineUserIds]);

  // ── Socket event handlers ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (rawMsg) => {
      const convId    = rawMsg.conversationId?.toString();
      const myId      = currentUser?.id?.toString();
      if (!convId) return;

      const mapped = mapMessage(rawMsg);
      const isActiveConv = convId === activeConversationIdRef.current;
      const isMine = (rawMsg.sender?._id || rawMsg.sender)?.toString() === myId;

      noteSpecials(convId, [mapped]);
      const rich = richOfMessage(mapped);
      const quietly = isMine || mapped.silent || isTally(mapped) || mapped.type === "system" || sentWhileBlocked(mapped.senderId, mapped.createdAtMs);
      // A chat we don't have yet, or one that was cleared
      if (!conversationsRef.current.some((c) => c.id === convId)) loadConversations();
      if (!quietly && !getStore().keepArchived && getStore().archived[convId]) toggleFlag("archived", convId, false);

      setMessages((prev) => {
        const existing = prev[convId];
        // Not opened yet: the whole chat is fetched when it is
        if (!existing) return prev;
        // Replace optimistic temp message if tempId matches
        if (rawMsg.tempId !== null && rawMsg.tempId !== undefined) {
          const tempId = `temp_${rawMsg.tempId}`;
          const idx = existing.findIndex((m) => m.id === tempId);
          if (idx >= 0) {
            const updated = existing.filter((m) => m.id !== mapped.id);
            updated[updated.findIndex((m) => m.id === tempId)] = mapped;
            return { ...prev, [convId]: updated };
          }
        }
        if (existing.some((m) => m.id === mapped.id)) return prev;
        return { ...prev, [convId]: [...existing, mapped] };
      });

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          return {
            ...c,
            ...(rich?.kind === "timer" && { disappearSecs: rich.secs }),
            unreadCount: isActiveConv && document.visibilityState === "visible" ? 0 : quietly ? c.unreadCount : c.unreadCount + 1,
            ...((mapped.silent && mapped.type !== "system") || isTally(mapped) ? {} : { lastMessage: lastMessageOf(rawMsg) }),
            ...(!isTally(mapped) && { updatedAt: mapped.timestamp, updatedAtMs: Date.now() })
          };
        })
      );

      // Auto-start live location tracking when our own live location message is confirmed
      if (isMine && rawMsg.messageType === "location" && rawMsg.locationData?.isLive && !rawMsg.locationData?.stopped) {
        const ref = liveLocRef.current;
        // Only start if not already tracking this message
        if (ref.messageId !== mapped.id) {
          startLiveLocationTracking(mapped.id, convId, rawMsg.locationData.duration || 0);
        }
      }

      // Emit delivery ack for messages from others (not my own messages)
      if (!isMine && mapped.id && rawMsg.status !== "seen") {
        socket?.emit("message_delivery_ack", { messageId: mapped.id, conversationId: convId });
      }

      // Auto-mark as seen if this conversation is currently open and read receipts enabled
      if (!isMine && isActiveConv && document.visibilityState === "visible") markSeen(convId);
    };

    // Single message marked delivered
    const handleMessageDelivered = ({ messageId, conversationId }) => {
      const convId = conversationId?.toString();
      if (!convId) return;
      setMessages((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === messageId && m.status === "sent" ? { ...m, status: "delivered" } : m
        )
      }));
      // If this is the last message, update the conversation's lastMessage status too
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId && c.lastMessage?.status === "sent"
            ? { ...c, lastMessage: { ...c.lastMessage, status: "delivered" } }
            : c
        )
      );
    };

    // Bulk delivery (reconnect scenario) — array of { messageId, conversationId }
    const handleMessagesDelivered = ({ deliveries }) => {
      if (!Array.isArray(deliveries)) return;
      const updatedConvIds = new Set();
      setMessages((prev) => {
        const next = { ...prev };
        for (const { messageId, conversationId } of deliveries) {
          const convId = conversationId?.toString();
          if (!convId || !next[convId]) continue;
          const updated = next[convId].map((m) =>
            m.id === messageId && m.status === "sent" ? { ...m, status: "delivered" } : m
          );
          if (updated !== next[convId]) {
            next[convId] = updated;
            updatedConvIds.add(convId);
          }
        }
        return next;
      });
      // Also update conversation-list ticks for the last message
      if (updatedConvIds.size > 0) {
        setConversations((prev) =>
          prev.map((c) =>
            updatedConvIds.has(c.id) && c.lastMessage?.status === "sent"
              ? { ...c, lastMessage: { ...c.lastMessage, status: "delivered" } }
              : c
          )
        );
      }
    };

    const handleMessageSeen = ({ conversationId }) => {
      const convId = conversationId?.toString();
      setMessages((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.status !== "read" ? { ...m, status: "read" } : m
        )
      }));
      // Update lastMessage status in conversation list so tick turns blue
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId && c.lastMessage
            ? { ...c, lastMessage: { ...c.lastMessage, status: "seen" } }
            : c
        )
      );
    };

    // Holds who is typing; clears itself if their phone never says they stopped
    const handleUserTyping = ({ conversationId, userId }) => {
      if (isBlocked(userId)) return;
      setTypingIndicators((prev) => ({ ...prev, [conversationId]: userId || true }));
      clearTimeout(typingClearRef.current[conversationId]);
      typingClearRef.current[conversationId] = setTimeout(() => setTypingIndicators((prev) => ({ ...prev, [conversationId]: false })), 8000);
    };

    // ── Groups ────────────────────────────────────────────────────────────────
    const handleGroupUpdated = (raw) => {
      const next = mapConversation(raw, currentUser?.id);
      if (!next) return;
      setConversations((prev) => {
        const old = prev.find((c) => c.id === next.id);
        if (!old) return [next, ...prev];
        return prev.map((c) => (c.id === next.id ? { ...next, unreadCount: c.unreadCount, pinned: c.pinned, lastMessage: c.lastMessage, updatedAtMs: c.updatedAtMs, updatedAt: c.updatedAt } : c));
      });
      socket.emit("join_conversation", next.id);
    };
    const handleGroupRemoved = ({ conversationId }) => {
      const gone = conversationsRef.current.find((c) => c.id === conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setMessages((prev) => { const next = { ...prev }; delete next[conversationId]; return next; });
      if (gone && activeConversationIdRef.current === conversationId) {
        toast(`You're no longer in ${gone.name}`);
        window.dispatchEvent(new CustomEvent("murmur-chat-gone", { detail: conversationId }));
      }
    };
    const handleGroupProgress = ({ conversationId, userId, deliveredAt, seenAt }) => {
      setConversations((prev) => prev.map((c) => (c.id !== conversationId ? c : {
        ...c, members: c.members?.map((m) => (m.id === userId ? { ...m, deliveredAtMs: +new Date(deliveredAt), seenAtMs: +new Date(seenAt) } : m))
      })));
    };
    const handleViewOnceOpened = ({ messageId, conversationId, userId }) => {
      setMessages((prev) => (!prev[conversationId] ? prev : {
        ...prev,
        [conversationId]: prev[conversationId].map((m) => (m.id === messageId && m.viewOnce && !m.viewOnce.openedBy.includes(userId)
          ? { ...m, viewOnce: { ...m.viewOnce, openedBy: [...m.viewOnce.openedBy, userId] } } : m))
      }));
    };

    const handleUserStoppedTyping = ({ conversationId }) => {
      setTypingIndicators((prev) => ({ ...prev, [conversationId]: false }));
    };

    // ── Friend socket events ──────────────────────────────────────────────────
    const handleFriendRequest = (request) => {
      // Optimistic update first, then sync from API to reconcile any race conditions
      setFriendRequests((prev) => {
        if (prev.some((r) => r.id === request.id)) return prev;
        return [request, ...prev];
      });
      loadFriends();
    };

    const handleFriendAccepted = ({ friend }) => {
      // Move from sentRequests to friends
      setSentRequests((prev) => prev.filter((r) => r.userId !== friend?.id));
      setFriends((prev) => {
        if (prev.some((f) => f.id === friend?.id)) return prev;
        return [friend, ...prev];
      });
    };

    const handleMessageReaction = ({ messageId, conversationId, reactions }) => {
      const convId = conversationId?.toString();
      setMessages((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === messageId ? { ...m, reactions } : m
        )
      }));
    };

    const handleMessageEdited = ({ messageId, conversationId, content, editedAt }) => {
      const convId = conversationId?.toString();
      setConversations((prev) => prev.map((c) => (c.id === convId && c.lastMessage?.id === messageId
        ? { ...c, lastMessage: { ...c.lastMessage, text: content } } : c)));
      setMessages((prev) => ({
        ...prev,
        [convId]: (prev[convId] || []).map((m) =>
          m.id === messageId ? { ...m, text: content, editedAt } : m
        )
      }));
    };

    const handleMessageDeleted = ({ messageId, conversationId, deletedForEveryone, byAdmin }) => {
      const convId = conversationId?.toString();
      setConversations((prev) => prev.map((c) => (c.id === convId && c.lastMessage?.id === messageId
        ? { ...c, lastMessage: { ...c.lastMessage, type: "text", text: "🚫 Deleted message" } } : c)));
      if (deletedForEveryone) {
        // Show "deleted" placeholder instead of removing
        setMessages((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).map((m) =>
            m.id === messageId ? { ...m, deletedForEveryone: true, byAdmin, text: "", mediaUrl: null } : m
          )
        }));
      } else {
        setMessages((prev) => ({
          ...prev,
          [convId]: (prev[convId] || []).filter((m) => m.id !== messageId)
        }));
      }
    };

    // ── Live location handlers ────────────────────────────────────────────────
    const handleLocationUpdated = ({ messageId, lat, lng }) => {
      setMessages((prev) => {
        const next = {};
        for (const [cid, msgs] of Object.entries(prev)) {
          next[cid] = msgs.map((m) =>
            m.id === messageId
              ? { ...m, locationData: { ...m.locationData, lat, lng } }
              : m
          );
        }
        return next;
      });
    };

    const handleLocationStopped = ({ messageId }) => {
      setMessages((prev) => {
        const next = {};
        for (const [cid, msgs] of Object.entries(prev)) {
          next[cid] = msgs.map((m) =>
            m.id === messageId
              ? { ...m, locationData: { ...m.locationData, stopped: true } }
              : m
          );
        }
        return next;
      });
    };

    socket.on("new_message",          handleNewMessage);
    socket.on("message_delivered",    handleMessageDelivered);
    socket.on("messages_delivered",   handleMessagesDelivered);
    socket.on("message_seen",         handleMessageSeen);
    socket.on("user_typing",          handleUserTyping);
    socket.on("user_stopped_typing",  handleUserStoppedTyping);
    socket.on("friend_request",       handleFriendRequest);
    socket.on("friend_accepted",      handleFriendAccepted);
    socket.on("message_reaction",     handleMessageReaction);
    socket.on("message_edited",       handleMessageEdited);
    socket.on("message_deleted",      handleMessageDeleted);
    socket.on("location_updated",     handleLocationUpdated);
    socket.on("location_stopped",     handleLocationStopped);
    socket.on("group_updated", handleGroupUpdated);
    socket.on("group_removed", handleGroupRemoved);
    socket.on("group_progress", handleGroupProgress);
    socket.on("view_once_opened", handleViewOnceOpened);

    return () => {
      socket.off("new_message",         handleNewMessage);
      socket.off("message_delivered",   handleMessageDelivered);
      socket.off("messages_delivered",  handleMessagesDelivered);
      socket.off("message_seen",        handleMessageSeen);
      socket.off("user_typing",         handleUserTyping);
      socket.off("user_stopped_typing", handleUserStoppedTyping);
      socket.off("friend_request",      handleFriendRequest);
      socket.off("friend_accepted",     handleFriendAccepted);
      socket.off("message_reaction",    handleMessageReaction);
      socket.off("message_edited",      handleMessageEdited);
      socket.off("message_deleted",     handleMessageDeleted);
      socket.off("location_updated",    handleLocationUpdated);
      socket.off("location_stopped",    handleLocationStopped);
      socket.off("group_updated", handleGroupUpdated);
      socket.off("group_removed", handleGroupRemoved);
      socket.off("group_progress", handleGroupProgress);
      socket.off("view_once_opened", handleViewOnceOpened);
    };
  }, [socket, loadFriends, loadConversations, markSeen, noteSpecials, currentUser?.id]);

  // Re-join active conversation room when socket reconnects
  useEffect(() => {
    if (!socket || !activeConversationId) return;
    socket.emit("join_conversation", activeConversationId);
  }, [socket, activeConversationId]);

  // After a reconnect, fetch what arrived while offline; mark read only once the chat is visible
  useEffect(() => {
    if (!socket) return;
    const markActiveSeen = () => {
      const id = activeConversationIdRef.current;
      if (id && isObjectId(id) && document.visibilityState === "visible") {
        markSeen(id);
        setConversations((prev) => prev.map((c) => (c.id === id && c.unreadCount ? { ...c, unreadCount: 0 } : c)));
      }
    };
    const onReconnect = () => {
      loadFeatures();
      loadConversations();
      const id = activeConversationIdRef.current;
      if (id && isObjectId(id)) {
        socket.emit("join_conversation", id);
        loadMessages(id);
      }
      markActiveSeen();
    };
    socket.io.on("reconnect", onReconnect);
    document.addEventListener("visibilitychange", markActiveSeen);
    return () => {
      socket.io.off("reconnect", onReconnect);
      document.removeEventListener("visibilitychange", markActiveSeen);
    };
  }, [socket, loadConversations]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Load messages for a conversation ─────────────────────────────────────────
  const [olderDone, setOlderDone] = useState({}); // convId -> true when the first message is loaded
  const PAGE = 50;

  const loadMessages = useCallback(async (conversationId) => {
    if (!conversationId || !isObjectId(conversationId)) return;
    setMessagesLoading(true);
    try {
      const data = await api.get(`/messages/${conversationId}?limit=${PAGE}`);
      const mapped = (data.messages || []).map(mapMessage);
      noteSpecials(conversationId, mapped);
      if (mapped.length < PAGE) setOlderDone((prev) => ({ ...prev, [conversationId]: true }));
      setMessages((prev) => {
        const have = prev[conversationId] || [];
        // Keep pages loaded earlier, as long as nothing is missing in between, and what is still being sent
        const joined = mapped.length && have.some((m) => m.id === mapped[0].id);
        const older = joined ? have.slice(0, have.findIndex((m) => m.id === mapped[0].id)) : [];
        if (!joined && have.length && mapped.length === PAGE) setOlderDone((p) => ({ ...p, [conversationId]: false }));
        const waiting = have.filter((m) => m.status === "sending" || m.status === "failed");
        return { ...prev, [conversationId]: [...older, ...mapped, ...waiting] };
      });
    } catch (err) {
      console.error("[ChatContext] loadMessages:", err.message);
    } finally {
      setMessagesLoading(false);
    }
  }, [noteSpecials]);

  /** Load the page before the oldest message we have. Answers whether there was anything. */
  const olderBusyRef = useRef(false);
  const loadOlder = useCallback(async (conversationId) => {
    const have = messagesRef.current[conversationId];
    const oldest = have?.find((m) => m.createdAtMs);
    if (olderBusyRef.current || !oldest) return false;
    olderBusyRef.current = true;
    try {
      const { messages: found = [] } = await api.get(`/messages/${conversationId}?limit=${PAGE}&before=${encodeURIComponent(new Date(oldest.createdAtMs).toISOString())}`);
      const mapped = found.map(mapMessage);
      noteSpecials(conversationId, mapped);
      if (mapped.length < PAGE) setOlderDone((prev) => ({ ...prev, [conversationId]: true }));
      setMessages((prev) => {
        const now = prev[conversationId] || [];
        const known = new Set(now.map((m) => m.id));
        return { ...prev, [conversationId]: [...mapped.filter((m) => !known.has(m.id)), ...now] };
      });
      return mapped.length > 0;
    } catch { return false; }
    finally { olderBusyRef.current = false; }
  }, [noteSpecials]);

  // ── selectConversation ────────────────────────────────────────────────────────
  const messagesRef = useRef(messages);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  const selectConversation = useCallback(async (id) => {
    setActiveConversationId(id);
    setActiveConvId(id); // keep shared module in sync
    setSelectedIds([]);
    setReplyingTo(null);
    if (!id) return;
    if (getStore().unread[id]) toggleFlag("unread", id, false);

    setOpenedUnread(conversationsRef.current.find((c) => c.id === id)?.unreadCount || 0);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
    );

    if (isObjectId(id)) {
      // Opening the chat clears its stacked notification
      native()?.clear(id);
      navigator.serviceWorker?.ready
        .then((reg) => reg.getNotifications({ tag: `murmur-msg-${id}` }))
        .then((list) => list.forEach((n) => n.close()))
        .catch(() => {});
      socket?.emit("join_conversation", id);
      markSeen(id);
      await loadMessages(id);
    }
  }, [socket, loadMessages]);

  // ── sendMessage ───────────────────────────────────────────────────────────────
  const sendMessage = useCallback((conversationId, content) => {
    const timeNow = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const tempId  = newTempId();

    const isMedia = content.type && content.type !== "text";

    // Optimistic: add a "sending" placeholder instantly
    const optimistic = {
      id:               `temp_${tempId}`,
      senderId:         currentUser?.id,
      type:             content.type || "text",
      text:             content.text || "",
      mediaUrl:         content.mediaUrl         || null,
      originalFileName: content.originalFileName || null,
      fileName:         content.originalFileName || content.fileName || null,
      fileSize:         content.fileSize         || null,
      mimeType:         content.mimeType         || null,
      voiceDuration:    content.voiceDuration    || null,
      locationData:     content.locationData     || null,
      replyTo:          content.replyTo          || null,
      forwarded:        Boolean(content.forwarded),
      silent:           Boolean(content.silent),
      mentions:         content.mentions || [],
      viewOnce:         content.viewOnce ? { kind: content.type, openedBy: [] } : null,
      statusReply:      content.statusReply || null,
      reactions:        [],
      content,
      createdAtMs:      Date.now(),
      timestamp:        timeNow,
      date:             "Today",
      status:           "sending"
    };

    // A chat that isn't loaded yet is fetched whole when it is opened
    setMessages((prev) => (!prev[conversationId] && conversationId !== activeConversationIdRef.current ? prev : {
      ...prev,
      [conversationId]: [...(prev[conversationId] || []), optimistic]
    }));
    setConversations((prev) =>
      prev.map((c) =>
        c.id !== conversationId || content.silent ? c : {
          ...c,
          updatedAt:   timeNow,
          updatedAtMs: Date.now(),
          lastMessage: { text: content.text || "", type: content.type || "text", timestamp: timeNow, atMs: Date.now(), status: "sending", senderId: currentUser?.id }
        }
      )
    );

    // Real messages: send via socket (text OR media OR voice)
    if (isObjectId(conversationId) && socket) {
      const flags = hasFeature("groups");
      const text = content.text?.trim() || "";
      socket.emit("send_message", {
        conversationId,
        content:          content.forwarded && !flags ? markForwarded(text) : text,
        tempId,
        ...(content.forwarded && { forwarded: true }),
        ...(content.silent && { silent: true }),
        ...(content.mentions?.length && { mentions: content.mentions }),
        ...(content.mentionsAll && { mentionsAll: true }),
        ...(content.viewOnce && { viewOnce: true }),
        ...(content.setTimer !== undefined && { setTimer: content.setTimer }),
        ...(content.statusReply && { statusReply: { statusId: content.statusReply.statusId } }),
        ...(isMedia && {
          messageType:      content.type,
          mediaUrl:         content.mediaUrl,
          originalFileName: content.originalFileName,
          fileSize:         content.fileSize,
          mimeType:         content.mimeType,
          voiceDuration:    content.voiceDuration ?? undefined,
          locationData:     content.locationData  ?? undefined
        }),
        ...(content.replyTo && { replyTo: content.replyTo })
      }, (answer) => {
        // Only newer servers answer
        if (answer?.ok !== false) return;
        toast(answer.message || "Couldn't send that");
        setMessages((prev) => ({
          ...prev,
          [conversationId]: (prev[conversationId] || []).map((m) => (m.id === optimistic.id ? { ...m, status: "failed", error: answer.message } : m))
        }));
      });
      return;
    }

    // Fallback for mock conversations (local only)
    const confirmed = { ...optimistic, id: `msg_${tempId}`, status: "delivered" };
    setMessages((prev) => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map((m) =>
        m.id === optimistic.id ? confirmed : m
      )
    }));
  }, [socket, currentUser?.id]);

  const retryMessage = useCallback((conversationId, message) => {
    setMessages((prev) => ({ ...prev, [conversationId]: (prev[conversationId] || []).filter((m) => m.id !== message.id) }));
    sendMessage(conversationId, message.content);
  }, [sendMessage]);

  // ── Things that travel as replies to a message ────────────────────────────────
  const reply = useCallback((conversationId, message, text, extra) =>
    sendMessage(conversationId, { type: "text", text, replyTo: quoteOf(message, currentUser?.displayName), ...extra }), [sendMessage, currentUser?.displayName]);
  const vote = useCallback((conversationId, message, numbers) => reply(conversationId, message, voteText(numbers), { silent: true }), [reply]);
  const answerEvent = useCallback((conversationId, message, answer) => reply(conversationId, message, RSVPS[answer], { silent: true }), [reply]);
  const pinMessage = useCallback((conversationId, message, secs) => reply(conversationId, message, secs ? pinText(secs) : UNPIN_TEXT, { silent: true }), [reply]);
  const setTimer = useCallback((conversationId, secs) => sendMessage(conversationId, { type: "text", text: timerText(secs), setTimer: secs }), [sendMessage]);

  /** The chat with a friend, made if there isn't one yet. */
  const chatWith = useCallback(async (userId) => {
    const have = conversationsRef.current.find((c) => c.participantId === userId);
    if (have) return have.id;
    const { conversation } = await api.post("/conversations", { participantId: userId });
    const mapped = mapConversation(conversation, currentUser?.id);
    setConversations((prev) => (prev.some((c) => c.id === mapped.id) ? prev : [mapped, ...prev]));
    return mapped.id;
  }, [currentUser?.id]);

  const forwardMessages = useCallback((list, conversationIds) => {
    for (const convId of conversationIds) {
      for (const m of list) {
        if (m.deletedForEveryone || m.viewOnce || ["call", "system"].includes(m.type)) continue;
        sendMessage(convId, {
          type: m.type === "document" ? "file" : m.type || "text", text: m.text, forwarded: m.senderId !== currentUser?.id || m.forwarded,
          mediaUrl: m.mediaUrl, originalFileName: m.originalFileName, fileSize: m.fileSize, mimeType: m.mimeType, voiceDuration: m.voiceDuration,
          ...(m.type === "location" && { locationData: { ...m.locationData, isLive: false, duration: undefined, expiresAt: undefined } })
        });
      }
    }
  }, [sendMessage, currentUser?.id]);

  /** Put a chat the server just described in the list, and answer its id. */
  const addConversation = useCallback((raw) => {
    const mapped = mapConversation(raw, currentUser?.id);
    if (!mapped) return null;
    setConversations((prev) => {
      const old = prev.find((c) => c.id === mapped.id);
      return old ? prev.map((c) => (c.id === mapped.id ? { ...mapped, lastMessage: c.lastMessage || mapped.lastMessage, unreadCount: c.unreadCount, pinned: c.pinned } : c)) : [mapped, ...prev];
    });
    return mapped.id;
  }, [currentUser?.id]);

  const blockPerson = useCallback(async (userId, on) => {
    if (hasFeature("block")) await api.put(`/extras/blocked/${userId}`, { on });
    setBlocked(userId, on);
  }, []);

  // ── reactToMessage ───────────────────────────────────────────────────────────
  const reactToMessage = useCallback((conversationId, messageId, emoji) => {
    if (!socket || !isObjectId(messageId)) return;
    // Optimistic update — apply immediately in UI
    const userId = currentUser?.id;
    setMessages((prev) => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map((m) => {
        if (m.id !== messageId) return m;
        const existing = (m.reactions || []).findIndex(r => r.userId === userId);
        let next = [...(m.reactions || [])];
        if (existing >= 0 && next[existing].emoji === emoji) {
          next.splice(existing, 1);           // toggle off same emoji
        } else {
          if (existing >= 0) next.splice(existing, 1); // remove old reaction
          next.push({ userId, emoji });
        }
        return { ...m, reactions: next };
      })
    }));
    socket.emit("react_message", { messageId, emoji });
  }, [socket, currentUser?.id]);

  // ── deleteMessage ─────────────────────────────────────────────────────────────
  // deleteForEveryone=true  → soft-delete on server, show placeholder for both users
  // deleteForEveryone=false → local removal only ("delete for me")
  const deleteMessage = useCallback((conversationId, messageId, deleteForEveryone = true) => {
    if (deleteForEveryone) {
      // Optimistic: mark as deleted placeholder
      setMessages((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).map((m) =>
          m.id === messageId ? { ...m, deletedForEveryone: true, text: "", mediaUrl: null } : m
        )
      }));
      if (isObjectId(messageId) && socket) {
        socket.emit("delete_message", { messageId, conversationId });
      }
    } else {
      // Delete for me: remembered on this device (and with your other settings, if the server keeps them)
      hideMessages([messageId]);
      setMessages((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).filter((m) => m.id !== messageId)
      }));
      setConversations((prev) =>
        prev.map((c) =>
          c.id !== conversationId ? c : {
            ...c,
            messages: (c.messages || []).filter((m) => m.id !== messageId)
          }
        )
      );
    }
  }, [socket]);

  // ── editMessage ───────────────────────────────────────────────────────────────
  const editMessage = useCallback((conversationId, messageId, newContent) => {
    if (!socket || !isObjectId(messageId)) return;
    const trimmed = newContent?.trim();
    if (!trimmed) return;
    // Optimistic update
    setMessages((prev) => ({
      ...prev,
      [conversationId]: (prev[conversationId] || []).map((m) =>
        m.id === messageId ? { ...m, text: trimmed, editedAt: new Date().toISOString() } : m
      )
    }));
    socket.emit("edit_message", { messageId, content: trimmed });
  }, [socket]);

  // ── clearChat ─────────────────────────────────────────────────────────────────
  const clearChat = useCallback(async (conversationId) => {
    // Persist on server (per-user — other participant is unaffected)
    if (isObjectId(conversationId)) {
      try { await api.post(`/conversations/${conversationId}/clear`); } catch { /* ignore */ }
    }
    // Remove from conversation list and clear messages
    const stays = conversationsRef.current.find((c) => c.id === conversationId && c.kind !== "direct");
    setMessages((prev) => { const next = { ...prev }; if (stays) next[conversationId] = []; else delete next[conversationId]; return next; });
    // A group is still there after clearing it; a chat with one person leaves the list
    setConversations((prev) => (stays ? prev.map((c) => (c.id === conversationId ? { ...c, lastMessage: null, unreadCount: 0 } : c)) : prev.filter((c) => c.id !== conversationId)));
  }, []);

  // ── togglePin ─────────────────────────────────────────────────────────────────
  const togglePin = useCallback(async (conversationId) => {
    if (!isObjectId(conversationId)) return;

    // Optimistic: flip immediately so UI responds without waiting for API
    const sort = (arr) => [
      ...arr.filter((c) => c.pinned),
      ...arr.filter((c) => !c.pinned)
    ];
    let prevPinned;
    setConversations((prev) => {
      const conv = prev.find((c) => c.id === conversationId);
      prevPinned = conv?.pinned ?? false;
      return sort(prev.map((c) =>
        c.id === conversationId ? { ...c, pinned: !prevPinned } : c
      ));
    });

    try {
      const { pinned } = await api.patch(`/conversations/${conversationId}/pin`, {});
      // Sync with server truth
      setConversations((prev) =>
        sort(prev.map((c) =>
          c.id === conversationId ? { ...c, pinned } : c
        ))
      );
    } catch (err) {
      console.error("[togglePin]", err.message);
      // Revert on failure
      setConversations((prev) =>
        sort(prev.map((c) =>
          c.id === conversationId ? { ...c, pinned: prevPinned } : c
        ))
      );
    }
  }, []);

  // ── typing emitters (called from MessageInput) ────────────────────────────────
  const startTyping = useCallback((conversationId) => {
    if (!socket || !isObjectId(conversationId)) return;
    socket.emit("typing_start", { conversationId });
  }, [socket]);

  const stopTyping = useCallback((conversationId) => {
    if (!socket || !isObjectId(conversationId)) return;
    socket.emit("typing_stop", { conversationId });
  }, [socket]);

  // ── startChatWithUser ─────────────────────────────────────────────────────────
  const startChatWithUser = useCallback(async (user) => {
    // For real registered users (MongoDB ObjectId), use the API
    if (isObjectId(user.id)) {
      try {
        const { conversation } = await api.post("/conversations", { participantId: user.id });
        const mapped = mapConversation(conversation, currentUser?.id);
        if (!mapped) return;

        setConversations((prev) => {
          const exists = prev.find((c) => c.id === mapped.id);
          return exists ? prev : [mapped, ...prev];
        });
        await selectConversation(mapped.id);
        return mapped.id;
      } catch (err) {
        console.error("[ChatContext] startChatWithUser API:", err.message);
        return null;
      }
    }

    // Legacy mock friends: local-only conversation
    const existing = conversations.find((c) => c.participantId === user.id);
    if (existing) {
      selectConversation(existing.id);
      return existing.id;
    } else {
      const newConvId = `conv_${Date.now()}`;
      const timeNow = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const newConv = {
        id:           newConvId,
        participantId: user.id,
        participant:  null,
        pinned:       false,
        unreadCount:  0,
        updatedAt:    timeNow,
        updatedAtMs:  Date.now(),
        messages:     [],
        lastMessage:  null
      };
      setConversations((prev) => [newConv, ...prev]);
      setMessages((prev) => ({
        ...prev,
        [newConvId]: [
          {
            id:        `m_init_${Date.now()}`,
            senderId:  currentUser?.id,
            type:      "text",
            text:      `Hey ${user.displayName.split(" ")[0]}! 👋`,
            timestamp: timeNow,
            date:      "Today",
            status:    "delivered"
          }
        ]
      }));
      setActiveConversationId(newConvId);
      return newConvId;
    }
  }, [conversations, currentUser?.id, selectConversation]);

  // ── Derived values ────────────────────────────────────────────────────────────
  // Disappearing messages leave while you look
  const [clock, setClock] = useState(0);
  useEffect(() => { const t = setInterval(() => setClock((n) => n + 1), 20000); return () => clearInterval(t); }, []);

  const activeConversation = useMemo(() => {
    const conv = conversations.find((c) => c.id === activeConversationId);
    if (!conv) return null;
    const now = Date.now();
    const all = (messages[activeConversationId] || []).filter((m) =>
      !hidden[m.id] &&
      !(m.expiresAtMs && m.expiresAtMs <= now) &&
      !(!hasFeature("disappearing") && expiresAt(conv.id, m, timers) && expiresAt(conv.id, m, timers) <= now) &&
      !(m.senderId !== currentUser?.id && sentWhileBlocked(m.senderId, m.createdAtMs, blockedPeople)));
    // `allMessages` still has the votes and answers, for counting
    return { ...conv, allMessages: all, messages: all.filter((m) => !isTally(m)), olderDone: Boolean(olderDone[conv.id]) };
  }, [conversations, activeConversationId, messages, hidden, timers, blockedPeople, olderDone, clock, currentUser?.id]);

  const activeParticipant = activeConversation
    ? activeConversation.participant ||
      friends.find((f) => f.id === activeConversation.participantId) ||
      null
    : null;

  // ── Friend system (real API) ──────────────────────────────────────────────────
  const getFriendshipStatus = (userId) => {
    if (!userId || userId === currentUser?.id || userId === "user_me") return "self";
    if (friends.some((f) => f.id === userId)) return "friends";
    if (sentRequests.some((r) => r.userId === userId)) return "sent";
    if (friendRequests.some((r) => r.userId === userId)) return "received";
    return "none";
  };

  const sendFriendRequest = useCallback(async (targetUser) => {
    const id = targetUser?.id || targetUser?._id;
    if (!id) return { success: false, error: "Invalid user" };
    if (!isObjectId(id)) return { success: false, error: "User not on MurMur database" };

    try {
      const { request } = await api.post(`/friends/request/${id}`);
      setSentRequests((prev) => [request, ...prev.filter((r) => r.userId !== id)]);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }, []);

  const cancelFriendRequest = useCallback(async (requestId) => {
    // Optimistic removal
    setSentRequests((prev) => prev.filter((r) => r.id !== requestId));
    try { await api.delete(`/friends/requests/${requestId}`); }
    catch { loadFriends(); } // re-sync on error
  }, [loadFriends]);

  const acceptFriendRequest = useCallback(async (requestId) => {
    try {
      const { friend } = await api.patch(`/friends/requests/${requestId}/accept`);
      setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
      setFriends((prev) => [friend, ...prev.filter((f) => f.id !== friend.id)]);
      return { success: true, friend };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }, []);

  const rejectFriendRequest = useCallback(async (requestId) => {
    setFriendRequests((prev) => prev.filter((r) => r.id !== requestId));
    try { await api.patch(`/friends/requests/${requestId}/reject`); }
    catch { loadFriends(); }
  }, [loadFriends]);

  const removeFriend = useCallback(async (friendId) => {
    setFriends((prev) => prev.filter((f) => f.id !== friendId));
    try { await api.delete(`/friends/${friendId}`); }
    catch { loadFriends(); }
  }, [loadFriends]);

  const updateProfile = (updatedFields) => {
    setCurrentUser((prev) => ({ ...prev, ...updatedFields }));
  };

  const updateChatCustomization = (newConfig) => {
    setChatCustomization((prev) => ({ ...prev, ...newConfig }));
  };

  const resetChatCustomization = () => {
    setChatCustomization({ bubbleColor: DEFAULT_BUBBLE, wallpaperId: "none", customWallpaperUrl: "" });
  };

  // ── Live location ─────────────────────────────────────────────────────────────
  const liveLocRef = useRef({ watchId: null, timer: null, messageId: null, conversationId: null, lastEmit: 0 });

  const startLiveLocationTracking = useCallback((messageId, conversationId, durationSecs) => {
    if (!socket || !navigator.geolocation) return;
    const ref = liveLocRef.current;
    // Clear any previous watch
    if (ref.watchId != null) navigator.geolocation.clearWatch(ref.watchId);
    if (ref.timer)           clearTimeout(ref.timer);
    ref.messageId      = messageId;
    ref.conversationId = conversationId;

    document.documentElement.setAttribute("data-live-place", "");
    ref.watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - ref.lastEmit < 5000) return; // throttle to 1 update per 5s
        ref.lastEmit = now;
        socket.emit("location_update", {
          messageId:      ref.messageId,
          conversationId: ref.conversationId,
          lat:            pos.coords.latitude,
          lng:            pos.coords.longitude
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    // Auto-stop after duration
    if (durationSecs > 0) {
      ref.timer = setTimeout(() => {
        stopLiveLocationTracking(messageId, conversationId);
      }, durationSecs * 1000);
    }
  }, [socket]);

  const stopLiveLocationTracking = useCallback((messageId, conversationId) => {
    const ref = liveLocRef.current;
    if (ref.watchId != null) {
      navigator.geolocation.clearWatch(ref.watchId);
      ref.watchId = null;
    }
    document.documentElement.removeAttribute("data-live-place");
    if (ref.timer) { clearTimeout(ref.timer); ref.timer = null; }
    if (socket) {
      socket.emit("location_stop", { messageId, conversationId });
    }
  }, [socket]);

  return (
    <ChatContext.Provider
      value={{
        // User
        currentUser,
        updateProfile,

        // Conversations
        conversations,
        activeConversationId,
        activeConversation,
        activeParticipant,
        conversationsLoading,
        messagesLoading,
        selectConversation,

        // Messaging
        messages,
        sendMessage,
        deleteMessage,
        editMessage,
        reactToMessage,
        retryMessage,
        loadOlder,
        openedUnread,
        vote,
        answerEvent,
        pinMessage,
        setTimer,
        forwardMessages,
        chatWith,
        markChatRead,
        addConversation,
        blockPerson,
        selectedIds,
        toggleSelected,
        clearSelected,
        clearChat,
        togglePin,
        typingIndicators,
        startTyping,
        stopTyping,
        replyingTo,
        setReplyingTo,
        clearReplyingTo,

        // Start chat
        startChatWithUser,
        loadConversations,

        // Friend system
        friends,
        friendRequests,
        sentRequests,
        friendsLoading,
        loadFriends,
        getFriendshipStatus,
        sendFriendRequest,
        cancelFriendRequest,
        acceptFriendRequest,
        rejectFriendRequest,
        removeFriend,

        // Live location
        startLiveLocationTracking,
        stopLiveLocationTracking,

        // Theme
        chatCustomization,
        updateChatCustomization,
        resetChatCustomization
      }}
    >
      {children}
    </ChatContext.Provider>
  );
};

export const useChat = () => {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used within ChatProvider");
  return ctx;
};
