import { IconAction } from "./ui";
import { Icon } from "./icons";
import { play, stopSpeaking } from "../voice/player";
import { usePlayer, useVoiceStatus } from "../voice/hooks";
import { VOICE_KEY } from "../voice/prefs";

/**
 * Plays text under key id; a run whose key starts with alsoPrefix counts as this button's too.
 * While it plays, it's a full-size Stop: the one way to stop Eddy speaking. stopOnly shows nothing otherwise (a reply still arriving).
 */
export function SpeakButton({ id, text, alsoPrefix, stopOnly }: { id: string; text: string; alsoPrefix?: string; stopOnly?: boolean }) {
  const status = useVoiceStatus();
  const p = usePlayer();
  if (!status.data?.speech) return null;
  const mine = p.phase !== "idle" && (p.key === id || (alsoPrefix !== undefined && p.phase !== "error" && p.key.startsWith(alsoPrefix)));
  if (mine && (p.phase === "playing" || p.phase === "loading"))
    return (
      <button
        type="button"
        onClick={stopSpeaking}
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-water px-3 text-sm font-medium text-water hover:bg-water-soft ${p.phase === "loading" ? "animate-pulse" : ""}`}
      >
        <Icon name="stop" className="h-4 w-4" />
        Stop
      </button>
    );
  if (stopOnly) return null;
  const voice = localStorage.getItem(VOICE_KEY) || status.data.default_voice;
  return (
    <span className="inline-flex items-center text-xs">
      {mine && p.phase === "error" && <span className="mr-2 text-danger">{p.message}</span>}
      <IconAction small icon="speaker" label="Listen" onClick={() => play(id, text, voice)} />
    </span>
  );
}
