import { expect, test } from "vitest";
import type { StreamEvent } from "../api/types";
import { apply, emptyPending, type Pending } from "./pending";

const fold = (events: object[]) => events.reduce<Pending>((p, ev) => apply(p, ev as StreamEvent), emptyPending("hi"));

test("tool lines keep their place in the text, and a rewind takes back the reply's tail", () => {
  const p = fold([
    { type: "text", text: "Let me check. " },
    { type: "tool", text: "Looked at goals" },
    { type: "text", text: "You have two." },
    { type: "rewind", text: "two." },
  ]);
  expect(p.reply).toBe("Let me check. You have ");
  expect(p.tools).toEqual([{ text: "Looked at goals", at: 14 }]);
});

test("a rewind that doesn't match the end of the reply changes nothing", () => {
  const p = fold([
    { type: "text", text: "Hello" },
    { type: "rewind", text: "nope" },
  ]);
  expect(p.reply).toBe("Hello");
});
