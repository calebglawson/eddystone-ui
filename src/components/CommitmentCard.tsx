import { useSettings } from "../lib/settings";
import { DictatedTextarea } from "./Dictation";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAddRep, useDeleteRep, useGoals, usePatchCommitment, useReps, useSetTargetReps, useSkillTitle } from "../api/queries";
import type { Commitment } from "../api/types";
import { Button, Card, IconAction, ShowMore, Status } from "./ui";
import { ApiError } from "../api/client";
import { daysFromNow, formatDay, inputClass, isoDay, overdueEdge, linkClass } from "../format";
import { DueBadge } from "./Due";
import { DateTimeInput } from "./DateTimeInput";

import { deferDelete, notice, offerUndo, useHidden } from "../lib/undo";
import { useTell } from "../lib/cardActions";
import { useCardForm } from "../lib/openForm";

/** The forms a commitment card can open; only one is open at a time, app-wide. */
type Form = "edit" | "followup" | "rep" | "target" | "more";

export function CommitmentCard({ commitment: c }: { commitment: Commitment }) {
  const patch = usePatchCommitment();
  const skillTitle = useSkillTitle();
  const goals = useGoals();
  const goal = goals.data?.find((g) => g.id === c.goal_id);
  const [goalId, setGoalId] = useState(c.goal_id ?? 0);
  const [form, setForm] = useCardForm<Form>(`commitment-${c.id}`);
  const editing = form === "edit";
  const setEditing = (on: boolean) => setForm(on ? "edit" : null);
  const [description, setDescription] = useState(c.description);
  const [due, setDue] = useState(c.due_on ?? "");
  const [dueTime, setDueTime] = useState(c.due_time ?? "");
  const [outcome, setOutcome] = useState(c.outcome_md ?? "");
  const [rating, setRating] = useState<number | null>(c.helpfulness);

  // Accepting or reviving past the cap on active commitments parks it in Someday; say so, since it lands elsewhere.
  const cap = useSettings().data?.max_active_commitments;
  const parked = (r: Commitment) =>
    r.status === "someday" && c.status !== "someday" && notice(`You already have ${cap ?? "the most"} active, so it's in Someday`);
  const save = (extra: Parameters<typeof patch.mutate>[0]) =>
    patch.mutate(extra, {
      onSuccess: (r) => {
        setEditing(false);
        parked(r);
      },
    });
  const tell = useTell();
  // Deciding actions (not edits or undo) tell an open session, so Eddy replies to them.
  const decide = (extra: Parameters<typeof patch.mutate>[0]) =>
    tell(
      patch.mutateAsync(extra).then((r) => {
        setEditing(false);
        parked(r);
      }),
      { kind: "commitment", id: c.id },
    );
  const hidden = useHidden();
  // Dropping applies at once and Undo reactivates; a dismissed suggestion is hidden until the Undo window closes.
  const drop = (label: string, outcome_md?: string | null) =>
    c.status === "proposed"
      ? deferDelete(label, [`commitment:${c.id}`], () => decide({ id: c.id, status: "dropped" }))
      : tell(
          patch
            .mutateAsync({ id: c.id, status: "dropped", ...(outcome_md !== undefined && { outcome_md }) })
            .then(() => offerUndo(label, () => patch.mutate({ id: c.id, status: c.status }))),
          { kind: "commitment", id: c.id },
        );

  // The API refuses one more due this week past its limit; offer the ways round it.
  const weekFull = patch.error instanceof ApiError && (patch.error.body as { code?: string } | undefined)?.code === "week_full";

  if (hidden.has(`commitment:${c.id}`)) return null;
  return (
    <Card id={`c-${c.id}`} waiting={c.status === "proposed"} className={c.status === "proposed" ? "" : overdueEdge(c)}>
      {/* Fixed lines, so every card reads the same way: status and due, then the skill, then the goal. */}
      <div className="mb-1 space-y-0.5 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="whitespace-nowrap">{c.status === "proposed" ? "Suggested commitment" : c.status[0].toUpperCase() + c.status.slice(1)}</span>
          <DueBadge c={c} />
        </div>
        {c.skill_slug && (
          <Link to={`/library/${c.skill_slug}`} className={linkClass}>
            {skillTitle(c.skill_slug)}
          </Link>
        )}
        {goal && (
          <Link to="/trying" className={linkClass}>
            goal: {goal.title}
          </Link>
        )}
      </div>

      {editing ? (
        <div className="space-y-2">
          <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <DateTimeInput day={due} time={dueTime} onDay={setDue} onTime={setDueTime} dayLabel="Due" />
          <select className={inputClass} value={goalId} onChange={(e) => setGoalId(Number(e.target.value))}>
            <option value={0}>No goal</option>
            {goals.data
              ?.filter((g) => g.status === "active" || g.id === c.goal_id)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
          </select>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                save({
                  id: c.id,
                  description,
                  due_on: due || null,
                  due_time: (due && dueTime) || null,
                  goal_id: goalId || null,
                  status: c.status === "proposed" ? "active" : c.status,
                })
              }
            >
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm">{c.description}</p>
      )}

      {c.status === "proposed" && !editing && (
        <div className="mt-3 flex gap-2">
          <Button onClick={() => decide({ id: c.id, status: "active" })}>Accept</Button>
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <IconAction icon="close" boxed label="Dismiss suggestion" onClick={() => drop("Dismissed suggestion")} />
        </div>
      )}

      {c.status !== "proposed" && <Practice commitment={c} form={form} setForm={setForm} />}

      {c.status === "active" && form === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => setForm("followup")}>Record how it went</Button>
          <Button variant="ghost" onClick={() => setForm("rep")}>
            Log a rep
          </Button>
          <IconAction icon="more" boxed label="More: edit, later, drop" onClick={() => setForm("more")} />
        </div>
      )}

      {/* The less frequent actions, kept off the main row so it fits on one line on a phone. */}
      {c.status === "active" && form === "more" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <Button variant="ghost" title="Park it in Someday, freeing a slot" onClick={() => decide({ id: c.id, status: "someday" })}>
            Later
          </Button>
          <Button variant="ghost" onClick={() => drop("Dropped")}>
            Drop
          </Button>
          <IconAction icon="close" boxed label="Close" onClick={() => setForm(null)} />
        </div>
      )}

      {c.status === "someday" && <LookAgain commitment={c} save={(on) => patch.mutate({ id: c.id, someday_review_on: on })} />}
      {c.status === "someday" && form === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => decide({ id: c.id, status: "active" })}>Start now</Button>
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <Button variant="ghost" onClick={() => drop("Dropped")}>
            Drop
          </Button>
        </div>
      )}

      {c.status === "active" && form === "followup" && (
        <div className="mt-3 space-y-2">
          <DictatedTextarea
            aria-label="What happened when you tried it?"
            owner={`outcome-${c.id}`}
            rows={3}
            placeholder="What happened when you tried it?"
            value={outcome}
            onValue={setOutcome}
          />
          <RatingPicker value={rating} onChange={setRating} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={!outcome.trim()} onClick={() => decide({ id: c.id, status: "done", outcome_md: outcome, helpfulness: rating })}>
              Mark done
            </Button>
            <Button variant="ghost" onClick={() => drop("Dropped", outcome || null)}>
              Drop it
            </Button>
            <Button variant="ghost" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {(c.status === "done" || c.status === "dropped") && c.outcome_md && (
        <p className="mt-2 text-sm text-muted">
          {c.outcome_md}
          {c.helpfulness && <span className="ml-2">(helpfulness {c.helpfulness}/5)</span>}
        </p>
      )}
      {c.status === "dropped" && (
        <Button variant="ghost" className="mt-2" onClick={() => save({ id: c.id, status: "active" })}>
          Reactivate
        </Button>
      )}
      {weekFull ? (
        <div className="mt-2 space-y-2">
          <p className="text-sm text-warn">This week is full. Give it a date next week, or park it in Someday.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => decide({ id: c.id, status: "active", due_on: daysFromNow(7), due_time: null })}>Next week</Button>
            <Button variant="ghost" onClick={() => decide({ id: c.id, status: "someday" })}>
              Someday
            </Button>
          </div>
        </div>
      ) : (
        <Status error={patch.error} />
      )}
    </Card>
  );
}

