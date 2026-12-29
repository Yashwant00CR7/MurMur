// client/src/components/status/styles.js — backgrounds for a status made of words
export const STYLES = {
  dusk:   "linear-gradient(150deg,#7A5AF0,#C2477F)",
  owl:    "linear-gradient(150deg,#C4482F,#B0620A)",
  lagoon: "linear-gradient(150deg,#0E7F9C,#4C5FE0)",
  fern:   "linear-gradient(150deg,#0B8563,#2C6FA8)",
  berry:  "linear-gradient(150deg,#B93A6B,#8A48D6)",
  night:  "linear-gradient(150deg,#1A1D2B,#3A2F5B)"
};
export const styleOf = (name) => STYLES[name] || STYLES.dusk;
