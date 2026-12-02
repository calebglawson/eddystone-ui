import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useCommitments, useCreateCommitment, useGoals, useLibrary, useSaveGoal } from "../api/queries";
import type { Commitment, Goal } from "../api/types";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { Button, Card, PageTitle, Status } from "../components/ui";
import { byDue, inputClass } from "../format";
import { DateTimeInput } from "../components/DateTimeInput";
import { useNarrow } from "../lib/useMedia";

/**
 * Goals and the commitments that serve them, in one place: suggestions waiting for a decision,
 * then each active goal with its active commitments, then commitments tied to no active goal.
 * Finished and dropped items are collapsed so the page stays about what's current.
 */
export default function TryingPage() {
  const goals = useGoals();
  const commitments = useCommitments();
  const [showClosed, setShowClosed] = useState(false);
  const gs = goals.data ?? [];
  const cs = commitments.data ?? [];

  const proposedGoals = gs.filter((g) => g.status === "proposed");
  const proposedCommitments = cs.filter((c) => c.status === "proposed");
  const activeGoals = gs.filter((g) => g.status === "active");
  const active = cs.filter((c) => c.status === "active").sort(byDue);
  const activeGoalIds = new Set(activeGoals.map((g) => g.id));
  const unlinked = active.filter((c) => !c.goal_id || !activeGoalIds.has(c.goal_id));
  const closedGoals = gs.filter((g) => g.status === "achieved" || g.status === "dropped");
  const closedCommitments = cs.filter((c) => c.status === "done" || c.status === "dropped");
  const closedCount = closedGoals.length + closedCommitments.length;
  const nothing = gs.length === 0 && cs.length === 0;

  // A link to one commitment (#c-12, from Home) opens its goal, scrolls to it and highlights it briefly.
  const hash = useLocation().hash;
  const focused = /^#c-\d+$/.test(hash) ? Number(hash.slice(3)) : null;
  const loaded = Boolean(goals.data && commitments.data);
  useEffect(() => {
    if (!loaded || focused === null) return;
    const el = document.getElementById(`c-${focused}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-water");
    const t = setTimeout(() => el.classList.remove("ring-2", "ring-water"), 2500);
    return () => clearTimeout(t);
  }, [loaded, focused]);

  return (
    <div className="space-y-8">
      <PageTitle subtitle="Your goals and the things you're trying toward them. Eddy sees your active goals.">Trying</PageTitle>
      <Status loading={goals.isLoading || commitments.isLoading} error={goals.error ?? commitments.error} />
      {nothing && goals.data && <p className="text-muted">Goals and commitments suggested in sessions show up here.</p>}

      {(proposedGoals.length > 0 || proposedCommitments.length > 0) && (
        <section className="space-y-3">
          <h2 className="font-semibold">Waiting for you</h2>
          {proposedGoals.map((g) => (
            <GoalCard key={g.id} goal={g} />
          ))}
          {proposedCommitments.map((c) => (
            <CommitmentCard key={c.id} commitment={c} />
          ))}
        </section>
      )}

      <AddBar />

      {activeGoals.map((g) => (
        <GoalSection key={g.id} goal={g} focused={focused} active={active.filter((c) => c.goal_id === g.id)} closed={closedCommitments.filter((c) => c.goal_id === g.id)} />
      ))}

      {unlinked.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">{activeGoals.length > 0 ? "Not tied to a goal" : "Trying now"}</h2>
          {unlinked.map((c) => (
            <CommitmentCard key={c.id} commitment={c} />
          ))}
        </section>
      )}

      {closedCount > 0 && (
        <section className="space-y-3">
          <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={showClosed} onClick={() => setShowClosed(!showClosed)}>
            {showClosed ? "Hide" : "Show"} {closedCount} finished or dropped
          </button>
          {showClosed && (
            <>
              {closedGoals.map((g) => (
                <GoalCard key={g.id} goal={g} />
              ))}
              {[...closedCommitments].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((c) => (
                <CommitmentCard key={c.id} commitment={c} />
              ))}
            </>
          )}
        </section>
      )}
    </div>
  );
}

/** A goal and what's being tried toward it; on a phone it starts as a one-line header so the page stays scannable. */
function GoalSection({ goal, active, closed, focused }: { goal: Goal; active: Commitment[]; closed: Commitment[]; focused: number | null }) {
  const narrow = useNarrow();
  const [open, setOpen] = useState<boolean | null>(null);
  if (!(open ?? (!narrow || active.some((c) => c.id === focused))))
    return (
      <button type="button" aria-expanded={false} onClick={() => setOpen(true)} className="block w-full text-left">
        <Card className="flex items-center justify-between gap-3 hover:border-water">
          <span className="min-w-0">
            <span className="block text-xs uppercase tracking-wide text-muted">Goal</span>
            <span className="block truncate font-medium">{goal.title}</span>
          </span>
          <span className="shrink-0 text-xs text-muted">
            {active.length} active <span aria-hidden>›</span>
          </span>
        </Card>
      </button>
    );
  return (
    <section className="space-y-3">
      {narrow && (
        <button type="button" aria-expanded className="min-h-10 text-sm text-muted hover:underline" onClick={() => setOpen(false)}>
          ‹ Collapse
        </button>
      )}
      <GoalCard goal={goal}>
        {closed.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {closed.filter((c) => c.status === "done").length} done, {closed.filter((c) => c.status === "dropped").length} dropped toward this goal
          </p>
        )}
      </GoalCard>
      {active.length > 0 ? (
        <div className="space-y-3 border-l-2 border-water-soft pl-3 sm:pl-5">
          {active.map((c) => (
            <CommitmentCard key={c.id} commitment={c} />
          ))}
        </div>
      ) : null}
      <div className="pl-3 sm:pl-5">
        <AddCommitment goalId={goal.id} label={active.length ? "Add a step" : "Nothing active toward this goal yet. Add a step"} />
      </div>
    </section>
  );
}

/** The two ways to add something yourself; one form open at a time. */
function AddBar() {
  const [open, setOpen] = useState<"goal" | "commitment" | null>(null);
  if (open === "goal") return <AddGoal onClose={() => setOpen(null)} />;
  if (open === "commitment") return <CommitmentForm onClose={() => setOpen(null)} />;
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="ghost" className="min-h-10" onClick={() => setOpen("commitment")}>
        Add something to try
      </Button>
      <Button variant="ghost" className="min-h-10" onClick={() => setOpen("goal")}>
        Add a goal
      </Button>
    </div>
  );
}

/** A collapsed "add a step" link under a goal that opens the form with the goal filled in. */
function AddCommitment({ goalId, label }: { goalId: number; label: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <CommitmentForm goalId={goalId} onClose={() => setOpen(false)} />;
  return (
    <button type="button" className="min-h-10 text-left text-sm text-water hover:underline" onClick={() => setOpen(true)}>
      + {label}
    </button>
  );
}

function CommitmentForm({ goalId, onClose }: { goalId?: number; onClose: () => void }) {
  const create = useCreateCommitment();
  const goals = useGoals();
  const lib = useLibrary();
  const [description, setDescription] = useState("");
  const [goal, setGoal] = useState(goalId ?? 0);
  const [due, setDue] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [skill, setSkill] = useState("");
  return (
    <Card className="space-y-2">
      <textarea className={inputClass} autoFocus rows={2} placeholder="Something to try, in your words" value={description} onChange={(e) => setDescription(e.target.value)} />
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="text-xs text-muted">
          Due
          <DateTimeInput className="mt-1" day={due} time={dueTime} onDay={setDue} onTime={setDueTime} dayLabel="Due" />
        </div>
        {goalId === undefined && (
          <label className="text-xs text-muted">
            Toward
            <select className={`${inputClass} mt-1`} value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
              <option value={0}>No goal</option>
              {goals.data
                ?.filter((g) => g.status === "active")
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
            </select>
          </label>
        )}
        <label className="text-xs text-muted">
          Using a skill
          <select className={`${inputClass} mt-1`} value={skill} onChange={(e) => setSkill(e.target.value)}>
            <option value="">None</option>
            {lib.data?.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex gap-2">
        <Button
          disabled={!description.trim() || create.isPending}
          onClick={() => create.mutate({ description, goal_id: goal || null, due_on: due || null, due_time: (due && dueTime) || null, skill_slug: skill || null }, { onSuccess: onClose })}
        >
          Add
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <Status error={create.error} />
    </Card>
  );
}

function AddGoal({ onClose }: { onClose: () => void }) {
  const save = useSaveGoal();
  const [title, setTitle] = useState("");
  const [why, setWhy] = useState("");
  return (
    <Card className="space-y-2">
      <input className={inputClass} autoFocus placeholder="A goal, in your words" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={inputClass} rows={2} placeholder="Why it matters (optional)" value={why} onChange={(e) => setWhy(e.target.value)} />
      <div className="flex gap-2">
        <Button
          disabled={!title.trim() || save.isPending}
          onClick={() =>
            save.mutate(
              { title, why_md: why },
              {
                onSuccess: onClose,
              },
            )
          }
        >
          Add goal
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <Status error={save.error} />
    </Card>
  );
}
