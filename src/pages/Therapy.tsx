import { useState } from "react";
import { Link } from "react-router-dom";
import { useAddTherapyItem, useDeleteTherapyItem, useTherapyItems, useUpdateTherapyItem } from "../api/queries";
import type { TherapyItem } from "../api/types";
import { DictatedTextarea } from "../components/Dictation";
import { Button, Status } from "../components/ui";
import { formatDay, inputClass } from "../format";
import { deferDelete, offerUndo, useHidden } from "../lib/undo";

/** Things to raise with a therapist: set aside by Eddy in a session or added here, ticked off once brought. */
export default function TherapyPage() {
  const items = useTherapyItems(true);
  const hidden = useHidden();
  const [showDone, setShowDone] = useState(false);
  const list = (items.data ?? []).filter((t) => !hidden.has(`therapy:${t.id}`));
  const open = list.filter((t) => t.status === "open");
  const done = list.filter((t) => t.status !== "open");
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">Things to raise with your therapist. Eddy adds them when you set something aside in a session, and you can add your own. Tick one off once you've brought it.</p>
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
      {done.length > 0 && (
        <section className="space-y-2">
          <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? "Hide" : "Show"} brought or dropped ({done.length})
          </button>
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
      <DictatedTextarea owner="therapy-add" rows={1} autoGrow className="resize-none" placeholder="Something to bring up" value={text} onValue={setText} />
      <Button className="min-h-10" disabled={!text.trim() || add.isPending} onClick={submit}>
        Add
      </Button>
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
    update.mutate({ id: t.id, body_md: t.body_md, status }, { onSuccess: () => offerUndo(label, () => update.mutate({ id: t.id, body_md: t.body_md, status: t.status })) });
  return (
    <li className="flex items-start gap-3 px-4 py-3">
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
              <Button disabled={!editing.trim()} onClick={() => update.mutate({ id: t.id, body_md: editing, status: t.status }, { onSuccess: () => setEditing(null) })}>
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
          {editing === null && (
            <button type="button" className="min-h-8 underline" onClick={() => setEditing(t.body_md)}>
              Edit
            </button>
          )}
          {isOpen && (
            <button type="button" className="min-h-8 underline" onClick={() => setStatus("dropped", "Dropped")}>
              Drop
            </button>
          )}
          <button type="button" className="min-h-8 underline" onClick={() => deferDelete("Deleted", [`therapy:${t.id}`], () => del.mutate(t.id))}>
            Delete
          </button>
        </p>
        <Status error={update.error ?? del.error} />
      </div>
    </li>
  );
}
