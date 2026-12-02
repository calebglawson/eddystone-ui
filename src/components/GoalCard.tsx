import { useState } from "react";
import { useSaveGoal } from "../api/queries";
import type { Goal, GoalPatch } from "../api/types";
import { formatDayTime, inputClass } from "../format";
import { DateTimeInput } from "./DateTimeInput";
import { deferDelete, offerUndo, useHidden } from "../lib/undo";
import { Button, Card, Markdown } from "./ui";

const statusLabel: Record<Goal["status"], string> = {
  proposed: "Suggested goal",
  active: "Goal",
  achieved: "Achieved",
  dropped: "Dropped",
};

/** A goal: accept or dismiss when suggested, edit, and mark achieved or dropped. */
export function GoalCard({ goal: g, children }: { goal: Goal; children?: React.ReactNode }) {
  const save = useSaveGoal();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(g.title);
  const [why, setWhy] = useState(g.why_md);
  const [target, setTarget] = useState(g.target_on ?? "");
  const [targetTime, setTargetTime] = useState(g.target_time ?? "");
  const patch = (p: GoalPatch) => save.mutate({ id: g.id, ...p }, { onSuccess: () => setEditing(false) });
  const hidden = useHidden();
  if (hidden.has(`goal:${g.id}`)) return null;

  return (
    <Card className={g.status === "proposed" ? "border-water bg-water-soft/40" : ""}>
      <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wide text-muted">
        <span>{statusLabel[g.status]}</span>
        {g.target_on && <span className="normal-case">by {formatDayTime(g.target_on, g.target_time)}</span>}
      </div>
      {editing ? (
        <div className="space-y-2">
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className={inputClass} rows={2} placeholder="Why it matters" value={why} onChange={(e) => setWhy(e.target.value)} />
          <DateTimeInput day={target} time={targetTime} onDay={setTarget} onTime={setTargetTime} dayLabel="Target date" />
          <div className="flex gap-2">
            <Button
              disabled={!title.trim()}
              onClick={() =>
                patch({
                  title,
                  why_md: why,
                  target_on: target || null,
                  target_time: (target && targetTime) || null,
                  status: g.status === "proposed" ? "active" : g.status,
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
        <>
          <p className="font-medium">{g.title}</p>
          {g.why_md && (
            <div className="text-sm text-muted">
              <Markdown>{g.why_md}</Markdown>
            </div>
          )}
        </>
      )}
      {!editing && (
        <div className="mt-3 flex flex-wrap gap-2">
          {g.status === "proposed" && <Button onClick={() => patch({ status: "active" })}>Accept</Button>}
          {g.status === "active" && <Button onClick={() => patch({ status: "achieved" })}>Mark achieved</Button>}
          {(g.status === "achieved" || g.status === "dropped") && (
            <Button variant="ghost" onClick={() => patch({ status: "active" })}>
              Make active again
            </Button>
          )}
          {(g.status === "proposed" || g.status === "active") && (
            <>
              <Button variant="ghost" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button
                variant="ghost"
                onClick={() =>
                  g.status === "proposed"
                    ? deferDelete("Dismissed goal", [`goal:${g.id}`], () => save.mutate({ id: g.id, status: "dropped" }))
                    : save.mutate({ id: g.id, status: "dropped" }, { onSuccess: () => offerUndo("Dropped goal", () => save.mutate({ id: g.id, status: "active" })) })
                }
              >
                {g.status === "proposed" ? "Dismiss" : "Drop"}
              </Button>
            </>
          )}
        </div>
      )}
      {children}
      {save.error && <p className="mt-2 text-sm text-danger">{save.error.message}</p>}
    </Card>
  );
}
