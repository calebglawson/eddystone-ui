/**
 * Where a spoken turn's wait goes, from the user going quiet to Eddy's first sound, logged as one
 * console line per turn. Timings only, never words.
 */
type Turn = { silence: number; heard: number; transcribed?: number; firstText?: number };

let turn: Turn | null = null;

/** The VAD submitted an utterance after silence ms of quiet. */
export function markHeard(silence: number) {
  turn = { silence, heard: performance.now() };
}

export function markTranscribed() {
  if (turn) turn.transcribed ??= performance.now();
}

export function markFirstText() {
  if (turn?.transcribed) turn.firstText ??= performance.now();
}

/** The first clip of a reply started playing: log the turn and forget it. */
export function markFirstSound() {
  const t = turn;
  turn = null;
  if (!t?.transcribed || !t.firstText) return;
  const ms = (a: number, b: number) => Math.round(b - a);
  const now = performance.now();
  console.info(
    `voice turn: silence ${t.silence} · stt ${ms(t.heard, t.transcribed)} · first text ${ms(t.transcribed, t.firstText)} · first sound ${ms(t.firstText, now)} · total ${t.silence + ms(t.heard, now)} ms`,
  );
}
