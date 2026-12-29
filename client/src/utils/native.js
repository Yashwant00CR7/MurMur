// client/src/utils/native.js — what only the Android app can do (notifications while closed)
import { getStore, isBlocked, onStoreChange } from "./chatStore";
import { getChats } from "./activeConv";

const API_BASE = import.meta.env.VITE_API_URL || "/api";
const NOTIF_KEY = "murmur-notif-settings";
export const native = () => (window.MurMurNative?.pushStart ? window.MurMurNative : null);

const send = (method, path, body, token) => fetch(`${API_BASE}${path}`, {
  method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body)
});

const settings = () => { try { return JSON.parse(localStorage.getItem(NOTIF_KEY) || "{}"); } catch { return {}; } };

/** Tell the app which chats are quiet, and whether it may show the words. */
let told = "";
export const syncNativePrefs = () => {
  const app = native();
  if (!app) return;
  const s = getStore();
  const blocked = getChats().filter((c) => c.kind === "direct" && isBlocked(c.participantId));
  const json = JSON.stringify({
    muted: { ...s.muted, ...(s.keepArchived && Object.fromEntries(Object.keys(s.archived).map((id) => [id, 0]))) },
    locked: Object.keys(s.locked),
    blocked: blocked.map((c) => c.id),
    blockedNames: blocked.map((c) => c.participant?.displayName).filter(Boolean),
    preview: settings().messagePreview !== false,
    receipts: settings().readReceipts !== false,
  });
  if (json !== told) app.pushPrefs(json);
  told = json;
};
onStoreChange(syncNativePrefs);

/** Turn notifications for the closed app on. Resolves to whether they're running. */
export const startNativePush = async (ask = false) => {
  const app = native();
  const token = localStorage.getItem("murmur-token");
  if (!app || !token || settings().desktopNotifications === false) return false;
  if (!app.pushAllowed()) { if (ask) app.pushAsk(); return false; }
  const res = await fetch(`${API_BASE}/push/vapid-public-key`);
  const { publicKey } = await res.json();
  if (!publicKey) return false;
  const sub = JSON.parse(app.pushInfo());
  const done = await send("POST", "/push/subscribe", sub, token);
  if (!done.ok) return false;
  told = "";
  syncNativePrefs();
  app.pushStart(token);
  return true;
};

export const stopNativePush = async (token) => {
  const app = native();
  if (!app) return;
  const { endpoint } = JSON.parse(app.pushInfo());
  app.pushStop();
  told = "";
  if (token) await send("DELETE", "/push/unsubscribe", { endpoint }, token).catch(() => {});
};

// "Answer" pressed in a notification: the app opens at ?answer=<call>, or is told while open
const params = new URLSearchParams(window.location.search);
let wanted = params.get("answer");
if (wanted) window.history.replaceState(window.history.state, "", window.location.pathname);
export const wantAnswer = (id) => { wanted = id; window.dispatchEvent(new Event("murmur-answer")); };
/** Was this the call whose "Answer" was pressed? True once. */
export const takeAnswer = (id) => {
  if (!id || wanted !== id) return false;
  wanted = null;
  return true;
};
