// client/src/components/groups/Members.jsx
import React, { useState } from "react";
import { Check, MessageSquare, ShieldCheck, ShieldOff, UserMinus, UserPlus, X } from "lucide-react";
import Avatar from "../Avatar";
import { Confirm, Row, Sheet, fieldClass } from "../ui/Sheet";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { toast } from "../../utils/toast";
import { openChat } from "./GroupForms";

const RANK = { owner: 0, admin: 1, member: 2 };

export const Requests = ({ conv }) => {
  const { addConversation } = useChat();
  if (!conv.joinRequests?.length) return null;
  const answer = async (id, accept) => {
    try { addConversation((await api.post(`/groups/${conv.id}/requests/${id}`, { accept })).conversation); } catch (err) { toast(err.message); }
  };
  return (
    <div className="mb-3 p-3 rounded-2xl bg-primary/10">
      <p className="text-xs font-bold text-primary dark:text-secondary mb-1">Want to join</p>
      {conv.joinRequests.map((p) => (
        <div key={p.id} className="flex items-center gap-3 py-1.5">
          <Avatar src={p.avatar} alt={p.displayName} size={36} />
          <span className="flex-1 text-sm font-semibold text-light-main dark:text-dark-main truncate">{p.displayName}</span>
          <button type="button" aria-label={`Let ${p.displayName} in`} onClick={() => answer(p.id, true)} className="dusk-fill w-9 h-9 rounded-full flex items-center justify-center"><Check className="w-4 h-4" /></button>
          <button type="button" aria-label={`Turn ${p.displayName} away`} onClick={() => answer(p.id, false)} className="w-9 h-9 rounded-full flex items-center justify-center bg-light-bg dark:bg-dark-bg text-light-muted dark:text-dark-muted"><X className="w-4 h-4" /></button>
        </div>
      ))}
    </div>
  );
};

const MemberSheet = ({ conv, member, onClose }) => {
  const { chatWith, addConversation, getFriendshipStatus, sendFriendRequest } = useChat();
  const [removing, setRemoving] = useState(false);
  const friend = getFriendshipStatus(member.id);
  const run = (fn) => async () => { try { await fn(); onClose(); } catch (err) { toast(err.message); } };
  const setRole = (role) => run(async () => addConversation((await api.patch(`/groups/${conv.id}/members/${member.id}`, { role })).conversation));
  const manage = conv.isAdmin && member.role !== "owner" && conv.kind !== "channel";
  if (removing) {
    return <Confirm title={`Remove ${member.displayName}?`} yes="Remove" danger onClose={onClose}
      onYes={() => api.delete(`/groups/${conv.id}/members/${member.id}`).catch((err) => toast(err.message))} />;
  }
  return (
    <Sheet title={member.displayName} subtitle={member.username && `@${member.username}`} onClose={onClose}>
      {friend === "friends" && <Row icon={MessageSquare} label="Message" onClick={run(async () => openChat(await chatWith(member.id)))} />}
      {friend === "none" && <Row icon={UserPlus} label="Add friend" onClick={run(async () => { const r = await sendFriendRequest(member); toast(r.success ? "Friend request sent" : r.error); })} />}
      {manage && (member.role === "admin" ? <Row icon={ShieldOff} label="Take back admin" onClick={setRole("member")} /> : <Row icon={ShieldCheck} label="Make admin" onClick={setRole("admin")} />)}
      {manage && <Row icon={UserMinus} danger label={`Remove from ${conv.kind}`} onClick={() => setRemoving(true)} />}
    </Sheet>
  );
};

export const MemberList = ({ conv }) => {
  const { currentUser } = useChat();
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState("");
  const list = [...conv.members].filter((m) => m.displayName.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.id === currentUser.id) - Number(a.id === currentUser.id) || RANK[a.role] - RANK[b.role] || a.displayName.localeCompare(b.displayName));
  const member = open && conv.members.find((m) => m.id === open);
  return (
    <div>
      {conv.members.length > 10 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people…" className={`${fieldClass} mb-2`} />}
      {list.map((m) => (
        <button key={m.id} type="button" disabled={m.id === currentUser.id} onClick={() => setOpen(m.id)} className="w-full flex items-center gap-3 px-1 py-2 rounded-2xl text-left hover:bg-light-bg dark:hover:bg-dark-bg">
          <Avatar src={m.avatar} alt={m.displayName} size={40} isOnline={m.isOnline} showStatus={Boolean(m.isOnline)} />
          <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-light-main dark:text-dark-main truncate">{m.id === currentUser.id ? "You" : m.displayName}</span>{m.username && <span className="block text-xs text-light-muted dark:text-dark-muted truncate">@{m.username}</span>}</span>
          {m.role !== "member" && <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary dark:text-secondary text-[11px] font-bold">Admin</span>}
        </button>
      ))}
      {member && <MemberSheet conv={conv} member={member} onClose={() => setOpen(null)} />}
    </div>
  );
};
