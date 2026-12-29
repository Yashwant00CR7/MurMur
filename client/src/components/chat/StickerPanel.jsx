// client/src/components/chat/StickerPanel.jsx
import React, { useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Sheet } from "../ui/Sheet";
import { getStore, updateStore, useChatStore } from "../../utils/chatStore";
import { STICKER_FILE } from "../../utils/rich";
import { OWL_STICKERS, owlFile, owlUrl, photoSticker } from "../../utils/stickers";
import { toast } from "../../utils/toast";
import { asMessage, uploadFile } from "../../utils/upload";

const StickerPanel = ({ conversationId, onSend, onClose }) => {
  const mine = useChatStore((s) => s.stickers);
  const [busy, setBusy] = useState(null);
  const input = useRef(null);
  const send = (url) => { onSend({ type: "image", mediaUrl: url, originalFileName: STICKER_FILE, mimeType: "image/webp" }); onClose(); };

  const sendOwl = async (id) => {
    const known = getStore().stickerUrls[id];
    if (known) return send(known);
    setBusy(id);
    try {
      const { mediaUrl } = asMessage(await uploadFile(await owlFile(id), conversationId, { name: STICKER_FILE }));
      updateStore((s) => ({ stickerUrls: { ...s.stickerUrls, [id]: mediaUrl } }));
      send(mediaUrl);
    } catch (err) { toast(err.message); setBusy(null); }
  };
  const make = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("new");
    try {
      const { mediaUrl } = asMessage(await uploadFile(await photoSticker(file), conversationId, { name: STICKER_FILE }));
      updateStore((s) => ({ stickers: [mediaUrl, ...s.stickers].slice(0, 60) }));
    } catch (err) { toast(err.message); }
    setBusy(null);
  };
  const cell = "aspect-square rounded-2xl p-1.5 flex items-center justify-center hover:bg-light-bg dark:hover:bg-dark-bg disabled:opacity-60";
  return (
    <Sheet tall title="Stickers" onClose={onClose}>
      <p className="text-xs font-bold text-light-muted dark:text-dark-muted mb-1">Yours</p>
      <div className="grid grid-cols-4 gap-1 mb-4">
        <button type="button" disabled={Boolean(busy)} onClick={() => input.current.click()} className={`${cell} flex-col gap-1 border-2 border-dashed border-light-border dark:border-dark-border text-[11px] font-semibold text-light-muted dark:text-dark-muted`}>
          {busy === "new" ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className="w-5 h-5" />}From a photo
        </button>
        {mine.map((url) => (
          <button key={url} type="button" onClick={() => send(url)} onContextMenu={(e) => { e.preventDefault(); updateStore((s) => ({ stickers: s.stickers.filter((u) => u !== url) })); toast("Sticker removed"); }} className={cell}><img src={url} alt="Your sticker" className="w-full h-full object-contain" draggable={false} /></button>
        ))}
      </div>
      {mine.length > 0 && <p className="text-[11px] text-light-muted dark:text-dark-muted -mt-2 mb-3">Hold one to remove it.</p>}
      <p className="text-xs font-bold text-light-muted dark:text-dark-muted mb-1">Owls</p>
      <div className="grid grid-cols-4 gap-1">
        {OWL_STICKERS.map((s) => (
          <button key={s.id} type="button" disabled={Boolean(busy)} aria-label={s.label} onClick={() => sendOwl(s.id)} className={`${cell} relative`}>
            <img src={owlUrl(s.id)} alt="" className="w-full h-full object-contain" draggable={false} />
            {busy === s.id && <Loader2 className="absolute w-6 h-6 animate-spin text-primary" />}
          </button>
        ))}
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={make} />
    </Sheet>
  );
};
export default StickerPanel;
