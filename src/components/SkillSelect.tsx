import { useLibrary } from "../api/queries";
import { inputClass } from "../format";

/** Picks a library skill to use, or none ("" ). An idea has no steps to practice, so only skills are offered. */
export function SkillSelect({ value, onChange, className = "" }: { value: string; onChange: (slug: string) => void; className?: string }) {
  const lib = useLibrary();
  return (
    <select aria-label="Using a skill" className={`${inputClass} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">No skill</option>
      {lib.data
        ?.filter((s) => !s.idea)
        .map((s) => (
          <option key={s.slug} value={s.slug}>
            {s.title}
          </option>
        ))}
    </select>
  );
}
