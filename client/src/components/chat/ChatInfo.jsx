// client/src/components/chat/ChatInfo.jsx — everything about one chat: people, media, settings
import React, { useMemo, useState } from "react";
import { Ban, BellOff, Download, FileText, Film, Flag, Image as ImageIcon, Link2, ListPlus, Loader2, LogOut, Lock, Pencil, RotateCw, Settings2, Star, Timer, Trash2, UserPlus } from "lucide-react";
import Avatar from "../Avatar";
import MediaLightbox from "../MediaLightbox";
import { Confirm, Row, Sheet, ToggleRow } from "../ui/Sheet";
import FormattedText from "./FormattedText";
import { reportTo } from "./MessageMenu";
import { ExportSheet, ListsSheet, MuteSheet, TimerSheet, timerOf, wholeChat } from "./ChatSheets";
import StarredSheet from "./StarredSheet";
import { AddPeopleSheet, EditGroupSheet, GroupSettingsSheet, NewGroupSheet } from "../groups/GroupForms";
import { MemberList, Requests } from "../groups/Members";
import { LockSetup } from "../AppLock";
import { jumpTo } from "../MessageList";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { getStore, isBlocked, isMuted, toggleFlag, useChatStore } from "../../utils/chatStore";
import { hasFeature } from "../../utils/features";
import { inviteLink, shareLink } from "../../utils/links";
import { DURATIONS, isSticker } from "../../utils/rich";
import { toast } from "../../utils/toast";

