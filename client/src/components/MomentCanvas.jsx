// client/src/components/MomentCanvas.jsx
import React, { useCallback, useEffect, useRef } from "react";
import { effectFor, isHoot } from "../utils/moments";
import { playHoot } from "../utils/sounds";
import { haptic } from "../utils/haptics";
import { getNotifSettings } from "../pages/Settings";

const CONFETTI = ["#FFB23E", "#7A5AF0", "#F0587E", "#35C6A4", "#4FA3FF"];
const FRESH_MS = 60_000;

// Messages that already had their moment, so reopening a chat never replays it
const played = new Set();

const spawn = (effect, w, h) => {
  const falls = effect.id === "snow" || effect.id === "confetti";
  return Array.from({ length: effect.id === "confetti" ? 90 : 26 }, () => ({
    x: Math.random() * w,
    y: falls ? -20 - Math.random() * h * 0.5 : h + 20 + Math.random() * h * 0.4,
    vx: (Math.random() - 0.5) * 50,
    vy: (falls ? 1 : -1) * (effect.id === "snow" ? 90 + Math.random() * 80 : 200 + Math.random() * 220),
    spin: (Math.random() - 0.5) * 6,
    angle: Math.random() * 6,
    size: effect.glyphs ? 16 + Math.random() * 20 : 6 + Math.random() * 6,
    glyph: effect.glyphs?.[Math.floor(Math.random() * effect.glyphs.length)],
    color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
  }));
};

/** Plays an effect over the chat when a fresh message calls for one. */
const MomentCanvas = ({ messages, currentUserId }) => {
  const canvasRef = useRef(null);
  const frameRef = useRef(0);

  const play = useCallback((effect) => {
    const canvas = canvasRef.current;
    if (!canvas || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    cancelAnimationFrame(frameRef.current);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const bits = spawn(effect, w, h);
    const LIFE = 3.4;
    const start = performance.now();
    let last = start;
    const tick = (now) => {
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, w, h);
      if (t > LIFE) return;
      g.globalAlpha = Math.min(1, (LIFE - t) / 0.8);
      for (const b of bits) {
        b.x += (b.vx + Math.sin(t * 3 + b.angle) * 24) * dt;
        b.y += b.vy * dt;
        g.save();
        g.translate(b.x, b.y);
        if (b.glyph) {
          g.font = `${b.size}px sans-serif`;
          g.fillStyle = "#CFE3FF";
          g.rotate(Math.sin(t * 2 + b.angle) * 0.3);
          g.fillText(b.glyph, 0, 0);
        } else {
          g.rotate(b.angle + b.spin * t);
          g.fillStyle = b.color;
          g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        }
        g.restore();
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
  }, []);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  useEffect(() => {
    const msg = messages[messages.length - 1];
    if (!msg || msg.type !== "text" || msg.deletedForEveryone || played.has(msg.id)) return;
    const isMine = msg.senderId === currentUserId;
    // My own message plays as I send it; the confirmed copy that replaces it stays quiet
    const fresh = isMine
      ? msg.status === "sending"
      : Math.abs(Date.now() - (msg.createdAtMs || 0)) < FRESH_MS;
    played.add(msg.id);
    if (!fresh) return;
    if (isHoot(msg.text)) {
      if (getNotifSettings().soundAlerts) playHoot();
      if (!isMine) haptic.success();
      return;
    }
    const effect = effectFor(msg.text);
    if (effect) play(effect);
  }, [messages, currentUserId, play]);

  return <canvas ref={canvasRef} data-moment-canvas className="absolute inset-0 w-full h-full pointer-events-none z-10" />;
};

export default MomentCanvas;
