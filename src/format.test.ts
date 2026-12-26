import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { daysFromNow, formatDateTime, isOverdue, localToday } from "./format";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-06T03:40:00Z") }); // 8:40 PM on Dec 5 in Denver
  vi.stubGlobal("localStorage", { getItem: () => "America/Denver" });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("due dates and shown times both go by the zone saved in Settings", () => {
  const due = (due_on: string, due_time: string | null = null) => isOverdue({ status: "active", due_on, due_time });
  expect(localToday()).toBe("2026-12-05");
  expect(due("2026-12-05")).toBe(false);
  expect(due("2026-12-05", "20:39")).toBe(true);
  expect(due("2026-12-05", "20:41")).toBe(false);
  expect(due("2026-12-04")).toBe(true);
  expect(formatDateTime("2026-12-06T03:40:00Z")).toMatch(/5.*8:40/);
});

test("days ahead are calendar days, also across a clock change", () => {
  vi.setSystemTime(new Date("2026-11-01T05:30:00Z")); // 11:30 PM on Oct 31; clocks go back Nov 1
  expect(daysFromNow(2)).toBe("2026-11-02");
});
