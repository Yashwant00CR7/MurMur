// client/src/components/ui/Toaster.jsx
import React, { useEffect, useState } from "react";
import { onToast } from "../../utils/toast";

const Toaster = () => {
  const [note, setNote] = useState(null);
  useEffect(() => {
    let timer;
    const stop = onToast((text, action) => { setNote({ text, action }); clearTimeout(timer); timer = setTimeout(() => setNote(null), action ? 5000 : 3200); });
    return () => { stop(); clearTimeout(timer); };
  }, []);
  if (!note) return null;
  return (
    <div role="status" className={`fixed left-1/2 -translate-x-1/2 z-[200] w-max max-w-[88vw] px-4 py-2.5 rounded-2xl bg-light-main dark:bg-dark-main text-white dark:text-dark-bg text-sm font-semibold shadow-2xl animate-in fade-in duration-150 flex items-center gap-4 ${note.action ? "" : "pointer-events-none"}`}
      style={{ bottom: "calc(96px + env(safe-area-inset-bottom, 0px))" }}>
      <span>{note.text}</span>
      {note.action && <button type="button" onClick={() => { note.action.onClick(); setNote(null); }} className="text-secondary dark:text-primary font-bold">{note.action.label}</button>}
    </div>
  );
};
export default Toaster;
