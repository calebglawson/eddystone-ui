import { useState } from "react";
import { useCommitments, useSaveGoal } from "../api/queries";
import type { Commitment, Goal, GoalPatch } from "../api/types";
import { dueState, formatDayTime, inputClass, OVERDUE_EDGE } from "../format";
import { DictatedTextarea } from "./Dictation";
import { GoalDueBadge } from "./Due";
import { DateTimeInput } from "./DateTimeInput";
import { deferDelete, offerUndo, useHidden } from "../lib/undo";
import { useTell } from "../lib/cardActions";
import { Button, Card, Checkbox, IconAction, Markdown, Status } from "./ui";

const statusLabel: Record<Goal["status"], string> = {
  proposed: "Suggested goal",
  active: "Goal",
  achieved: "Achieved",
  dropped: "Dropped",
};

/** A goal: accept or dismiss when suggested, edit, and mark achieved or dropped. active: the goal's active commitments, to flag what's overdue or due soon under it. */
export function GoalCard({ goal: g, active = [], children }: { goal: Goal; active?: Commitment[]; children?: React.ReactNode }) {
  const save = useSaveGoal();
  const [editing, setEditing] = useState(false);
  // A suggested goal can offer open commitments to link; all start ticked.
  const [kept, setKept] = useState<number[]>(g.link_commitment_ids ?? []);
  const offered =
    useCommitments().data?.filter((c) => g.status === "proposed" && g.link_commitment_ids?.includes(c.id) && c.status === "active" && !c.goal_id) ?? [];
  const links = offered.length > 0 ? { link_commitment_ids: kept } : {};
  const patch = (p: GoalPatch) => save.mutate({ id: g.id, ...p }, { onSuccess: () => setEditing(false) });
  const tell = useTell();
  // Deciding actions (not edits or undo) tell an open session, so Eddy replies to them.
  const decide = (p: GoalPatch) => tell(save.mutateAsync({ id: g.id, ...p }), { kind: "goal", id: g.id });
  const hidden = useHidden();
  if (hidden.has(`goal:${g.id}`)) return null;

  return (
    <Card waiting={g.status === "proposed"} className={g.status !== "proposed" && active.some((c) => dueState(c) === "overdue") ? OVERDUE_EDGE : ""}>
      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
        <span>{statusLabel[g.status]}</span>
        {g.target_on && <span>by {formatDayTime(g.target_on, g.target_time)}</span>}
        <GoalDueBadge commitments={active} />
      </div>
      {editing ? (
        <EditForm
          goal={g}
          onSave={(p) => patch({ ...p, status: g.status === "proposed" ? "active" : g.status, ...links })}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <>
          <p className="font-medium">{g.title}</p>
          {g.why_md && (
            <div className="text-sm text-muted">
              <Markdown>{g.why_md}</Markdown>
            </div>
          )}
        </>
      )}
      {offered.length > 0 && (
        <fieldset className="mt-3">
          <legend className="text-xs text-muted">Also link these commitments to it</legend>
          {offered.map((c) => (
            <Checkbox
              key={c.id}
              className="min-h-11 py-1"
              checked={kept.includes(c.id)}
              onChange={(on) => setKept(on ? [...kept, c.id] : kept.filter((id) => id !== c.id))}
            >
              {c.description}
            </Checkbox>
          ))}
        </fieldset>
      )}
      {!editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          {g.status === "proposed" && (
            <Button disabled={save.isPending} onClick={() => decide({ status: "active", ...links })}>
              Accept
            </Button>
          )}
          {g.status === "active" && <Button onClick={() => decide({ status: "achieved" })}>Mark achieved</Button>}
          {(g.status === "achieved" || g.status === "dropped") && (
            <Button variant="ghost" onClick={() => patch({ status: "active" })}>
              Make active again
            </Button>
          )}
          {(g.status === "proposed" || g.status === "active") && (
            <>
              <IconAction icon="pencil" boxed label="Edit" onClick={() => setEditing(true)} />
              {g.status === "proposed" ? (
                <IconAction
                  icon="close"
                  boxed
                  label="Dismiss goal"
                  onClick={() => deferDelete("Dismissed goal", [`goal:${g.id}`], () => decide({ status: "dropped" }))}
                />
              ) : (
                <Button
                  variant="ghost"
                  onClick={() =>
                    tell(
                      save
                        .mutateAsync({ id: g.id, status: "dropped" })
                        .then(() => offerUndo("Dropped goal", () => save.mutate({ id: g.id, status: "active" }))),
                      { kind: "goal", id: g.id },
                    )
                  }
                >
                  Drop
                </Button>
              )}
            </>
          )}
        </div>
      )}
      {children}
      <Status error={save.error} />
    </Card>
  );
}

/** Mounted when Edit is pressed, so it starts from the goal as it is now, not as it was when the card appeared. */
function EditForm({ goal: g, onSave, onCancel }: { goal: Goal; onSave: (p: GoalPatch) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(g.title);
  const [why, setWhy] = useState(g.why_md);
  const [target, setTarget] = useState(g.target_on ?? "");
  const [targetTime, setTargetTime] = useState(g.target_time ?? "");
  return (
    <div className="space-y-2">
      <input aria-label="Goal" className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
      <DictatedTextarea
        aria-label="Why it matters"
        owner={`goal-why-${g.id}`}
        noDictation
        autoGrow
        rows={2}
        placeholder="Why it matters"
        value={why}
        onValue={setWhy}
      />
      <DateTimeInput day={target} time={targetTime} onDay={setTarget} onTime={setTargetTime} dayLabel="Target date" />
      <div className="flex flex-wrap gap-2">
        <Button disabled={!title.trim()} onClick={() => onSave({ title, why_md: why, target_on: target || null, target_time: (target && targetTime) || null })}>
          Save
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
