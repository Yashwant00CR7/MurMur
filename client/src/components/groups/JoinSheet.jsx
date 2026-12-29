// client/src/components/groups/JoinSheet.jsx — what an invite link opens
import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Avatar from "../Avatar";
import { MainButton, Sheet } from "../ui/Sheet";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { KIND, openChat } from "./GroupForms";
import { toast } from "../../utils/toast";

const JoinSheet = ({ code, onClose }) => {
  const { addConversation } = useChat();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/groups/invite/${encodeURIComponent(code)}`).then((r) => setInvite(r.invite)).catch((err) => setError(err.message)); }, [code]);

  const join = async () => {
    setBusy(true);
    try {
      const { conversation, asked } = await api.post(`/groups/invite/${encodeURIComponent(code)}`);
      if (asked) { setInvite((i) => ({ ...i, asked: true })); setBusy(false); return; }
      const id = addConversation(conversation);
      onClose();
      if (conversation.kind === "community") toast(`You joined ${conversation.name}. It's in your chats.`); else openChat(id);
    } catch (err) { toast(err.message); setBusy(false); }
  };

  return (
    <Sheet title="Invitation" onClose={onClose} footer={invite && (
      <MainButton disabled={busy || (invite.asked && !invite.joined)} onClick={join}>
        {invite.joined ? "Open" : invite.asked ? "Waiting for an admin" : invite.approve ? "Ask to join" : invite.kind === "channel" ? "Follow" : "Join"}
      </MainButton>
    )}>
      {error && <p className="py-8 text-center text-sm text-light-muted dark:text-dark-muted">{error}</p>}
      {!invite && !error && <Loader2 className="w-6 h-6 mx-auto my-8 animate-spin text-primary" />}
      {invite && (
        <div className="flex flex-col items-center text-center py-3">
          <Avatar src={invite.photo} alt={invite.name} size={80} />
          <h4 className="font-display text-xl font-extrabold text-light-main dark:text-dark-main mt-3">{invite.name}</h4>
          <p className="text-xs text-light-muted dark:text-dark-muted capitalize">{KIND[invite.kind].name} · {invite.memberCount} {invite.kind === "channel" ? "following" : invite.memberCount === 1 ? "person" : "people"}</p>
          {invite.description && <p className="text-sm text-light-main dark:text-dark-main mt-3 whitespace-pre-wrap">{invite.description}</p>}
        </div>
      )}
    </Sheet>
  );
};
export default JoinSheet;
