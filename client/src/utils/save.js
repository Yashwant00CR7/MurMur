// client/src/utils/save.js — keep a file on the device, in a browser or in the Android app
import { toast } from "./toast";

const base64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(",")[1]);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export const saveBlob = async (blob, name) => {
  if (window.MurMurNative?.saveFile) {
    const ok = window.MurMurNative.saveFile(await base64(blob), name, blob.type || "application/octet-stream");
    toast(ok ? "Saved to Downloads" : "Couldn't save that");
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};

export const saveUrl = async (url, name) => {
  try { await saveBlob(await (await fetch(url)).blob(), name); }
  catch { window.open(url, "_blank", "noopener"); }
};