const LINKS = /(?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
const formatBytes = (b) => (!b ? "" : b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

const Media = ({ conv, tab, onJump }) => {
  const [every, setEvery] = useState(null);
  const [loading, setLoading] = useState(0);
  const [open, setOpen] = useState(null);
  const list = useMemo(() => [...(every || conv.messages)].filter((m) => !m.deletedForEveryone && !m.viewOnce && !getStore().hidden[m.id]).reverse(), [every, conv.messages]);
  const seen = list.filter((m) => m.mediaUrl && ["image", "video"].includes(m.type) && !isSticker(m.originalFileName));
  const docs = list.filter((m) => ["file", "document"].includes(m.type) && m.mediaUrl);
  const links = list.flatMap((m) => ((!m.type || m.type === "text") && m.text?.match(LINKS) || []).map((url, i) => ({ url, m, key: `${m.id}-${i}` })));
  const all = async () => {
    setLoading(1);
    try { setEvery(await wholeChat(conv.id, setLoading)); } catch (err) { toast(err.message); }
    setLoading(0);
  };
  const empty = !(tab === "media" ? seen : tab === "links" ? links : docs).length;
  return (
    <div className="py-2">
      {tab === "media" && (
        <div className="grid grid-cols-3 gap-1.5">
          {seen.map((m) => (
            <button key={m.id} type="button" onClick={() => setOpen(m)} className="relative aspect-square rounded-xl overflow-hidden bg-light-bg dark:bg-dark-bg">
              {m.type === "image" ? <img src={m.mediaUrl} alt="" loading="lazy" className="w-full h-full object-cover" /> : <><video src={m.mediaUrl} preload="metadata" muted className="w-full h-full object-cover" /><Film className="absolute bottom-1.5 left-1.5 w-4 h-4 text-white drop-shadow" /></>}
            </button>
          ))}
        </div>
      )}
      {tab === "links" && links.map(({ url, m, key }) => (
        <div key={key} className="flex items-center gap-2 py-2">
          <a href={/^http/.test(url) ? url : `https://${url}`} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary dark:text-secondary flex items-center justify-center flex-shrink-0"><Link2 className="w-4 h-4" /></span>
            <span className="min-w-0"><span className="block text-sm font-semibold text-light-main dark:text-dark-main truncate">{url.replace(/^https?:\/\/(www\.)?/, "")}</span><span className="block text-xs text-light-muted dark:text-dark-muted">{m.date}</span></span>
          </a>
          <button type="button" onClick={() => onJump(m.id)} className="px-2 py-1 text-xs font-bold text-primary dark:text-secondary">Show</button>
        </div>
      ))}
      {tab === "docs" && docs.map((m) => (
        <a key={m.id} href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-2.5 mb-2 rounded-xl bg-light-bg dark:bg-dark-bg">
          <span className="w-9 h-9 rounded-lg bg-primary/10 text-primary dark:text-secondary flex items-center justify-center flex-shrink-0"><FileText className="w-4 h-4" /></span>
          <span className="flex-1 min-w-0"><span className="block text-xs font-semibold text-light-main dark:text-dark-main truncate">{m.originalFileName || "Document"}</span><span className="block text-[11px] text-light-muted dark:text-dark-muted">{[formatBytes(m.fileSize), m.date].filter(Boolean).join(" · ")}</span></span>
          <Download className="w-4 h-4 text-light-muted dark:text-dark-muted" />
        </a>
      ))}
      {empty && (
        <div className="flex flex-col items-center py-10 text-center">
          <ImageIcon className="w-7 h-7 text-light-muted dark:text-dark-muted mb-2" />
          <p className="text-sm font-semibold text-light-main dark:text-dark-main">Nothing here {!every && !conv.olderDone ? "in the latest messages" : "yet"}</p>
        </div>
      )}
      {!every && !conv.olderDone && (
        <button type="button" disabled={loading > 0} onClick={all} className="w-full mt-3 py-2.5 rounded-2xl bg-light-bg dark:bg-dark-bg text-xs font-bold text-primary dark:text-secondary flex items-center justify-center gap-2">
          {loading > 0 ? <><Loader2 className="w-4 h-4 animate-spin" /> {loading} messages…</> : "Look through older messages"}
        </button>
      )}
      {open && <MediaLightbox src={open.mediaUrl} type={open.type} fileName={open.originalFileName} onClose={() => setOpen(null)} />}
    </div>
  );
};

const ChatInfo = ({ conv, participant, lastSeen, onClose, onClear }) => {
  const { currentUser, conversations, blockPerson } = useChat();
  const [tab, setTab] = useState("info");
  const [sheet, setSheet] = useState(null);
  const favourite = useChatStore((s) => Boolean(s.favourite[conv.id]));
  const locked = useChatStore((s) => Boolean(s.locked[conv.id]));
  const lock = useChatStore((s) => s.lock);
  const muted = isMuted(conv.id, useChatStore((s) => s.muted));
  const blocked = isBlocked(participant.id, useChatStore((s) => s.blocked));
  const secs = timerOf(conv, useChatStore((s) => s.timers));
  const group = conv.isGroup;
  const self = conv.kind === "self";
  const direct = !group && !self;
  const shared = direct ? conversations.filter((c) => c.kind === "group" && c.members.some((m) => m.id === participant.id)) : [];
  const mayEdit = group && (conv.isAdmin || conv.settings.edit !== "admins");
  const mayAdd = conv.kind === "group" && (conv.isAdmin || conv.settings.add !== "admins");
  const mayTime = !group || conv.kind === "group" && (conv.isAdmin || conv.settings.edit !== "admins");
  const jump = (id) => { onClose(); setTimeout(() => jumpTo(id), 250); };
  const toggleLock = () => (!lock ? setSheet("lock") : (toggleFlag("locked", conv.id), toast(locked ? "Chat unlocked" : "Locked. Find it under Locked chats.")));

  return (
    <Sheet tall title={group ? `${conv.kind === "channel" ? "Channel" : "Group"} info` : self ? "Notes to self" : "Chat info"} onClose={onClose}
      action={mayEdit && <button type="button" aria-label="Edit" onClick={() => setSheet("edit")} className="p-1.5 rounded-xl text-light-muted dark:text-dark-muted"><Pencil className="w-[18px] h-[18px]" /></button>}>
      <div className="flex items-center gap-3.5 pb-3">
        <button type="button" disabled={!participant.avatar} onClick={() => setSheet("photo")} aria-label="Open picture"><Avatar src={participant.avatar} alt={participant.displayName} size={60} isOnline={participant.isOnline} showStatus={direct} /></button>
        <div className="min-w-0">
          <h4 className="text-base font-semibold text-light-main dark:text-dark-main leading-tight break-words">{participant.displayName}</h4>
          <p className="text-xs text-light-muted dark:text-dark-muted">{group ? participant.statusText : self ? "Only you can see this" : `@${participant.username} · ${lastSeen}`}</p>
        </div>
      </div>
      {participant.bio && <p className="text-sm text-light-main dark:text-dark-main mb-3 whitespace-pre-wrap break-words"><FormattedText text={participant.bio} /></p>}

      <div className="flex border-b border-light-border dark:border-dark-border">
        {["info", "media", "links", "docs"].map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={`flex-1 py-2 text-xs font-semibold border-b-2 capitalize ${tab === t ? "border-primary text-primary dark:text-secondary" : "border-transparent text-light-muted dark:text-dark-muted"}`}>{t}</button>
        ))}
      </div>

      {tab !== "info" ? <Media conv={conv} tab={tab} onJump={jump} /> : (
        <div className="pt-2 -mx-2">
          {group && <div className="px-2"><Requests conv={conv} /></div>}
          {!self && <Row icon={BellOff} label="Mute notifications" hint={muted ? "Muted" : undefined} onClick={() => setSheet("mute")} />}
          <Row icon={Star} label="Starred messages" onClick={() => setSheet("starred")} />
          {mayTime && conv.kind !== "channel" && <Row icon={Timer} label="Disappearing messages" hint={DURATIONS.find((d) => d.secs === secs)?.label || "Off"} onClick={() => setSheet("timer")} />}
          <ToggleRow icon={Star} label="Favourite" on={favourite} onChange={() => toggleFlag("favourite", conv.id)} />
          <Row icon={ListPlus} label="Add to a list" onClick={() => setSheet("lists")} />
          <ToggleRow icon={Lock} label="Lock this chat" hint="On this device, behind your PIN" on={locked} onChange={toggleLock} />
          <Row icon={Download} label="Export chat" onClick={() => setSheet("export")} />
          {group && conv.inviteCode && <Row icon={Link2} label="Share invite link" hint={inviteLink(conv.inviteCode)} onClick={() => shareLink(`${conv.kind === "channel" ? "Follow" : "Join"} ${conv.name} on MurMur:`, inviteLink(conv.inviteCode))} />}
          {group && conv.isAdmin && <>
            <Row icon={RotateCw} label="Make a new invite link" hint="The old one stops working" onClick={() => api.post(`/groups/${conv.id}/invite`).then(() => toast("New link made")).catch((err) => toast(err.message))} />
            <Row icon={Settings2} label="Permissions" onClick={() => setSheet("settings")} />
          </>}
          {mayAdd && <Row icon={UserPlus} label="Add people" onClick={() => setSheet("add")} />}
          {group && <div className="px-3 pt-2"><p className="text-xs font-bold text-light-muted dark:text-dark-muted mb-1">{conv.kind === "channel" ? "Admins" : "People"}</p><MemberList conv={conv} /></div>}
          {direct && hasFeature("groups") && <Row icon={UserPlus} label={`New group with ${participant.displayName}`} onClick={() => setSheet("newgroup")} />}
          {shared.length > 0 && (
            <div className="px-3 py-2"><p className="text-xs font-bold text-light-muted dark:text-dark-muted mb-1">{shared.length} {shared.length === 1 ? "group" : "groups"} in common</p>
              {shared.map((g) => <div key={g.id} className="flex items-center gap-3 py-1.5"><Avatar src={g.participant.avatar} alt={g.name} size={34} /><span className="text-sm font-semibold text-light-main dark:text-dark-main truncate">{g.name}</span></div>)}</div>
          )}
          <Row icon={Trash2} danger label="Clear chat" onClick={onClear} />
          {direct && <Row icon={Ban} danger label={blocked ? `Unblock ${participant.displayName}` : `Block ${participant.displayName}`} onClick={() => (blocked ? blockPerson(participant.id, false).then(() => toast("Unblocked")).catch((err) => toast(err.message)) : setSheet("block"))} />}
          {!self && hasFeature("block") && <Row icon={Flag} danger label="Report" onClick={() => setSheet("report")} />}
          {group && <Row icon={LogOut} danger label={conv.kind === "channel" ? "Unfollow" : "Leave group"} onClick={() => setSheet("leave")} />}
        </div>
      )}

      {sheet === "photo" && <MediaLightbox src={participant.avatar} fileName={`${participant.displayName}.jpg`} onClose={() => setSheet(null)} />}
      {sheet === "mute" && <MuteSheet convId={conv.id} onClose={() => setSheet(null)} />}
      {sheet === "starred" && <StarredSheet convId={conv.id} onJump={(m) => jump(m.id)} onClose={() => setSheet(null)} />}
      {sheet === "timer" && <TimerSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "lists" && <ListsSheet convId={conv.id} onClose={() => setSheet(null)} />}
      {sheet === "export" && <ExportSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "edit" && <EditGroupSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "settings" && <GroupSettingsSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "add" && <AddPeopleSheet conv={conv} onClose={() => setSheet(null)} />}
      {sheet === "newgroup" && <NewGroupSheet preset={[participant.id]} onClose={() => setSheet(null)} />}
      {sheet === "lock" && <LockSetup onClose={() => setSheet(null)} onDone={() => { toggleFlag("locked", conv.id, true); toast("Locked. Find it under Locked chats."); }} />}
      {sheet === "block" && <Confirm title={`Block ${participant.displayName}?`} danger yes="Block" onClose={() => setSheet(null)}
        text={hasFeature("block") ? "They can't message or call you, or see your status. They aren't told." : "You won't see their messages or hear their calls on this device. MurMur's server can't stop them from sending yet."}
        onYes={() => blockPerson(participant.id, true).then(() => toast("Blocked")).catch((err) => toast(err.message))} />}
      {sheet === "report" && <Confirm title={`Report ${participant.displayName}?`} danger yes="Report" onClose={() => setSheet(null)} text="The people who run MurMur are told."
        onYes={() => reportTo(group ? { conversationId: conv.id, reason: "Reported from group info" } : { userId: participant.id, reason: "Reported from chat info" })} />}
      {sheet === "leave" && <Confirm title={conv.kind === "channel" ? `Unfollow ${conv.name}?` : `Leave ${conv.name}?`} danger yes={conv.kind === "channel" ? "Unfollow" : "Leave"} onClose={() => setSheet(null)}
        text={conv.members.length === 1 && conv.memberCount === 1 ? "You're the last one here, so it is deleted." : undefined}
        onYes={() => api.delete(`/groups/${conv.id}/members/${currentUser.id}`).catch((err) => toast(err.message))} />}
    </Sheet>
  );
};
export default ChatInfo;
