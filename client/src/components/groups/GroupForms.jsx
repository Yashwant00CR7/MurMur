// client/src/components/groups/GroupForms.jsx — making and changing groups, communities and channels
import React, { useRef, useState } from "react";
import { Camera, Loader2, Megaphone, Radio, Users } from "lucide-react";
import Avatar from "../Avatar";
import { Label, MainButton, PickList, Sheet, ToggleRow, fieldClass } from "../ui/Sheet";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { updateStore } from "../../utils/chatStore";
import { toast } from "../../utils/toast";
import { shrinkPhoto, uploadFile } from "../../utils/upload";

export const KIND = {
  group: { name: "group", icon: Users, blurb: "Up to 256 people talk together" },
  community: { name: "community", icon: Megaphone, blurb: "Several groups under one roof, with announcements" },
  channel: { name: "channel", icon: Radio, blurb: "You post, anyone can follow and react" }
};

export const openChat = (id) => window.dispatchEvent(new CustomEvent("murmur-open-chat", { detail: id }));

export const PhotoPicker = ({ photo, name, onPhoto }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try { onPhoto((await uploadFile(await shrinkPhoto(file), null, { purpose: "group" })).mediaUrl); }
    catch (err) { toast(err.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex justify-center py-2">
      <button type="button" onClick={() => input.current.click()} aria-label="Choose a picture" className="relative">
        <Avatar src={photo} alt={name || "?"} size={88} />
        <span className="dusk-fill absolute bottom-0 right-0 w-8 h-8 rounded-full flex items-center justify-center">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}</span>
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pick} />
    </div>
  );
};

const friendItems = (friends) => friends.map((f) => ({ id: f.id, name: f.displayName, avatar: f.avatar, hint: `@${f.username}` }));

export const NewGroupSheet = ({ kind = "group", community, preset = [], onClose }) => {
  const { friends, addConversation } = useChat();
  const [picked, setPicked] = useState(preset);
  const [step, setStep] = useState(kind === "group" && !preset.length ? "people" : "details");
  const [form, setForm] = useState({ name: "", description: "", photo: "" });
  const [adminsOnly, setAdminsOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const word = KIND[kind].name;

  const create = async () => {
    setBusy(true);
    try {
      const { conversation } = await api.post("/groups", { kind, ...form, memberIds: picked, settings: { send: adminsOnly ? "admins" : "everyone" } });
      if (community) await api.post(`/groups/${community.id}/groups`, { groupId: conversation._id });
      const id = addConversation(conversation);
      onClose();
      if (kind !== "community") openChat(id); else toast("Community created. Open it from your chats.");
    } catch (err) { toast(err.message); setBusy(false); }
  };

  if (step === "people") {
    return (
      <Sheet tall title={`New ${word}`} subtitle="Who's in? You can also invite people with a link later." onClose={onClose}
        footer={<MainButton onClick={() => setStep("details")}>{picked.length ? `Next with ${picked.length}` : "Next"}</MainButton>}>
        <PickList items={friendItems(friends)} picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} empty="Add friends first, or go on and share the invite link" />
      </Sheet>
    );
  }
  return (
    <Sheet title={`New ${word}`} subtitle={KIND[kind].blurb} onClose={onClose}
      footer={<MainButton disabled={!form.name.trim() || busy} onClick={create}>{busy ? "Creating…" : `Create ${word}`}</MainButton>}>
      <PhotoPicker photo={form.photo} name={form.name} onPhoto={(photo) => setForm((f) => ({ ...f, photo }))} />
      <Label>Name</Label>
      <input autoFocus value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={`Name your ${word}`} className={fieldClass} />
      <Label>What is it about?</Label>
      <textarea value={form.description} maxLength={1000} rows={2} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Optional" className={`${fieldClass} resize-none`} />
      {kind === "group" && <ToggleRow label="Only admins can send messages" on={adminsOnly} onChange={setAdminsOnly} />}
    </Sheet>
  );
};

