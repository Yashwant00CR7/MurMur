// client/src/components/chat/MediaEditor.jsx — look at photos and videos before sending: crop, turn, draw, write, caption
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Crop, FileText, Loader2, Pencil, Plus, RotateCw, Send, Type, Undo2, X } from "lucide-react";
import { useBackClose } from "../../hooks/useBackClose";
import { updateStore, useChatStore } from "../../utils/chatStore";
import { toast } from "../../utils/toast";
import { loadImage } from "../../utils/upload";

const COLORS = ["#FFFFFF", "#17141F", "#E5484D", "#FFB23E", "#22B07D", "#4FA3FF", "#7A5AF0"];
let nextId = 1;
export const toItems = (files) => files.map((file) => ({ id: nextId++, file, kind: file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : "file", url: URL.createObjectURL(file), caption: "", undo: [] }));

const toCanvas = async (file) => {
  const img = await loadImage(file);
  const s = Math.min(1, 3000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c;
};
const toFile = (canvas, name) => new Promise((r) => canvas.toBlob((b) => r(new File([b], `${name.replace(/\.\w+$/, "")}.jpg`, { type: "image/jpeg" })), "image/jpeg", 0.94));

/** The picture with whatever is being done to it. All positions are 0 to 1 of the picture. */
const Workbench = ({ item, tool, color, onApply, onDone }) => {
  const box = useRef(null);
  const [strokes, setStrokes] = useState([]);
  const [crop, setCrop] = useState({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [text, setText] = useState({ value: "", x: 0.5, y: 0.5, size: 0.08 });
  const grip = useRef(null);
  const at = (e) => { const r = box.current.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };

  const down = (e) => {
    const p = at(e);
    if (tool === "draw") { setStrokes((s) => [...s, { color, points: [p] }]); grip.current = "draw"; }
    if (tool === "crop") {
      const near = (cx, cy) => Math.hypot((p.x - cx) * box.current.clientWidth, (p.y - cy) * box.current.clientHeight) < 40;
      const { x, y, w, h } = crop;
      grip.current = { from: p, crop, edge: near(x, y) ? "tl" : near(x + w, y) ? "tr" : near(x, y + h) ? "bl" : near(x + w, y + h) ? "br" : "move" };
    }
    if (tool === "text") grip.current = { from: p, text };
    if (tool) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const g = grip.current;
    if (!g) return;
    const p = at(e);
    if (g === "draw") return setStrokes((s) => s.map((k, i) => (i === s.length - 1 ? { ...k, points: [...k.points, p] } : k)));
    const dx = p.x - g.from.x, dy = p.y - g.from.y;
    if (tool === "text") return setText({ ...text, x: Math.min(1, Math.max(0, g.text.x + dx)), y: Math.min(1, Math.max(0, g.text.y + dy)) });
    let { x, y, w, h } = g.crop;
    const min = 0.1;
    if (g.edge === "move") { x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - h, Math.max(0, y + dy)); }
    if (g.edge.includes("l")) { const nx = Math.min(x + w - min, Math.max(0, x + dx)); w += x - nx; x = nx; }
    if (g.edge.includes("r")) w = Math.min(1 - x, Math.max(min, w + dx));
    if (g.edge.includes("t")) { const ny = Math.min(y + h - min, Math.max(0, y + dy)); h += y - ny; y = ny; }
    if (g.edge.includes("b")) h = Math.min(1 - y, Math.max(min, h + dy));
    setCrop({ x, y, w, h });
  };
  const up = () => { grip.current = null; };
  const path = (points) => points.map((p, i) => `${i ? "L" : "M"}${p.x * 1000} ${p.y * 1000}`).join("") + (points.length === 1 ? "l.1 0" : "");

  const apply = async () => {
    if ((tool === "draw" && !strokes.length) || (tool === "text" && !text.value.trim())) return onDone();
    const c = await toCanvas(item.file);
    const g = c.getContext("2d");
    if (tool === "draw") {
      g.lineCap = g.lineJoin = "round";
      g.lineWidth = Math.min(c.width, c.height) * 0.014;
      for (const s of strokes) { g.strokeStyle = s.color; g.beginPath(); s.points.forEach((p, i) => (i ? g.lineTo(p.x * c.width, p.y * c.height) : g.moveTo(p.x * c.width, p.y * c.height))); if (s.points.length === 1) g.lineTo(s.points[0].x * c.width + 0.1, s.points[0].y * c.height); g.stroke(); }
      return onApply(await toFile(c, item.file.name));
    }
    if (tool === "text") {
      const px = text.size * c.width;
      g.font = `800 ${px}px "Bricolage Grotesque", sans-serif`;
      g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      g.lineWidth = px * 0.16; g.strokeStyle = color === "#17141F" ? "#fff" : "#17141F"; g.fillStyle = color;
      const lines = text.value.split("\n");
      lines.forEach((l, i) => { const y = text.y * c.height + (i - (lines.length - 1) / 2) * px * 1.15; g.strokeText(l, text.x * c.width, y); g.fillText(l, text.x * c.width, y); });
      return onApply(await toFile(c, item.file.name));
    }
    const out = document.createElement("canvas");
    out.width = Math.round(crop.w * c.width); out.height = Math.round(crop.h * c.height);
    out.getContext("2d").drawImage(c, crop.x * c.width, crop.y * c.height, out.width, out.height, 0, 0, out.width, out.height);
    onApply(await toFile(out, item.file.name));
  };

  return (
    <>
      <div className="flex-1 min-h-0 flex items-center justify-center p-3">
        <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="relative" style={{ touchAction: tool ? "none" : "auto" }}>
          <img src={item.url} alt="" draggable={false} className="block max-w-full rounded-lg" style={{ maxHeight: "calc(100dvh - 270px)" }} />
          {tool === "draw" && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">{strokes.map((s, i) => <path key={i} d={path(s.points)} fill="none" stroke={s.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}</svg>}
          {tool === "crop" && <div className="absolute border-2 border-white" style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`, boxShadow: "0 0 0 9999px rgba(0,0,0,.55)", clipPath: "none" }}>{["-top-2 -left-2", "-top-2 -right-2", "-bottom-2 -left-2", "-bottom-2 -right-2"].map((c) => <span key={c} className={`absolute w-4 h-4 rounded-full bg-white ${c}`} />)}</div>}
          {tool === "text" && <span className="absolute -translate-x-1/2 -translate-y-1/2 font-display font-extrabold whitespace-pre text-center leading-[1.15] cursor-move" style={{ left: `${text.x * 100}%`, top: `${text.y * 100}%`, color, fontSize: (box.current?.clientWidth || 300) * text.size, WebkitTextStroke: `${(box.current?.clientWidth || 300) * text.size * 0.08}px ${color === "#17141F" ? "#fff" : "#17141F"}`, paintOrder: "stroke fill" }}>{text.value || "Text"}</span>}
        </div>
      </div>
      {tool && (
        <div className="px-4 pb-6 flex items-center gap-3" style={{ paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}>
          {tool === "text" && <><textarea autoFocus rows={1} value={text.value} onChange={(e) => setText({ ...text, value: e.target.value })} placeholder="Write, then drag it" className="flex-1 min-w-0 px-4 py-2.5 rounded-2xl bg-white/15 text-white placeholder:text-white/60 text-base outline-none resize-none" />
            <input type="range" aria-label="Text size" min="0.04" max="0.2" step="0.01" value={text.size} onChange={(e) => setText({ ...text, size: Number(e.target.value) })} className="w-20" /></>}
          {tool === "draw" && <button type="button" aria-label="Undo line" disabled={!strokes.length} onClick={() => setStrokes((s) => s.slice(0, -1))} className="w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center disabled:opacity-40"><Undo2 className="w-5 h-5" /></button>}
          <span className={tool === "text" ? "hidden" : "flex-1"} />
          <button type="button" onClick={onDone} className="px-4 py-2.5 text-sm font-bold text-white/80">Cancel</button>
          <button type="button" aria-label="Apply" onClick={apply} className="dusk-fill w-12 h-12 rounded-full flex items-center justify-center"><Check className="w-6 h-6" /></button>
        </div>
      )}
    </>
  );
};

const MediaEditor = ({ files, onSend, onClose, onceAllowed, single = false, sendLabel = "Send" }) => {
  useBackClose(true, onClose);
  const [items, setItems] = useState(() => toItems(files));
  const [at, setAt] = useState(0);
  const [tool, setTool] = useState(null);
  const [color, setColor] = useState(COLORS[2]);
  const [once, setOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const hd = useChatStore((s) => s.hdMedia);
  const input = useRef(null);
  const item = items[Math.min(at, items.length - 1)];
  const all = useRef(items);
  all.current = items;
  useEffect(() => () => all.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  const change = useCallback((id, patch) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...(typeof patch === "function" ? patch(i) : patch) } : i))), []);
  const apply = (file) => { change(item.id, (i) => ({ file, url: URL.createObjectURL(file), undo: [...i.undo, i.file] })); setTool(null); };
  const undo = () => change(item.id, (i) => { const file = i.undo[i.undo.length - 1]; return { file, url: URL.createObjectURL(file), undo: i.undo.slice(0, -1) }; });
  const turn = async () => {
    setBusy(true);
    try {
      const c = await toCanvas(item.file);
      const out = document.createElement("canvas");
      out.width = c.height; out.height = c.width;
      const g = out.getContext("2d");
      g.translate(out.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0);
      apply(await toFile(out, item.file.name));
    } catch (err) { toast(err.message); }
    setBusy(false);
  };
  const drop = (id) => { const next = items.filter((i) => i.id !== id); if (!next.length) return onClose(); setItems(next); setAt((n) => Math.min(n, next.length - 1)); };
  const visual = item.kind !== "file";
  const onceOk = onceAllowed && items.length === 1 && visual;
  const icon = (Icon, label, onClick, on) => <button key={label} type="button" aria-label={label} title={label} aria-pressed={on} disabled={busy} onClick={onClick} className={`w-10 h-10 rounded-full flex items-center justify-center ${on ? "bg-white text-black" : "bg-white/15 text-white"}`}><Icon className="w-5 h-5" /></button>;

  return createPortal(
    <div className="fixed inset-0 z-[84] bg-[#0c0a14] flex flex-col select-none" role="dialog" aria-label="Before you send">
      <div className="flex items-center gap-2 p-3" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
        {icon(X, "Close", onClose)}
        <span className="flex-1" />
        {item.kind === "image" && <>
          {item.undo.length > 0 && !tool && icon(Undo2, "Undo", undo)}
          <button type="button" aria-pressed={hd} onClick={() => updateStore({ hdMedia: !hd })} className={`px-3 h-10 rounded-full text-xs font-extrabold ${hd ? "bg-white text-black" : "bg-white/15 text-white"}`}>HD</button>
          {icon(RotateCw, "Turn", turn)}
          {icon(Crop, "Crop", () => setTool(tool === "crop" ? null : "crop"), tool === "crop")}
          {icon(Type, "Text", () => setTool(tool === "text" ? null : "text"), tool === "text")}
          {icon(Pencil, "Draw", () => setTool(tool === "draw" ? null : "draw"), tool === "draw")}
        </>}
      </div>
      {["draw", "text"].includes(tool) && <div className="flex justify-center gap-2 pb-1">{COLORS.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === color} onClick={() => setColor(c)} className={`w-7 h-7 rounded-full border-2 ${c === color ? "border-white scale-110" : "border-white/30"}`} style={{ background: c }} />)}</div>}

      {item.kind === "image" ? <Workbench key={`${item.id}-${item.undo.length}-${tool}`} item={item} tool={tool} color={color} onApply={apply} onDone={() => setTool(null)} />
        : item.kind === "video" ? <div className="flex-1 min-h-0 flex items-center justify-center p-3"><video key={item.id} src={item.url} controls playsInline className="max-w-full max-h-full rounded-lg" /></div>
        : <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white p-6 text-center"><FileText className="w-14 h-14" /><p className="font-semibold break-all">{item.file.name}</p><p className="text-sm text-white/60">{item.file.size < 1048576 ? `${Math.max(1, Math.round(item.file.size / 1024))} KB` : `${item.file.size < 1048576 ? `${Math.max(1, Math.round(item.file.size / 1024))} KB` : `${(item.file.size / 1048576).toFixed(1)} MB`}`}</p></div>}

      {!tool && (
        <div className="px-3 pt-2 space-y-2.5" style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}>
          {!single && (items.length > 1 || visual) && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar justify-center">
              {items.length > 1 && items.map((i, n) => (
                <button key={i.id} type="button" onClick={() => (n === at ? drop(i.id) : setAt(n))} aria-label={n === at ? "Remove" : `Show ${n + 1}`} className={`relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-white/10 border-2 ${n === at ? "border-white" : "border-transparent"}`}>
                  {i.kind === "image" ? <img src={i.url} alt="" className="w-full h-full object-cover" /> : i.kind === "video" ? <video src={i.url} muted className="w-full h-full object-cover" /> : <FileText className="w-5 h-5 mx-auto text-white" />}
                  {n === at && <span className="absolute inset-0 bg-black/45 flex items-center justify-center"><X className="w-5 h-5 text-white" /></span>}
                </button>
              ))}
              {visual && <button type="button" aria-label="Add more" onClick={() => input.current.click()} className="w-12 h-12 rounded-xl bg-white/15 text-white flex items-center justify-center flex-shrink-0"><Plus className="w-5 h-5" /></button>}
            </div>
          )}
          <div className="flex items-center gap-2">
            <input value={item.caption} maxLength={1000} onChange={(e) => change(item.id, { caption: e.target.value })} placeholder="Add a caption…" className="flex-1 min-w-0 px-4 py-3 rounded-full bg-white/15 text-white placeholder:text-white/60 text-base outline-none" />
            {onceOk && <button type="button" aria-pressed={once} aria-label="View once" title="View once" onClick={() => { setOnce(!once); toast(once ? "They can keep looking at it" : "They can open it only once"); }} className={`w-11 h-11 rounded-full text-sm font-extrabold flex-shrink-0 border-2 ${once ? "bg-white text-black border-white" : "text-white border-white/50 border-dashed"}`}>1</button>}
            <button type="button" aria-label={sendLabel} disabled={busy} onClick={() => { onSend(items.map(({ file, kind, caption }) => ({ file, kind, caption: caption.trim() })), { once: onceOk && once }); onClose(); }} className="dusk-fill w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0">{busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}</button>
          </div>
        </div>
      )}
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" className="hidden" onChange={(e) => { const more = [...e.target.files]; e.target.value = ""; setItems((l) => [...l, ...toItems(more)].slice(0, 30)); }} />
    </div>, document.body
  );
};
export default MediaEditor;
