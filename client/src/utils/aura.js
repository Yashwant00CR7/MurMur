// client/src/utils/aura.js
// Every person gets their own two-colour "aura", derived from their name, so it is
// the same on every device without storing anything.

const AURAS = [
  ["#7A5AF0", "#C2477F"], // dusk
  ["#0E7F9C", "#4C5FE0"], // lagoon
  ["#C4482F", "#B8327A"], // ember
  ["#0B8563", "#2C6FA8"], // fern
  ["#B0620A", "#B83A4B"], // amber
  ["#A03BC4", "#5A55E6"], // orchid
  ["#2F6BD8", "#0B8A8A"], // tide
  ["#B93A6B", "#8A48D6"], // berry
];

export const auraFor = (name = "") => {
  // FNV-1a, with a final mix so similar names do not land on the same colours
  let hash = 2166136261;
  for (const ch of String(name)) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619);
  hash = (hash ^ (hash >>> 15)) >>> 0;
  const [a, b] = AURAS[hash % AURAS.length];
  return { a, b };
};

/** CSS variables consumed by .aura-fill, .aura-backdrop and .aura-ring in index.css */
export const auraVars = (name) => {
  const { a, b } = auraFor(name);
  return { "--aura-a": a, "--aura-b": b };
};
