// client/src/components/AppLock.jsx — a PIN for the app or for single chats, on this device
import React, { useCallback, useEffect, useState } from "react";
import { Delete, Fingerprint } from "lucide-react";
import Owl from "./Owl";
import { Sheet } from "./ui/Sheet";
import { useAuth } from "../context/AuthContext";
import { getStore, setStoreUser, updateStore, useChatStore } from "../utils/chatStore";
import { haptic } from "../utils/haptics";

const LENGTH = 6;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const digest = async (pin, salt) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 200_000 }, key, 256));
};
export const checkPin = async (pin) => { const { lock } = getStore(); return Boolean(lock) && (await digest(pin, lock.salt)) === lock.hash; };

export const PinPad = ({ title, hint, onPin, onFinger, bad }) => {
  const [pin, setPin] = useState("");
  useEffect(() => { if (bad) setPin(""); }, [bad]);
  const press = useCallback((k) => {
    haptic.light();
    setPin((p) => {
      const next = k === "back" ? p.slice(0, -1) : p.length < LENGTH ? p + k : p;
      if (next.length === LENGTH && p.length < LENGTH) setTimeout(() => { onPin(next); setPin(""); }, 120);
      return next;
    });
  }, [onPin]);
  useEffect(() => {
    const key = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("back"); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [press]);
  return (
    <div className="flex flex-col items-center select-none">
      <p className="font-display text-xl font-extrabold text-light-main dark:text-dark-main text-center">{title}</p>
      <p className={`text-xs mt-1 h-4 ${bad ? "text-rose-500 font-semibold" : "text-light-muted dark:text-dark-muted"}`} role="status">{bad || hint}</p>
      <div className="flex gap-3 my-5" aria-label={`${pin.length} of ${LENGTH} digits`}>
        {Array.from({ length: LENGTH }, (_, i) => <span key={i} className={`w-3 h-3 rounded-full ${i < pin.length ? "bg-primary dark:bg-secondary" : "bg-light-border dark:bg-dark-border"}`} />)}
      </div>
      <div className="grid grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "finger", "0", "back"].map((k) => (
          k === "finger" && !onFinger ? <span key={k} /> : (
            <button key={k} type="button" aria-label={k === "back" ? "Delete" : k === "finger" ? "Use fingerprint or face" : k} onClick={() => (k === "finger" ? onFinger() : press(k))}
              className="tap-scale w-[68px] h-[68px] rounded-full bg-light-bg dark:bg-dark-bg text-xl font-semibold text-light-main dark:text-dark-main flex items-center justify-center">
              {k === "back" ? <Delete className="w-5 h-5" /> : k === "finger" ? <Fingerprint className="w-6 h-6" /> : k}
            </button>
          )
        ))}
      </div>
    </div>
  );
};

/** Choose a PIN (twice). There is no way to recover it, only to sign out. */
export const LockSetup = ({ onClose, onDone, app = false }) => {
  const [first, setFirst] = useState(null);
  const [bad, setBad] = useState("");
  const take = async (pin) => {
    if (!first) { setBad(""); return setFirst(pin); }
    if (pin !== first) { haptic.heavy(); setFirst(null); return setBad("Those didn't match. Start again."); }
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    updateStore({ lock: { salt, hash: await digest(pin, salt), app, after: 0 } });
    onDone?.();
    onClose();
  };
  return (
    <Sheet title="Set a PIN" subtitle="It protects MurMur on this device only. If you forget it, you have to sign out and in again." onClose={onClose} z={84}>
      <div className="py-3"><PinPad title={first ? "Once more" : "Choose 6 digits"} onPin={take} bad={bad} /></div>
    </Sheet>
  );
};

const useUnlock = (onOpen) => {
  const [bad, setBad] = useState("");
  const [waitUntil, setWaitUntil] = useState(0);
  const tries = React.useRef(0);
  const take = async (pin) => {
    if (Date.now() < waitUntil) return setBad("Wait a moment, then try again");
    if (await checkPin(pin)) { tries.current = 0; setBad(""); return onOpen(); }
    haptic.heavy();
    tries.current += 1;
    if (tries.current >= 5) setWaitUntil(Date.now() + 30_000);
    setBad(""); setTimeout(() => setBad(tries.current >= 5 ? "Too many tries. Wait 30 seconds." : "Wrong PIN"), 0);
  };
  // The Android app can ask for the fingerprint or face instead
  const finger = window.MurMurNative?.canUnlock?.() ? () => {
    window.__murmurUnlocked = (ok) => { if (ok) onOpen(); };
    window.MurMurNative.unlock();
  } : null;
  return { bad, take, finger };
};

export const UnlockSheet = ({ title = "Locked chats", onOpen, onClose }) => {
  const { bad, take, finger } = useUnlock(() => { onOpen(); onClose(); });
  return <Sheet title={title} onClose={onClose} z={84}><div className="py-3"><PinPad title="Enter your PIN" onPin={take} bad={bad} onFinger={finger} /></div></Sheet>;
};

/** Covers the whole app until the PIN is entered. */
const AppLock = () => {
  const { authUser, logout } = useAuth();
  React.useLayoutEffect(() => { if (authUser?.id) setStoreUser(authUser.id); }, [authUser?.id]);
  const lock = useChatStore((s) => s.lock);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let left = 0;
    const change = () => {
      if (document.hidden) left = Date.now();
      else if (left && Date.now() - left > (getStore().lock?.after || 0) * 60_000 + 1500) setOpen(false);
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  const { bad, take, finger } = useUnlock(() => setOpen(true));
  const shut = Boolean(authUser && lock?.app && !open);
  const setUpNow = React.useRef(lock?.app);
  useEffect(() => { if (lock?.app && !setUpNow.current) setOpen(true); setUpNow.current = lock?.app; }, [lock?.app]);
  useEffect(() => { document.documentElement.toggleAttribute("data-locked", shut); }, [shut]);
  if (!shut) return null;
  return (
    <div className="fixed inset-0 z-[85] bg-light-bg dark:bg-dark-bg flex flex-col items-center justify-center p-6" role="dialog" aria-label="MurMur is locked">
      <Owl size={72} className="mb-4" />
      <PinPad title="Enter your PIN" onPin={take} bad={bad} onFinger={finger} />
      <button type="button" onClick={() => { updateStore({ lock: null, locked: {} }); logout(); }} className="mt-6 text-xs font-semibold text-light-muted dark:text-dark-muted">Forgot it? Sign out</button>
    </div>
  );
};
export default AppLock;
