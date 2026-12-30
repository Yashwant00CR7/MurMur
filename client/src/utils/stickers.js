// client/src/utils/stickers.js — owl stickers drawn here, and stickers made from your own photos
import { STICKER_FILE } from "./rich";
import { loadImage } from "./upload";

const BODY = `<path d="M54 88c-10 26-4 48 26 54V84zM146 88c10 26 4 48-26 54V84z" fill="#4B361F"/><path d="M51 36l17 16c20-9 44-9 64 0l17-16v40c0 38-22 72-49 72S51 114 51 76z" fill="#996D41"/><path d="M55 44l12 12c-7 4-11 8-12 14zM145 44l-12 12c7 4 11 8 12 14z" fill="#4B361F"/><path d="M65 110c20 11 50 11 70 0-6 20-19 35-35 35s-29-15-35-35z" fill="#AC8A66"/><path d="M80 122q5 8 10 0M95 122q5 8 10 0M110 122q5 8 10 0M88 131q5 8 10 0M103 131q5 8 10 0" fill="#996D41"/><circle cx="80" cy="84" r="23" fill="#FDBA7B"/><circle cx="120" cy="84" r="23" fill="#FDBA7B"/>`;
const BEAK = `<path d="M92.500 95q7.500-3 15 0c0 6-4 11-7.500 15-3.500-4-7.500-9-7.500-15z" fill="#2E2A33"/>`;
const white = `<circle cx="80" cy="84" r="16.500" fill="#fff"/><circle cx="120" cy="84" r="16.500" fill="#fff"/>`;
const pupils = (dx = 0, dy = 0, r = 10) => [80, 120].map((x) => `<circle cx="${x + dx}" cy="${84 + dy}" r="${r}" fill="#2E2A33"/><circle cx="${x + dx - 3.5}" cy="${80 + dy}" r="3.4" fill="#fff"/>`).join("");
const stroke = (d, w = 5, c = "#2E2A33") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const heart = (x, y, s, c = "#F0587E") => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 8C-14-6-6-16 0-7 6-16 14-6 0 8z" fill="${c}"/>`;
const lids = `<circle cx="80" cy="84" r="17" fill="#B98150"/><circle cx="120" cy="84" r="17" fill="#B98150"/>`;

const FACES = {
  hello: ["Hello!", white + pupils()],
  love: ["Love it", white + heart(80, 85, 1.05) + heart(120, 85, 1.05)],
  haha: ["Haha", white + stroke("M69 88q11-15 22 0M109 88q11-15 22 0") + `<path d="M62 92q-6 9 0 13 6-4 0-13zM138 92q6 9 0 13-6-4 0-13z" fill="#4FA3FF"/>`],
  sad: ["Oh no", white + pupils(0, 4) + stroke("M64 62l22 8M136 62l-22 8", 5, "#4B361F") + `<path d="M74 98q-6 10 0 15 6-5 0-15z" fill="#4FA3FF"/>`],
  angry: ["Seriously?", white + pupils(0, 2) + stroke("M64 64l26 11M136 64l-26 11", 7, "#4B361F")],
  sleep: ["Good night", lids + stroke("M66 88q14 9 28 0M106 88q14 9 28 0", 3, "#4B361F") + `<text x="146" y="56" font-size="26" font-weight="800" fill="#7A5AF0" font-family="sans-serif">z</text><text x="160" y="38" font-size="18" font-weight="800" fill="#7A5AF0" font-family="sans-serif">z</text>`],
  wow: ["Wow", white + pupils(0, 0, 13)],
  cool: ["No problem", white + `<path d="M58 74h84v8c0 14-9 20-21 20-10 0-17-7-19-17h-4c-2 10-9 17-19 17-12 0-21-6-21-20z" fill="#2E2A33"/><path d="M66 80l10 12M106 80l10 12" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`],
  think: ["Hmm…", white + pupils(4, -5) + stroke("M64 62q14-8 28 0", 5, "#4B361F")],
  party: ["Congrats!", white + pupils() + `<path d="M84 44L100 2l16 42z" fill="#F0587E"/><circle cx="100" cy="4" r="6" fill="#FFB23E"/><path d="M92 26l14 5M88 36l20 6" stroke="#fff" stroke-width="4"/>` + [[46, 30, "#35C6A4"], [156, 26, "#4FA3FF"], [40, 60, "#FFB23E"], [162, 62, "#7A5AF0"]].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="8" height="8" rx="2" fill="${c}" transform="rotate(24 ${x} ${y})"/>`).join("")],
  thanks: ["Thank you", white + stroke("M69 88q11-15 22 0M109 88q11-15 22 0") + heart(150, 46, 1.4) + heart(48, 50, 1)],
  yes: ["Yes!", white + pupils() + `<circle cx="150" cy="44" r="17" fill="#22B07D"/>` + stroke("M142 44l6 7 11-13", 5, "#fff")],
  no: ["Nope", white + pupils(-5, 0) + `<circle cx="150" cy="44" r="17" fill="#E5484D"/>` + stroke("M144 38l12 12M156 38l-12 12", 5, "#fff")],
  coffee: ["Coffee?", white + pupils(5, 4) + `<path d="M126 122h26v18a8 8 0 0 1-8 8h-10a8 8 0 0 1-8-8z" fill="#fff" stroke="#2E2A33" stroke-width="3"/>` + stroke("M152 127q10 1 8 9-2 5-9 4", 3) + stroke("M133 116q-4-6 0-11M143 116q-4-6 0-11", 3, "#9A95B8")],
  sorry: ["Sorry", white + pupils(0, 6, 9) + stroke("M64 60l22 9M136 60l-22 9", 5, "#4B361F")],
  busy: ["Later!", white + pupils(6, 0) + `<circle cx="150" cy="44" r="17" fill="#fff" stroke="#2E2A33" stroke-width="4"/>` + stroke("M150 35v9l7 5", 4)]
};

export const OWL_STICKERS = Object.keys(FACES).map((id) => ({ id, label: FACES[id][0] }));

export const owlSvg = (id) => {
  const [text, eyes] = FACES[id];
  const size = text.length > 9 ? 24 : 29;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 -8 160 200" width="410" height="512">${BODY}${eyes}${BEAK}<text x="100" y="178" text-anchor="middle" font-family="Bricolage Grotesque, sans-serif" font-weight="800" font-size="${size}" fill="#7A5AF0" stroke="#fff" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${text}</text></svg>`;
};
export const owlUrl = (id) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(owlSvg(id))}`;

const toWebp = (canvas) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(new File([b], STICKER_FILE, { type: b.type })) : reject(new Error("Couldn't make the sticker"))), "image/webp", 0.9));

const fit = async (img, w, h, round) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const g = canvas.getContext("2d");
  const s = Math.min(512 / w, 512 / h);
  if (round) {
    // Cut to a square with soft corners and a white edge
    const side = Math.min(w, h);
    g.beginPath(); g.roundRect(8, 8, 496, 496, 96); g.fillStyle = "#fff"; g.fill();
    g.beginPath(); g.roundRect(20, 20, 472, 472, 84); g.clip();
    g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 20, 20, 472, 472);
  } else g.drawImage(img, (512 - w * s) / 2, (512 - h * s) / 2, w * s, h * s);
  return toWebp(canvas);
};

export const owlFile = async (id) => fit(await loadImage(new Blob([owlSvg(id)], { type: "image/svg+xml" })), 410, 512);
export const photoSticker = async (file) => { const img = await loadImage(file); return fit(img, img.naturalWidth, img.naturalHeight, true); };
