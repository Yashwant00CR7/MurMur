// client/src/utils/links.js
import { copyText } from "../components/chat/MessageMenu";

const site = () => (/^https?:/.test(window.location.origin) ? window.location.origin : "https://murmur-app-1itv.onrender.com");
export const inviteLink = (code) => `${site()}/join/${code}`;
export const callLink = (code) => `${site()}/call/${code}`;

export const shareLink = async (text, url) => {
  if (navigator.share) {
    try { await navigator.share({ text: `${text} ${url}` }); return; } catch (err) { if (err.name === "AbortError") return; }
  }
  copyText(url);
};
