import type { VoiceStatus } from "../voice/api";
import { useVoices } from "../voice/hooks";
import { useState } from "react";
import { HEADPHONES_KEY, VOICE_KEY, onHeadphones, readAloudVoice, type VoiceMode } from "../voice/prefs";
import { Segmented, SwitchRow } from "./ui";

/** Voice preferences, shown in the session bar's settings panel. You can always type, in either mode. */
export function VoiceControls(props: { status: VoiceStatus; mode: VoiceMode; onMode: (m: VoiceMode) => void; readAloud: boolean; onReadAloud: (v: boolean) => void }) {
  const { status } = props;
  const voices = useVoices(status.speech && props.readAloud);
  const [headphones, setHeadphones] = useState(onHeadphones);
  const current = readAloudVoice(status.default_voice);
  return (
    <div className="flex flex-col gap-2">
      {status.dictation && (
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="How you talk with Eddy"
            value={props.mode}
            options={[
              ["type", "Type"],
              ["talk", "Talk"],
            ]}
            onChange={props.onMode}
          />
          <span className="text-xs text-muted">{props.mode === "talk" ? "The mic opens with each session; what you say sends when you stop." : "The mic stays off until you turn it on."}</span>
        </div>
      )}
      {status.speech && <SwitchRow label="Read replies aloud" checked={props.readAloud} onChange={props.onReadAloud} />}
      {status.speech && status.dictation && (
        <SwitchRow
          label="I'm wearing headphones"
          description="Talk over Eddy to interrupt. On speakers, Eddy needs clearer speech to stop, so it doesn't hear itself."
          checked={headphones}
          onChange={(v) => {
            localStorage.setItem(HEADPHONES_KEY, v ? "1" : "0");
            setHeadphones(v);
          }}
        />
      )}
      {status.speech && props.readAloud && voices.data && voices.data.length > 0 && (
        <label className="flex min-h-10 items-center gap-3">
          Voice
          <select className="rounded border border-line bg-card px-2 py-1" defaultValue={current} onChange={(e) => localStorage.setItem(VOICE_KEY, e.target.value)}>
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
