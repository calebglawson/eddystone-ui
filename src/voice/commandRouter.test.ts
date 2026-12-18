import { test } from "node:test";
import assert from "node:assert/strict";
import { ARM_MS, LISTENING, PAUSED_MAX_MS, route, shouldTranscribe, type VoiceState } from "./commandRouter.ts";

const ctx = { now: 1_000_000, assistantName: "Eddy", canEnd: true };
const paused: VoiceState = { kind: "paused" };
const armedAt = (t: number): VoiceState => ({ kind: "armed", until: t + ARM_MS });

test("listening: speech goes out and may discard the reply it interrupted", () => {
  assert.deepEqual(route(LISTENING, "I had a long day.", ctx), {
    state: LISTENING,
    action: { kind: "send", text: "I had a long day." },
    discardInterrupted: true,
  });
});

test("listening: commands change state and never discard the interrupted reply", () => {
  assert.deepEqual(route(LISTENING, "Eddy, pause.", ctx), { state: paused, action: { kind: "pause" }, discardInterrupted: false });
  assert.deepEqual(route(LISTENING, "Eddy, end session.", ctx), { state: armedAt(ctx.now), action: { kind: "armEnd" }, discardInterrupted: false });
  assert.deepEqual(route(LISTENING, "Eddy, resume.", ctx), { state: LISTENING, action: { kind: "drop" }, discardInterrupted: false });
  // No end pending: "yes, end it" is just words to Eddy.
  assert.equal(route(LISTENING, "Yes, end it.", ctx).action.kind, "send");
});

test("paused: only resume does anything; everything else is dropped", () => {
  for (const said of ["I had a long day.", "Eddy, pause.", "Eddy, end session.", "Yes, end it."]) {
    assert.deepEqual(route(paused, said, ctx), { state: paused, action: { kind: "drop" }, discardInterrupted: false }, said);
  }
  assert.deepEqual(route(paused, "Eddy, resume!", ctx), { state: LISTENING, action: { kind: "resume" }, discardInterrupted: false });
});

test("armed: confirming inside the window ends; after it, the words go out", () => {
  const armed = armedAt(ctx.now);
  assert.equal(route(armed, "Yes, end it.", { ...ctx, now: ctx.now + 14_000 }).action.kind, "end");
  assert.equal(route(armed, "Yes, end it.", { ...ctx, now: ctx.now + ARM_MS }).action.kind, "end");
  const late = route(armed, "Yes, end it.", { ...ctx, now: ctx.now + 16_000 });
  assert.deepEqual(late, { state: LISTENING, action: { kind: "send", text: "Yes, end it." }, discardInterrupted: true });
});

test("armed: anything else disarms and is sent; pause still pauses", () => {
  const armed = armedAt(ctx.now);
  assert.deepEqual(route(armed, "Actually, one more thing.", ctx), {
    state: LISTENING,
    action: { kind: "send", text: "Actually, one more thing." },
    discardInterrupted: true,
  });
  assert.deepEqual(route(armed, "Eddy, pause", ctx).state, paused);
});

test("ending isn't allowed yet: say so and stay listening", () => {
  const no = { ...ctx, canEnd: false };
  assert.deepEqual(route(LISTENING, "Eddy, end session", no), { state: LISTENING, action: { kind: "cantEnd" }, discardInterrupted: false });
  assert.deepEqual(route(armedAt(ctx.now), "yes end it", no), { state: LISTENING, action: { kind: "cantEnd" }, discardInterrupted: false });
});

test("a renamed assistant", () => {
  const river = { ...ctx, assistantName: "River" };
  assert.equal(route(LISTENING, "River, pause.", river).action.kind, "pause");
  assert.equal(route(LISTENING, "Eddy, pause.", river).action.kind, "send");
});

test("while paused only short clips are transcribed", () => {
  const rate = 16_000;
  assert.equal(shouldTranscribe((PAUSED_MAX_MS / 1000) * rate, rate, PAUSED_MAX_MS), true);
  assert.equal(shouldTranscribe((PAUSED_MAX_MS / 1000) * rate + 1, rate, PAUSED_MAX_MS), false);
  assert.equal(shouldTranscribe(60 * rate, rate, null), true);
});
