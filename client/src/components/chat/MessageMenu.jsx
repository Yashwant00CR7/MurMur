// client/src/components/chat/MessageMenu.jsx — everything you can do with one message, or several
import React, { useEffect, useMemo, useState } from "react";
import { Copy, CornerUpLeft, CornerUpRight, Flag, Forward, Info, ListChecks, Pencil, Pin, PinOff, Share2, Star, StarOff, Trash2, X } from "lucide-react";
import { Confirm, MainButton, PickList, Row, Sheet } from "../ui/Sheet";
import { PeopleSheet } from "./cards";
import api from "../../api/client";
import { quoteOf, statusIn, useChat } from "../../context/ChatContext";
import { activePins, getStore, setStarred, useChatStore } from "../../utils/chatStore";
import { hasFeature } from "../../utils/features";
import { PIN_DURATIONS, plain, previewOf, richOfMessage } from "../../utils/rich";
import { toast } from "../../utils/toast";

export const copyText = async (text) => {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const el = document.createElement("textarea");
    el.value = text;
    document.body.append(el);
    el.select();
    document.execCommand("copy");
    el.remove();
  }
  toast("Copied");
};

export const canEdit = (m, isMe) => isMe && (!m.type || m.type === "text") && !m.viewOnce && !m.deletedForEveryone && !["sending", "failed"].includes(m.status) && !richOfMessage(m);
export const canForward = (m) => !m.deletedForEveryone && !m.viewOnce && !["call", "system"].includes(m.type) && !["sending", "failed"].includes(m.status) && !["pin", "unpin", "timer", "vote", "rsvp"].includes(richOfMessage(m)?.kind);

const fileFor = async (m) => {
  const blob = await (await fetch(m.mediaUrl)).blob();
  const ext = (m.mimeType || blob.type).split("/")[1]?.split(";")[0] || "bin";
  return new File([blob], m.originalFileName || `murmur-${m.type}.${ext}`, { type: blob.type || m.mimeType });
};

/** Send messages out to another app on the phone. */
export const shareOut = async (m) => {
  try {
    if (!m.mediaUrl) return await navigator.share({ text: plain(m.text) });
    const files = [await fileFor(m)];
    await navigator.share(navigator.canShare?.({ files }) ? { files } : { url: m.mediaUrl });
  } catch (err) { if (err.name !== "AbortError") toast("Couldn't share that"); }
};

export const ForwardSheet = ({ messages, onClose, onDone }) => {
  const { conversations, friends, forwardMessages, chatWith } = useChat();
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const locked = getStore().locked;
  const items = useMemo(() => {
    const chats = conversations.filter((c) => c.participant && c.kind !== "community" && !locked[c.id] && (c.kind !== "channel" || c.isAdmin) && !(c.isGroup && c.settings?.send === "admins" && !c.isAdmin))
      .map((c) => ({ id: c.id, name: c.participant.displayName, avatar: c.participant.avatar, hint: c.isGroup ? c.participant.statusText : c.participant.username && `@${c.participant.username}` }));
    const have = new Set(conversations.map((c) => c.participantId));
    return [...chats, ...friends.filter((f) => !have.has(f.id)).map((f) => ({ id: `friend:${f.id}`, name: f.displayName, avatar: f.avatar, hint: `@${f.username}` }))];
  }, [conversations, friends, locked]);

  const send = async () => {
    setBusy(true);
    try {
      const ids = [];
      for (const id of picked) ids.push(id.startsWith("friend:") ? await chatWith(id.slice(7)) : id);
      forwardMessages(messages, ids);
      toast(`Forwarded to ${ids.length} ${ids.length === 1 ? "chat" : "chats"}`);
      onDone?.();
      onClose();
    } catch (err) { toast(err.message); setBusy(false); }
  };

  return (
    <Sheet tall title="Forward to" subtitle={messages.length > 1 ? `${messages.length} messages` : previewOf(messages[0].type, messages[0].text, messages[0].originalFileName)} onClose={onClose}
      footer={<MainButton disabled={!picked.length || busy} onClick={send}>{picked.length ? `Forward to ${picked.length}` : "Pick a chat"}</MainButton>}>
      <PickList items={items} picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 20 ? (toast("Up to 20 chats at a time"), p) : [...p, id]))} empty="No chats yet" />
    </Sheet>
  );
};

