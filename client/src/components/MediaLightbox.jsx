// client/src/components/MediaLightbox.jsx
import React, { useEffect, useState, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, Download, ExternalLink } from "lucide-react";
import { useSwipeDownDismiss } from "../hooks/useSwipeDownDismiss";
import { haptic } from "../utils/haptics";
import { saveUrl } from "../utils/save";

const RESET = { scale: 1, x: 0, y: 0, live: false };

const MediaLightbox = ({ src, type = "image", fileName, onClose }) => {
  const [view, setView] = useState(RESET);
  const grip = useRef(null);
  const zoomed = view.scale > 1;
  const lastTapRef = useRef(0);
  const swipeDown = useSwipeDownDismiss({ enabled: Boolean(src) && !zoomed, onClose });

  const handleImageTap = useCallback((e) => {
    e.stopPropagation();
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0;
      haptic.light();
      setView((v) => (v.scale > 1 ? RESET : { scale: 2.5, x: 0, y: 0, live: false }));
    } else {
      lastTapRef.current = now;
    }
  }, []);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  if (!src) return null;

  const handleDownload = () => saveUrl(src, fileName || `murmur-${Date.now()}.${type === "image" ? "jpg" : "mp4"}`);

  // Two fingers zoom, one finger moves a zoomed picture
  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onTouchStart = (e) => {
    const t = e.touches;
    if (t.length === 2) grip.current = { spread: spread(t), scale: view.scale, x: view.x, y: view.y, cx: (t[0].clientX + t[1].clientX) / 2, cy: (t[0].clientY + t[1].clientY) / 2 };
    else if (t.length === 1 && view.scale > 1) grip.current = { x: view.x, y: view.y, cx: t[0].clientX, cy: t[0].clientY };
    if (grip.current) e.stopPropagation();
  };
  const onTouchMove = (e) => {
    const g = grip.current;
    const t = e.touches;
    if (!g) return;
    e.stopPropagation();
    if (g.spread && t.length === 2) {
      const cx = (t[0].clientX + t[1].clientX) / 2, cy = (t[0].clientY + t[1].clientY) / 2;
      setView({ scale: Math.min(6, Math.max(1, (g.scale * spread(t)) / g.spread)), x: g.x + cx - g.cx, y: g.y + cy - g.cy, live: true });
    } else if (!g.spread && t.length === 1) setView((v) => ({ ...v, x: g.x + t[0].clientX - g.cx, y: g.y + t[0].clientY - g.cy, live: true }));
  };
  const onTouchEnd = (e) => {
    if (!grip.current) return;
    e.stopPropagation();
    grip.current = null;
    setView((v) => (v.scale < 1.05 ? RESET : { ...v, live: false }));
  };

  return createPortal(
    <div
      className="fixed inset-0 bg-black/90 z-[83] flex items-center justify-center p-4 animate-in fade-in duration-150"
      style={{ opacity: swipeDown.opacity }}
      onClick={onClose}
      {...swipeDown.handlers}
    >
      {/* Toolbar */}
      <div
        className="absolute top-4 right-4 flex items-center gap-2 z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={handleDownload}
          className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          title="Download"
        >
          <Download className="w-5 h-5" />
        </button>
        <a
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          title="Open in new tab"
          onClick={(e) => e.stopPropagation()}
        >
          <ExternalLink className="w-5 h-5" />
        </a>
        <button
          onClick={onClose}
          className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          title="Close (Esc)"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Media */}
      <div
        className="max-w-5xl max-h-[90vh] w-full h-full flex items-center justify-center"
        style={swipeDown.sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {type === "image" ? (
          <img
            src={src}
            alt={fileName || "Shared image"}
            onClick={handleImageTap}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
              touchAction: "none",
              transition: view.live ? "none" : "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
              cursor: zoomed ? "zoom-out" : "zoom-in",
            }}
            className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl select-none"
            draggable={false}
          />
        ) : (
          <video
            src={src}
            controls
            autoPlay
            className="max-w-full max-h-[88vh] rounded-xl shadow-2xl"
          >
            Your browser does not support this video format.
          </video>
        )}
      </div>
    </div>,
    document.body
  );
};

export default MediaLightbox;
