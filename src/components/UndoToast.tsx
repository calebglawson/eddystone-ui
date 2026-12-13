import { dismissEntry, undoEntry, useUndoEntries } from "../lib/undo";

/** The Undo bar for the latest discard, delete or drop; sits above the mobile tab bar. */
export function UndoToast() {
  const entries = useUndoEntries();
  const e = entries[0];
  if (!e) return null;
  return (
    <div
      role="status"
      style={{ bottom: "calc(var(--bottom-bar, var(--tabbar-h, 0px)) + 1rem)" }}
      className="fixed left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink px-4 py-2 text-sm text-paper shadow-lg"
    >
      <span className="min-w-0 truncate">{e.label}</span>
      {(e.commit || e.revert) && (
        <button type="button" className="min-h-11 shrink-0 font-semibold underline" onClick={() => undoEntry(e.id)}>
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center opacity-70"
        onClick={() => dismissEntry(e.id)}
      >
        ✕
      </button>
    </div>
  );
}
