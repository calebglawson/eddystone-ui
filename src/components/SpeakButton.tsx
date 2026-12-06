import { IconAction } from "./ui";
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
    <span className="inline-flex items-center text-xs">
      {mine && p.phase === "error" && <span className="mr-2 text-danger">{p.message}</span>}
      <IconAction
        small
        icon={mine && (p.phase === "playing" || p.phase === "loading") ? "stop" : "speaker"}
        label={mine && p.phase === "loading" ? "Loading" : mine && p.phase === "playing" ? "Stop" : "Listen"}
        className={mine && p.phase === "loading" ? "animate-pulse" : ""}
        onClick={() => (mine && p.phase !== "error" ? stopSpeaking() : play(id, text, voice))}
      />
    </span>
  );
}
