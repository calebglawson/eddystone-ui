import { Fragment, useState } from "react";
import { useCommitments, useGoals, usePeople, useResolveSuggestion, useSkillTitle } from "../api/queries";
import type { CommitmentChange, Suggestion } from "../api/types";
import { RatingPicker } from "./CommitmentCard";
import { DictatedTextarea } from "./Dictation";
import { formatDayTime, inputClass } from "../format";
import { DateTimeInput } from "./DateTimeInput";
import { Button, Card, CardTitle, IconAction, Status } from "./ui";
import { deferDelete, useHidden } from "../lib/undo";
import { useTell } from "../lib/cardActions";

/** A proposed addition to About me, the timeline, your identity, people or the glossary, or a change to a commitment: accept, edit and accept, or dismiss. */
export function SuggestionCard({ suggestion }: { suggestion: Suggestion }) {
  if (suggestion.kind === "commitment") return <CommitmentChangeSuggestion suggestion={suggestion} />;
  return suggestion.kind === "identity" || suggestion.kind === "person" || suggestion.kind === "term" ? (
    <FieldsSuggestion suggestion={suggestion} />
  ) : (
    <TextSuggestion suggestion={suggestion} />
  );
}

// The editable fields of identity, person and glossary suggestions, in display order. Lists are edited as comma-separated text.
const FIELDS: Record<"identity" | "person" | "term", [key: string, label: string, list?: boolean][]> = {
  term: [
    ["term", "Term"],
    ["say_as", "Said like"],
    ["heard_as", "Fix when misheard as", true],
  ],
  identity: [
    ["name", "Name"],
    ["say_as", "Said like"],
    ["pronouns", "Pronouns"],
    ["gender_identity", "Gender identity"],
    ["assistant_name", "Call Eddy"],
  ],
  person: [
    ["name", "Name"],
    ["relationship", "Relationship"],
    ["pronouns", "Pronouns"],
    ["gender_identity", "Gender identity"],
    ["say_as", "Said like"],
    ["aliases", "Also called", true],
    ["heard_as", "Fix when misheard as", true],
    ["notes", "Add to notes"],
  ],
};

/** Grow the notes box with what's written: about 60 characters a line, 3 to 10 lines. */
const noteRows = (text: string) =>
  Math.min(
    10,
    Math.max(
      3,
      text.split("\n").reduce((n, line) => n + Math.ceil((line.length || 1) / 60), 0),
    ),
  );

const asText = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");

