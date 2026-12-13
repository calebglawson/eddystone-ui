import { IconAction } from "./ui";
import { play, stopSpeaking } from "../voice/player";
import { usePlayer, useVoiceStatus } from "../voice/hooks";
import { VOICE_KEY } from "../voice/prefs";

/**
 * Plays text under key id; a run whose key starts with alsoPrefix counts as this button's too.
 * While it plays, it's a Stop icon the same size as Listen: the one way to stop Eddy speaking. stopOnly holds the space otherwise (a reply still arriving).
 */
export function SpeakButton({ id, text, alsoPrefix, stopOnly }: { id: string; text: string; alsoPrefix?: string; stopOnly?: boolean }) {
  const status = useVoiceStatus();
  const p = usePlayer();
  if (!status.data?.speech) return null;
  const mine = p.phase !== "idle" && (p.key === id || (alsoPrefix !== undefined && p.phase !== "error" && p.key.startsWith(alsoPrefix)));
  if (mine && (p.phase === "playing" || p.phase === "loading"))
    return <IconAction small icon="stop" label="Stop" onClick={stopSpeaking} className={`text-water! ${p.phase === "loading" ? "animate-pulse" : ""}`} />;
  // Holds the button's place while a reply arrives, so the bubble doesn't grow when Stop appears.
  if (stopOnly) return <span className="inline-block h-11 w-11" aria-hidden />;
  const voice = localStorage.getItem(VOICE_KEY) || status.data.default_voice;
  return (
    <span className="inline-flex items-center text-xs">
      {mine && p.phase === "error" && <span className="mr-2 text-danger">{p.message}</span>}
      <IconAction small icon="speaker" label="Listen" onClick={() => play(id, text, voice)} />
    </span>
  );
}
