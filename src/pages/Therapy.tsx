import { useState } from "react";
import { api } from "../api/client";
import { Link } from "react-router-dom";
import { useAddTherapyItem, useDeleteTherapyItem, useTherapyItems, useUpdateTherapyItem } from "../api/queries";
import type { TherapyItem } from "../api/types";
import { DictatedTextarea, DictationButton } from "../components/Dictation";
import { insertAt } from "../lib/text";
import { Button, Card, IconAction, Markdown, SectionHead, ShowMore, Status } from "../components/ui";
import { canRecord } from "../lib/record";
import { buttonClass, dayOf, firstSentence, formatDay, inputClass, localToday } from "../format";
import { deferDelete, offerUndo, useHidden } from "../lib/undo";
import { useHashTarget } from "../lib/focus";

/** Things to bring to therapy: set aside by Eddy in a session or added here, ticked off once brought. */
export default function TherapyPage() {
  const items = useTherapyItems(true);
  const hidden = useHidden();
  const [showDone, setShowDone] = useState(false);
  const list = (items.data ?? []).filter((t) => !hidden.has(`therapy:${t.id}`));
  const open = list.filter((t) => t.status === "open");
  const done = list.filter((t) => t.status !== "open");
  // A link to one item (#t-12, from Home) scrolls to it and highlights it briefly.
  useHashTarget("t", Boolean(items.data));
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Things to bring to therapy. Eddy adds them when you set something aside in a session, and you can add your own. Tick one off once you've brought it.
      </p>
      <Status loading={items.isLoading} error={items.error} />
      <AddItem />
      {items.data && open.length === 0 && <p className="text-sm text-muted">Nothing waiting.</p>}
      {open.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {open.map((t) => (
            <Item key={t.id} item={t} />
          ))}
        </ul>
      )}
      <Summary />
      <AfterSession />
      {done.length > 0 && (
        <section className="space-y-2">
          <ShowMore open={showDone} onToggle={() => setShowDone(!showDone)}>
            {showDone ? "Hide" : "Show"} brought or dropped ({done.length})
          </ShowMore>
          {showDone && (
            <ul className="divide-y divide-line rounded-xl border border-line bg-card">
              {done.map((t) => (
                <Item key={t.id} item={t} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function AddItem() {
  const add = useAddTherapyItem();
  const [text, setText] = useState("");
  const submit = () => add.mutate(text.trim(), { onSuccess: () => setText("") });
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <DictatedTextarea
            owner="therapy-add"
            noDictation
            rows={1}
            autoGrow
            className="resize-none"
            placeholder="Something to bring to therapy"
            value={text}
            onValue={setText}
          />
        </div>
        <DictationButton compact owner="therapy-add" onText={(t) => setText((v) => insertAt(v, t, null))} />
        <Button className="min-h-10 shrink-0" disabled={!text.trim() || add.isPending} onClick={submit}>
          Add
        </Button>
      </div>
      <Status error={add.error} />
    </div>
  );
}

function Item({ item: t }: { item: TherapyItem }) {
  const update = useUpdateTherapyItem();
  const del = useDeleteTherapyItem();
  const [editing, setEditing] = useState<string | null>(null);
  const isOpen = t.status === "open";
  const setStatus = (status: TherapyItem["status"], label: string) =>
    update.mutate(
      { id: t.id, body_md: t.body_md, status },
      { onSuccess: () => offerUndo(label, () => update.mutate({ id: t.id, body_md: t.body_md, status: t.status })) },
    );
  return (
    <li id={`t-${t.id}`} className="flex scroll-mt-24 items-start gap-3 px-4 py-3 transition-shadow">
      <input
        type="checkbox"
        aria-label={isOpen ? "Brought it" : "Bring it again"}
        title={isOpen ? "Brought it" : "Bring it again"}
        className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-water)]"
        checked={t.status === "brought"}
        onChange={() => (isOpen ? setStatus("brought", "Marked brought") : setStatus("open", "Back on the list"))}
      />
      <div className="min-w-0 flex-1 space-y-1">
        {editing !== null ? (
          <div className="space-y-2">
            <textarea className={inputClass} rows={2} value={editing} onChange={(e) => setEditing(e.target.value)} />
            <div className="flex gap-2">
              <Button
                disabled={!editing.trim()}
                onClick={() => update.mutate({ id: t.id, body_md: editing, status: t.status }, { onSuccess: () => setEditing(null) })}
              >
                Save
              </Button>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className={`text-sm ${isOpen ? "" : "text-muted line-through"}`}>{t.body_md}</p>
        )}
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
          <span>
            {t.status === "dropped" ? "Dropped · " : t.status === "brought" ? "Brought · " : ""}added {formatDay(t.created_at)}
          </span>
          {t.session_id && (
            <Link to={`/sessions/${t.session_id}`} className="underline">
              from a session
            </Link>
          )}
          {isOpen && (
            <button type="button" className="min-h-8 underline" onClick={() => setStatus("dropped", "Dropped")}>
              Drop
            </button>
          )}
          {/* Text and links first, the icons together at the end, so they don't alternate. */}
          <span className="ml-auto flex gap-1">
            {editing === null && <IconAction icon="pencil" label="Edit" onClick={() => setEditing(t.body_md)} />}
            <IconAction
              icon="trash"
              label="Delete"
              onClick={() => deferDelete(`Deleted "${firstSentence(t.body_md)}"`, [`therapy:${t.id}`], () => del.mutate(t.id))}
            />
          </span>
        </p>
        <Status error={update.error ?? del.error} />
      </div>
    </li>
  );
}

// What the summary can hold, in the API's names; the first four are ticked to start with.
const PARTS: [string, string, boolean][] = [
  ["notes", "Session notes (summaries, never what was said)", true],
  ["commitments", "Things you tried, with practice reps", true],
  ["therapy", "This list", true],
  ["feelings", "Feelings you rated yourself", true],
  ["memory", "Eddy's notes", false],
  ["people", "People and Eddy's notes on them", false],
  ["measures", "Questionnaire scores", false],
];

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayOf(d.toISOString());
};

/** Points to recording and import, so what came up in therapy reaches Eddy. */
function AfterSession() {
  return (
    <Card className="space-y-3">
      <SectionHead title="After your session" />
      <p className="text-sm text-muted">Record the session or import a transcript or your notes, and Eddy can pick up what came up there.</p>
      <div className="flex flex-wrap gap-2">
        {canRecord && (
          <Link to="/record" className={buttonClass()}>
            Record a session
          </Link>
        )}
        <Link to="/you/history" className={buttonClass(canRecord ? "ghost" : "primary")}>
          Import a transcript or notes
        </Link>
      </div>
    </Card>
  );
}

/** A Markdown summary for a date range, to download, or preview and print (or save as PDF). */
function Summary() {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(() => daysAgo(29));
  const [to, setTo] = useState(localToday);
  const [parts, setParts] = useState(() => new Set(PARTS.filter((p) => p[2]).map((p) => p[0])));
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const query = `from=${from}&to=${to}&include=${PARTS.map((p) => p[0])
    .filter((k) => parts.has(k))
    .join(",")}`;
  const ready = parts.size > 0 && Boolean(from && to) && from <= to;
  const toggle = (k: string) => {
    const next = new Set(parts);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setParts(next);
    setPreview(null);
  };
  const show = () =>
    api.getText(`/export/therapist?${query}&view=1`).then(
      (md) => (setPreview(md), setError(null)),
      (e: Error) => setError(e),
    );
  return (
    <section className="space-y-3 rounded-xl border border-line bg-card p-4">
      <button
        type="button"
        className="flex min-h-10 w-full items-center justify-between text-left font-semibold"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Summary for your therapist
        <span className="text-sm font-normal text-muted">{open ? "Hide" : "Make one"}</span>
      </button>
      {open && (
        <>
          <p className="text-sm text-muted">A file you download and share yourself; nothing is sent from here. You choose what goes in.</p>
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 text-sm">
              From
              <input type="date" className={`${inputClass} w-auto`} value={from} max={to} onChange={(e) => (setFrom(e.target.value), setPreview(null))} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              To
              <input type="date" className={`${inputClass} w-auto`} value={to} min={from} onChange={(e) => (setTo(e.target.value), setPreview(null))} />
            </label>
          </div>
          <fieldset className="space-y-1">
            <legend className="sr-only">What to include</legend>
            {PARTS.map(([k, label]) => (
              <label key={k} className="flex min-h-9 items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[var(--color-water)]" checked={parts.has(k)} onChange={() => toggle(k)} />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            {ready ? (
              <a href={`/api/export/therapist?${query}`} download className={buttonClass("primary")}>
                Download
              </a>
            ) : (
              <Button disabled>Download</Button>
            )}
            <Button variant="ghost" className="min-h-10" disabled={!ready} onClick={show}>
              Preview
            </Button>
            {preview !== null && (
              <Button variant="ghost" className="min-h-10" onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            )}
          </div>
          <Status error={error} />
          {preview !== null && (
            <div className="print-area rounded-xl border border-line bg-card p-4">
              <Markdown>{preview}</Markdown>
            </div>
          )}
        </>
      )}
    </section>
  );
}
