// client/src/context/StatusContext.jsx — photos, videos, voice and words that are gone after a day
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useChat } from "./ChatContext";
import { useSocket } from "./SocketContext";
import api from "../api/client";
import { getNotifSettings } from "../pages/Settings";
import { getStore, updateStore, useChatStore } from "../utils/chatStore";
import { hasFeature, useFeature } from "../utils/features";

const StatusContext = createContext({ rings: [], mine: null });
export const useStatus = () => useContext(StatusContext);

const ownerOf = (s) => (s.user?._id || s.user?.id || s.user)?.toString();

export const StatusProvider = ({ children }) => {
  const { socket } = useSocket();
  const { currentUser, conversations } = useChat();
  const on = useFeature("status");
  const [list, setList] = useState([]);
  const statusMuted = useChatStore((s) => s.statusMuted);
  const seenHere = useChatStore((s) => s.recentStatus);
  const [, tick] = useState(0);

  const load = useCallback(() => {
    if (!hasFeature("status")) return;
    api.get("/status").then((r) => setList(r.statuses)).catch(() => {});
  }, []);
  useEffect(() => { if (on) load(); }, [on, load]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!socket || !on) return;
    const posted = (s) => setList((l) => [...l.filter((x) => x.id !== s.id), s]);
    const gone = ({ id }) => setList((l) => l.filter((x) => x.id !== id));
    const viewed = ({ id, viewCount }) => setList((l) => l.map((x) => (x.id === id ? { ...x, viewCount } : x)));
    socket.on("connect", load);
    socket.on("status_posted", posted);
    socket.on("status_deleted", gone);
    socket.on("status_viewed", viewed);
    return () => { socket.off("connect", load); socket.off("status_posted", posted); socket.off("status_deleted", gone); socket.off("status_viewed", viewed); };
  }, [socket, on, load]);

  const { rings, mine } = useMemo(() => {
    const byOwner = new Map();
    for (const s of list) {
      if (new Date(s.expiresAt) < Date.now()) continue;
      const own = ownerOf(s) === currentUser?.id;
      const key = s.group ? `g${s.group}` : ownerOf(s);
      const conv = s.group && conversations.find((c) => c.id === String(s.group));
      if (s.group && !conv) continue;
      if (!byOwner.has(key)) byOwner.set(key, { key, userId: s.group ? null : ownerOf(s), name: conv ? conv.name : s.user.displayName, avatar: conv ? conv.participant.avatar : s.user.profilePicture, items: [] });
      byOwner.get(key).items.push({ ...s, own, author: s.user.displayName, seen: own || s.seen || Boolean(seenHere[s.id]) });
    }
    const own = byOwner.get(currentUser?.id) || null;
    byOwner.delete(currentUser?.id);
    const rows = [...byOwner.values()].map((r) => ({ ...r, muted: Boolean(statusMuted[r.userId]), fresh: r.items.some((s) => !s.seen), at: Math.max(...r.items.map((s) => +new Date(s.createdAt))) }));
    rows.sort((a, b) => Number(a.muted) - Number(b.muted) || Number(b.fresh) - Number(a.fresh) || b.at - a.at);
    return { rings: rows, mine: own };
  }, [list, currentUser?.id, conversations, statusMuted, seenHere]);

  const markSeen = useCallback((s) => {
    if (s.own || s.seen) return;
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, seen: true } : x)));
    const hide = !getNotifSettings().readReceipts;
    if (hide) updateStore((st) => ({ recentStatus: { ...Object.fromEntries(Object.entries(st.recentStatus).slice(-300)), [s.id]: true } }));
    api.post(`/status/${s.id}/view`, { hide }).catch(() => {});
  }, []);
  const react = useCallback((s, emoji) => {
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, seen: true, myEmoji: emoji } : x)));
    return api.post(`/status/${s.id}/view`, { emoji });
  }, []);
  const post = useCallback(async (body) => {
    const { audience, people } = getStore().statusFor;
    const { status } = await api.post("/status", { ...body, audience, people });
    setList((l) => [...l.filter((x) => x.id !== status.id), status]);
  }, []);
  const remove = useCallback(async (s) => { await api.delete(`/status/${s.id}`); setList((l) => l.filter((x) => x.id !== s.id)); }, []);

  return <StatusContext.Provider value={{ on, rings, mine, load, markSeen, react, post, remove }}>{children}</StatusContext.Provider>;
};
