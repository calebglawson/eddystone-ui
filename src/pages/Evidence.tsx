import { useState } from "react";
import { Link } from "react-router-dom";
import { useAddEvidence, useDeleteEvidence, useDeleteOldPattern, useEvidence, useUpdateEvidence, useUpdateOldPattern } from "../api/queries";
import type { Evidence, OldPattern } from "../api/types";
import { DictatedTextarea } from "../components/Dictation";
import { Button, Status } from "../components/ui";
import { formatDay, inputClass, localToday } from "../format";
import { deferDelete, useHidden } from "../lib/undo";

/** Moments that went against an old pattern, grouped by pattern, so the new way can be seen adding up. */
export default function EvidencePage() {
  const log = useEvidence();
  const hidden = useHidden();
  const patterns = (log.data?.patterns ?? []).filter((p) => !hidden.has(`pattern:${p.id}`));
  const moments = (log.data?.evidence ?? []).filter((e) => !hidden.has(`evidence:${e.id}`));
  const live = new Set(patterns.map((p) => p.id));
  const loose = moments.filter((e) => e.pattern_id === null || !live.has(e.pattern_id));
  // Patterns with the most moments first: the ones the new way is visibly winning against.
  const ordered = [...patterns].sort((a, b) => count(moments, b.id) - count(moments, a.id) || a.name.localeCompare(b.name));
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted">
        Moments that went against an old pattern, so you can see the new way add up. Eddy saves them when one comes up in a session, and you can add your own.
      </p>
      <Status loading={log.isLoading} error={log.error} />
      <AddMoment patterns={patterns} />
      {log.data && moments.length === 0 && patterns.length === 0 && <p className="text-sm text-muted">Nothing yet.</p>}
      {ordered.map((p) => (
        <PatternGroup key={p.id} pattern={p} moments={moments.filter((e) => e.pattern_id === p.id)} />
      ))}
      {loose.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Not tied to a pattern</h2>
          <MomentList moments={loose} />
        </section>
      )}
    </div>
  );
}

const count = (moments: Evidence[], id: number) => moments.filter((e) => e.pattern_id === id).length;

function AddMoment({ patterns }: { patterns: OldPattern[] }) {
  const add = useAddEvidence();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [pattern, setPattern] = useState("");
  const [on, setOn] = useState(localToday);
  if (!open)
    return (
      <Button variant="ghost" className="min-h-10" onClick={() => setOpen(true)}>
        Add a moment
      </Button>
    );
  return (
    <div className="space-y-2 rounded-xl border border-line p-4">
      <DictatedTextarea owner="evidence-add" rows={2} placeholder="What happened?" value={body} onValue={setBody} />
      <div className="flex flex-wrap gap-2">
        <input className={`${inputClass} min-w-0 flex-1`} list="old-patterns" placeholder="The old pattern it goes against (optional)" value={pattern} onChange={(e) => setPattern(e.target.value)} />
        <datalist id="old-patterns">
          {patterns.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>
        <input type="date" aria-label="When" className={`${inputClass} w-auto`} value={on} max={localToday()} onChange={(e) => setOn(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Button
          className="min-h-10"
          disabled={!body.trim() || add.isPending}
          onClick={() => add.mutate({ body_md: body, pattern, occurred_on: on || null }, { onSuccess: () => (setBody(""), setPattern(""), setOpen(false)) })}
        >
          Save
        </Button>
        <Button variant="ghost" className="min-h-10" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <Status error={add.error} />
    </div>
  );
}

function PatternGroup({ pattern: p, moments }: { pattern: OldPattern; moments: Evidence[] }) {
  const update = useUpdateOldPattern();
  const del = useDeleteOldPattern();
  const [name, setName] = useState<string | null>(null);
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        {name === null ? (
          <h2 className="font-semibold">
            Against: {p.name} <span className="text-sm font-normal text-muted">· {moments.length} {moments.length === 1 ? "moment" : "moments"}</span>
          </h2>
        ) : (
          <div className="flex flex-1 gap-2">
            <input aria-label="Pattern name" className={`${inputClass} min-w-0 flex-1`} value={name} onChange={(e) => setName(e.target.value)} />
            <Button className="min-h-10" disabled={!name.trim()} onClick={() => update.mutate({ id: p.id, name, description_md: p.description_md }, { onSuccess: () => setName(null) })}>
              Save
            </Button>
            <Button variant="ghost" className="min-h-10" onClick={() => setName(null)}>
              Cancel
            </Button>
          </div>
        )}
        {name === null && (
          <span className="flex gap-3 text-xs text-muted">
            <button type="button" className="min-h-8 underline" onClick={() => setName(p.name)}>
              Rename
            </button>
            <button type="button" className="min-h-8 underline" onClick={() => deferDelete(`Removed "${p.name}"; its moments stay`, [`pattern:${p.id}`], () => del.mutate(p.id))}>
              Remove
            </button>
          </span>
        )}
      </div>
      {moments.length > 0 ? <MomentList moments={moments} /> : <p className="text-sm text-muted">No moments yet.</p>}
      <Status error={update.error ?? del.error} />
    </section>
  );
}

function MomentList({ moments }: { moments: Evidence[] }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-card">
      {moments.map((e) => (
        <Moment key={e.id} moment={e} />
      ))}
    </ul>
  );
}

function Moment({ moment: e }: { moment: Evidence }) {
  const update = useUpdateEvidence();
  const del = useDeleteEvidence();
  const log = useEvidence();
  const [editing, setEditing] = useState<string | null>(null);
  const patternName = log.data?.patterns.find((p) => p.id === e.pattern_id)?.name ?? "";
  return (
    <li className="space-y-1 px-4 py-3">
      {editing === null ? (
        <p className="text-sm">{e.body_md}</p>
      ) : (
        <div className="space-y-2">
          <textarea aria-label="What happened" className={inputClass} rows={2} value={editing} onChange={(ev) => setEditing(ev.target.value)} />
          <div className="flex gap-2">
            <Button
              disabled={!editing.trim()}
              onClick={() => update.mutate({ id: e.id, body_md: editing, pattern: patternName, occurred_on: e.occurred_on }, { onSuccess: () => setEditing(null) })}
            >
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
        <span>{formatDay(e.occurred_on)}</span>
        {e.session_id && (
          <Link to={`/sessions/${e.session_id}`} className="underline">
            from a session
          </Link>
        )}
        {editing === null && (
          <button type="button" className="min-h-8 underline" onClick={() => setEditing(e.body_md)}>
            Edit
          </button>
        )}
        <button type="button" className="min-h-8 underline" onClick={() => deferDelete("Deleted moment", [`evidence:${e.id}`], () => del.mutate(e.id))}>
          Delete
        </button>
      </p>
      <Status error={update.error ?? del.error} />
    </li>
  );
}
