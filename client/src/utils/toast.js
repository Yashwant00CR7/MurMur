// client/src/utils/toast.js — a short line at the bottom of the screen
const listeners = new Set();
/** `action`: { label, onClick }, such as Undo. */
export const toast = (text, action) => listeners.forEach((l) => l(text, action));
export const onToast = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
