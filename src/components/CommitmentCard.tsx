import { useSettings } from "../lib/settings";
import { DictatedTextarea } from "./Dictation";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAddPractice, useDeletePractice, useGoals, usePatchCommitment, usePractices, useSetTargetTimes, useSkillTitle } from "../api/queries";
import type { Commitment, CommitmentPatch, Goal } from "../api/types";
import { Button, Card, IconAction, ShowMore, Status } from "./ui";
import { ApiError } from "../api/client";
import { daysFromNow, formatDay, inputClass, isoDay, overdueEdge, textLinkClass } from "../format";
import { DueBadge } from "./Due";
import { SkillSelect } from "./SkillSelect";
import { DateTimeInput } from "./DateTimeInput";

import { deferDelete, notice, offerUndo, useHidden } from "../lib/undo";
import { useTell } from "../lib/cardActions";
import { useCardForm } from "../lib/openForm";

/** The forms a commitment card can open; only one is open at a time, app-wide. */
type Form = "edit" | "followup" | "practice" | "target" | "more";

// A shorter tap row than linkClass's, so the two lines sit together.
const cardLinkClass = `flex min-h-9 w-fit items-center ${textLinkClass}`;

export function CommitmentCard({ commitment: c }: { commitment: Commitment }) {
  const patch = usePatchCommitment();
  const skillTitle = useSkillTitle();
  const goals = useGoals();
  const goal = goals.data?.find((g) => g.id === c.goal_id);
  const [form, setForm] = useCardForm<Form>(`commitment-${c.id}`);
  const editing = form === "edit";
  const setEditing = (on: boolean) => setForm(on ? "edit" : null);
  const [outcome, setOutcome] = useState(c.outcome_md ?? "");
  const [rating, setRating] = useState<number | null>(c.helpfulness);

  // Accepting or reviving past the cap on active commitments parks it in Later; say so, since it lands elsewhere.
  const cap = useSettings().data?.max_active_commitments;
  const parked = (r: Commitment) => r.status === "later" && c.status !== "later" && notice(`You already have ${cap ?? "the most"} active, so it's in Later`);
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
    <Card id={`c-${c.id}`} waiting={c.status === "proposed"} className={c.status === "proposed" || c.status === "later" ? "" : overdueEdge(c)}>
      {/* Fixed lines, so every card reads the same way: status and due, then the skill and the goal. */}
      <div className="mb-1 space-y-0.5 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="whitespace-nowrap">{c.status === "proposed" ? "Suggested commitment" : c.status[0].toUpperCase() + c.status.slice(1)}</span>
          {/* A Later one isn't on the schedule; its date is the look-again one below. */}
          {c.status !== "later" && <DueBadge c={c} />}
        </div>
        {/* Each on its own line, so the skill and the goal don't run together. */}
        {c.skill_slug && (
          <Link to={`/library/${c.skill_slug}`} className={cardLinkClass}>
            {skillTitle(c.skill_slug)}
          </Link>
        )}
        {goal && (
          <Link to="/trying" className={cardLinkClass}>
            goal: {goal.title}
          </Link>
        )}
      </div>

      {editing ? (
        <EditForm commitment={c} goals={goals.data ?? []} save={save} onCancel={() => setEditing(false)} />
      ) : (
        <p className="text-sm">{c.description}</p>
      )}

      {c.status === "proposed" && !editing && (
        <div className="mt-3 flex gap-2">
          <Button disabled={patch.isPending} onClick={() => decide({ id: c.id, status: "active" })}>
            Accept
          </Button>
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <IconAction icon="close" boxed label="Dismiss suggestion" onClick={() => drop("Dismissed suggestion")} />
        </div>
      )}

      {c.status !== "proposed" && <Practice commitment={c} form={form} setForm={setForm} />}

      {c.status === "active" && form === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button aria-label="Record how it went" onClick={() => setForm("followup")}>
            How it went
          </Button>
          <Button variant="ghost" aria-label="Log a time practiced" onClick={() => setForm("practice")}>
            Practiced it
          </Button>
          <IconAction icon="more" boxed label="More: edit, later, drop" onClick={() => setForm("more")} />
        </div>
      )}

      {/* The less frequent actions, kept off the main row so it fits on one line on a phone. */}
      {c.status === "active" && form === "more" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <Button variant="ghost" title="Move it to Later, freeing a slot" onClick={() => decide({ id: c.id, status: "later" })}>
            Later
          </Button>
          <Button variant="ghost" onClick={() => drop("Dropped")}>
            Drop
          </Button>
          <IconAction icon="close" boxed label="Close" onClick={() => setForm(null)} />
        </div>
      )}

      {c.status === "later" && <LookAgain commitment={c} save={(on) => patch.mutate({ id: c.id, later_review_on: on })} />}
      {c.status === "later" && form === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => decide({ id: c.id, status: "active" })}>Start now</Button>
          <Button variant="ghost" onClick={() => setForm("followup")}>
            Mark done
          </Button>
          <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
          <Button variant="ghost" onClick={() => drop("Dropped")}>
            Drop
          </Button>
        </div>
      )}

      {(c.status === "active" || c.status === "later") && form === "followup" && (
        <div className="mt-3 space-y-2">
          <DictatedTextarea
            aria-label="What happened when you tried it?"
            owner={`outcome-${c.id}`}
            rows={3}
            autoGrow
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
          <p className="text-sm text-warn">Your week ahead is full. Give it a later date, or move it to Later.</p>
          <div className="flex flex-wrap gap-2">
            {/* The refused change goes along, so wording edited with it isn't lost. */}
            <Button onClick={() => decide({ ...patch.variables, id: c.id, status: "active", due_on: daysFromNow(7), due_time: null })}>In a week</Button>
            <Button variant="ghost" onClick={() => decide({ ...patch.variables, id: c.id, status: "later" })}>
              Later
            </Button>
          </div>
        </div>
      ) : (
        <Status error={patch.error} />
      )}
    </Card>
  );
}

