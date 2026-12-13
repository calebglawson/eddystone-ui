import { useState } from "react";
import { useHashTarget } from "../lib/focus";
import { useCommitments, useCreateCommitment, useGoals, useLibrary, useSaveGoal } from "../api/queries";
import type { Commitment, Goal } from "../api/types";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { Button, Card, SectionHead, Segmented, ShowMore, Status } from "../components/ui";
import { GoalDueBadge } from "../components/Due";
import { byDue, dueState, dueThisWeek, inputClass, OVERDUE_EDGE } from "../format";
import { DateTimeInput } from "../components/DateTimeInput";
import { useNarrow } from "../lib/useMedia";
import { useSettings } from "../lib/settings";

/**
 * Goals and the commitments that serve them, in one place: suggestions waiting for a decision,
 * then each active goal with its active commitments, then commitments tied to no active goal.
 * Finished and dropped items are collapsed so the page stays about what's current.
 */
type Order = "goal" | "due";
const orderKey = "eddystone.trying.order";

/** "2 of 3 due this week · 4 of 5 active", warning at either limit. */
function Counts({ active, limit, weekLimit }: { active: Commitment[]; limit: number; weekLimit: number }) {
  const week = active.filter(dueThisWeek).length;
  const part = (n: number, of: number, what: string) => <span className={n >= of ? "text-warn" : undefined}>{`${n} of ${of} ${what}`}</span>;
  return (
    <p className="text-sm text-muted">
      {part(week, weekLimit, "due this week")} · {part(active.length, limit, "active")}
      {active.length >= limit ? ": new ones wait in Someday" : ""}
    </p>
  );
}

/** Active commitments split into what's due in the next seven days and the rest. */
function ByWeek({ list }: { list: Commitment[] }) {
  const week = list.filter(dueThisWeek);
  const later = list.filter((c) => !dueThisWeek(c));
  return (
    <>
      {week.length > 0 && (
        <section className="space-y-3">
          <SectionHead title="This week" />
          {week.map((c) => (
            <CommitmentCard key={c.id} commitment={c} />
          ))}
        </section>
      )}
      {later.length > 0 && (
        <section className="space-y-3">
          <SectionHead title={week.length > 0 ? "Ongoing and later" : "Trying now"} />
          {later.map((c) => (
            <CommitmentCard key={c.id} commitment={c} />
          ))}
        </section>
      )}
    </>
  );
}

