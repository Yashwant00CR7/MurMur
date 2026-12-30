// client/src/components/chat/CameraScreen.jsx — take a photo or video, or a round video message
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, RefreshCw, RotateCcw, X, Zap, ZapOff } from "lucide-react";
import { useBackClose } from "../../hooks/useBackClose";
import { haptic } from "../../utils/haptics";
import { toast } from "../../utils/toast";

const VIDEO_TYPE = () => ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const CameraScreen = ({ round = false, onDone, onClose }) => {
  useBackClose(true, onClose);
  const video = useRef(null);
  const stream = useRef(null);
  const recorder = useRef(null);
  const canvasJob = useRef(null);
  const [facing, setFacing] = useState(round ? "user" : "environment");
  const [mode, setMode] = useState(round ? "video" : "photo");
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [torch, setTorch] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [error, setError] = useState("");
  const [clip, setClip] = useState(null);
  const limit = round ? 60 : 180;

  const stopCamera = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };

  useEffect(() => {
    let gone = false;
    stopCamera();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: round ? 640 : 1920 }, height: { ideal: round ? 640 : 1080 } }, audio: mode === "video" })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); }
        setHasTorch(Boolean(s.getVideoTracks()[0].getCapabilities?.().torch));
        setTorch(false);
        setError("");
      })
      .catch(() => !gone && setError(mode === "video" ? "Allow the camera and microphone to record" : "Allow the camera to take photos"));
    return () => { gone = true; };
  }, [facing, mode, round]);
  useEffect(() => () => { stopCamera(); cancelAnimationFrame(canvasJob.current); if (recorder.current?.state === "recording") { recorder.current.onstop = null; recorder.current.stop(); } }, []);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSecs((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  const stop = useCallback(() => { if (recorder.current?.state === "recording") recorder.current.stop(); }, []);
  useEffect(() => { if (recording && secs >= limit) stop(); }, [secs, recording, limit, stop]);

  const photo = () => {
    const v = video.current;
    if (!v?.videoWidth) return;
    haptic.medium();
    const c = document.createElement("canvas");
    c.width = v.videoWidth; c.height = v.videoHeight;
    const g = c.getContext("2d");
    if (facing === "user") { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(v, 0, 0);
    c.toBlob((b) => onDone(new File([b], `murmur-${Date.now()}.jpg`, { type: "image/jpeg" })), "image/jpeg", 0.92);
  };

  const record = () => {
    if (!stream.current) return;
    haptic.medium();
    let source = stream.current;
    if (round) {
      // Record only the square that is shown, small enough to send quickly
      const c = document.createElement("canvas");
      c.width = c.height = 384;
      const g = c.getContext("2d");
      const draw = () => {
        const v = video.current;
        if (v?.videoWidth) {
          const side = Math.min(v.videoWidth, v.videoHeight);
          g.save();
          if (facing === "user") { g.translate(384, 0); g.scale(-1, 1); }
          g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, 384, 384);
          g.restore();
        }
        canvasJob.current = requestAnimationFrame(draw);
      };
      draw();
      source = new MediaStream([...c.captureStream(24).getVideoTracks(), ...stream.current.getAudioTracks()]);
    }
    const type = VIDEO_TYPE();
    const chunks = [];
    const r = new MediaRecorder(source, { mimeType: type, videoBitsPerSecond: round ? 900_000 : 2_000_000 });
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      cancelAnimationFrame(canvasJob.current);
      setRecording(false);
      const base = type.split(";")[0];
      const file = new File([new Blob(chunks, { type: base })], round ? `murmur-video-note.${base === "video/mp4" ? "mp4" : "webm"}` : `murmur-${Date.now()}.${base === "video/mp4" ? "mp4" : "webm"}`, { type: base });
      if (!file.size) return toast("That was too short");
      if (round) setClip({ file, url: URL.createObjectURL(file) }); else onDone(file);
    };
    recorder.current = r;
    setSecs(0);
    r.start(500);
    setRecording(true);
  };

  const light = async () => { try { await stream.current.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); } catch { /* no light */ } };
  const small = "w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center";

  return createPortal(
    <div className="fixed inset-0 z-[84] bg-black flex flex-col items-center justify-between select-none" role="dialog" aria-label="Camera">
      <div className="w-full flex justify-between p-4 z-10" style={{ paddingTop: "max(16px, env(safe-area-inset-top))" }}>
        <button type="button" aria-label="Close camera" onClick={onClose} className={small}><X className="w-5 h-5" /></button>
        {recording && <span className="self-center px-3 py-1 rounded-full bg-rose-500 text-white text-sm font-bold tabular-nums">{clock(secs)}</span>}
        {hasTorch && facing === "environment" ? <button type="button" aria-label="Light" onClick={light} className={small}>{torch ? <Zap className="w-5 h-5" /> : <ZapOff className="w-5 h-5" />}</button> : <span className="w-11" />}
      </div>
      <div className={round ? "w-72 h-72 rounded-full overflow-hidden ring-4 ring-white/20" : "absolute inset-0"}>
        {clip ? <video src={clip.url} autoPlay loop playsInline className="w-full h-full object-cover" /> : <video ref={video} playsInline muted className="w-full h-full object-cover" style={facing === "user" ? { transform: "scaleX(-1)" } : undefined} />}
      </div>
      {error && <p className="absolute top-1/2 px-8 text-center text-white font-semibold">{error}</p>}
      <div className="relative z-10 w-full pb-8 flex flex-col items-center gap-4" style={{ paddingBottom: "max(32px, env(safe-area-inset-bottom))" }}>
        <div className="flex items-center justify-center gap-9">
          {clip ? <>
            <button type="button" aria-label="Record again" onClick={() => setClip(null)} className={small}><RotateCcw className="w-5 h-5" /></button>
            <button type="button" aria-label="Send video message" onClick={() => onDone(clip.file)} className="dusk-fill w-[72px] h-[72px] rounded-full flex items-center justify-center"><Check className="w-8 h-8" /></button>
            <span className="w-11" />
          </> : <>
            <span className="w-11" />
            <button type="button" disabled={Boolean(error)} aria-label={mode === "photo" ? "Take photo" : recording ? "Stop" : "Record"} onClick={mode === "photo" ? photo : recording ? stop : record} className="w-[76px] h-[76px] rounded-full border-4 border-white flex items-center justify-center disabled:opacity-40">
              <span className={mode === "photo" ? "w-[60px] h-[60px] rounded-full bg-white" : recording ? "w-7 h-7 rounded-lg bg-rose-500" : "w-[60px] h-[60px] rounded-full bg-rose-500"} />
            </button>
            <button type="button" disabled={recording} aria-label="Switch camera" onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))} className={`${small} disabled:opacity-40`}><RefreshCw className="w-5 h-5" /></button>
          </>}
        </div>
        {!round && !recording && (
          <div className="flex gap-2 text-sm font-bold">
            {["photo", "video"].map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`px-4 py-1.5 rounded-full capitalize ${mode === m ? "bg-white text-black" : "text-white/80"}`}>{m}</button>)}
          </div>
        )}
      </div>
    </div>, document.body
  );
};
export default CameraScreen;
