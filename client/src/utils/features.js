// client/src/utils/features.js
// What the server can do. An older server doesn't list anything, and the app then
// leaves out whatever needs it (groups, status, view once…).
import { useSyncExternalStore } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "/api";
const KEY = "murmur-features";
const listeners = new Set();

let features = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
})();

export const hasFeature = (name) => features.includes(name);

export const loadFeatures = async () => {
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) return;
    const { features: found } = await res.json();
    const next = Array.isArray(found) ? found : [];
    if (next.join() === features.join()) return;
    features = next;
    localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((l) => l());
  } catch { /* offline: keep what we knew */ }
};

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useFeature = (name) => useSyncExternalStore(subscribe, () => features.includes(name));
