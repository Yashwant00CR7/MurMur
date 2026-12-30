// client/src/components/chat/StarredSheet.jsx
import React from "react";
import { Star } from "lucide-react";
import { Sheet } from "../ui/Sheet";
import { setStarred, useChatStore } from "../../utils/chatStore";
import { previewOf } from "../../utils/rich";

/** Starred messages of one chat, or of all of them. */
const StarredSheet = ({ convId, onJump, onClose }) => {
  const starred = useChatStore((s) => s.starred);
  const locked = useChatStore((s) => s.locked);
  const list = Object.values(starred).filter((m) => (convId ? m.convId === convId : !locked[m.convId])).sort((a, b) => b.at - a.at);
  return (
    <Sheet tall title="Starred messages" onClose={onClose}>
      {!list.length && <p className="py-10 text-center text-sm text-light-muted dark:text-dark-muted">Star a message to find it here again.<br />Hold it, tap More, then Star.</p>}
      {list.map((m) => (
        <div key={m.id} className="flex items-center gap-1">
          <button type="button" onClick={() => onJump(m)} className="flex-1 min-w-0 text-left px-2 py-2.5 rounded-2xl hover:bg-light-bg dark:hover:bg-dark-bg">
            <span className="flex justify-between gap-2 text-xs text-light-muted dark:text-dark-muted"><span className="font-bold truncate">{m.chatName}</span><span className="flex-shrink-0">{new Date(m.createdAtMs).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</span></span>
            <span className="block text-sm text-light-main dark:text-dark-main line-clamp-3 break-words">{previewOf(m.type, m.text, m.originalFileName)}{m.type !== "text" && m.text ? ` · ${m.text}` : ""}</span>
          </button>
          <button type="button" aria-label="Remove star" onClick={() => setStarred([m], m.convId, m.chatName, false)} className="p-2 text-amber-500"><Star className="w-4 h-4 fill-current" /></button>
        </div>
      ))}
    </Sheet>
  );
};
export default StarredSheet;
