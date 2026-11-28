/** Everyone in a conversation must agree before it is recorded or a transcript of it is uploaded. */
export function ConsentCheckbox({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-water)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        Everyone in this conversation has agreed to it being recorded and transcribed.
      </label>
      <p className="pl-8 text-xs text-muted">
        Ask every time. Many US states and many countries require consent from everyone on a call, and your therapist may have their own policy. The
        transcript is processed by your speech-to-text server and summarized by Claude.
      </p>
    </div>
  );
}