export default function TryingPage() {
  const goals = useGoals();
  const commitments = useCommitments();
  const [showClosed, setShowClosed] = useState(false);
  const [showSomeday, setShowSomeday] = useState(false);
  const settings = useSettings().data;
  const limit = settings?.max_active_commitments;
  const weekLimit = settings?.max_this_week_commitments;
  const [order, setOrder] = useState<Order>(() => (localStorage.getItem(orderKey) === "due" ? "due" : "goal"));
  const pickOrder = (o: Order) => {
    localStorage.setItem(orderKey, o);
    setOrder(o);
  };
  const gs = goals.data ?? [];
  const cs = commitments.data ?? [];

  const activeGoals = gs.filter((g) => g.status === "active");
  const active = cs.filter((c) => c.status === "active").sort(byDue);
  const activeGoalIds = new Set(activeGoals.map((g) => g.id));
  const unlinked = active.filter((c) => !c.goal_id || !activeGoalIds.has(c.goal_id));
  const someday = cs.filter((c) => c.status === "someday").sort(byDue);
  const closedGoals = gs.filter((g) => g.status === "achieved" || g.status === "dropped");
  const closedCommitments = cs.filter((c) => c.status === "done" || c.status === "dropped");
  const closedCount = closedGoals.length + closedCommitments.length;
  // Suggested ones wait on Home until accepted, so they don't count here.
  const nothing = !gs.some((g) => g.status !== "proposed") && !cs.some((c) => c.status !== "proposed");

  // A link to one commitment (#c-12, from Home) opens its goal, scrolls to it and highlights it briefly.
  const focused = useHashTarget("c", Boolean(goals.data && commitments.data));

  return (
    <div className="space-y-8">
      <Status loading={goals.isLoading || commitments.isLoading} error={goals.error ?? commitments.error} />
      {nothing && goals.data && <p className="text-muted">Goals and commitments you accept show up here. Ones Eddy suggests wait on Home until you decide.</p>}

      <AddBar />
      {limit && weekLimit && active.length > 0 && <Counts active={active} limit={limit} weekLimit={weekLimit} />}

      {/* Without goals both orders are the same list. */}
      {activeGoals.length > 0 && active.length > 1 && (
        <Segmented<Order>
          label="Order"
          value={order}
          options={[
            ["goal", "By goal"],
            ["due", "By due date"],
          ]}
          onChange={pickOrder}
        />
      )}

      {order === "due" && activeGoals.length > 0 ? (
        <>
          {active.length > 0 && <ByWeek list={active} />}
          {/* Goals with nothing active stay visible, so switching order doesn't hide them. */}
          {activeGoals.some((g) => !active.some((c) => c.goal_id === g.id)) && (
            <section className="space-y-3">
              <SectionHead title="Goals with nothing active" />
              {activeGoals
                .filter((g) => !active.some((c) => c.goal_id === g.id))
                .map((g) => (
                  <GoalSection key={g.id} goal={g} focused={focused} active={[]} closed={closedCommitments.filter((c) => c.goal_id === g.id)} />
                ))}
            </section>
          )}
        </>
      ) : (
        activeGoals.map((g) => (
          <GoalSection
            key={g.id}
            goal={g}
            focused={focused}
            active={active.filter((c) => c.goal_id === g.id)}
            closed={closedCommitments.filter((c) => c.goal_id === g.id)}
          />
        ))
      )}

      {order === "goal" &&
        unlinked.length > 0 &&
        (activeGoals.length > 0 ? (
          <section className="space-y-3">
            <SectionHead title="Not tied to a goal" />
            {unlinked.map((c) => (
              <CommitmentCard key={c.id} commitment={c} />
            ))}
          </section>
        ) : (
          <ByWeek list={unlinked} />
        ))}

      {someday.length > 0 && (
        <section className="space-y-3">
          <ShowMore open={showSomeday} onToggle={() => setShowSomeday(!showSomeday)}>
            {showSomeday ? "Hide" : "Show"} Someday ({someday.length})
          </ShowMore>
          {showSomeday && someday.map((c) => <CommitmentCard key={c.id} commitment={c} />)}
        </section>
      )}

      {closedCount > 0 && (
        <section className="space-y-3">
          <ShowMore open={showClosed} onToggle={() => setShowClosed(!showClosed)}>
            {showClosed ? "Hide" : "Show"} {closedCount} finished or dropped
          </ShowMore>
          {showClosed && (
            <>
              {closedGoals.map((g) => (
                <GoalCard key={g.id} goal={g} />
              ))}
              {[...closedCommitments]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .map((c) => (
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
        <Card className={`flex items-center justify-between gap-3 hover:border-water ${active.some((c) => dueState(c) === "overdue") ? OVERDUE_EDGE : ""}`}>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
              Goal <GoalDueBadge commitments={active} />
            </span>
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
        <ShowMore open onToggle={() => setOpen(false)}>
          ‹ Collapse
        </ShowMore>
      )}
      <GoalCard goal={goal} active={active}>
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
        <AddCommitment goalId={goal.id} label={active.length ? "Add something to try" : "Nothing active toward this goal yet. Add something to try"} />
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
      <Button variant="ghost" onClick={() => setOpen("commitment")}>
        Add something to try
      </Button>
      <Button variant="ghost" onClick={() => setOpen("goal")}>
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
    <button type="button" className="min-h-11 text-left text-sm text-water hover:underline" onClick={() => setOpen(true)}>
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
      <textarea
        aria-label="Something to try, in your words"
        className={inputClass}
        autoFocus
        rows={2}
        placeholder="Something to try, in your words"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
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
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!description.trim() || create.isPending}
          onClick={() =>
            create.mutate(
              { description, goal_id: goal || null, due_on: due || null, due_time: (due && dueTime) || null, skill_slug: skill || null },
              { onSuccess: onClose },
            )
          }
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
      <input
        aria-label="A goal, in your words"
        className={inputClass}
        autoFocus
        placeholder="A goal, in your words"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <textarea
        aria-label="Why it matters"
        className={inputClass}
        rows={2}
        placeholder="Why it matters (optional)"
        value={why}
        onChange={(e) => setWhy(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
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
          Add
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
      <Status error={save.error} />
    </Card>
  );
}
