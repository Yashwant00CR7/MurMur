// client/src/components/ShareTarget.jsx — something shared into MurMur from another app: who gets it?
import React, { useEffect, useState } from "react";
import { CircleDashed } from "lucide-react";
import { PickList, Row, Sheet } from "./ui/Sheet";
import StatusComposer from "./status/StatusComposer";
import { openChat } from "./groups/GroupForms";
import { useChat } from "../context/ChatContext";
import { useStatus } from "../context/StatusContext";
import { useChatStore } from "../utils/chatStore";
import { toast } from "../utils/toast";

const toFile = ({ name, type, data }) => {
  const raw = atob(data);
  return new File([Uint8Array.from(raw, (c) => c.charCodeAt(0))], name, { type });
};

const ShareTarget = () => {
  const { conversations } = useChat();
  const { on } = useStatus();
  const locked = useChatStore((s) => s.locked);
  const [shared, setShared] = useState(null);
  const [story, setStory] = useState(null);
  useEffect(() => {
    // The Android app hands things over one file at a time, since they can be large
    const take = () => {
      const native = window.MurMurNative;
      if (!native?.takeShared) return;
      try {
        const got = JSON.parse(native.takeShared() || "null");
        if (!got) return;
        const files = Array.from({ length: got.files || 0 }, (_, i) => native.readShared(i)).filter(Boolean).map((f) => toFile(JSON.parse(f)));
        if (got.skipped) toast(`${got.skipped} couldn't be opened or were too big`);
        if (got.text || files.length) setShared({ text: got.text, files });
      } catch (err) { console.warn("[share]", err); toast("Couldn't open what you shared"); }
    };
    take();
    window.addEventListener("murmur-native-share", take);
    return () => window.removeEventListener("murmur-native-share", take);
  }, []);

  if (story) return <StatusComposer initial={story} onClose={() => setStory(null)} />;
  if (!shared) return null;
  const mayWrite = (c) => c.participant && c.kind !== "community" && !locked[c.id] && !(c.isGroup && c.settings.send === "admins" && !c.isAdmin);
  const pick = (convId) => {
    window.__murmurShared = { convId, ...shared };
    setShared(null);
    setTimeout(() => { openChat(convId); setTimeout(() => window.dispatchEvent(new Event("murmur-shared")), 400); }, 60);
  };
  const visual = shared.files.length > 0 && shared.files.every((f) => /^(image|video)\//.test(f.type));
  return (
    <Sheet tall title="Send to…" onClose={() => setShared(null)}>
      {on && visual && <Row icon={CircleDashed} label="My status" onClick={() => { setStory(shared.files); setShared(null); }} />}
      <PickList items={conversations.filter(mayWrite).map((c) => ({ id: c.id, name: c.participant.displayName, avatar: c.participant.avatar }))} picked={[]} onToggle={pick} empty="No chats yet" />
    </Sheet>
  );
};
export default ShareTarget;