/** Mounted when Edit is pressed, so it starts from the commitment as it is now, not as it was when the card appeared. */
function EditForm({
  commitment: c,
  goals,
  save,
  onCancel,
}: {
  commitment: Commitment;
  goals: Goal[];
  save: (p: CommitmentPatch & { id: number }) => void;
  onCancel: () => void;
}) {
  const [description, setDescription] = useState(c.description);
  const [due, setDue] = useState(c.due_on ?? "");
  const [dueTime, setDueTime] = useState(c.due_time ?? "");
  const [goalId, setGoalId] = useState(c.goal_id ?? 0);
  const [skill, setSkill] = useState(c.skill_slug ?? "");
  return (
    <div className="space-y-2">
      <DictatedTextarea aria-label="Commitment" owner={`commitment-edit-${c.id}`} noDictation autoGrow rows={2} value={description} onValue={setDescription} />
      <DateTimeInput day={due} time={dueTime} onDay={setDue} onTime={setDueTime} dayLabel="Due" />
      <select className={inputClass} value={goalId} onChange={(e) => setGoalId(Number(e.target.value))}>
        <option value={0}>No goal</option>
        {goals
          .filter((g) => g.status === "active" || g.id === c.goal_id)
          .map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
      </select>
      <SkillSelect value={skill} onChange={setSkill} />
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() =>
            save({
              id: c.id,
              description,
              due_on: due || null,
              due_time: (due && dueTime) || null,
              goal_id: goalId || null,
              // Sent only when changed, so a skill since removed from the library isn't unlinked by saving.
              ...(skill !== (c.skill_slug ?? "") && { skill_slug: skill || null }),
              status: c.status === "proposed" ? "active" : c.status,
            })
          }
        >
          Save
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** When to look at a Later commitment again; the morning notification names it on that day. */
function LookAgain({ commitment: c, save }: { commitment: Commitment; save: (on: string | null) => void }) {
  const due = c.later_review_on !== null && c.later_review_on <= isoDay(new Date());
  return (
    <label className={`mt-2 flex flex-wrap items-center gap-2 text-sm ${due ? "text-warn" : "text-muted"}`}>
      {due ? "Time to look at this again" : "Look at it again on"}
      <input
        type="date"
        className={`${inputClass} !w-40`}
        min={daysFromNow(1)}
        value={c.later_review_on ?? ""}
        onChange={(e) => save(e.target.value || null)}
      />
    </label>
  );
}

/**
 * Times practiced on a commitment: how many so far (of the target, if it has one), each with what
 * happened. Eddy logs them in sessions; you can log one here, set the target, or delete one.
 */
function Practice({ commitment: c, form, setForm }: { commitment: Commitment; form: Form | null; setForm: (f: Form | null) => void }) {
  const practices = usePractices();
  const add = useAddPractice();
  const del = useDeletePractice();
  const setTarget = useSetTargetTimes();
  const hidden = useHidden();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [target, setTargetDraft] = useState("");
  const mine = (practices.data ?? []).filter((r) => r.commitment_id === c.id && !hidden.has(`practice:${r.id}`));
  const active = c.status === "active";
  // Not every commitment is practiced: the section shows once there's a time practiced or a target, or while logging the first.
  if (mine.length === 0 && !c.target_times && form !== "practice") return null;
  const count = c.target_times ? `${mine.length} of ${c.target_times}` : `${mine.length}`;
  const openTarget = () => {
    setTargetDraft(c.target_times ? String(c.target_times) : "");
    setForm("target");
  };
  const closePractice = () => {
    setNote("");
    setForm(null);
  };
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-water-soft/50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={c.target_times && mine.length >= c.target_times ? "font-medium text-water" : ""}>Times practiced: {count}</span>
        {mine.length > 0 && (
          <ShowMore open={open} onToggle={() => setOpen(!open)}>
            {open ? "Hide" : "Show"}
          </ShowMore>
        )}
        {active && form === null && (mine.length > 0 || c.target_times) && (
          <button type="button" className={`min-h-11 text-sm ${textLinkClass}`} onClick={openTarget}>
            {c.target_times ? "Change target" : "Set a target"}
          </button>
        )}
      </div>
      {form === "target" && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">
            Times to aim for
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
                { commitmentId: c.id, target_times: target.trim() && n >= 1 ? Math.min(100, Math.round(n)) : null },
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
      {form === "practice" && (
        <div className="space-y-2">
          <DictatedTextarea
            aria-label="What happened?"
            owner={`practice-${c.id}`}
            rows={2}
            autoGrow
            placeholder="What happened? (optional)"
            value={note}
            onValue={setNote}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={add.isPending} onClick={() => add.mutate({ commitmentId: c.id, note_md: note }, { onSuccess: closePractice })}>
              Log it
            </Button>
            <Button variant="ghost" onClick={closePractice}>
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
              <IconAction
                icon="trash"
                label="Delete time practiced"
                onClick={() => deferDelete("Deleted time practiced", [`practice:${r.id}`], () => del.mutate(r.id))}
              />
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
