/**
 * Spoken commands in Talk mode: "<name>, pause", "<name>, resume", "<name>, end session", and
 * "yes, end it" to confirm ending. A command counts only when it is the whole utterance, so the
 * same words inside a longer sentence go to Eddy as usual. No fuzzy matching: a misheard command
 * doesn't fire, and nothing else can.
 */
export type Command = "pause" | "resume" | "end" | "confirmEnd";

// How Whisper spells the default name.
const DEFAULT_NAMES = ["eddy", "eddie", "edie", "eddi"];

/** Lowercase, accents and all punctuation removed, single spaces, one leading "hey"/"okay"/"ok" dropped. */
export function normalize(t: string): string {
  return t
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(hey|okay|ok) /, "");
}

/** The phrases for a name, as shown to the user. */
export function commandPhrases(assistantName: string) {
  return { pause: `${assistantName}, pause`, resume: `${assistantName}, resume`, end: `${assistantName}, end session`, confirmEnd: "yes, end it" };
}

export function matchCommand(text: string, assistantName: string): Command | null {
  const said = normalize(text);
  if (said === "yes end it") return "confirmEnd";
  const name = normalize(assistantName);
  const names = name === "eddy" ? DEFAULT_NAMES : [name];
  for (const n of names) {
    if (!n || !said.startsWith(`${n} `)) continue;
    const rest = said.slice(n.length + 1);
    if (rest === "pause") return "pause";
    if (rest === "resume") return "resume";
    if (rest === "end session" || rest === "end the session") return "end";
  }
  return null;
}