export const EditGroupSheet = ({ conv, onClose }) => {
  const { addConversation } = useChat();
  const [form, setForm] = useState({ name: conv.name, description: conv.description, photo: conv.participant.avatar });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { addConversation((await api.patch(`/groups/${conv.id}`, form)).conversation); onClose(); }
    catch (err) { toast(err.message); setBusy(false); }
  };
  return (
    <Sheet title={`Edit ${KIND[conv.kind].name}`} onClose={onClose} footer={<MainButton disabled={!form.name.trim() || busy} onClick={save}>Save</MainButton>}>
      <PhotoPicker photo={form.photo} name={form.name} onPhoto={(photo) => setForm((f) => ({ ...f, photo }))} />
      <Label>Name</Label>
      <input value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} className={fieldClass} />
      <Label>Description</Label>
      <textarea value={form.description} maxLength={1000} rows={3} onChange={(e) => setForm({ ...form, description: e.target.value })} className={`${fieldClass} resize-none`} />
    </Sheet>
  );
};

export const GroupSettingsSheet = ({ conv, onClose }) => {
  const { addConversation } = useChat();
  const change = async (settings) => {
    try { addConversation((await api.patch(`/groups/${conv.id}`, { settings })).conversation); } catch (err) { toast(err.message); }
  };
  const s = conv.settings;
  const only = (key, label) => <ToggleRow key={key} label={label} on={s[key] === "admins"} onChange={(on) => change({ [key]: on ? "admins" : "everyone" })} />;
  return (
    <Sheet title="Permissions" onClose={onClose}>
      {conv.kind === "group" && <>
        {only("send", "Only admins can send messages")}
        {only("edit", "Only admins can change the name and picture")}
        {only("add", "Only admins can add people")}
        <ToggleRow label="New people see earlier messages" on={Boolean(s.history)} onChange={(history) => change({ history })} />
      </>}
      <ToggleRow label="Approve everyone who joins by link" on={Boolean(s.approve)} onChange={(approve) => change({ approve })} />
    </Sheet>
  );
};

export const AddPeopleSheet = ({ conv, onClose }) => {
  const { friends, addConversation } = useChat();
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const inside = new Set(conv.members.map((m) => m.id));
  const add = async () => {
    setBusy(true);
    try { addConversation((await api.post(`/groups/${conv.id}/members`, { userIds: picked })).conversation); onClose(); }
    catch (err) { toast(err.message); setBusy(false); }
  };
  return (
    <Sheet tall title="Add people" subtitle="You can add your friends. Send anyone else the invite link." onClose={onClose}
      footer={<MainButton disabled={!picked.length || busy} onClick={add}>{picked.length ? `Add ${picked.length}` : "Add"}</MainButton>}>
      <PickList items={friendItems(friends.filter((f) => !inside.has(f.id)))} picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} empty="All your friends are here already" />
    </Sheet>
  );
};

/** A broadcast list: one message, sent to each person in their own chat. */
export const BroadcastEditor = ({ list, onClose, onDone }) => {
  const { friends } = useChat();
  const [name, setName] = useState(list?.name || "");
  const [picked, setPicked] = useState(list?.userIds || []);
  const save = () => {
    const next = { id: list?.id || `b${Date.now()}`, name: name.trim() || `${picked.length} people`, userIds: picked };
    updateStore((s) => ({ broadcasts: list ? s.broadcasts.map((b) => (b.id === list.id ? next : b)) : [...s.broadcasts, next] }));
    onClose();
    onDone?.(next);
  };
  return (
    <Sheet tall title={list ? "Edit broadcast list" : "New broadcast list"} subtitle="Everyone gets your message in their own chat with you. They don't see each other." onClose={onClose}
      footer={<MainButton disabled={picked.length < 2} onClick={save}>{picked.length < 2 ? "Pick at least 2 people" : "Save"}</MainButton>}>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Name (optional)" className={`${fieldClass} mb-3`} />
      <PickList items={friendItems(friends)} picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} empty="Add friends first" />
    </Sheet>
  );
};

