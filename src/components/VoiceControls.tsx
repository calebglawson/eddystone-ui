import type { VoiceStatus } from "../api/types";
import { useVoices } from "../voice/hooks";
import { defaultVoiceMode, type VoiceMode } from "../voice/prefs";
import { usePrefs, useUpdateSettings } from "../lib/settings";
import { Segmented, SwitchRow } from "./ui";

/** Voice settings, under More in the session bar and on the Settings page. You can always type, in either mode. */
export function VoiceControls({ status, onModeChange }: { status: VoiceStatus; onModeChange?: (m: VoiceMode) => void }) {
  const prefs = usePrefs();
  const update = useUpdateSettings();
  const voices = useVoices(status.speech && prefs.readAloud);
  const mode = prefs.voiceMode ?? defaultVoiceMode(status);
  return (
    <div className="flex flex-col gap-2">
      {status.dictation && (
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="How you talk with Eddy"
            value={mode}
            options={[
              ["type", "Type"],
              ["talk", "Talk"],
            ]}
            onChange={(m) => {
              update.mutate({ voice_mode: m });
              onModeChange?.(m);
            }}
          />
          <span className="text-xs text-muted">{mode === "talk" ? "The mic opens with each session; what you say sends when you stop." : "Tap Dictate to speak a message; the mic is off otherwise."}</span>
        </div>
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
        <label className="flex min-h-10 items-center gap-3">
          Voice
          <select className="rounded border border-line bg-card px-2 py-1" value={prefs.voice || status.default_voice} onChange={(e) => update.mutate({ voice: e.target.value })}>
            {voices.data.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
