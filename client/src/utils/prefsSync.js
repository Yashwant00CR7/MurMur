// client/src/utils/prefsSync.js
// Keeps archive, mute, stars and the like the same on every device, when the server can.
import api from "../api/client";
import { getStore, onStoreChange, updateStore } from "./chatStore";

const KEYS = ["archived", "muted", "favourite", "unread", "lists", "hidden", "starred", "broadcasts", "stickers", "statusMuted", "statusFor", "keepArchived", "enterSends", "textSize", "hdMedia"];
const MAX_BYTES = 88_000;

const newest = (map, count, at = (v) => v) =>
  Object.fromEntries(Object.entries(map).sort((a, b) => at(b[1]) - at(a[1])).slice(0, count));

const snapshot = () => {
  const s = getStore();
  const prefs = Object.fromEntries(KEYS.map((k) => [k, s[k]]));
  for (let n = 1500; n >= 50; n = Math.floor(n / 2)) {
    prefs.hidden = newest(s.hidden, n);
    prefs.starred = newest(s.starred, Math.ceil(n / 5), (v) => v.at);
    if (new Blob([JSON.stringify(prefs)]).size < MAX_BYTES) break;
  }
  return prefs;
};

export const startPrefsSync = (socket) => {
  let timer = null;
  let applying = false;
  let last = null;
  let stopped = false;
  let ready = false;

  const save = async () => {
    const prefs = snapshot();
    const text = JSON.stringify(prefs);
    if (text === last || stopped) return;
    try {
      last = text;
      const { at } = await api.put("/extras/prefs", { prefs });
      updateStore({ syncedAt: at });
    } catch { last = null; }
  };

  const pull = async () => {
    try {
      const { prefs, at } = await api.get("/extras/prefs");
      if (stopped) return;
      ready = true;
      if (prefs && at && at !== getStore().syncedAt) {
        applying = true;
        const mine = getStore();
        // First time on this device: keep what was set here as well
        const first = !mine.syncedAt;
        const patch = Object.fromEntries(KEYS.filter((k) => k in prefs).map((k) => [k, prefs[k]]));
        patch.hidden = { ...mine.hidden, ...patch.hidden };
        if (first) for (const k of ["archived", "muted", "favourite", "starred"]) patch[k] = { ...mine[k], ...patch[k] };
        updateStore({ ...patch, syncedAt: at });
        last = JSON.stringify(snapshot());
        applying = false;
      } else if (!prefs) save();
    } catch { /* tried again on the next connection */ }
  };

  const stop = onStoreChange(() => {
    if (applying || !ready) return;
    clearTimeout(timer);
    timer = setTimeout(save, 1500);
  });
  pull();
  socket.on("prefs_changed", ({ at }) => { if (at !== getStore().syncedAt) setTimeout(pull, 300); });
  socket.io.on("reconnect", pull);
  return () => {
    stopped = true;
    clearTimeout(timer);
    stop();
    socket.off("prefs_changed");
    socket.io.off("reconnect", pull);
  };
};