function FieldsSuggestion({ suggestion: s }: { suggestion: Suggestion }) {
  const resolve = useResolveSuggestion();
  const resolveAndTell = useResolveAndTell(resolve);
  const people = usePeople();
  const hidden = useHidden();
  const kind = s.kind as "identity" | "person" | "term";
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS[kind].map(([k]) => [k, asText(s.fields[k])])));
  if (hidden.has(`suggestion:${s.id}`)) return null;

  const person = s.person_id ? people.data?.find((p) => p.id === s.person_id) : undefined;
  const current = person?.name;
  // A rewrite replaces the person's notes, so the card shows what goes along with what comes.
  const replacing = kind === "person" && s.fields.notes_mode === "replace";
  const label = (k: string, l: string) => (replacing && k === "notes" ? "New notes" : l);
  const heading =
    kind === "term"
      ? "Add to the glossary?"
      : kind === "identity"
        ? "Save to your profile?"
        : s.person_id
          ? `Update ${current ?? "this person"}?`
          : `Add ${values.name || "someone"} to people?`;
  if (s.status !== "proposed") {
    return (
      <p className="text-xs text-muted">
        ✓{" "}
        {s.status === "accepted"
          ? kind === "term"
            ? `Added ${asText(s.fields.term)} to the glossary`
            : kind === "identity"
              ? "Saved to your profile"
              : s.person_id
                ? `Updated ${current ?? "person"}`
                : `Added ${asText(s.fields.name)} to people`
          : "Dismissed suggestion"}
      </p>
    );
  }
  const shown = FIELDS[kind].filter(([k]) => values[k]);
  const accept = () => {
    const fields = Object.fromEntries(
      FIELDS[kind].map(([k, , list]) => [
        k,
        list
          ? values[k]
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean)
          : values[k].trim(),
      ]),
    );
    resolveAndTell({ id: s.id, status: "accepted", fields: replacing ? { ...fields, notes_mode: "replace" } : fields });
  };
  return (
    <Card waiting>
      <CardTitle>{heading}</CardTitle>
      {editing ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {FIELDS[kind].map(([k, l]) => (
            <label key={k} className={`text-xs text-muted ${k === "notes" ? "sm:col-span-2" : ""}`}>
              {label(k, l)}
              {k === "notes" ? (
                <textarea
                  className={`${inputClass} mt-0.5 resize-y`}
                  rows={noteRows(values[k])}
                  value={values[k]}
                  onChange={(e) => setValues({ ...values, [k]: e.target.value })}
                />
              ) : (
                <input className={`${inputClass} mt-0.5`} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
              )}
            </label>
          ))}
        </div>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
          {replacing && person?.notes_md && (
            <>
              <dt className="text-muted">Notes now</dt>
              <dd className="whitespace-pre-line text-muted line-through">{person.notes_md}</dd>
            </>
          )}
          {shown.map(([k, l]) => (
            <Fragment key={k}>
              <dt className="text-muted">{label(k, l)}</dt>
              <dd className={k === "notes" ? "whitespace-pre-line" : ""}>{values[k]}</dd>
            </Fragment>
          ))}
          {replacing && !values.notes && (
            <>
              <dt className="text-muted">New notes</dt>
              <dd className="text-muted">(none: clears the notes)</dd>
            </>
          )}
        </dl>
      )}
      {s.reason && !editing && <p className="mt-1 text-xs text-muted">{s.reason}</p>}
      <SuggestionActions
        suggestion={s}
        resolve={resolve}
        dismiss={() => resolveAndTell({ id: s.id, status: "dismissed" })}
        editing={editing}
        onEdit={() => setEditing(true)}
        accept={accept}
        acceptLabel={editing ? "Save" : kind === "person" && !s.person_id ? "Add" : "Save"}
        acceptDisabled={resolve.isPending || (kind === "person" && !s.person_id && !values.name.trim())}
      />
    </Card>
  );
}

function TextSuggestion({ suggestion: s }: { suggestion: Suggestion }) {
  const resolve = useResolveSuggestion();
  const resolveAndTell = useResolveAndTell(resolve);
  const [editing, setEditing] = useState(false);
  const [about, setAbout] = useState(s.about_text);
  const [title, setTitle] = useState(s.title);
  const [body, setBody] = useState(s.body_md);
  const [when, setWhen] = useState(s.occurred_on ?? "");
  const [whenTime, setWhenTime] = useState(s.occurred_time ?? "");
  const [period, setPeriod] = useState(s.period_label);
  const where = s.kind === "about" ? "About me" : "your timeline";
  const change = s.timeline_event_id != null;
  const hidden = useHidden();
  if (hidden.has(`suggestion:${s.id}`)) return null;

  if (s.status !== "proposed") {
    return (
      <p className="text-xs text-muted">
        ✓ {s.status === "accepted" ? `${change ? "Updated in" : "Added to"} ${where}` : "Dismissed suggestion"}: {s.kind === "about" ? s.about_text : s.title}
      </p>
    );
  }

  const accept = () =>
    resolveAndTell(
      s.kind === "about"
        ? { id: s.id, status: "accepted", about_text: about }
        : {
            id: s.id,
            status: "accepted",
            title,
            body_md: body,
            occurred_on: when || null,
            occurred_time: (when && whenTime) || null,
            period_label: period,
          },
    );

  return (
    <Card waiting>
      <CardTitle>{change ? `Change in ${where}?` : `Add to ${where}?`}</CardTitle>
      {editing ? (
        s.kind === "about" ? (
          <DictatedTextarea aria-label="About" owner={`suggestion-about-${s.id}`} noDictation autoGrow rows={3} value={about} onValue={setAbout} />
        ) : (
          <div className="space-y-2">
            <input aria-label="Title" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
            <DateTimeInput day={when} time={whenTime} onDay={setWhen} onTime={setWhenTime} />
            <input
              aria-label="Period"
              className={inputClass}
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              placeholder="or a period, e.g. Summer 2014"
            />
            <DictatedTextarea
              aria-label="Details"
              owner={`suggestion-body-${s.id}`}
              noDictation
              autoGrow
              rows={2}
              value={body}
              onValue={setBody}
              placeholder="Details"
            />
          </div>
        )
      ) : s.kind === "about" ? (
        <p className="text-sm">{s.about_text}</p>
      ) : (
        <p className="text-sm">
          <span className="font-medium">{s.title}</span>
          <span className="text-muted"> · {s.occurred_on ? formatDayTime(s.occurred_on, s.occurred_time) : s.period_label || "undated"}</span>
          {s.body_md && <span className="block">{s.body_md}</span>}
        </p>
      )}
      {s.reason && !editing && <p className="mt-1 text-xs text-muted">{s.reason}</p>}
      <SuggestionActions
        suggestion={s}
        resolve={resolve}
        dismiss={() => resolveAndTell({ id: s.id, status: "dismissed" })}
        editing={editing}
        onEdit={() => setEditing(true)}
        accept={accept}
        acceptLabel={editing ? "Save and add" : "Add"}
        acceptDisabled={resolve.isPending}
      />
    </Card>
  );
}

