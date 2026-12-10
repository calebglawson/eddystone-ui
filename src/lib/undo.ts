import { useSyncExternalStore } from "react";
import { store } from "../voice/store";

/** How long a discard or delete can be undone before it is sent. */
export const UNDO_MS = 6_000;

type Entry = { id: number; label: string; hides: string[]; commit?: () => void; revert?: () => void; timer: ReturnType<typeof setTimeout> };

const state = store<Entry[]>([]);
let nextId = 1;

/** Keys of items waiting to be deleted, which lists leave out until the delete is sent or undone. */
const hidden = store<Set<string>>(new Set());
const syncHidden = () => hidden.set(new Set(state.get().flatMap((e) => e.hides)));

function settle(id: number, run: "commit" | "revert") {
  const e = state.get().find((x) => x.id === id);
  if (!e) return;
  clearTimeout(e.timer);
  state.set(state.get().filter((x) => x !== e));
  syncHidden();
  e[run]?.();
}

function add(label: string, hides: string[], commit?: () => void, revert?: () => void) {
  // One toast at a time: a new action sends the one before it.
  state.get().forEach((e) => settle(e.id, "commit"));
  const id = nextId++;
  const timer = setTimeout(() => settle(id, "commit"), UNDO_MS);
  state.set([{ id, label, hides, commit, revert, timer }]);
  syncHidden();
}

/** Hides the items now and runs commit (the real delete) after UNDO_MS unless undone. */
export const deferDelete = (label: string, hides: string[], commit: () => void) => add(label, hides, commit);

/** For a change already made (a status flip): offers Undo, which runs revert. */
export const offerUndo = (label: string, revert: () => void) => add(label, [], undefined, revert);

/** A message with nothing to undo, in the same bar. */
export const notice = (label: string) => add(label, []);

export const undoEntry = (id: number) => settle(id, "revert");
export const dismissEntry = (id: number) => settle(id, "commit");

// Leaving the page sends whatever is pending, so a delete the user meant is never lost.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => state.get().forEach((e) => settle(e.id, "commit")));

export const useUndoEntries = () => useSyncExternalStore(state.subscribe, state.get);
export const useHidden = () => useSyncExternalStore(hidden.subscribe, hidden.get);
