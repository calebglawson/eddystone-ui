import { expect, test } from "vitest";
import { heardFixes } from "./heard";

test("a misheard multi-word term corrected before sending is found", () => {
  expect(heardFixes("I tried dare man today", "I tried DEAR MAN today", ["DEAR MAN"])).toEqual([{ heard: "dare man", fixed: "DEAR MAN" }]);
});

test("an edit that isn't a known name, or doesn't sound alike, is not a fix", () => {
  expect(heardFixes("I saw Sam today", "I saw my sister today", ["Jamie"])).toEqual([]);
  expect(heardFixes("I saw Bob today", "I saw Jamie today", ["Jamie"])).toEqual([]);
});
