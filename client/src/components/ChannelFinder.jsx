// client/src/components/ChannelFinder.jsx — channels to follow, on the Discover page
import React, { useEffect, useState } from "react";
import { Radio } from "lucide-react";
import Avatar from "./Avatar";
import JoinSheet from "./groups/JoinSheet";
import api from "../api/client";
import { useFeature } from "../utils/features";

const ChannelFinder = ({ query }) => {
  const on = useFeature("channels");
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => api.get(`/groups/channels?q=${encodeURIComponent(query)}`).then((r) => setList(r.channels)).catch(() => {}), query ? 350 : 0);
    return () => clearTimeout(t);
  }, [on, query, open]);
  if (!on || !list.length) return null;
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wider text-light-muted dark:text-dark-muted flex items-center gap-1.5"><Radio className="w-4 h-4 text-primary" /> Channels</h2>
      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
        {list.map((c) => (
          <button key={c.id} type="button" onClick={() => setOpen(c.code)} className="w-36 flex-shrink-0 p-4 rounded-3xl bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border shadow-soft flex flex-col items-center text-center">
            <Avatar src={c.photo} alt={c.name} size={56} />
            <span className="w-full mt-2 text-sm font-bold text-light-main dark:text-dark-main truncate">{c.name}</span>
            <span className="text-[11px] text-light-muted dark:text-dark-muted">{c.memberCount} following</span>
            <span className="mt-2 text-xs font-bold text-primary dark:text-secondary">{c.joined ? "Open" : "Follow"}</span>
          </button>
        ))}
      </div>
      {open && <JoinSheet code={open} onClose={() => setOpen(null)} />}
    </div>
  );
};
export default ChannelFinder;
