/** A word the user corrected after dictation: what dictation wrote, and the name or term they changed it to. */
export type HeardFix = { heard: string; fixed: string };

const bare = (w: string) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const key = (w: string) => bare(w).toLowerCase();

/**
 * Finds spans of dictated text the user replaced, before sending, with exactly one of
 * known (names and glossary terms). Only replacements of one to three words count, and
 * only where the dictated words weren't already that name: anything else is an edit
 * of what they meant, not a fix of what dictation heard.
 */
export function heardFixes(dictated: string, sent: string, known: string[]): HeardFix[] {
  const a = dictated.split(/\s+/).filter(Boolean);
  const b = sent.split(/\s+/).filter(Boolean);
  // Longest common subsequence of words, by key, to line the two texts up.
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) lcs[i][j] = key(a[i]) === key(b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const fixes: HeardFix[] = [];
  const names = new Map(known.filter(Boolean).map((k) => [k.toLowerCase(), k]));
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && key(a[i]) === key(b[j])) {
      i++;
      j++;
      continue;
    }
    // A changed hunk: dictated words a[i..i2) became sent words b[j..j2).
    const [i0, j0] = [i, j];
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && key(a[i]) === key(b[j])) break;
      if (j >= b.length || (i < a.length && lcs[i + 1][j] >= lcs[i][j + 1])) i++;
      else j++;
    }
    // A multi-word term may share words with what was heard ("dare man" -> "DEAR MAN"), which
    // line up and fall outside the hunk: widen over up to two matching words on each side.
    found: for (let before = 0; before <= 2; before++)
      for (let after = 0; after <= 2; after++) {
        const [ia, ib, ja, jb] = [i0 - before, i + after, j0 - before, j + after];
        if (ia < 0 || ja < 0 || ib > a.length || jb > b.length || ib - ia < 1 || ib - ia > 3) continue;
        const fixed = names.get(b.slice(ja, jb).map(bare).join(" ").toLowerCase());
        const heard = a.slice(ia, ib).map(bare).join(" ");
        if (fixed && heard.toLowerCase() !== fixed.toLowerCase() && soundsAlike(heard, fixed)) {
          fixes.push({ heard, fixed });
          break found;
        }
      }
  }
  return fixes;
}

/** A rough sound of a word: consonant sounds only, with common spellings of one sound merged. */
function sound(s: string): string {
  const t = s
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/^(wr|kn|gn)/, (m) => m[1])
    .replace(/ph/g, "f")
    .replace(/ck|q/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/gh|[aeiouwhy]/g, "");
  return t.replace(/(.)\1+/g, "$1");
}

/** Whether a dictated span could be a mishearing of a name: their sounds differ by at most one. */
function soundsAlike(heard: string, name: string): boolean {
  const [x, y] = [sound(heard), sound(name)];
  if (!x || !y || Math.abs(x.length - y.length) > 1) return false;
  const d: number[][] = Array.from({ length: x.length + 1 }, (_, i) => [i, ...new Array<number>(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j++) d[0][j] = j;
  for (let i = 1; i <= x.length; i++)
    for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return d[x.length][y.length] <= 1;
}