/** Eddy's suggested close-out or edit of an open commitment. Nothing changes until it's accepted. */
function CommitmentChangeSuggestion({ suggestion: s }: { suggestion: Suggestion }) {
  const resolve = useResolveSuggestion();
  const resolveAndTell = useResolveAndTell(resolve);
  const commitments = useCommitments();
  const goals = useGoals();
  const skillTitle = useSkillTitle();
  const hidden = useHidden();
  const ch = s.fields as unknown as CommitmentChange;
  const [editing, setEditing] = useState(false);
  const [outcome, setOutcome] = useState(ch.outcome_md ?? "");
  const [rating, setRating] = useState<number | null>(ch.helpfulness);
  const [description, setDescription] = useState(ch.description ?? "");
  const [due, setDue] = useState(ch.due_on ?? "");
  const [dueTime, setDueTime] = useState(ch.due_time ?? "");
  if (hidden.has(`suggestion:${s.id}`)) return null;

  const current = commitments.data?.find((c) => c.id === s.commitment_id)?.description ?? "a commitment";
  const goal = ch.goal_id ? goals.data?.find((g) => g.id === ch.goal_id) : undefined;
  const onlyLink = (ch.goal_id !== null || ch.skill_slug) && ch.status === null && !ch.description && !ch.due_on;
  const verb = ch.status === "done" ? "Mark done" : ch.status === "dropped" ? "Drop" : onlyLink ? "Link" : "Update";
  const heading =
    ch.status === "done"
      ? "Mark this commitment done?"
      : ch.status === "dropped"
        ? "Drop this commitment?"
        : onlyLink
          ? ch.goal_id === null
            ? "Use a skill for this commitment?"
            : ch.skill_slug
              ? "Link this commitment?"
              : "Link this commitment to a goal?"
          : "Update this commitment?";
  if (s.status !== "proposed") {
    const done = ch.status === "done" ? "Marked done" : ch.status === "dropped" ? "Dropped" : onlyLink ? "Linked" : "Updated";
    return <p className="text-xs text-muted">✓ {s.status === "accepted" ? `${done}: ${current}` : "Dismissed suggestion"}</p>;
  }
  const accept = () => {
    const fields: CommitmentChange = {
      status: ch.status,
      outcome_md: outcome.trim() || null,
      helpfulness: rating,
      description: description.trim() || null,
      due_on: due || null,
      due_time: (due && dueTime) || null,
      goal_id: ch.goal_id,
      skill_slug: ch.skill_slug,
    };
    resolveAndTell({ id: s.id, status: "accepted", fields: fields as unknown as Record<string, unknown> });
  };
  const closing = ch.status !== null;
  return (
    <Card waiting>
      <CardTitle>{heading}</CardTitle>
      <p className="text-sm font-medium">{current}</p>
      {editing ? (
        <div className="mt-2 space-y-2">
          {closing && (
            <DictatedTextarea
              aria-label="How did it go?"
              owner={`change-${s.id}`}
              rows={3}
              autoGrow
              placeholder="How did it go?"
              value={outcome}
              onValue={setOutcome}
            />
          )}
          {closing && <RatingPicker value={rating} onChange={setRating} />}
          {!closing && (
            <input
              aria-label="New wording"
              className={inputClass}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="New wording (leave empty to keep it)"
            />
          )}
          {!closing && <DateTimeInput day={due} time={dueTime} onDay={setDue} onTime={setDueTime} dayLabel="Due" />}
        </div>
      ) : (
        <dl className="mt-1 text-sm">
          {ch.goal_id && (
            <>
              <dt className="mt-2 text-xs text-muted">Goal it serves</dt>
              <dd>{goal?.title ?? "A goal"}</dd>
            </>
          )}
          {ch.skill_slug && (
            <>
              <dt className="mt-2 text-xs text-muted">Skill it uses</dt>
              <dd>{skillTitle(ch.skill_slug)}</dd>
            </>
          )}
          {description && (
            <>
              <dt className="mt-2 text-xs text-muted">New wording</dt>
              <dd>{description}</dd>
            </>
          )}
          {due && (
            <>
              <dt className="mt-2 text-xs text-muted">Due</dt>
              <dd>{formatDayTime(due, dueTime)}</dd>
            </>
          )}
          {outcome && (
            <>
              <dt className="mt-2 text-xs text-muted">How it went</dt>
              <dd>{outcome}</dd>
            </>
          )}
          {rating && (
            <>
              <dt className="mt-2 text-xs text-muted">Helpfulness</dt>
              <dd>{rating}/5</dd>
            </>
          )}
        </dl>
      )}
      {s.reason && !editing && <p className="mt-1 text-xs text-muted">{s.reason}</p>}
      <SuggestionActions
        suggestion={s}
        resolve={resolve}
        dismiss={() => resolveAndTell({ id: s.id, status: "dismissed" })}
        editing={editing}
        onEdit={() => setEditing(true)}
        accept={accept}
        acceptLabel={editing ? "Save" : verb}
        acceptDisabled={resolve.isPending}
      />
    </Card>
  );
}

