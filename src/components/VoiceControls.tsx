import type { VoiceStatus } from "../voice/api";
import { useVoices } from "../voice/hooks";
import { useState } from "react";
import { HEADPHONES_KEY, VOICE_KEY, onHeadphones, readAloudVoice } from "../voice/prefs";

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-3">
      <input type="checkbox" className="h-5 w-5 shrink-0 accent-[var(--color-water)]" checked={on} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Voice preferences, shown in the session bar's settings panel. All default on (full-auto). */
export function VoiceControls(props: {
  status: VoiceStatus;
  handsFreeDefault: boolean;
  onHandsFreeDefault: (v: boolean) => void;
  autoSend: boolean;
  onAutoSend: (v: boolean) => void;
  readAloud: boolean;
  onReadAloud: (v: boolean) => void;
}) {
  const { status } = props;
  const voices = useVoices(status.speech && props.readAloud);
  const [headphones, setHeadphones] = useState(onHeadphones);
  const current = readAloudVoice(status.default_voice);
  return (
    <div className="flex flex-col">
      {status.dictation && <Toggle label="Start sessions with the mic on (hands-free)" on={props.handsFreeDefault} onChange={props.onHandsFreeDefault} />}
      {status.dictation && <Toggle label="Send automatically after I stop speaking" on={props.autoSend} onChange={props.onAutoSend} />}
      {status.speech && <Toggle label="Read replies aloud" on={props.readAloud} onChange={props.onReadAloud} />}
      {status.speech && status.dictation && (
        <Toggle
          label="I'm on headphones (talk over Eddy easily)"
          on={headphones}
          onChange={(v) => {
            localStorage.setItem(HEADPHONES_KEY, v ? "1" : "0");
            setHeadphones(v);
          }}
        />
      )}
      {status.speech && props.readAloud && voices.data && voices.data.length > 0 && (
        <label className="flex min-h-10 items-center gap-3">
          Voice
          <select
            className="rounded border border-line bg-card px-2 py-1"
            defaultValue={current}
            onChange={(e) => localStorage.setItem(VOICE_KEY, e.target.value)}
          >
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
