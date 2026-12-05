/** What a voice preview says. */
export const VOICE_SAMPLE = "Hi, this is how I'd sound reading replies to you.";

// Kokoro voice ids look like "af_heart": a = American, b = British; f/m = female/male voice.
export const voiceLabel = (v: string) => {
  const [tag, name = v] = v.split("_");
  const accent = { a: "American", b: "British" }[tag[0]] ?? "";
  const kind = { f: "female", m: "male" }[tag[1]] ?? "";
  return `${name[0].toUpperCase()}${name.slice(1)}${accent || kind ? ` (${[accent, kind].filter(Boolean).join(", ")})` : ""}`;
};
