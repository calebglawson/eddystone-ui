export const VOICE_KEY = "eddystone.voice";

export const readAloudVoice = (fallback: string) => localStorage.getItem(VOICE_KEY) || fallback;

/** Talk: the mic opens with each session and what you say sends when you stop. Type: the mic stays off until you turn it on. */
export type VoiceMode = "type" | "talk";
export const MODE_KEY = "eddystone.voicemode";

/** The mode the user chose, or null if they never have (the session then picks one from what's set up). */
export function readVoiceMode(): VoiceMode | null {
  const v = localStorage.getItem(MODE_KEY);
  return v === "type" || v === "talk" ? v : null;
}

/** Until the user picks a mode: Talk when dictation, speech and the mic all work, else Type. */
export const defaultVoiceMode = (status: { dictation: boolean; speech: boolean } | undefined): VoiceMode =>
  status?.dictation && status.speech && window.isSecureContext && navigator.mediaDevices ? "talk" : "type";
