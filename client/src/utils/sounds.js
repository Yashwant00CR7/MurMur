// client/src/utils/sounds.js
let ctx = null;

/** A soft two-note owl call, synthesised so there is no audio file to download. */
export const playHoot = () => {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.();
    const note = (at, length, from, to) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(from, at);
      osc.frequency.exponentialRampToValueAtTime(to, at + length);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.16, at + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + length);
    };
    const t = ctx.currentTime + 0.02;
    note(t, 0.2, 410, 370);
    note(t + 0.27, 0.5, 430, 320);
  } catch { /* audio unavailable */ }
};
