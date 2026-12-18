export const VOICE_KEY = "eddystone.voice";

export const readAloudVoice = (fallback: string) => localStorage.getItem(VOICE_KEY) || fallback;

/** Talk: the mic opens with each session and what you say sends when you stop. Type: the mic stays off until you turn it on. */
export type VoiceMode = "type" | "talk";
export const MODE_KEY = "eddystone.voicemode";

/** The mode the user chose, or null if they never have (the session then picks one from what's set up). */
export function readVoiceMode(): VoiceMode | null {
  const v = localStorage.getItem(MODE_KEY);
  if (v === "type" || v === "talk") return v;
  // Before modes there were separate hands-free and auto-send switches; hands-free switched on meant talking.
  const legacy = localStorage.getItem("eddystone.handsfree") === "1";
  localStorage.removeItem("eddystone.handsfree");
  localStorage.removeItem("eddystone.autosend");
  if (!legacy) return null;
  localStorage.setItem(MODE_KEY, "talk");
  return "talk";
}

/** Until the user picks a mode: Talk when dictation, speech and the mic all work, else Type. */
export const defaultVoiceMode = (status: { dictation: boolean; speech: boolean } | undefined): VoiceMode =>
  status?.dictation && status.speech && window.isSecureContext && navigator.mediaDevices ? "talk" : "type";

export const READ_ALOUD_KEY = "eddystone.readaloud";
export const readAloudOn = () => localStorage.getItem(READ_ALOUD_KEY) !== "0";

// On speakers the mic hears Eddy, so talking over a reply needs clearer speech (the echo guard).
// On headphones it can't, so any speech interrupts. Default off: most people use speakers.
export const HEADPHONES_KEY = "eddystone.headphones";
export const onHeadphones = () => localStorage.getItem(HEADPHONES_KEY) === "1";

// Set once the user has dismissed the tip that lists the voice commands.
export const COMMANDS_TIP_KEY = "eddystone.voicecommandstip";
