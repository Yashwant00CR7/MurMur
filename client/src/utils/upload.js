// client/src/utils/upload.js
const API_BASE = import.meta.env.VITE_API_URL || "/api";

/** Upload one file. `onStart` receives a function that cancels it. */
export const uploadFile = (file, conversationId, { onProgress, onStart, name, purpose } = {}) =>
  new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("file", file, name || file.name || "file");
    if (purpose) form.append("purpose", purpose); // "status" or "group": not for one chat
    else form.append("conversationId", conversationId);
    const xhr = new XMLHttpRequest();
    onStart?.(() => xhr.abort());
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
    });
    xhr.addEventListener("load", () => {
      let body = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body?.success) resolve(body);
      else reject(new Error(body?.message || `Upload failed (${xhr.status})`));
    });
    xhr.addEventListener("error", () => reject(new Error("Network error during upload")));
    xhr.addEventListener("abort", () => reject(new Error("Upload cancelled")));
    xhr.open("POST", `${API_BASE}/media/upload`);
    xhr.setRequestHeader("Authorization", `Bearer ${localStorage.getItem("murmur-token")}`);
    xhr.send(form);
  });

/** What sendMessage needs from an upload's answer. */
export const asMessage = (r) => ({
  type: r.messageType, mediaUrl: r.mediaUrl, originalFileName: r.originalFileName,
  fileSize: r.fileSize, mimeType: r.mimeType,
});

const load = (blob) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't open that picture")); };
  img.src = url;
});
export const loadImage = load;

/** Shrink a photo before sending: 1600px normally, 3000px in HD. */
export const shrinkPhoto = async (file, hd) => {
  const img = await load(file);
  const max = hd ? 3000 : 1600;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale === 1 && file.size < (hd ? 6e6 : 6e5)) return file;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // JPEG has no see-through
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", hd ? 0.92 : 0.82));
  if (!blob || blob.size > file.size) return file;
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
};
