import type { VoiceStatus } from "../api/types";
import { usePlayer, useVoices } from "../voice/hooks";
import { play, stopSpeaking } from "../voice/player";
import { VOICE_SAMPLE, voiceLabel } from "../voice/labels";
import { defaultVoiceMode } from "../voice/prefs";
import { usePrefs, useUpdateSettings } from "../lib/settings";
import { useProfile } from "../api/queries";
import { commandPhrases } from "../voice/commands";
import { Button, Segmented, SwitchRow } from "./ui";
import { inputClass } from "../format";

/** Voice settings, under More in the session bar and on the Settings page. The session bar has its own Talk | Type switch, so it hides the mode. */
export function VoiceControls({ status, showMode = true }: { status: VoiceStatus; showMode?: boolean }) {
  const prefs = usePrefs();
  const update = useUpdateSettings();
  const voices = useVoices(status.speech && prefs.readAloud);
  const mode = prefs.voiceMode ?? defaultVoiceMode(status);
  const phrases = commandPhrases(useProfile().data?.assistant_name || "Eddy");
  return (
    <div className="flex flex-col gap-2">
      {status.dictation && showMode && (
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Start sessions in"
            value={mode}
            options={[
              ["type", "Type"],
              ["talk", "Talk"],
            ]}
            onChange={(m) => update.mutate({ voice_mode: m })}
          />
          <span className="text-xs text-muted">
            {mode === "talk"
              ? "The mic listens and what you say sends when you stop. Switch any time from the session bar; the next session starts the way you left the last one."
              : "Type, or tap Dictate to speak a message. Switch any time from the session bar; the next session starts the way you left the last one."}
          </span>
        </div>
      )}
      {status.dictation && mode === "talk" && (
        <p className="text-xs text-muted">
          {`Voice commands in Talk: “${phrases.pause}” stops listening and speaking until “${phrases.resume}”. “${phrases.end}” asks to end, and “${phrases.confirmEnd}” confirms. Say each on its own.`}
        </p>
      )}
      {status.speech && <SwitchRow label="Read replies aloud" checked={prefs.readAloud} onChange={(v) => update.mutate({ read_aloud: v })} />}
      {/* Only matters when the mic listens while a reply is read aloud; the setting is kept either way. */}
      {status.speech && status.dictation && mode === "talk" && prefs.readAloud && (
        <SwitchRow
          label="I'm wearing headphones"
          description="Talk over Eddy to interrupt. On speakers, Eddy needs clearer speech to stop, so it doesn't hear itself."
          checked={prefs.headphones}
          onChange={(v) => update.mutate({ headphones: v })}
        />
      )}
      {status.speech && prefs.readAloud && voices.data && voices.data.length > 0 && (
        <VoicePicker voices={voices.data} value={prefs.voice || status.default_voice} onChange={(v) => update.mutate({ voice: v })} />
      )}
    </div>
  );
}

/** The read-aloud voice, with a button to hear it first. */
function VoicePicker({ voices, value, onChange }: { voices: string[]; value: string; onChange: (v: string) => void }) {
  const p = usePlayer();
  const key = `preview-${value}`;
  const playing = p.phase !== "idle" && p.phase !== "error" && p.key === key;
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-3">
      <label className="flex items-center gap-3">
        Voice
        <select
          className={`${inputClass} w-auto`}
          value={value}
          onChange={(e) => {
            stopSpeaking();
            onChange(e.target.value);
          }}
        >
          {voices.map((v) => (
            <option key={v} value={v}>
              {voiceLabel(v)}
            </option>
          ))}
        </select>
      </label>
      <Button
        variant="ghost"
        aria-label={playing ? "Stop" : `Hear ${voiceLabel(value)}`}
        onClick={() => (playing ? stopSpeaking() : play(key, VOICE_SAMPLE, value))}
      >
        {playing ? "Stop" : "▶ Hear it"}
      </Button>
    </div>
  );
}