/** The row under a suggestion: accept (or save the edit), edit, dismiss with undo; then any error. */
function SuggestionActions({
  suggestion: s,
  resolve,
  dismiss,
  editing,
  onEdit,
  accept,
  acceptLabel,
  acceptDisabled,
}: {
  suggestion: Suggestion;
  resolve: ReturnType<typeof useResolveSuggestion>;
  dismiss: () => void;
  editing: boolean;
  onEdit: () => void;
  accept: () => void;
  acceptLabel: string;
  acceptDisabled: boolean;
}) {
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={acceptDisabled} onClick={accept}>
          {acceptLabel}
        </Button>
        {!editing && <IconAction icon="pencil" boxed label="Edit" onClick={onEdit} />}
        <IconAction
          icon="close"
          boxed
          label="Dismiss suggestion"
          disabled={resolve.isPending}
          onClick={() => deferDelete("Dismissed suggestion", [`suggestion:${s.id}`], dismiss)}
        />
      </div>
      <Status error={resolve.error} />
    </>
  );
}

/** Accepting or dismissing a suggestion tells an open session, so Eddy replies to it. */
function useResolveAndTell(resolve: ReturnType<typeof useResolveSuggestion>) {
  const tell = useTell();
  return (p: Parameters<typeof resolve.mutate>[0]) => tell(resolve.mutateAsync(p), { kind: "suggestion", id: p.id });
}
