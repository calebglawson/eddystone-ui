import { useState } from "react";
import { useDeleteTerm, useGlossary, useSaveTerm } from "../api/queries";
import { inputClass, listCardClass } from "../format";
import { Button, IconAction, Status, SubHead } from "./ui";
import { deferDelete, useHidden } from "../lib/undo";
import { usePlayer, useVoiceStatus } from "../voice/hooks";
import { play } from "../voice/player";
import { readAloudVoice } from "../voice/prefs";

const empty = { term: "", say_as: "", heard_as: "" };

const splitList = (s: string) =>
  s
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

/** Plays text as replies are read aloud. A saved term's text is the term itself, so the server's glossary says it. */
function Hear({ id, text, label }: { id: string; text: string; label: string }) {
  const status = useVoiceStatus();
  const p = usePlayer();
  if (!status.data?.speech || !text.trim()) return null;
  const busy = p.phase === "loading" && p.key === id;
  return <IconAction icon="speaker" label={label} disabled={busy} onClick={() => play(id, text, readAloudVoice(status.data!.default_voice))} />;
}

type Draft = typeof empty;

/** A term's fields: the Add form under the list, and the edit form in an entry's own row. */
function TermForm({ initial, id, onDone }: { initial: Draft; id?: number; onDone?: () => void }) {
  const save = useSaveTerm();
  const [draft, setDraft] = useState(initial);
  const ready = draft.term.trim() !== "" && (draft.say_as.trim() !== "" || splitList(draft.heard_as).length > 0);
  const key = id === undefined ? "draft" : `edit-${id}`;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        save.mutate(
          { id, term: draft.term.trim(), say_as: draft.say_as.trim(), heard_as: splitList(draft.heard_as) },
          { onSuccess: () => (onDone ? onDone() : setDraft(empty)) },
        );
      }}
    >
      <label className="min-w-0 flex-1 basis-24 text-xs text-muted">
        Term
        <input className={inputClass} placeholder="e.g. QA" value={draft.term} onChange={(e) => setDraft({ ...draft, term: e.target.value })} />
      </label>
      <label className="min-w-0 flex-1 basis-24 text-xs text-muted">
        Said like
        <input className={inputClass} placeholder="e.g. Q A" value={draft.say_as} onChange={(e) => setDraft({ ...draft, say_as: e.target.value })} />
      </label>
      <Hear id={`term:${key}`} text={draft.say_as || draft.term} label="Hear how it's said" />
      <label className="min-w-0 basis-full text-xs text-muted">
        Fix when misheard as (optional, comma-separated)
        <input className={inputClass} placeholder="e.g. Kew A" value={draft.heard_as} onChange={(e) => setDraft({ ...draft, heard_as: e.target.value })} />
      </label>
      <Button type="submit" className="shrink-0" disabled={!ready || save.isPending}>
        {id === undefined ? "Add" : "Save"}
      </Button>
      {onDone && (
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      )}
      <Status error={save.error} />
    </form>
  );
}

/** Terms the voice says a set way, such as an acronym spelled out, and words dictation mishears. */
export function Glossary() {
  const terms = useGlossary();
  const del = useDeleteTerm();
  const hidden = useHidden();
  const list = (terms.data ?? []).filter((t) => !hidden.has(`term:${t.id}`));
  const [editing, setEditing] = useState<number | undefined>();

  return (
    <div className="space-y-2">
      <SubHead>Glossary</SubHead>
      <p className="text-xs text-muted">
        How replies read aloud should say a term, like an acronym, and what dictation writes by mistake for it. Capitals count: QA isn't Qa. Eddy can suggest
        these too.
      </p>
      <Status loading={terms.isLoading} error={terms.error} />
      {list.length > 0 && (
        <ul className={`${listCardClass} text-sm`}>
          {list.map((t) =>
            editing === t.id ? (
              <li key={t.id} className="px-4 py-3">
                <TermForm id={t.id} initial={{ term: t.term, say_as: t.say_as, heard_as: t.heard_as.join(", ") }} onDone={() => setEditing(undefined)} />
              </li>
            ) : (
              <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="font-medium">{t.term}</span>
                  {t.say_as && <span className="text-muted"> · said like “{t.say_as}”</span>}
                  {t.heard_as.length > 0 && <span className="block text-xs text-muted">Fixes “{t.heard_as.join("”, “")}”</span>}
                </span>
                <span className="flex shrink-0 gap-1">
                  <Hear id={`term:${t.id}`} text={t.term} label={`Hear “${t.term}”`} />
                  <IconAction icon="pencil" label={`Edit “${t.term}”`} onClick={() => setEditing(t.id)} />
                  <IconAction
                    icon="trash"
                    label={`Delete “${t.term}”`}
                    onClick={() => deferDelete(`Deleted "${t.term}"`, [`term:${t.id}`], () => del.mutate(t.id))}
                  />
                </span>
              </li>
            ),
          )}
        </ul>
      )}
      <TermForm initial={empty} />
      <Status error={del.error} />
    </div>
  );
}