/** When to look at a Someday commitment again; the morning notification names it on that day. */
function LookAgain({ commitment: c, save }: { commitment: Commitment; save: (on: string | null) => void }) {
  const due = c.someday_review_on !== null && c.someday_review_on <= isoDay(new Date());
  return (
    <label className={`mt-2 flex flex-wrap items-center gap-2 text-sm ${due ? "text-warn" : "text-muted"}`}>
      {due ? "Time to look at this again" : "Look at it again on"}
      <input
        type="date"
        className={`${inputClass} !w-40`}
        min={daysFromNow(1)}
        value={c.someday_review_on ?? ""}
        onChange={(e) => save(e.target.value || null)}
      />
    </label>
  );
}

/**
 * Practice reps on a commitment: how many so far (of the target, if it has one), each with what
 * happened. Eddy logs them in sessions; you can log one here, set the target, or delete one.
 */
function Practice({ commitment: c, form, setForm }: { commitment: Commitment; form: Form | null; setForm: (f: Form | null) => void }) {
  const reps = useReps();
  const add = useAddRep();
  const del = useDeleteRep();
  const setTarget = useSetTargetReps();
  const hidden = useHidden();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [target, setTargetDraft] = useState("");
  const mine = (reps.data ?? []).filter((r) => r.commitment_id === c.id && !hidden.has(`rep:${r.id}`));
  const active = c.status === "active";
  // Not every commitment is practiced: the section shows once there's a rep or a target, or while logging the first.
  if (mine.length === 0 && !c.target_reps && form !== "rep") return null;
  const count = c.target_reps ? `${mine.length} of ${c.target_reps}` : `${mine.length}`;
  const openTarget = () => {
    setTargetDraft(c.target_reps ? String(c.target_reps) : "");
    setForm("target");
  };
  const closeRep = () => {
    setNote("");
    setForm(null);
  };
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-water-soft/50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={c.target_reps && mine.length >= c.target_reps ? "font-medium text-water" : ""}>
          Practice: {count} {c.target_reps ? "" : mine.length === 1 ? "rep" : "reps"}
        </span>
        {mine.length > 0 && (
          <ShowMore open={open} onToggle={() => setOpen(!open)}>
            {open ? "Hide" : "Show"}
          </ShowMore>
        )}
        {active && form === null && (mine.length > 0 || c.target_reps) && (
          <button type="button" className="min-h-11 text-sm text-muted underline" onClick={openTarget}>
            {c.target_reps ? "Change target" : "Set a target"}
          </button>
        )}
      </div>
      {form === "target" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            Reps to aim for
            <input
              type="number"
              min={1}
              max={100}
              inputMode="numeric"
              className={`${inputClass} w-20`}
              value={target}
              onChange={(e) => setTargetDraft(e.target.value)}
            />
          </label>
          <Button
            onClick={() => {
              const n = Number(target);
              setTarget.mutate(
                { commitmentId: c.id, target_reps: target.trim() && n >= 1 ? Math.min(100, Math.round(n)) : null },
                { onSuccess: () => setForm(null) },
              );
            }}
          >
            Save
          </Button>
          <Button variant="ghost" onClick={() => setForm(null)}>
            Cancel
          </Button>
        </div>
      )}
      {form === "rep" && (
        <div className="space-y-2">
          <DictatedTextarea aria-label="What happened?" owner={`rep-${c.id}`} rows={2} placeholder="What happened? (optional)" value={note} onValue={setNote} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={add.isPending} onClick={() => add.mutate({ commitmentId: c.id, note_md: note }, { onSuccess: closeRep })}>
              Log it
            </Button>
            <Button variant="ghost" onClick={closeRep}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {open && (
        <ul className="space-y-1">
          {mine.map((r) => (
            <li key={r.id} className="flex items-baseline gap-2">
              <span className="shrink-0 text-xs text-muted">{formatDay(r.done_on)}</span>
              <span className="min-w-0 flex-1">{r.note_md || <span className="text-muted">No note</span>}</span>
              <IconAction icon="trash" label="Delete rep" onClick={() => deferDelete("Deleted rep", [`rep:${r.id}`], () => del.mutate(r.id))} />
            </li>
          ))}
        </ul>
      )}
      <Status error={add.error ?? del.error ?? setTarget.error} />
    </div>
  );
}

/** The user's 1-5 rating of how helpful a commitment was. */
export function RatingPicker({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-sm">
      <span className="mr-2 text-muted">How helpful (your rating)?</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={`${n} of 5`}
          onClick={() => onChange(n)}
          className={`h-11 w-11 rounded-full border ${value === n ? "border-water bg-water text-on-water" : "border-line"}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
