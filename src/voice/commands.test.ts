import { test } from "node:test";
import assert from "node:assert/strict";
import { matchCommand, normalize } from "./commands.ts";

test("punctuation, case, accents and a leading hey never matter", () => {
  for (const said of ["Eddy pause", "Eddy, pause.", "Eddy… pause!", "Hey Eddie — pause", "  EDDY,   PAUSE?? ", "Okay, Edie: pause", '"Eddy" - pause']) {
    assert.equal(matchCommand(said, "Eddy"), "pause", said);
  }
  assert.equal(normalize("Ré-sumé, s'il vous plaît…"), "re sume s il vous plait");
});

test("each command, and its spoken variants", () => {
  assert.equal(matchCommand("Eddy, resume.", "Eddy"), "resume");
  assert.equal(matchCommand("Eddy, end session.", "Eddy"), "end");
  assert.equal(matchCommand("Eddie, end the session", "Eddy"), "end");
  assert.equal(matchCommand("Yes, end it.", "Eddy"), "confirmEnd");
});

test("a renamed assistant answers only to its own name", () => {
  assert.equal(matchCommand("River, pause.", "River"), "pause");
  assert.equal(matchCommand("river end session", "River!"), "end");
  assert.equal(matchCommand("Eddy, pause.", "River"), null);
  assert.equal(matchCommand("Rivers, pause.", "River"), null);
  assert.equal(matchCommand("Zoë, resume", "Zoe"), "resume");
});

test("near misses are ordinary speech", () => {
  for (const said of [
    "Eddy, pause for a sec while I think",
    "pause",
    "end session",
    "I want to end the session",
    "Eddy pause pause",
    "Eddy, can we pause?",
    "Eddy, resume where we left off",
    "yes, end it now",
    "Teddy, pause",
    "",
  ]) {
    assert.equal(matchCommand(said, "Eddy"), null, said);
  }
});
