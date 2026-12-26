import type { Commitment, Goal, Message, Offer, Suggestion } from "../api/types";
import type { Pending } from "./pending";

/** The user's latest run of messages: everything they said since Eddy's reply before it. */
export function lastRun(said: Message[]): Message[] {
  let end = said.length - 1;
  while (end >= 0 && said[end].role !== "user") end--;
  let start = end;
  while (start > 0 && said[start - 1].role === "user") start--;
  return end < 0 ? [] : said.slice(start, end + 1);
}

/** The streaming reply cut at each tool line, in the order they came. */
export function replyParts(p: Pending): { text: string; tool?: boolean; user?: boolean }[] {
  const out: { text: string; tool?: boolean; user?: boolean }[] = [];
  let from = 0;
  // Tool lines and joined words in the order they came; a stable sort keeps that order at equal offsets.
  const marks = [...p.tools.map((t) => ({ ...t, user: false })), ...p.joins.map((j) => ({ ...j, user: true }))].sort((a, b) => a.at - b.at);
  for (const t of marks) {
    const before = p.reply.slice(from, t.at).trim();
    if (before) out.push({ text: before });
    out.push(t.user ? { text: t.text, user: true } : { text: t.text, tool: true });
    from = Math.max(from, t.at);
  }
  const rest = p.reply.slice(from).trim();
  if (rest) out.push({ text: rest });
  return out;
}

export type Exchange = { messages: Message[]; commitments: Commitment[]; goals: Goal[]; suggestions: Suggestion[]; offers: Offer[] };

/**
 * Groups messages into exchanges (a user message and the replies after it) and puts each card
 * under the exchange it was proposed in: the last one whose user message came before the card.
 * A cue (deciding on cards) has no bubble but starts a new exchange, so the reply to a decision
 * comes after the decided cards rather than above them.
 */
export function exchanges(messages: Message[], commitments: Commitment[], goals: Goal[], suggestions: Suggestion[], offers: Offer[]): Exchange[] {
  const out: (Exchange & { at: number })[] = [];
  // When the last cue came, if no message has followed it yet; cards Eddy proposes in reply to it are homed from then.
  let cueAt: number | null = null;
  for (const m of messages) {
    if (m.cue) {
      cueAt = Date.parse(m.created_at);
      continue;
    }
    if (m.role === "user" || cueAt !== null || out.length === 0)
      out.push({
        at: m.role === "user" ? Date.parse(m.created_at) : (cueAt ?? Date.parse(m.created_at)),
        messages: [],
        commitments: [],
        goals: [],
        suggestions: [],
        offers: [],
      });
    cueAt = null;
    out[out.length - 1].messages.push(m);
  }
  const home = (createdAt: string) => {
    const t = Date.parse(createdAt);
    for (let i = out.length - 1; i > 0; i--) if (out[i].at <= t) return out[i];
    return out[0];
  };
  if (out.length > 0) {
    commitments.forEach((c) => home(c.created_at).commitments.push(c));
    goals.forEach((g) => home(g.created_at).goals.push(g));
    suggestions.forEach((sg) => home(sg.created_at).suggestions.push(sg));
    offers.forEach((o) => home(o.created_at).offers.push(o));
  }
  return out;
}
