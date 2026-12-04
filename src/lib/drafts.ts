/** Title, framework, when-to-use and body of a draft's Markdown, for triage without reading YAML. */
export function parseDraft(md: string) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const fm = m?.[1] ?? "";
  const field = (k: string) => {
    const raw = fm.match(new RegExp(`^${k}:\\s*(.*?)\\s*$`, "m"))?.[1] ?? "";
    if (!(raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"'))) return raw;
    // A double-quoted value, written by the server as JSON: decode its escapes (\n, \", \u…).
    try {
      return String(JSON.parse(raw)).trim();
    } catch {
      return raw.slice(1, -1).replace(/\\"/g, '"');
    }
  };
  return {
    title: field("title"),
    framework: field("framework"),
    when: field("when_to_use"),
    body: (m?.[2] ?? md).trim(),
  };
}
