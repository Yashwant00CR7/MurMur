// client/src/components/groups/CommunitySheet.jsx — a community and the groups in it
import React, { useCallback, useEffect, useState } from "react";
import { Link2, Loader2, LogOut, Pencil, Plus, RotateCw, Settings2, Unlink, UserPlus, Users } from "lucide-react";
import Avatar from "../Avatar";
import { Confirm, PickList, MainButton, Row, Sheet } from "../ui/Sheet";
import { MemberList, Requests } from "./Members";
import { AddPeopleSheet, EditGroupSheet, GroupSettingsSheet, NewGroupSheet, openChat } from "./GroupForms";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { inviteLink, shareLink } from "../../utils/links";
import { toast } from "../../utils/toast";

const LinkGroupsSheet = ({ community, onClose, onDone }) => {
  const { conversations } = useChat();
  const [picked, setPicked] = useState([]);
  const items = conversations.filter((c) => c.kind === "group" && c.isAdmin && !c.community).map((c) => ({ id: c.id, name: c.name, avatar: c.participant.avatar, hint: c.participant.statusText }));
  const go = async () => {
    try { for (const groupId of picked) await api.post(`/groups/${community.id}/groups`, { groupId }); onDone(); onClose(); }
    catch (err) { toast(err.message); }
  };
  return (
    <Sheet tall title="Add your groups" subtitle="Everyone in them joins the community too" onClose={onClose} footer={<MainButton disabled={!picked.length} onClick={go}>Add</MainButton>}>
      <PickList items={items} picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} empty="You aren't an admin of any other group" />
    </Sheet>
  );
};

const CommunitySheet = ({ id, onClose }) => {
  const { conversations, addConversation, currentUser } = useChat();
  const conv = conversations.find((c) => c.id === id);
  const [groups, setGroups] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [tab, setTab] = useState("groups");
  const load = useCallback(() => api.get(`/groups/${id}/groups`).then((r) => setGroups(r.groups)).catch((err) => toast(err.message)), [id]);
  useEffect(() => { load(); }, [load, conv?.memberCount]);
  if (!conv) return null;

  const open = async (g) => {
    if (g.joined) { onClose(); return openChat(g.id); }
    try {
      const { conversation, asked } = await api.post(`/groups/${id}/groups/${g.id}/join`);
      if (asked) { toast("The admins have to let you in"); return load(); }
      const convId = addConversation(conversation);
      onClose();
      openChat(convId);
    } catch (err) { toast(err.message); }
  };
  const unlink = async (g) => { try { await api.post(`/groups/${id}/groups`, { groupId: g.id, remove: true }); load(); } catch (err) { toast(err.message); } };

  return (
    <Sheet tall title={conv.name} subtitle={`Community · ${conv.memberCount} ${conv.memberCount === 1 ? "person" : "people"}`} onClose={onClose}>
      {conv.description && <p className="text-sm text-light-main dark:text-dark-main mb-3 whitespace-pre-wrap">{conv.description}</p>}
      <div className="flex border-b border-light-border dark:border-dark-border mb-2">
        {["groups", "people", "more"].map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`flex-1 py-2 text-xs font-semibold border-b-2 capitalize ${tab === t ? "border-primary text-primary dark:text-secondary" : "border-transparent text-light-muted dark:text-dark-muted"}`}>
            {t}{t === "people" && conv.joinRequests.length > 0 && ` (${conv.joinRequests.length} new)`}
          </button>
        ))}
      </div>
      {tab === "groups" && <>
        {!groups && <Loader2 className="w-5 h-5 mx-auto my-6 animate-spin text-primary" />}
        {groups?.map((g) => (
          <div key={g.id} className="flex items-center">
            <button type="button" onClick={() => open(g)} className="flex-1 min-w-0 flex items-center gap-3 px-2 py-2.5 rounded-2xl text-left hover:bg-light-bg dark:hover:bg-dark-bg">
              <Avatar src={g.photo} alt={g.name} size={42} />
              <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-light-main dark:text-dark-main truncate">{g.name}</span><span className="block text-xs text-light-muted dark:text-dark-muted">{g.memberCount} {g.memberCount === 1 ? "person" : "people"}</span></span>
              <span className="text-xs font-bold text-primary dark:text-secondary">{g.joined ? "Open" : g.asked ? "Asked" : "Join"}</span>
            </button>
            {conv.isAdmin && g.joined && g.name !== "Announcements" && <button type="button" aria-label={`Take ${g.name} out of the community`} onClick={() => unlink(g)} className="p-2 text-light-muted dark:text-dark-muted"><Unlink className="w-4 h-4" /></button>}
          </div>
        ))}
        {conv.isAdmin && <>
          <Row icon={Plus} label="New group in this community" onClick={() => setSheet("new")} />
          <Row icon={Users} label="Add groups you already have" onClick={() => setSheet("link")} />
        </>}
      </>}
      {tab === "people" && <><Requests conv={conv} /><MemberList conv={conv} /></>}
      {tab === "more" && <>
        {conv.inviteCode && <Row icon={Link2} label="Share invite link" hint={inviteLink(conv.inviteCode)} onClick={() => shareLink(`Join ${conv.name} on MurMur:`, inviteLink(conv.inviteCode))} />}
        {conv.isAdmin && <>
          <Row icon={RotateCw} label="Make a new link" hint="The old one stops working" onClick={() => api.post(`/groups/${id}/invite`).then(() => toast("New link made")).catch((err) => toast(err.message))} />
          <Row icon={UserPlus} label="Add people" onClick={() => setSheet("add")} />
          <Row icon={Pencil} label="Name, picture and description" onClick={() => setSheet("edit")} />
          <Row icon={Settings2} label="Permissions" onClick={() => setSheet("settings")} />
        </>}
        <Row icon={LogOut} danger label="Leave community" hint="You leave its groups too" onClick={() => setSheet("leave")} />
      </>}
      {sheet === "new" && <NewGroupSheet community={conv} onClose={() => { setSheet(null); load(); }} />}
      {sheet === "link" && <LinkGroupsSheet community={conv} onClose={() => setSheet(null)} onDone={load} />}
      {sheet === "add" && <AddPeopleSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "edit" && <EditGroupSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "settings" && <GroupSettingsSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "leave" && <Confirm title={`Leave ${conv.name}?`} text="You also leave every group in it." yes="Leave" danger onClose={() => setSheet(null)}
        onYes={() => api.delete(`/groups/${id}/members/${currentUser.id}`).then(onClose).catch((err) => toast(err.message))} />}
    </Sheet>
  );
};
export default CommunitySheet;
