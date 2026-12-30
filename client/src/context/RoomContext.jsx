// client/src/context/RoomContext.jsx — calls with more than two people, and calls joined by link
import { native, takeAnswer } from "../utils/native";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { fetchIceConfig, useCall } from "./CallContext";
import { useSocket } from "./SocketContext";
import { hasFeature } from "../utils/features";
import { toast } from "../utils/toast";

const RoomContext = createContext();
export const useRooms = () => useContext(RoomContext);

const wants = (video, facing = "user") => ({
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  video: video ? { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } } : false
});

export const RoomProvider = ({ children }) => {
  const { socket } = useSocket();
  const { authUser } = useAuth();
  const { activeCall } = useCall();
  const [room, setRoom] = useState(null);           // the call I'm in
  const [running, setRunning] = useState({});       // convId -> a call going on in one of my groups
  const [ringing, setRinging] = useState(null);
  const [waiting, setWaiting] = useState(null);     // waiting for the owner of a call link to let me in
  const [knocks, setKnocks] = useState([]);
  const [streams, setStreams] = useState({});       // userId -> MediaStream
  const [local, setLocal] = useState(null);
  const [me, setMe] = useState({ muted: false, video: false, hand: false, facing: "user" });
  const [emojis, setEmojis] = useState([]);
  const [minimised, setMinimised] = useState(false);
  const peers = useRef(new Map());                  // userId -> { pc, joinedAt, queue }
  const localRef = useRef(null);
  const roomRef = useRef(null);
  const iceRef = useRef(null);
  const meRef = useRef(me);
  meRef.current = me;
  const myId = authUser?.id;
  const busyRef = useRef(false);
  busyRef.current = Boolean(activeCall);

  const ask = useCallback((event, data) => new Promise((resolve) => {
    if (!socket?.connected) return resolve({ error: "You're offline" });
    socket.timeout(12_000).emit(event, data, (err, answer) => resolve(err ? { error: "The server didn't answer" } : answer || {}));
  }), [socket]);

  const dropPeer = useCallback((id) => {
    const peer = peers.current.get(id);
    if (!peer) return;
    peer.pc.onicecandidate = peer.pc.ontrack = peer.pc.onconnectionstatechange = peer.pc.onnegotiationneeded = null;
    peer.pc.close();
    peers.current.delete(id);
    setStreams((s) => { const next = { ...s }; delete next[id]; return next; });
  }, []);

  const cleanUp = useCallback(() => {
    [...peers.current.keys()].forEach(dropPeer);
    localRef.current?.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    roomRef.current = null;
    setLocal(null); setRoom(null); setKnocks([]); setWaiting(null); setEmojis([]); setMinimised(false);
    setMe({ muted: false, video: false, hand: false, facing: "user" });
  }, [dropPeer]);

  const signal = useCallback((to, data) => socket?.emit("room_signal", { roomId: roomRef.current?.roomId, to, data }), [socket]);

  // "Perfect negotiation": both sides may offer at any time; on a clash the polite one gives way
  const connect = useCallback((person) => {
    const pc = new RTCPeerConnection({ iceServers: iceRef.current || [] });
    const peer = { pc, joinedAt: person.joinedAt, queue: [], polite: myId < person.userId, making: false, ignore: false };
    peers.current.set(person.userId, peer);
    pc.onicecandidate = (e) => e.candidate && signal(person.userId, { candidate: e.candidate });
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      setStreams((s) => ({ ...s, [person.userId]: stream }));
    };
    pc.onnegotiationneeded = async () => {
      try {
        peer.making = true;
        await pc.setLocalDescription();
        signal(person.userId, { sdp: pc.localDescription });
      } catch (err) { console.warn("[room] offer", err); }
      finally { peer.making = false; }
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") pc.restartIce(); };
    localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current));
    return peer;
  }, [myId, signal]);

  const apply = useCallback((state) => {
    roomRef.current = state;
    setRoom(state);
    for (const id of [...peers.current.keys()]) {
      const person = state.people.find((p) => p.userId === id);
      if (!person || person.joinedAt !== peers.current.get(id).joinedAt) dropPeer(id);
    }
    const mine = state.people.find((p) => p.userId === myId);
    for (const p of state.people) {
      if (p.userId === myId || peers.current.has(p.userId)) continue;
      // Whoever came later starts; the other side connects when the first offer arrives
      if (mine && (mine.joinedAt > p.joinedAt || (mine.joinedAt === p.joinedAt && myId > p.userId))) connect(p);
    }
  }, [connect, dropPeer, myId]);

  const prepare = useCallback(async (video) => {
    if (busyRef.current || roomRef.current) throw new Error("You are already in a call");
    iceRef.current = await fetchIceConfig();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(wants(video)); }
    catch { throw new Error(video ? "Allow the camera and microphone to join" : "Allow the microphone to join"); }
    localRef.current = stream;
    setLocal(stream);
    setMe((m) => ({ ...m, video }));
  }, []);

  const join = useCallback(async (event, data, video) => {
    try {
      await prepare(video);
      const res = await ask(event, data);
      if (res.error) throw new Error(res.error);
      if (res.waiting) { setWaiting({ roomId: res.roomId, video }); return; }
      apply(res.room);
      socket.emit("room_me", { roomId: res.room.roomId, muted: false, video });
    } catch (err) { cleanUp(); toast(err.message); }
  }, [prepare, ask, apply, cleanUp, socket]);

  const startRoom = useCallback((conv, type, quiet = false) => join("room_start", { conversationId: conv.id, type, quiet }, type === "video"), [join]);
  const enterRoom = useCallback((r) => { setRinging(null); return join("room_enter", { roomId: r.roomId }, r.type === "video"); }, [join]);
  const enterRef = useRef(enterRoom);
  enterRef.current = enterRoom;
  const joinLink = useCallback((code, type) => join("room_join_link", { code }, type === "video"), [join]);
  const leaveRoom = useCallback(() => {
    const id = roomRef.current?.roomId || waiting?.roomId;
    if (id) socket?.emit("room_leave", { roomId: id });
    cleanUp();
  }, [socket, cleanUp, waiting]);

  const tell = useCallback((patch) => { setMe((m) => ({ ...m, ...patch })); socket?.emit("room_me", { roomId: roomRef.current?.roomId, ...patch }); }, [socket]);
  const toggleMute = useCallback(() => {
    const muted = !meRef.current.muted;
    localRef.current?.getAudioTracks().forEach((t) => { t.enabled = !muted; });
    tell({ muted });
  }, [tell]);

  const swapVideo = useCallback(async (track) => {
    const stream = localRef.current;
    stream.getVideoTracks().forEach((t) => { t.stop(); stream.removeTrack(t); });
    if (track) stream.addTrack(track);
    for (const { pc } of peers.current.values()) {
      const sender = pc.getTransceivers().find((t) => t.sender.track?.kind === "video" || (t.receiver.track?.kind === "video" && !t.sender.track))?.sender;
      if (sender) {
        await sender.replaceTrack(track);
        const tr = pc.getTransceivers().find((t) => t.sender === sender);
        if (track && !["sendrecv", "sendonly"].includes(tr.direction)) tr.direction = "sendrecv";
      } else if (track) pc.addTrack(track, stream);
    }
    setLocal(new MediaStream(stream.getTracks()));
  }, []);

  const toggleCamera = useCallback(async () => {
    try {
      if (meRef.current.video) { await swapVideo(null); tell({ video: false }); return; }
      const cam = await navigator.mediaDevices.getUserMedia({ video: wants(true, meRef.current.facing).video });
      await swapVideo(cam.getVideoTracks()[0]);
      tell({ video: true });
    } catch { toast("Couldn't open the camera"); }
  }, [swapVideo, tell]);

  const flip = useCallback(async () => {
    const facing = meRef.current.facing === "user" ? "environment" : "user";
    try {
      localRef.current?.getVideoTracks().forEach((t) => t.stop()); // phones open one camera at a time
      const cam = await navigator.mediaDevices.getUserMedia({ video: wants(true, facing).video });
      await swapVideo(cam.getVideoTracks()[0]);
      setMe((m) => ({ ...m, facing }));
    } catch { toast("Couldn't switch the camera"); }
  }, [swapVideo]);

  const admit = useCallback((userId, ok) => {
    socket?.emit("room_admit", { roomId: roomRef.current?.roomId, userId, ok });
    setKnocks((k) => k.filter((x) => x.userId !== userId));
  }, [socket]);

  useEffect(() => {
    if (!socket) return;
    const note = (r) => r.conversationId && setRunning((x) => ({ ...x, [r.conversationId]: r }));
    const on = {
      room_state: (r) => { note(r); if (roomRef.current?.roomId === r.roomId) apply(r); setRinging((x) => (x?.roomId === r.roomId ? { ...x, people: r.people } : x)); },
      room_ringing: (r) => { note(r); if (!roomRef.current && !busyRef.current) setRinging(r); },
      room_answered: ({ roomId }) => setRinging((x) => (x?.roomId === roomId ? null : x)),
      room_ended: ({ roomId, conversationId }) => {
        setRinging((x) => (x?.roomId === roomId ? null : x));
        if (conversationId) setRunning((x) => { const n = { ...x }; delete n[conversationId]; return n; });
        if (roomRef.current?.roomId === roomId) cleanUp();
      },
      room_left: ({ roomId, reason }) => { if (roomRef.current?.roomId === roomId) { cleanUp(); if (reason === "elsewhere") toast("You joined this call on another device"); } },
      room_knock: (k) => setKnocks((list) => [...list.filter((x) => x.userId !== k.userId), k]),
      room_admitted: async ({ roomId }) => {
        const res = await ask("room_enter", { roomId });
        if (res.error) { cleanUp(); return toast(res.error); }
        setWaiting(null);
        apply(res.room);
        socket.emit("room_me", { roomId, muted: false, video: meRef.current.video });
      },
      room_refused: () => { cleanUp(); toast("They didn't let you in"); },
      room_emoji: ({ userId, emoji }) => {
        const id = `${userId}-${Date.now()}-${Math.random()}`;
        setEmojis((e) => [...e, { id, userId, emoji }]);
        setTimeout(() => setEmojis((e) => e.filter((x) => x.id !== id)), 3000);
      },
      room_signal: async ({ roomId, from, data }) => {
        if (roomRef.current?.roomId !== roomId) return;
        const person = roomRef.current.people.find((p) => p.userId === from) || { userId: from, joinedAt: undefined };
        const peer = peers.current.get(from) || connect(person);
        const { pc } = peer;
        try {
          if (data.sdp) {
            const clash = data.sdp.type === "offer" && (peer.making || pc.signalingState !== "stable");
            peer.ignore = !peer.polite && clash;
            if (peer.ignore) return;
            await pc.setRemoteDescription(data.sdp);
            for (const c of peer.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
            if (data.sdp.type === "offer") { await pc.setLocalDescription(); signal(from, { sdp: pc.localDescription }); }
          } else if (data.candidate) {
            if (!pc.remoteDescription) peer.queue.push(data.candidate);
            else await pc.addIceCandidate(data.candidate).catch((err) => { if (!peer.ignore) throw err; });
          }
        } catch (err) { console.warn("[room] signal", err); }
      },
      connect: () => {
        if (roomRef.current) ask("room_enter", { roomId: roomRef.current.roomId }).then((r) => (r.error ? cleanUp() : apply(r.room)));
        if (hasFeature("groupCalls")) ask("room_list", {}).then((r) => {
          if (!r.rooms) return;
          setRunning(Object.fromEntries(r.rooms.map((x) => [x.conversationId, x])));
          const answered = r.rooms.find((x) => takeAnswer(x.roomId)); // from the notification
          if (answered) enterRef.current(answered);
        });
      }
    };
    Object.entries(on).forEach(([k, f]) => socket.on(k, f));
    if (socket.connected) on.connect();
    return () => Object.entries(on).forEach(([k, f]) => socket.off(k, f));
  }, [socket, apply, ask, cleanUp, connect, signal]);

  // A one-to-one call that comes in meanwhile is told you're busy
  useEffect(() => { document.documentElement.toggleAttribute("data-in-room", Boolean(room || waiting)); }, [room, waiting]);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-ringing", Boolean(ringing));
    if (!ringing) { if (native()?.isRinging()) native().stopRinging(); return; }
    const check = () => takeAnswer(ringing.roomId) && (enterRoom(ringing), true);
    if (check()) return;
    if (document.hidden) native()?.ring(JSON.stringify({ callId: ringing.roomId, name: ringing.name || "Group", title: `Incoming group ${ringing.type} call`, icon: ringing.photo || "" }));
    window.addEventListener("murmur-answer", check);
    return () => window.removeEventListener("murmur-answer", check);
  }, [ringing?.roomId]);
  useEffect(() => {
    if (!room) return;
    return () => native()?.inCall(false, "", false);
  }, [room?.roomId]);
  useEffect(() => { if (room) native()?.inCall(true, room.name || "Group call", me.video); }, [room?.roomId, me.video]);

  // Signed out
  useEffect(() => { if (!authUser) { cleanUp(); setRunning({}); setRinging(null); } }, [authUser, cleanUp]);

  return (
    <RoomContext.Provider value={{
      room, running, ringing, waiting, knocks, streams, local, me, emojis, minimised, setMinimised,
      startRoom, enterRoom, joinLink, leaveRoom, toggleMute, toggleCamera, flip, admit,
      raiseHand: () => tell({ hand: !me.hand }), sendEmoji: (emoji) => socket?.emit("room_me", { roomId: room?.roomId, emoji }),
      ignoreRing: () => setRinging(null)
    }}>
      {children}
    </RoomContext.Provider>
  );
};