export const InfoSheet = ({ message, onClose }) => {
  const { activeConversation, currentUser } = useChat();
  const [info, setInfo] = useState(null);
  const group = activeConversation?.isGroup;
  useEffect(() => {
    if (!group) return;
    api.get(`/extras/info/${message.id}`).then(setInfo).catch((err) => { toast(err.message); onClose(); });
  }, [group, message.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (group && info) {
    return <PeopleSheet title="Message info" onClose={onClose} groups={[{ title: "Read by", people: info.read || [] }, { title: "Delivered to", people: info.delivered || [] }, { title: "Not delivered yet", people: info.waiting || [] }]} />;
  }
  const status = statusIn(activeConversation, message, currentUser?.id);
  const line = (label, value) => (
    <div className="flex justify-between gap-4 py-3 border-b border-light-border/50 dark:border-dark-border/50 last:border-0 text-sm">
      <span className="text-light-muted dark:text-dark-muted">{label}</span><span className="font-semibold text-light-main dark:text-dark-main text-right">{value}</span>
    </div>
  );
  return (
    <Sheet title="Message info" onClose={onClose}>
      {line("Sent", new Date(message.createdAtMs).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}
      {line("Status", group ? "Loading…" : status === "read" ? "Read" : status === "delivered" ? "Delivered" : "Sent, not delivered yet")}
      {message.editedAt && line("Edited", new Date(message.editedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}
    </Sheet>
  );
};

export const PinSheet = ({ message, onClose }) => {
  const { pinMessage, activeConversation } = useChat();
  return (
    <Sheet title="Keep it pinned for" subtitle="Everyone in this chat sees the pin" onClose={onClose}>
      {PIN_DURATIONS.map((d) => <Row key={d.secs} icon={Pin} label={d.label} onClick={() => { pinMessage(activeConversation.id, message, d.secs); onClose(); }} />)}
    </Sheet>
  );
};

export const DeleteSheet = ({ messages, onClose, onDone }) => {
  const { deleteMessage, activeConversation, currentUser } = useChat();
  const all = messages.every((m) => !m.deletedForEveryone && !["sending", "failed"].includes(m.status) &&
    (m.senderId === currentUser?.id || (activeConversation?.isGroup && activeConversation.isAdmin)) && !["call", "system"].includes(m.type));
  const others = messages.some((m) => m.senderId !== currentUser?.id);
  const go = (everyone) => { messages.forEach((m) => deleteMessage(activeConversation.id, m.id, everyone)); onDone?.(); onClose(); };
  return (
    <Sheet title={messages.length > 1 ? `Delete ${messages.length} messages?` : "Delete message?"} onClose={onClose}
      subtitle={messages.length === 1 ? previewOf(messages[0].type, messages[0].text, messages[0].originalFileName).slice(0, 90) : undefined}>
      <div className="space-y-2.5 pt-1">
        {all && activeConversation?.kind !== "self" && <button type="button" onClick={() => go(true)} className="w-full py-3.5 rounded-2xl bg-rose-500 text-white text-sm font-semibold">{others ? "Delete for everyone, as admin" : "Delete for everyone"}</button>}
        <button type="button" onClick={() => go(activeConversation?.kind === "self")} className="w-full py-3.5 rounded-2xl bg-light-bg dark:bg-dark-bg text-light-main dark:text-dark-main text-sm font-semibold">{activeConversation?.kind === "self" ? "Delete" : "Delete for me"}</button>
      </div>
    </Sheet>
  );
};

export const reportTo = async (body) => {
  try { await api.post("/extras/report", body); toast("Reported. Thank you."); } catch (err) { toast(err.message); }
};

const MessageMenu = ({ message, isMe, onClose, onEdit }) => {
  const { activeConversation, currentUser, setReplyingTo, toggleSelected, chatWith } = useChat();
  const starred = useChatStore((s) => s.starred);
  const pinEvents = useChatStore((s) => s.pinEvents);
  const { pinMessage } = useChat();
  const [next, setNext] = useState(null);
  const conv = activeConversation;
  const settled = !["sending", "failed"].includes(message.status);
  const pinned = activePins(conv.id, pinEvents).some((p) => p.target === message.id);
  const mayPost = !(conv.isGroup && conv.settings?.send === "admins" && !conv.isAdmin);
  const mayPin = settled && !message.viewOnce && mayPost;
  const then = (fn) => () => { fn(); onClose(); };

  if (next === "forward") return <ForwardSheet messages={[message]} onClose={onClose} />;
  if (next === "info") return <InfoSheet message={message} onClose={onClose} />;
  if (next === "pin") return <PinSheet message={message} onClose={onClose} />;
  if (next === "delete") return <DeleteSheet messages={[message]} onClose={onClose} />;
  if (next === "report") {
    return <Confirm title="Report this message?" text="It's sent to the people who run MurMur, together with who wrote it." yes="Report" danger onClose={onClose}
      onYes={() => reportTo({ conversationId: conv.id, userId: message.senderId, reason: `Message ${message.id}` })} />;
  }

  return (
    <Sheet title="Message" onClose={onClose}>
      {mayPost && <Row icon={CornerUpLeft} label="Reply" onClick={then(() => setReplyingTo(quoteOf(message, currentUser?.displayName)))} />}
      {conv.kind === "group" && !isMe && message.type !== "system" && (
        <Row icon={CornerUpRight} label="Reply privately" onClick={then(async () => {
          try {
            const id = await chatWith(message.senderId);
            window.dispatchEvent(new CustomEvent("murmur-open-chat", { detail: id }));
            setTimeout(() => setReplyingTo(quoteOf(message)), 250);
          } catch (err) { toast(err.message); }
        })} />
      )}
      {message.text && !message.viewOnce && <Row icon={Copy} label="Copy text" onClick={then(() => copyText(message.text))} />}
      {canForward(message) && <Row icon={Forward} label="Forward" onClick={() => setNext("forward")} />}
      {canForward(message) && navigator.share && <Row icon={Share2} label="Share to another app" onClick={then(() => shareOut(message))} />}
      {settled && !message.viewOnce && (
        <Row icon={starred[message.id] ? StarOff : Star} label={starred[message.id] ? "Remove star" : "Star"} onClick={then(() => setStarred([message], conv.id, conv.participant?.displayName, !starred[message.id]))} />
      )}
      {mayPin && (pinned ? <Row icon={PinOff} label="Unpin" onClick={then(() => pinMessage(conv.id, message, 0))} /> : <Row icon={Pin} label="Pin" onClick={() => setNext("pin")} />)}
      {isMe && settled && <Row icon={Info} label="Info" onClick={() => setNext("info")} />}
      {canEdit(message, isMe) && <Row icon={Pencil} label="Edit" onClick={then(onEdit)} />}
      <Row icon={ListChecks} label="Select more" onClick={then(() => toggleSelected(message.id))} />
      {!isMe && hasFeature("block") && <Row icon={Flag} label="Report" onClick={() => setNext("report")} />}
      <Row icon={Trash2} danger label="Delete" onClick={() => setNext("delete")} />
    </Sheet>
  );
};

/** Takes the place of the chat's top bar while messages are being picked. */
export const SelectionBar = () => {
  const { activeConversation, currentUser, selectedIds, clearSelected, setReplyingTo } = useChat();
  const starred = useChatStore((s) => s.starred);
  const [sheet, setSheet] = useState(null);
  const picked = activeConversation.messages.filter((m) => selectedIds.includes(m.id));
  const allStarred = picked.length > 0 && picked.every((m) => starred[m.id]);
  const texts = picked.filter((m) => m.text && !m.viewOnce);
  const Btn = ({ icon: Icon, label, ...p }) => (
    <button type="button" aria-label={label} title={label} {...p} className="p-2.5 rounded-xl text-light-main dark:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg disabled:opacity-30"><Icon className="w-5 h-5" /></button>
  );
  return (
    <div className="px-2 bg-light-surface/95 dark:bg-dark-sidebar/95 backdrop-blur-xl border-b border-light-border/60 dark:border-dark-border/60 flex items-center gap-0.5"
      style={{ minHeight: "calc(62px + env(safe-area-inset-top, 0px))", paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <Btn icon={X} label="Stop selecting" onClick={clearSelected} />
      <span className="flex-1 font-display text-lg font-extrabold text-light-main dark:text-dark-main">{picked.length}</span>
      {picked.length === 1 && <Btn icon={CornerUpLeft} label="Reply" onClick={() => { setReplyingTo(quoteOf(picked[0], currentUser?.displayName)); clearSelected(); }} />}
      <Btn icon={allStarred ? StarOff : Star} label={allStarred ? "Remove stars" : "Star"} disabled={!picked.length} onClick={() => { setStarred(picked.filter((m) => !m.viewOnce), activeConversation.id, activeConversation.participant?.displayName, !allStarred); clearSelected(); }} />
      <Btn icon={Copy} label="Copy" disabled={!texts.length} onClick={() => { copyText(texts.map((m) => (texts.length > 1 ? `[${m.date} ${m.timestamp}] ${m.senderName}: ${m.text}` : m.text)).join("\n")); clearSelected(); }} />
      <Btn icon={Forward} label="Forward" disabled={!picked.length || !picked.every(canForward)} onClick={() => setSheet("forward")} />
      <Btn icon={Trash2} label="Delete" disabled={!picked.length} onClick={() => setSheet("delete")} />
      {sheet === "forward" && <ForwardSheet messages={picked} onClose={() => setSheet(null)} onDone={clearSelected} />}
      {sheet === "delete" && <DeleteSheet messages={picked} onClose={() => setSheet(null)} onDone={clearSelected} />}
    </div>
  );
};

export default MessageMenu;
