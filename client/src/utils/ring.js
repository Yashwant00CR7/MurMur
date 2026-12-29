// client/src/utils/ring.js — the ringing sound; returns a function that stops it
export const startRinging = () => {
  let stopped = false;
  let timer;
  let ctx;
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return () => {}; }
  const ring = () => {
    if (stopped) return;
    if (window.MurMurNative?.isRinging?.()) { timer = setTimeout(ring, 400); return; } // the phone is ringing already
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 440;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.4);
    navigator.vibrate?.(300);
    timer = setTimeout(ring, 1200);
  };
  ring();
  return () => { stopped = true; clearTimeout(timer); ctx.close().catch(() => {}); };
};
