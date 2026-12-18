import { matchCommand } from "./commands.ts";

/**
 * What to do with each utterance heard in Talk mode. Pure, so every decision is covered by tests;
 * useSessionVoice only carries out the action.
 */
export type VoiceState = { kind: "listening" } | { kind: "paused" } | { kind: "armed"; until: number };

export type VoiceAction =
  { kind: "send"; text: string } | { kind: "pause" } | { kind: "resume" } | { kind: "armEnd" } | { kind: "end" } | { kind: "cantEnd" } | { kind: "drop" };

export type Routed = {
  state: VoiceState;
  action: VoiceAction;
  /** Whether a reply discard stashed when these words interrupted Eddy should go ahead (only for words that go out). */
  discardInterrupted: boolean;
};

/** How long "yes, end it" is accepted after "<name>, end session". */
export const ARM_MS = 15_000;
/** While paused only clips this short are transcribed: a command is short, and what else is said isn't needed. */
export const PAUSED_MAX_MS = 3_000;

export const LISTENING: VoiceState = { kind: "listening" };

export function route(state: VoiceState, text: string, ctx: { now: number; assistantName: string; canEnd: boolean }): Routed {
  const cmd = matchCommand(text, ctx.assistantName);
  const keep = (action: VoiceAction, next: VoiceState = state): Routed => ({ state: next, action, discardInterrupted: false });

  if (state.kind === "paused") return cmd === "resume" ? keep({ kind: "resume" }, LISTENING) : keep({ kind: "drop" });

  const armed = state.kind === "armed" && ctx.now <= state.until;
  if (armed && cmd === "confirmEnd") return ctx.canEnd ? keep({ kind: "end" }, LISTENING) : keep({ kind: "cantEnd" }, LISTENING);

  if (cmd === "pause") return keep({ kind: "pause" }, { kind: "paused" });
  if (cmd === "end") return ctx.canEnd ? keep({ kind: "armEnd" }, { kind: "armed", until: ctx.now + ARM_MS }) : keep({ kind: "cantEnd" }, LISTENING);
  // "<name>, resume" while not paused is still a command: never sent.
  if (cmd === "resume") return keep({ kind: "drop" }, LISTENING);
  // Anything else, "yes, end it" with no end pending included, disarms a pending end and goes to Eddy as usual.
  return { state: LISTENING, action: { kind: "send", text }, discardInterrupted: true };
}

/** Whether a clip is short enough to transcribe; maxMs null means any length. */
export function shouldTranscribe(samples: number, sampleRate: number, maxMs: number | null): boolean {
  return maxMs === null || (samples / sampleRate) * 1000 <= maxMs;
}
