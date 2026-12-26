/** Inserts text at the caret with sensible spacing. */
export function insertAt(value: string, text: string, el: HTMLTextAreaElement | null): string {
  const at = el && document.activeElement === el ? el.selectionStart : value.length;
  const before = value.slice(0, at);
  const after = value.slice(at);
  const lead = before && !/\s$/.test(before) ? " " : "";
  const trail = after && !/^\s/.test(after) ? " " : "";
  return before + lead + text + trail + after;
}

/** "a, b" as ["a", "b"], for lists edited as comma-separated text. */
export const splitList = (s: string) =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
