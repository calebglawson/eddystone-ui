import { play, stopSpeaking } from "../voice/player";
import { usePlayer, useVoiceStatus } from "../voice/hooks";
import { VOICE_KEY } from "../voice/prefs";

export function SpeakButton({ id, text }: { id: string; text: string }) {
  const status = useVoiceStatus();
  const p = usePlayer();
  if (!status.data?.speech) return null;
  const mine = p.phase !== "idle" && p.key === id;
  const voice = localStorage.getItem(VOICE_KEY) || status.data.default_voice;
  return (
    <span className="text-xs">
      <button
        type="button"
        className="text-muted underline"
        onClick={() => (mine && p.phase !== "error" ? stopSpeaking() : play(id, text, voice))}
      >
        {mine && p.phase === "loading" ? "Loading…" : mine && p.phase === "playing" ? "Stop" : "Listen"}
      </button>
      {mine && p.phase === "error" && <span className="ml-2 text-danger">{p.message}</span>}
    </span>
  );
}
