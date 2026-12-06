import type { ReactNode } from "react";
import { dueState, formatDayTime, type DueState } from "../format";

type Dated = { status: string; due_on: string | null; due_time?: string | null };

const pill: Record<Exclude<DueState, null>, string> = {
  overdue: "border-danger text-danger",
  soon: "border-warn text-warn",
};

/** The one look for urgency, used for commitments and for goals with something urgent under them. */
function DuePill({ state, children }: { state: Exclude<DueState, null>; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 text-xs font-medium normal-case tracking-normal ${pill[state]}`}>{children}</span>;
}

/** A commitment's due date, with an Overdue or Due soon pill when it's urgent. */
export function DueBadge({ c }: { c: Dated }) {
  if (!c.due_on) return null;
  const state = dueState(c);
  const when = formatDayTime(c.due_on, c.due_time);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs normal-case">
      {state && <DuePill state={state}>{state === "overdue" ? "Overdue" : "Due soon"}</DuePill>}
      <span className={state === "overdue" ? "text-danger" : "text-muted"}>due {when}</span>
    </span>
  );
}

/** On a goal: how many commitments under it are overdue, else how many are due soon. */
export function GoalDueBadge({ commitments }: { commitments: Dated[] }) {
  const states = commitments.map(dueState);
  const overdue = states.filter((s) => s === "overdue").length;
  if (overdue) return <DuePill state="overdue">{overdue} overdue</DuePill>;
  const soon = states.filter((s) => s === "soon").length;
  return soon ? <DuePill state="soon">{soon} due soon</DuePill> : null;
}
