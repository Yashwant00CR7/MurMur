// client/src/components/chat/useVoice.js — recording a voice message
import { useCallback, useEffect, useRef, useState } from "react";

const BARS = 28;
const LIMIT = 300;
const TYPE = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));

/** `onDone({ file, duration, url })` gets each finished recording. */
export const useVoice = (onDone) => {
  const [state, setState] = useState("idle"); // idle | starting | recording | paused
  const [seconds, setSeconds] = useState(0);
  const [bars, setBars] = useState(() => Array(BARS).fill(4));
  const [error, setError] = useState("");
  const run = useRef(null); // { recorder, stream, ctx, raf, chunks, ms, since, keep }
  const done = useRef(onDone);
  done.current = onDone;

  const close = useCallback((r) => {
    if (!r) return;
    cancelAnimationFrame(r.raf);
    r.stream?.getTracks().forEach((t) => t.stop());
    r.ctx?.close().catch(() => {});
  }, []);

  const length = (r) => r.ms + (r.since ? Date.now() - r.since : 0);

  const start = useCallback(async () => {
    if (run.current) return false;
    const r = { chunks: [], ms: 0, since: 0, keep: true };
    run.current = r;
    setError(""); setSeconds(0); setBars(Array(BARS).fill(4)); setState("starting");
    try {
      // The call filters (echo, noise) would swallow a laptop's own microphone
      r.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
      if (run.current !== r) { close(r); return false; } // cancelled while the phone was asking
      r.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (r.ctx.state === "suspended") await r.ctx.resume();
      const meter = r.ctx.createAnalyser();
      meter.fftSize = 256;
      meter.smoothingTimeConstant = 0.5;
      r.ctx.createMediaStreamSource(r.stream).connect(meter);
      const data = new Uint8Array(meter.frequencyBinCount);
      let smooth = Array(BARS).fill(4);
      const draw = () => {
        meter.getByteFrequencyData(data);
        const step = Math.floor(data.length * 0.6) / BARS;
        smooth = smooth.map((v, i) => {
          const from = Math.floor(i * step), to = Math.max(from + 1, Math.floor((i + 1) * step));
          let sum = 0;
          for (let j = from; j < to; j++) sum += data[j];
          const target = r.since ? Math.max(6, Math.min(100, (sum / (to - from) / 255) * 160)) : 6;
          return target > v ? v * 0.4 + target * 0.6 : v * 0.6 + target * 0.4;
        });
        setBars([...smooth]);
        setSeconds(Math.floor(length(r) / 1000));
        if (length(r) >= LIMIT * 1000 && r.recorder.state !== "inactive") r.recorder.stop();
        r.raf = requestAnimationFrame(draw);
      };
      const type = TYPE();
      r.recorder = new MediaRecorder(r.stream, type ? { mimeType: type } : undefined);
      r.recorder.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
      r.recorder.onstop = () => {
        const ms = length(r);
        close(r);
        if (run.current === r) run.current = null;
        setState("idle");
        setSeconds(0);
        if (!r.keep) return;
        const mime = (r.recorder.mimeType || type || "audio/webm").split(";")[0];
        const file = new File([new Blob(r.chunks, { type: mime })], `voice.${mime.split("/")[1]}`, { type: mime });
        if (ms < 700 || !file.size) return setError("That was too short. Hold the button while you talk, or tap it once.");
        done.current({ file, duration: Math.max(1, Math.round(ms / 1000)), url: URL.createObjectURL(file) });
      };
      r.recorder.start(100);
      r.since = Date.now();
      setState("recording");
      draw();
      return true;
    } catch {
      close(r);
      if (run.current === r) run.current = null;
      setState("idle");
      setError("Microphone access denied. Please allow microphone permission.");
      return false;
    }
  }, [close]);

  const finish = useCallback((keep) => {
    const r = run.current;
    if (!r) return;
    r.keep = keep;
    if (r.recorder && r.recorder.state !== "inactive") return r.recorder.stop();
    if (!r.recorder) { run.current = null; close(r); setState("idle"); }
  }, [close]);

  const pause = useCallback(() => {
    const r = run.current;
    if (r?.recorder?.state === "recording") { r.recorder.pause(); r.ms = length(r); r.since = 0; setState("paused"); }
    else if (r?.recorder?.state === "paused") { r.recorder.resume(); r.since = Date.now(); setState("recording"); }
  }, []);

  useEffect(() => () => finish(false), [finish]);

  return { state, seconds, bars, error, setError, start, pause, stop: useCallback(() => finish(true), [finish]), cancel: useCallback(() => finish(false), [finish]) };
};
