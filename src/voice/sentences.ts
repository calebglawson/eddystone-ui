// A sentence end (with any closing quote or bracket) followed by whitespace, or a line break.
const BOUNDARY = /[.!?…]+["'”’)\]]*\s+|\n/g;

/**
 * Cuts streamed text into chunks worth speaking on their own: whole sentences of at least min
 * characters, or anything ending at a line break. rest is the unfinished text still to come.
 */
export function splitSentences(buf: string, min = 60): { chunks: string[]; rest: string } {
  const chunks: string[] = [];
  let start = 0;
  for (const m of buf.matchAll(BOUNDARY)) {
    const end = m.index + m[0].length;
    const piece = buf.slice(start, end).trim();
    if (piece && (end - start >= min || m[0].includes("\n"))) {
      chunks.push(piece);
      start = end;
    }
  }
  return { chunks, rest: buf.slice(start) };
}
