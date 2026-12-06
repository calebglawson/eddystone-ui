import { Link } from "react-router-dom";
import { useQuestionnaires, useSetQuestionnaireActive } from "../api/queries";
import type { QuestionnaireSummary, Scored } from "../api/types";
import { Sparkline } from "../components/Charts";
import { Card, Status, Switch } from "../components/ui";
import { formatDay, linkClass } from "../format";

// Taken once or rarely, and about who you are rather than change: these live under You and are always on (no switch).
const BACKGROUND = new Set(["ace", "ipip-neo-120"]);

/** Check-in questionnaires: what's due, the scores over time, and which ones you do. */
export default function CheckInsPage() {
  const questionnaires = useQuestionnaires();
  const list = (questionnaires.data ?? []).filter((i) => !BACKGROUND.has(i.code));
  // Cards for questionnaires with results: due first, then the ones you do, then switched-off ones.
  const rank = (i: QuestionnaireSummary) => Number(i.due) * 2 + Number(i.active);
  const taken = list.filter((i) => i.history.length > 0).sort((a, b) => rank(b) - rank(a));
  // Check-ins without a card yet, each with its own switch.
  const rest = list.filter((i) => !taken.includes(i));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Questionnaires you take on a schedule, and how the scores change.</p>
      <Status loading={questionnaires.isLoading} error={questionnaires.error} />
      {taken.length > 0 && (
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {taken.map((i) => (
            <li key={i.code}>
              <CheckIn questionnaire={i} />
            </li>
          ))}
        </ol>
      )}
      <QuestionnaireChoices all={rest} titled={taken.length > 0} />
    </div>
  );
}

/** Questionnaires without a card, each with a switch for whether you do it. Ones that are off are never due. */
function QuestionnaireChoices({ all, titled }: { all: QuestionnaireSummary[]; titled: boolean }) {
  const set = useSetQuestionnaireActive();
  if (all.length === 0) return null;
  return (
    <div className={titled ? "mt-4" : ""}>
      <h3 className="text-sm font-semibold">More questionnaires</h3>
      <p className="mb-1 text-xs text-muted">Switch on the ones you want to do. Switched-off ones never come due.</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {all.map((i) => (
          <li key={i.code} className="flex min-h-11 items-start gap-3 px-4 py-2 text-sm">
            <Switch label={`Do ${i.name}`} checked={i.active} disabled={set.isPending} onChange={(active) => set.mutate({ code: i.code, active })} />
            {/* On a phone the interval and Take go on a second line, so the name keeps the width. */}
            <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-3">
              {i.about ? (
                <details className={`min-w-0 sm:flex-1 ${i.active ? "" : "text-muted"}`}>
                  <summary className="cursor-pointer" title="What it measures">
                    {i.name}
                  </summary>
                  <p className="mt-1 text-xs text-muted">
                    {i.about} {i.item_count} questions.
                  </p>
                </details>
              ) : (
                <span className={`block min-w-0 sm:flex-1 ${i.active ? "" : "text-muted"}`}>{i.name}</span>
              )}
              <div className="flex items-center gap-3 sm:contents">
                <span className="shrink-0 text-xs text-muted">
                  {i.cadence_days ? `every ${i.cadence_days} days` : "any time"}
                  {i.last_completed && ` · last ${formatDay(i.last_completed)}`}
                </span>
                <Link
                  to={`/questionnaires/${i.code}?take=1`}
                  className={`${linkClass} inline-flex min-h-10 shrink-0 items-center px-1 text-xs sm:-my-2 sm:min-h-0`}
                >
                  Take ›
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {set.error && <p className="mt-1 text-xs text-danger">{set.error.message}</p>}
    </div>
  );
}

/** One questionnaire: latest scores with a trend, the change since last time in plain words, and when it's next due. */
function CheckIn({ questionnaire: i }: { questionnaire: QuestionnaireSummary }) {
  const latest = i.history.at(-1);
  const previous = i.history.at(-2);
  const set = useSetQuestionnaireActive();
  return (
    <Card className="flex h-full flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/questionnaires/${i.code}`} className={`font-medium underline underline-offset-2 ${i.active ? "" : "text-muted"}`}>
          {i.name}
        </Link>
        <Switch
          label={i.active ? `Switch off ${i.name}` : `Switch on ${i.name}`}
          checked={i.active}
          disabled={set.isPending}
          onChange={(active) => set.mutate({ code: i.code, active })}
        />
      </div>
      {set.error && <p className="text-xs text-danger">{set.error.message}</p>}
      <div className={`flex flex-1 flex-col gap-2 ${i.active ? "" : "opacity-60"}`}>
        {latest ? (
          latest.scores.map((s) => {
            const points = i.history.flatMap((h) => {
              const v = h.scores.find((x) => x.code === s.code)?.raw;
              return v === undefined ? [] : [{ date: h.date, value: v }];
            });
            const before = previous?.scores.find((x) => x.code === s.code);
            return (
              <div key={s.code}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate" title={s.name}>
                    {latest.scores.length > 1 ? s.name : "Latest"}
                  </span>
                  <span className="shrink-0">
                    <span className="font-semibold">{fmt(s.raw)}</span>
                    <span className="text-xs text-muted">
                      {" "}
                      / {s.max}
                      {s.band && ` · ${s.band}`}
                    </span>
                  </span>
                </div>
                {points.length > 1 && <Sparkline points={points} min={s.min} max={s.max} label={s.name} />}
                {before && previous && <p className="text-xs text-muted">{change(before, s, previous.date)}</p>}
              </div>
            );
          })
        ) : (
          <p className="text-sm text-muted">Not taken yet.</p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-xs text-muted">
          <span>{dueText(i)}</span>
          {(i.due || !latest) && (
            <Link
              to={`/questionnaires/${i.code}?take=1`}
              className="inline-flex min-h-10 items-center rounded-lg bg-water px-3 text-sm font-medium text-on-water"
            >
              Take now
            </Link>
          )}
        </div>
      </div>
    </Card>
  );
}

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** The change since the last result, without judging it: "down 3 since Oct 2, 2026" or "about the same". */
function change(before: Scored, now: Scored, since: string) {
  const d = now.raw - before.raw;
  if (Math.abs(d) < 1 || Math.abs(d) < 0.05 * (now.max - now.min)) return `About the same as ${formatDay(since)}`;
  return `${d > 0 ? "Up" : "Down"} ${fmt(Math.abs(d))} since ${formatDay(since)}`;
}

function dueText(i: QuestionnaireSummary) {
  if (!i.active) return "Switched off";
  if (!i.last_completed) return i.cadence_days ? `Every ${i.cadence_days} days` : "Take any time";
  if (i.due) return "Due now";
  if (!i.cadence_days) return `Taken ${formatDay(i.last_completed)}`;
  const next = Date.parse(i.last_completed) + i.cadence_days * 86_400_000;
  const days = Math.max(1, Math.ceil((next - Date.now()) / 86_400_000));
  return `Next in ${days} day${days === 1 ? "" : "s"}`;
}
