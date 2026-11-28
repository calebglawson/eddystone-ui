import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useInstruments, useLibrary, usePatterns, usePeople, useSetMeasureActive } from "../api/queries";
import type { InstrumentSummary, Person, Scored } from "../api/types";
import { MultiLineChart, Sparkline, type Series } from "../components/Charts";
import { Card, PageTitle, Status, Switch } from "../components/ui";
import { formatDay, linkClass } from "../format";

// Taken once or rarely, and about who you are rather than change: these live under You and are always on (no switch).
const BACKGROUND = new Set(["ace", "ipip-neo-120"]);
const TOP_FEELINGS = 5;

/** How things are changing: check-ins, feelings and themes over time, and what helped. */
export default function ProgressPage() {
  const instruments = useInstruments();
  const patterns = usePatterns();
  const lib = useLibrary();
  const list = (instruments.data ?? []).filter((i) => !BACKGROUND.has(i.code));
  // Cards for questionnaires with results: due first, then the ones you do, then switched-off ones.
  const rank = (i: InstrumentSummary) => Number(i.due) * 2 + Number(i.active);
  const taken = list.filter((i) => i.history.length > 0).sort((a, b) => rank(b) - rank(a));
  // Check-ins without a card yet, each with its own switch.
  const rest = list.filter((i) => !taken.includes(i));
  const skillTitle = (slug: string) => lib.data?.find((s) => s.slug === slug)?.title ?? slug;

  return (
    <div className="space-y-8">
      <div>
        <PageTitle>Progress</PageTitle>
        <p className="-mt-2 text-sm text-muted">How things are changing: check-in questionnaires with their published scoring, and patterns from your sessions.</p>
      </div>
      <Status loading={instruments.isLoading} error={instruments.error} />

      <section>
        <h2 className="mb-2 font-semibold">Check-ins</h2>
        {taken.length > 0 && (
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {taken.map((i) => (
              <li key={i.code}>
                <CheckIn instrument={i} />
              </li>
            ))}
          </ol>
        )}
        <MeasureChoices all={rest} titled={taken.length > 0} />
      </section>

      <section>
        <h2 className="mb-1 font-semibold">Feelings over time</h2>
        <p className="mb-2 text-xs text-muted">The {TOP_FEELINGS} feelings named most often in session notes, 0-10, highest per day. Estimated from your words unless you rated them yourself.</p>
        {patterns.data?.feelings.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : <Feelings points={patterns.data?.feelings ?? []} />}
      </section>

      <section>
        <h2 className="mb-1 font-semibold">Recurring themes</h2>
        <p className="mb-2 text-xs text-muted">How often each theme appears in session notes and imported summaries, by month.</p>
        {patterns.data?.themes.length === 0 && <p className="text-sm text-muted">Themes appear after sessions end or imports are summarized.</p>}
        <Themes themes={patterns.data?.themes ?? []} />
      </section>

      <section>
        <h2 className="mb-1 font-semibold">What you found helpful</h2>
        <p className="mb-2 text-xs text-muted">From commitments you completed: your own 1-5 ratings, not a validated measure.</p>
        {patterns.data?.skills.length === 0 && <p className="text-sm text-muted">No completed commitments with a skill yet.</p>}
        <div className="space-y-1">
          {patterns.data?.skills.map((s) => (
            <div key={s.slug} className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
              <Link to={`/library/${s.slug}`} className={linkClass}>
                {skillTitle(s.slug)}
              </Link>
              <span className="text-muted">
                {s.completed} tried{s.average !== null && ` · average ${s.average} from ${s.rated} rating${s.rated === 1 ? "" : "s"}`}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Questionnaires without a card, each with a switch for whether you do it. Ones that are off are never due. */
function MeasureChoices({ all, titled }: { all: InstrumentSummary[]; titled: boolean }) {
  const set = useSetMeasureActive();
  if (all.length === 0) return null;
  return (
    <div className={titled ? "mt-4" : ""}>
      <h3 className="text-sm font-medium">More questionnaires</h3>
      <p className="mb-1 text-xs text-muted">Switch on the ones you want to do. Switched-off ones never come due; cards above have their own switch.</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {all.map((i) => (
          <li key={i.code} className="flex min-h-11 items-center gap-3 px-4 py-2 text-sm">
            <Switch label={`Do ${i.name}`} checked={i.active} disabled={set.isPending} onChange={(active) => set.mutate({ code: i.code, active })} />
            <span className={`min-w-0 flex-1 ${i.active ? "" : "text-muted"}`}>{i.name}</span>
            <span className="shrink-0 text-xs text-muted">
              {i.cadence_days ? `every ${i.cadence_days} days` : "any time"}
              {i.last_completed && ` · last ${formatDay(i.last_completed)}`}
            </span>
            <Link to={`/measures/${i.code}?take=1`} className={`${linkClass} -my-2 shrink-0 px-1 text-xs`}>
              Take ›
            </Link>
          </li>
        ))}
      </ul>
      {set.error && <p className="mt-1 text-xs text-danger">{set.error.message}</p>}
    </div>
  );
}

/** One questionnaire: latest scores with a trend, the change since last time in plain words, and when it's next due. */
function CheckIn({ instrument: i }: { instrument: InstrumentSummary }) {
  const latest = i.history.at(-1);
  const previous = i.history.at(-2);
  const set = useSetMeasureActive();
  return (
    <Card className="flex h-full flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <Link to={`/measures/${i.code}`} className={`font-medium underline underline-offset-2 ${i.active ? "" : "text-muted"}`}>
          {i.name}
        </Link>
        <Switch label={i.active ? `Switch off ${i.name}` : `Switch on ${i.name}`} checked={i.active} disabled={set.isPending} onChange={(active) => set.mutate({ code: i.code, active })} />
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
                <span className="min-w-0 truncate" title={s.name}>{latest.scores.length > 1 ? s.name : "Latest"}</span>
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
          <Link to={`/measures/${i.code}?take=1`} className="inline-flex min-h-10 items-center rounded-lg bg-water px-3 text-sm font-medium text-on-water">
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

function dueText(i: InstrumentSummary) {
  if (!i.active) return "Switched off";
  if (!i.last_completed) return i.cadence_days ? `Every ${i.cadence_days} days` : "Take any time";
  if (i.due) return "Due now";
  if (!i.cadence_days) return `Taken ${formatDay(i.last_completed)}`;
  const next = Date.parse(i.last_completed) + i.cadence_days * 86_400_000;
  const days = Math.max(1, Math.ceil((next - Date.now()) / 86_400_000));
  return `Next in ${days} day${days === 1 ? "" : "s"}`;
}

type FeelingPoint = { date: string; session_id: number; name: string; about: string; intensity: number };

/**
 * One line per feeling, whoever it was about. Same-day sessions merge (highest wins), and
 * only feelings from two or more days get a line; the rest are listed by name.
 */
function feelingSeries(points: FeelingPoint[]): { series: Series[]; once: string[] } {
  const byName = new Map<string, Map<string, { value: number; about: Set<string> }>>();
  for (const p of points) {
    const day = p.date.slice(0, 10);
    const days = byName.get(p.name) ?? new Map();
    const cur = days.get(day) ?? { value: 0, about: new Set<string>() };
    cur.value = Math.max(cur.value, p.intensity);
    if (p.about) cur.about.add(p.about);
    days.set(day, cur);
    byName.set(p.name, days);
  }
  const ranked = [...byName].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
  const series = ranked
    .filter(([, days]) => days.size > 1)
    .slice(0, TOP_FEELINGS)
    .map(([name, days]) => ({
      name,
      points: [...days]
        .map(([date, v]) => ({ date, value: v.value, note: v.about.size ? `about ${[...v.about].join(", ")}` : undefined }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    }));
  const once = ranked.filter(([, days]) => days.size === 1).map(([name]) => name);
  return { series, once };
}

// How far back the who-and-what lists look.
const ABOUT_DAYS = 60;

/** One person or topic: the latest time each feeling came up, strongest first. */
type Subject = { name: string; person: boolean; latest: string; feelings: FeelingPoint[] };

function subjects(points: FeelingPoint[], people: Person[]): Subject[] {
  const cutoff = new Date(Date.now() - ABOUT_DAYS * 86_400_000).toISOString();
  const bySubject = new Map<string, { person: boolean; byFeeling: Map<string, FeelingPoint> }>();
  for (const p of points) {
    if (!p.about || p.date < cutoff) continue;
    // A name matches a person's name or alias. Older notes lower-cased names; show them capitalized unless a person gives the spelling.
    const person = people.find((x) => [x.name, ...x.aliases].some((n) => n.toLowerCase() === p.about.toLowerCase()));
    const key = person?.name ?? p.about.charAt(0).toUpperCase() + p.about.slice(1);
    const subject = bySubject.get(key) ?? { person: !!person, byFeeling: new Map() };
    const prev = subject.byFeeling.get(p.name);
    if (!prev || p.date > prev.date || (p.date === prev.date && p.intensity > prev.intensity)) subject.byFeeling.set(p.name, p);
    bySubject.set(key, subject);
  }
  return [...bySubject]
    .map(([name, { person, byFeeling }]) => {
      const feelings = [...byFeeling.values()].sort((a, b) => b.intensity - a.intensity);
      return { name, person, feelings, latest: feelings.map((f) => f.date).sort().at(-1)! };
    })
    .sort((a, b) => b.latest.localeCompare(a.latest) || b.feelings[0].intensity - a.feelings[0].intensity);
}

// Chip shading by intensity, in three steps so it reads at a glance in light and dark.
function chipShade(intensity: number) {
  if (intensity >= 7) return "border-water bg-water-soft";
  if (intensity >= 4) return "border-water/60 bg-water-soft/60";
  return "border-line bg-water-soft/20";
}

function SubjectList({ title, items }: { title: string; items: Subject[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {items.map((s) => (
          <li key={s.name} className="space-y-2 px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              {s.person ? (
                <Link to="/you/profile" className="font-medium text-water underline underline-offset-2">
                  {s.name}
                </Link>
              ) : (
                <span className="font-medium">{s.name}</span>
              )}
              <span className="shrink-0 text-xs text-muted">last felt {formatDay(s.latest)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {s.feelings.map((f) => (
                <Link
                  key={f.name}
                  to={`/sessions/${f.session_id}`}
                  title={`${f.name} ${f.intensity}/10, ${formatDay(f.date)}: open the session`}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm hover:border-water ${chipShade(f.intensity)}`}
                >
                  {f.name} <span className="tabular-nums text-muted">{f.intensity}</span>
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Feelings({ points }: { points: FeelingPoint[] }) {
  const people = usePeople();
  const { series, once } = feelingSeries(points);
  const all = subjects(points, people.data ?? []);
  return (
    <div className="space-y-4">
      {series.length > 0 ? <MultiLineChart series={series} max={10} unit="/10" /> : <p className="text-sm text-muted">Lines appear once a feeling comes up on two different days.</p>}
      {once.length > 0 && <p className="text-xs text-muted">Also named once: {once.join(", ")}</p>}
      <SubjectList title="People" items={all.filter((s) => s.person)} />
      <SubjectList title="Also on your mind" items={all.filter((s) => !s.person)} />
    </div>
  );
}

// Themes shown before "Show more"; the rest came up once.
const TOP_THEMES = 12;

/** Every month from the first to the last key ("2026-03"), so gaps show as empty columns. */
function monthRange(keys: string[]): string[] {
  if (keys.length === 0) return [];
  const sorted = [...keys].sort();
  const out: string[] = [];
  let [y, m] = sorted[0].split("-").map(Number);
  const last = sorted.at(-1)!;
  for (;;) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= last) return out;
    if (++m > 12) [y, m] = [y + 1, 1];
  }
}

const monthLabel = (key: string, withYear: boolean) =>
  new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, withYear ? { month: "short", year: "2-digit" } : { month: "short" });

/**
 * A heatmap: one row per theme, one column per month, darker for more mentions. Themes that came
 * up more than once lead; the rest open on request. Wide histories scroll sideways with the names pinned.
 */
function Themes({ themes }: { themes: { theme: string; total: number; by_month: Record<string, number> }[] }) {
  const [all, setAll] = useState(false);
  // Open scrolled to the latest months, which matter most, when the history is wider than the screen.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [themes.length]);
  const months = monthRange(themes.flatMap((t) => Object.keys(t.by_month)));
  const max = Math.max(1, ...themes.flatMap((t) => Object.values(t.by_month)));
  const repeated = themes.filter((t) => t.total > 1);
  const lead = repeated.length > 0 ? repeated : themes.slice(0, TOP_THEMES);
  const shown = all ? themes : lead;
  const hidden = themes.length - shown.length;
  if (themes.length === 0) return null;
  return (
    <div className="space-y-2">
      <div ref={scroller} className="overflow-x-auto">
        <table className="border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 bg-paper" />
              {months.map((m, i) => (
                <th key={m} scope="col" className="px-0.5 text-center text-[11px] font-normal text-muted">
                  {monthLabel(m, i === 0 || m.endsWith("-01"))}
                </th>
              ))}
              <th scope="col" className="pl-2 text-right text-[11px] font-normal text-muted">
                All
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => (
              <tr key={t.theme}>
                <th scope="row" className="sticky left-0 z-10 max-w-[11rem] bg-paper py-0.5 pr-2 text-left font-normal leading-tight sm:max-w-[16rem]">
                  {t.theme}
                </th>
                {months.map((m) => {
                  const n = t.by_month[m] ?? 0;
                  return (
                    <td
                      key={m}
                      title={`${t.theme}, ${monthLabel(m, true)}: ${n}`}
                      className="h-6 min-w-6 rounded-sm text-center text-[11px] text-on-water"
                      style={{ background: n ? `color-mix(in srgb, var(--color-data) ${25 + (75 * n) / max}%, transparent)` : "var(--color-band-a)" }}
                    >
                      {n > 0 ? n : ""}
                    </td>
                  );
                })}
                <td className="pl-2 text-right text-xs text-muted">{t.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(hidden > 0 || all) && lead.length < themes.length && (
        <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${hidden} more`}
        </button>
      )}
    </div>
  );
}
