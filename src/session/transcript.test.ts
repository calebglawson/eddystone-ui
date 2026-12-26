import { expect, test } from "vitest";
import type { Message } from "../api/types";
import { lastRun } from "./transcript";

const said = (...roles: string[]) => roles.map((role, i) => ({ id: i + 1, role }) as Message);
const ids = (...roles: string[]) => lastRun(said(...roles)).map((m) => m.id);

test("Undo takes back everything said since Eddy's reply before it, and nothing earlier", () => {
  expect(ids("user", "assistant", "user", "user", "assistant")).toEqual([3, 4]);
  expect(ids("user", "user")).toEqual([1, 2]);
  expect(ids("assistant")).toEqual([]);
});
