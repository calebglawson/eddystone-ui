import type { Commitment, Goal, Offer, Suggestion, StreamEvent } from "../api/types";

/** What a session shows while a reply comes in. */
export type Pending = {
  user: string;
  reply: string;
  commitments: Commitment[];
  goals: Goal[];
  suggestions: Suggestion[];
  offers: Offer[];
  // Tool lines, each at the length the reply had when the tool ran, so they show in order between its text.
  tools: { text: string; at: number }[];
  // Words the user said mid-reply that joined it, each at the length the reply had then.
  joins: { text: string; at: number }[];
  error?: string;
};

export const emptyPending = (user = ""): Pending => ({ user, reply: "", commitments: [], goals: [], suggestions: [], offers: [], tools: [], joins: [] });

/** Folds one reply event into what's shown while the reply comes in. */
export function apply(p: Pending, ev: StreamEvent): Pending {
  switch (ev.type) {
    case "text":
      return { ...p, reply: p.reply + ev.text };
    case "commitment":
      return { ...p, commitments: [...p.commitments, ev.commitment] };
    case "goal":
      return { ...p, goals: [...p.goals, ev.goal] };
    case "suggestion":
      return { ...p, suggestions: [...p.suggestions, ev.suggestion] };
    case "offer":
      return { ...p, offers: [...p.offers, ev.offer] };
    case "error":
      return { ...p, error: ev.text };
    case "tool":
      return { ...p, tools: [...p.tools, { text: ev.text, at: p.reply.length }] };
    case "joined":
      return { ...p, joins: [...p.joins, { text: ev.text, at: p.reply.length }] };
    case "rewind": {
      if (!p.reply.endsWith(ev.text)) return p;
      const reply = p.reply.slice(0, p.reply.length - ev.text.length);
      return { ...p, reply, tools: p.tools.map((t) => ({ ...t, at: Math.min(t.at, reply.length) })) };
    }
    default:
      return p;
  }
}
