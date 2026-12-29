// client/src/components/CallLinkSheet.jsx — make a call link, or join one
import React, { useEffect, useState } from "react";
import { Copy, Loader2, Phone, Share2, Video } from "lucide-react";
import { MainButton, Row, Sheet } from "./ui/Sheet";
import { copyText } from "./chat/MessageMenu";
import { useRooms } from "../context/RoomContext";
import api from "../api/client";
import { callLink, shareLink } from "../utils/links";
import { toast } from "../utils/toast";

export const NewCallLink = ({ onClose }) => {
  const { joinLink } = useRooms();
  const [link, setLink] = useState(null);
  const make = (type) => api.post("/extras/call-links", { type }).then((r) => setLink(r.link)).catch((err) => toast(err.message));
  return (
    <Sheet title="Call link" subtitle={link ? "Anyone with a MurMur account and this link can ask to join. You let them in." : "Send it to people, and they join when it suits them. Up to 8 in one call."} onClose={onClose}>
      {!link ? <><Row icon={Video} label="Video call" onClick={() => make("video")} /><Row icon={Phone} label="Voice call" onClick={() => make("voice")} /></> : <>
        <p className="px-4 py-3 rounded-2xl bg-light-bg dark:bg-dark-bg text-sm break-all text-light-main dark:text-dark-main select-text">{callLink(link.code)}</p>
        <Row icon={Share2} label="Share" onClick={() => shareLink(`Join my ${link.type} call on MurMur:`, callLink(link.code))} />
        <Row icon={Copy} label="Copy" onClick={() => copyText(callLink(link.code))} />
        <Row icon={link.type === "video" ? Video : Phone} label="Start the call now" hint="People can only join while you're in it" onClick={() => { onClose(); joinLink(link.code, link.type); }} />
      </>}
    </Sheet>
  );
};

export const JoinCallSheet = ({ code, onClose }) => {
  const { joinLink } = useRooms();
  const [link, setLink] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api.get(`/extras/call-links/${encodeURIComponent(code)}`).then((r) => setLink(r.link)).catch((err) => setError(err.message)); }, [code]);
  return (
    <Sheet title={link ? `${link.owner?.displayName || "MurMur"}'s ${link.type} call` : "Call link"} onClose={onClose}
      footer={link && <MainButton onClick={() => { onClose(); joinLink(code, link.type); }}>Join call</MainButton>}>
      {error ? <p className="py-8 text-center text-sm text-light-muted dark:text-dark-muted">{error}</p> : !link ? <Loader2 className="w-6 h-6 mx-auto my-8 animate-spin text-primary" />
        : <p className="text-sm text-light-muted dark:text-dark-muted">Your {link.type === "video" ? "camera and microphone turn" : "microphone turns"} on when you join.</p>}
    </Sheet>
  );
};
