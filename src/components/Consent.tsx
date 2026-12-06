import { Checkbox } from "./ui";

/**
 * Everyone in a conversation must agree before it is recorded or a transcript of it is uploaded.
 * The same block sits directly above the action on Record and on Upload, asked every time.
 */
export function ConsentCheckbox({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="space-y-1.5 rounded-lg border-l-4 border-l-water bg-water-soft/40 px-3 py-2.5">
      <Checkbox checked={checked} onChange={onChange}>
        Everyone in this conversation has agreed to it being recorded and transcribed.
      </Checkbox>
      <p className="pl-8 text-xs text-muted">
        Ask every time. Many US states and many countries require consent from everyone on a call, and your therapist may have their own policy. The transcript
        is processed by your speech-to-text server and summarized by Claude.
      </p>
    </div>
  );
}
