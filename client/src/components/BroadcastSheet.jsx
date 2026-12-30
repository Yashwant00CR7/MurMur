// client/src/components/BroadcastSheet.jsx — write once, everyone gets it in their own chat
import React, { useRef, useState } from "react";
import { ImagePlus, Pencil, Trash2, X } from "lucide-react";
import { MainButton, Row, Sheet, fieldClass } from "./ui/Sheet";
import { BroadcastEditor } from "./groups/GroupForms";
import { useChat } from "../context/ChatContext";
import { getStore, updateStore, useChatStore } from "../utils/chatStore";
import { toast } from "../utils/toast";
import { asMessage, shrinkPhoto, uploadFile } from "../utils/upload";

const BroadcastSheet = ({ id, onClose }) => {
  const { friends, chatWith, sendMessage } = useChat();
  const list = useChatStore((s) => s.broadcasts).find((b) => b.id === id);
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(0);
  const input = useRef(null);
  if (!list) return null;
  const people = friends.filter((f) => list.userIds.includes(f.id));
  const send = async () => {
    let media = null;
    let failed = 0;
    try {
      for (let i = 0; i < people.length; i++) {
        setBusy(i + 1);
        try {
          const convId = await chatWith(people[i].id);
          if (file && !media) media = asMessage(await uploadFile(file.type.startsWith("image/") ? await shrinkPhoto(file, getStore().hdMedia) : file, convId));
          sendMessage(convId, { type: "text", ...media, text: text.trim() });
        } catch (err) { failed += 1; if (file && !media) throw err; }
      }
      toast(failed ? `${failed} of ${people.length} couldn't be reached` : `Sent to ${people.length}`);
      onClose();
    } catch (err) { toast(err.message); setBusy(0); }
  };
  if (editing) return <BroadcastEditor list={list} onClose={() => setEditing(false)} />;
  return (
    <Sheet title={list.name} subtitle={people.map((p) => p.displayName.split(" ")[0]).join(", ") || "Nobody on this list is your friend any more"} onClose={onClose}
      footer={<MainButton disabled={!people.length || (!text.trim() && !file) || busy > 0} onClick={send}>{busy ? `Sending ${busy} of ${people.length}…` : `Send to ${people.length}`}</MainButton>}>
      <textarea autoFocus rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Each person gets this in their own chat" className={`${fieldClass} resize-none`} />
      {file && <div className="flex items-center gap-2 mt-2 text-sm text-light-main dark:text-dark-main"><span className="flex-1 truncate">{file.name}</span><button type="button" aria-label="Remove" onClick={() => setFile(null)}><X className="w-4 h-4" /></button></div>}
      <div className="-mx-3 mt-2">
        <Row icon={ImagePlus} label="Add a photo or video" onClick={() => input.current.click()} />
        <Row icon={Pencil} label="Change who's on the list" onClick={() => setEditing(true)} />
        <Row icon={Trash2} danger label="Delete list" onClick={() => { updateStore((s) => ({ broadcasts: s.broadcasts.filter((b) => b.id !== id) })); onClose(); }} />
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="hidden" onChange={(e) => { setFile(e.target.files[0] || null); e.target.value = ""; }} />
    </Sheet>
  );
};
export default BroadcastSheet;
