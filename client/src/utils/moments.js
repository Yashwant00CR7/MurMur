// client/src/utils/moments.js
// "Moments" are ordinary text messages that the app presents in a special way.
// Nothing extra is sent to the server, so older versions simply show the text.

export const HOOT_TEXT = "🦉 Hoot!";
export const isHoot = (text) => (text || "").trim() === HOOT_TEXT;

const hasPictograph = /\p{Extended_Pictographic}/u;
const onlyEmoji = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\s)+$/u;

/** True for messages made of one to three emoji and nothing else. */
export const isJumboEmoji = (text) => {
  const t = (text || "").trim();
  if (!t || t.length > 40 || !hasPictograph.test(t) || !onlyEmoji.test(t)) return false;
  const compact = t.replace(/\s+/g, "");
  const count = typeof Intl !== "undefined" && Intl.Segmenter
    ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(compact)].length
    : [...compact.replace(/[\u200d\ufe0f]/g, "")].length;
  return count <= 3;
};

const EFFECTS = [
  { id: "confetti", glyphs: null,                   test: /\b(congrat(s|ulations)|happy (birthday|new year|anniversary)|well done)\b|🎉|🥳|🎊/iu },
  { id: "hearts",   glyphs: ["❤️", "💜", "💖"],      test: /\b(love you|miss you)\b|^\s*(❤️|💜|💖|😍|🥰|💕)+\s*$/iu },
  { id: "snow",     glyphs: ["❄️", "❅", "❆"],        test: /\b(merry christmas|happy holidays|snowing)\b|❄️|⛄/iu },
  { id: "stars",    glyphs: ["✨", "⭐", "🌙"],       test: /\b(good ?night|sweet dreams)\b|🌙/iu },
  { id: "fire",     glyphs: ["🔥"],                  test: /^\s*(🔥)+\s*$/u },
];

/** Which full-chat effect, if any, a text message sets off. */
export const effectFor = (text) => {
  if (!text || isHoot(text)) return null;
  return EFFECTS.find((e) => e.test.test(text)) || null;
};
