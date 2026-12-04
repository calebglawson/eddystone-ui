import { useState } from "react";
import { useAddFeelingRating, useDeleteFeelingRating, useFeelingRatings, usePatterns, usePeople } from "../api/queries";
import { inputClass } from "../format";
import { Button, Status } from "./ui";

// Offered as suggestions alongside the feelings named most in past sessions.
const COMMON = ["anger", "anxiety", "frustration", "guilt", "hope", "hurt", "loneliness", "relief", "resentment", "sadness", "shame", "worry"];

/** Rate a feeling yourself, 0-10, during a session. Eddy sees it, and the session note keeps your number. */
export function RateFeeling({ sessionId }: { sessionId: number }) {
  const ratings = useFeelingRatings(sessionId);
  const add = useAddFeelingRating(sessionId);
  const del = useDeleteFeelingRating(sessionId);
  const past = usePatterns().data?.feelings ?? [];
  const people = usePeople().data ?? [];
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [value, setValue] = useState(5);
  const named = new Map<string, number>();
  for (const f of past) named.set(f.name, (named.get(f.name) ?? 0) + 1);
  const suggestions = [...new Set([...[...named].sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 12), ...COMMON])];
  return (
    <div className="space-y-3">
      <p className="text-muted">How strong is a feeling right now? Eddy sees your number, and the session note keeps it as your own rating.</p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Feeling" list="rate-feelings" className={`${inputClass} min-w-0 flex-1`} placeholder="Feeling" value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="About (optional)" list="rate-about" className={`${inputClass} min-w-0 flex-1`} placeholder="About (optional)" value={about} onChange={(e) => setAbout(e.target.value)} />
        <datalist id="rate-feelings">
          {suggestions.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <datalist id="rate-about">
          {people.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
      </div>
      <label className="flex items-center gap-3">
        <span className="w-6 text-right text-lg font-semibold tabular-nums">{value}</span>
        <input type="range" min={0} max={10} step={1} className="min-w-0 flex-1 accent-[var(--color-water)]" aria-label="Intensity, 0 to 10" value={value} onChange={(e) => setValue(Number(e.target.value))} />
      </label>
      <p className="flex justify-between text-xs text-muted">
        <span>0 not at all</span>
        <span>5 hard to set aside</span>
        <span>10 as strong as it gets</span>
      </p>
      <Button className="min-h-10" disabled={!name.trim() || add.isPending} onClick={() => add.mutate({ name, about, intensity: value }, { onSuccess: () => (setName(""), setAbout("")) })}>
        Save rating
      </Button>
      <Status error={add.error ?? del.error} />
      {(ratings.data?.length ?? 0) > 0 && (
        <ul className="space-y-1">
          {ratings.data!.map((r) => (
            <li key={r.id} className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1">
                {r.name}
                {r.about && <span className="text-muted"> about {r.about}</span>} <span className="tabular-nums font-medium">{r.intensity}</span>
              </span>
              <button type="button" className="min-h-8 text-xs text-muted underline" onClick={() => del.mutate(r.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
