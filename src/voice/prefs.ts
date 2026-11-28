export const VOICE_KEY = "eddystone.voice";

export const readAloudVoice = (fallback: string) => localStorage.getItem(VOICE_KEY) || fallback;

/** Talk: the mic opens with each session and what you say sends when you stop. Type: the mic stays off until you turn it on. */
export type VoiceMode = "type" | "talk";
const MODE_KEY = "eddystone.voicemode";

export function readVoiceMode(): VoiceMode {
  const v = localStorage.getItem(MODE_KEY);
  if (v === "type" || v === "talk") return v;
  // Before modes there were separate hands-free and auto-send switches; hands-free switched on meant talking.
  const mode: VoiceMode = localStorage.getItem("eddystone.handsfree") === "1" ? "talk" : "type";
  localStorage.removeItem("eddystone.handsfree");
  localStorage.removeItem("eddystone.autosend");
  localStorage.setItem(MODE_KEY, mode);
  return mode;
}
export const saveVoiceMode = (mode: VoiceMode) => localStorage.setItem(MODE_KEY, mode);

export const READ_ALOUD_KEY = "eddystone.readaloud";
export const readAloudOn = () => localStorage.getItem(READ_ALOUD_KEY) !== "0";

// On speakers the mic hears Eddy, so talking over a reply needs clearer speech (the echo guard).
// On headphones it can't, so any speech interrupts. Default off: most people use speakers.
export const HEADPHONES_KEY = "eddystone.headphones";
export const onHeadphones = () => localStorage.getItem(HEADPHONES_KEY) === "1";
