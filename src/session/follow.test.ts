import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Message, StreamEvent } from "../api/types";
import { Disconnected } from "../api/client";
import { followReply, neverArrived, RESUME_TRIES } from "./follow";
import { emptyPending } from "./pending";

const target = { addEventListener: () => {}, removeEventListener: () => {} };
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { ...target, hidden: false });
  vi.stubGlobal("window", target);
  vi.stubGlobal("navigator", { onLine: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function* events(evs: object[], fail?: Error): AsyncGenerator<StreamEvent> {
  yield* evs as StreamEvent[];
  if (fail) throw fail;
}

async function follow(open: () => AsyncGenerator<StreamEvent>, resume: () => Promise<AsyncGenerator<StreamEvent> | null>) {
  const p = followReply({ open, resume, base: emptyPending("yes"), signal: new AbortController().signal, onEvent: () => {}, show: () => {} });
  await vi.runAllTimersAsync();
  return p;
}
const offline = () => events([], new TypeError("Failed to fetch"));
const said = (id: number) => ({ id, role: "user", text: "yes" }) as Message;

test("a send with the network down keeps trying, then errors, and its words go back in the draft", async () => {
  const resume = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  const p = await follow(offline, resume);
  expect(resume).toHaveBeenCalledTimes(RESUME_TRIES);
  expect(p.error).toBeTruthy();
  // An older "yes" isn't this one.
  expect(neverArrived(p, [said(3)], "yes", 3, false)).toBe(true);
});

test("the server never got the message: no reply to resume and no error, but still not lost", async () => {
  const p = await follow(offline, async () => null);
  expect(p.error).toBeUndefined();
  expect(neverArrived(p, [said(3)], "yes", 3, true)).toBe(true);
  expect(neverArrived(p, [said(3), said(4)], "yes", 3, true)).toBe(false);
});

test("a dropped reply is replayed from the start, not doubled", async () => {
  const p = await follow(
    () => events([{ type: "text", text: "Hel" }], new Disconnected()),
    async () => events([{ type: "text", text: "Hello" }]),
  );
  expect(p.reply).toBe("Hello");
  expect(neverArrived(p, [], "yes", 3, true)).toBe(false);
});
