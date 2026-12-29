// client/src/components/ui/Sheet.jsx — bottom sheet on a phone, centred card on a desktop
import React from "react";
import { createPortal } from "react-dom";
import { Check, Search, X } from "lucide-react";
import Avatar from "../Avatar";
import { useBackClose } from "../../hooks/useBackClose";
import { useSwipeDownDismiss } from "../../hooks/useSwipeDownDismiss";

export const Sheet = ({ title, subtitle, onClose, children, footer, tall = false, z = 80, action }) => {
  useBackClose(true, onClose);
  const drag = useSwipeDownDismiss({ enabled: true, onClose });
  return createPortal(
    <div className="fixed inset-0 flex flex-col justify-end md:items-center md:justify-center" style={{ zIndex: z }} onClick={onClose}
      onTouchStart={(e) => e.stopPropagation()} onTouchMove={(e) => e.stopPropagation()} onTouchEnd={(e) => e.stopPropagation()}>
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" style={{ opacity: drag.opacity }} />
      <div
        role="dialog"
        aria-label={title}
        className="relative w-full md:max-w-md bg-light-surface dark:bg-dark-surface md:rounded-3xl rounded-t-3xl shadow-2xl flex flex-col animate-android-sheet"
        style={{ maxHeight: "90dvh", height: tall ? "90dvh" : undefined, ...drag.sheetStyle }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex-shrink-0" {...drag.handlers}>
          <div className="md:hidden flex justify-center pt-3 pb-1"><div className="w-10 h-1 rounded-full bg-light-border dark:bg-dark-border" /></div>
          {title && (
            <div className="flex items-center gap-2 px-5 pt-3 md:pt-5 pb-3">
              <div className="flex-1 min-w-0">
                <h3 className="font-display text-lg leading-tight font-extrabold text-light-main dark:text-dark-main truncate">{title}</h3>
                {subtitle && <p className="text-xs text-light-muted dark:text-dark-muted mt-0.5">{subtitle}</p>}
              </div>
              {action}
              <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-xl text-light-muted hover:text-light-main dark:hover:text-dark-main hover:bg-light-bg dark:hover:bg-dark-bg transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
        <div className="flex-shrink-0 px-5" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))", paddingTop: footer ? 8 : 0 }}>{footer}</div>
      </div>
    </div>,
    document.body
  );
};

export const Row = ({ icon: Icon, label, hint, onClick, danger, right, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className={`w-full flex items-center gap-3.5 px-3 py-3 rounded-2xl text-left transition-colors hover:bg-light-bg dark:hover:bg-dark-bg active:bg-light-bg dark:active:bg-dark-bg disabled:opacity-50 ${danger ? "text-rose-500" : "text-light-main dark:text-dark-main"}`}
  >
    {Icon && <Icon className={`w-5 h-5 flex-shrink-0 ${danger ? "" : "text-primary dark:text-secondary"}`} />}
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-semibold">{label}</span>
      {hint && <span className="block text-xs text-light-muted dark:text-dark-muted mt-0.5">{hint}</span>}
    </span>
    {right}
  </button>
);

export const Switch = ({ on }) => (
  <span aria-hidden="true" className={`w-11 h-6 rounded-full flex-shrink-0 p-0.5 transition-colors ${on ? "bg-primary" : "bg-light-border dark:bg-dark-border"}`}>
    <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : ""}`} />
  </span>
);

export const ToggleRow = ({ on, onChange, ...row }) => <Row {...row} onClick={() => onChange(!on)} right={<Switch on={on} />} />;

export const MainButton = ({ children, className = "", ...props }) => (
  <button type="button" {...props} className={`dusk-fill w-full py-3 rounded-2xl text-sm font-bold disabled:opacity-40 active:scale-[0.98] transition-transform ${className}`}>{children}</button>
);

export const fieldClass =
  "w-full px-4 py-2.5 rounded-2xl bg-light-bg dark:bg-dark-bg border border-light-border/60 dark:border-dark-border text-base md:text-sm text-light-main dark:text-dark-main placeholder:text-light-muted dark:placeholder:text-dark-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary";

export const Label = ({ children }) => <p className="text-xs font-bold text-light-muted dark:text-dark-muted mt-4 mb-1.5 px-1">{children}</p>;

/** A list to pick people or chats from. `items`: [{ id, name, avatar, hint }] */
export const PickList = ({ items, picked, onToggle, empty = "Nobody here yet", placeholder = "Search…" }) => {
  const [q, setQ] = React.useState("");
  const found = items.filter((i) => `${i.name} ${i.hint || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div>
      {items.length > 6 && (
        <div className="relative mb-2">
          <Search className="w-4 h-4 text-light-muted dark:text-dark-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className={`${fieldClass} pl-10`} />
        </div>
      )}
      {found.length === 0 && <p className="py-8 text-center text-sm text-light-muted dark:text-dark-muted">{items.length ? "Nothing matches that" : empty}</p>}
      {found.map((i) => {
        const on = picked.includes(i.id);
        return (
          <button key={i.id} type="button" aria-pressed={on} onClick={() => onToggle(i.id)} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-2xl text-left hover:bg-light-bg dark:hover:bg-dark-bg">
            <Avatar src={i.avatar} alt={i.name} size={42} />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-light-main dark:text-dark-main truncate">{i.name}</span>
              {i.hint && <span className="block text-xs text-light-muted dark:text-dark-muted truncate">{i.hint}</span>}
            </span>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${on ? "dusk-fill" : "border-2 border-light-border dark:border-dark-border"}`}>{on && <Check className="w-4 h-4" />}</span>
          </button>
        );
      })}
    </div>
  );
};

export const Confirm = ({ title, text, yes, danger, onYes, onClose }) => (
  <Sheet title={title} onClose={onClose} z={84}>
    {text && <p className="text-sm text-light-muted dark:text-dark-muted leading-relaxed mb-4">{text}</p>}
    <div className="flex gap-2.5">
      <button type="button" onClick={onClose} className="flex-1 py-3 rounded-2xl border border-light-border dark:border-dark-border text-sm font-semibold text-light-main dark:text-dark-main">Cancel</button>
      <button type="button" onClick={() => { onYes(); onClose(); }} className={`flex-1 py-3 rounded-2xl text-sm font-bold ${danger ? "bg-rose-500 text-white" : "dusk-fill"}`}>{yes}</button>
    </div>
  </Sheet>
);
