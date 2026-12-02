import { DictatedTextarea } from "./Dictation";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useGoals, usePatchCommitment, useSkillTitle } from "../api/queries";
import type { Commitment } from "../api/types";
import { Button, Card } from "./ui";
import { formatDayTime, inputClass, isOverdue } from "../format";
import { DateTimeInput } from "./DateTimeInput";

import { deferDelete, offerUndo, useHidden } from "../lib/undo";

export function CommitmentCard({ commitment: c }: { commitment: Commitment }) {
  const patch = usePatchCommitment();
  const skillTitle = useSkillTitle();
  const goals = useGoals();
  const goal = goals.data?.find((g) => g.id === c.goal_id);
  const [goalId, setGoalId] = useState(c.goal_id ?? 0);
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState(c.description);
  const [due, setDue] = useState(c.due_on ?? "");
  const [dueTime, setDueTime] = useState(c.due_time ?? "");
  const [followUp, setFollowUp] = useState(false);
  const [outcome, setOutcome] = useState(c.outcome_md ?? "");
  const [rating, setRating] = useState<number | null>(c.helpfulness);

  const save = (extra: Parameters<typeof patch.mutate>[0]) => patch.mutate(extra, { onSuccess: () => setEditing(false) });
  const hidden = useHidden();
  // Dropping applies at once and Undo reactivates; a dismissed suggestion is hidden until the Undo window closes.
  const drop = (label: string, outcome_md?: string | null) =>
    c.status === "proposed"
      ? deferDelete(label, [`commitment:${c.id}`], () => patch.mutate({ id: c.id, status: "dropped" }))
      : patch.mutate(
      { id: c.id, status: "dropped", ...(outcome_md !== undefined && { outcome_md }) },
      { onSuccess: () => offerUndo(label, () => patch.mutate({ id: c.id, status: c.status })) },
    );

  if (hidden.has(`commitment:${c.id}`)) return null;
  return (
    <Card id={`c-${c.id}`} className={c.status === "proposed" ? "border-water bg-water-soft/40" : ""}>
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs uppercase tracking-wide text-muted">
        <span className="whitespace-nowrap">{c.status === "proposed" ? "Suggested commitment" : c.status}</span>
        {c.skill_slug && (
          <Link to={`/library/${c.skill_slug}`} className="text-water normal-case underline">
            {skillTitle(c.skill_slug)}
          </Link>
        )}
        {c.due_on && (
          <span className={`whitespace-nowrap normal-case ${isOverdue(c) ? "font-medium text-danger" : ""}`}>
            {isOverdue(c) ? "overdue · " : ""}due {formatDayTime(c.due_on, c.due_time)}
          </span>
        )}
        {goal && (
          <Link to="/trying" className="normal-case underline">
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
          <div className="flex gap-2">
            <Button onClick={() => save({ id: c.id, description, due_on: due || null, due_time: (due && dueTime) || null, goal_id: goalId || null, status: c.status === "proposed" ? "active" : c.status })}>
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
          <Button onClick={() => save({ id: c.id, status: "active" })}>Accept</Button>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="ghost" onClick={() => drop("Dismissed suggestion")}>
            Dismiss
          </Button>
        </div>
      )}

      {c.status === "active" && !editing && !followUp && (
        <div className="mt-3 flex gap-2">
          <Button onClick={() => setFollowUp(true)}>Record how it went</Button>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="ghost" onClick={() => drop("Dropped")}>
            Drop
          </Button>
        </div>
      )}

      {c.status === "active" && followUp && (
        <div className="mt-3 space-y-2">
          <DictatedTextarea owner={`outcome-${c.id}`} rows={3} placeholder="What happened when you tried it?" value={outcome} onValue={setOutcome} />
          <RatingPicker value={rating} onChange={setRating} />
          <div className="flex gap-2">
            <Button disabled={!outcome.trim()} onClick={() => save({ id: c.id, status: "done", outcome_md: outcome, helpfulness: rating })}>
              Mark done
            </Button>
            <Button variant="ghost" onClick={() => drop("Dropped", outcome || null)}>
              Drop it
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
      {patch.error && <p className="mt-2 text-sm text-danger">{patch.error.message}</p>}
    </Card>
  );
}

/** The user's 1-5 rating of how helpful a commitment was. */
export function RatingPicker({ value, onChange }: { value: number | null; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="mr-2 text-muted">How helpful (your rating)?</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          aria-label={`${n} of 5`}
          onClick={() => onChange(n)}
          className={`h-10 w-10 rounded-full border ${value === n ? "border-water bg-water text-on-water" : "border-line"}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
