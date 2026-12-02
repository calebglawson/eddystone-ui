import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { usePatterns, usePeople } from "../api/queries";
import type { Patterns, Person } from "../api/types";
import { MultiLineChart, type Series } from "../components/Charts";
import { Status } from "../components/ui";
import { TidyThemes } from "../components/Upkeep";
import { dayOf, formatDay } from "../format";

const TOP_FEELINGS = 5;

/** What keeps coming up in sessions: feelings, the people and topics they were about, and themes. Inferred, not measured. */
export default function PatternsPage() {
  const patterns = usePatterns();
  const people = usePeople();
  const feelings = patterns.data?.feelings ?? [];
  const about = subjects(feelings, people.data ?? []);

  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">Estimated from your session notes and imported summaries, not measured.</p>
      <Status loading={patterns.isLoading} error={patterns.error} />

      <section>
        <h2 className="mb-1 font-semibold">Feelings over time</h2>
        <p className="mb-2 text-xs text-muted">The {TOP_FEELINGS} feelings named most often, 0-10, highest per day. Your own rating where you gave one.</p>
        {patterns.data?.feelings.length === 0 ? <p className="text-sm text-muted">Feelings appear after sessions end.</p> : <Feelings points={feelings} />}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="mb-1 font-semibold">People and topics</h2>
          <p className="text-xs text-muted">Who and what your feelings were about in the last {ABOUT_DAYS} days.</p>
        </div>
        {patterns.data && about.length === 0 && <p className="text-sm text-muted">Nothing named yet.</p>}
        <SubjectList title="People" items={about.filter((s) => s.person)} />
        <SubjectList title="Also on your mind" items={about.filter((s) => !s.person)} />
      </section>

      <section>
        <h2 className="mb-1 font-semibold">Skills Eddy drew on</h2>
        <p className="mb-2 text-xs text-muted">
          Sessions where Eddy read a skill before replying, out of {patterns.data?.skill_use.sessions ?? 0}. This counts how often a skill shaped the conversation, not
          whether it helped: your ratings are in the <Link to="/library" className="underline underline-offset-2">Library</Link>.
        </p>
        {patterns.data?.skill_use.skills.length === 0 && <p className="text-sm text-muted">Nothing yet. Skills appear here once Eddy reads one in a session.</p>}
        {patterns.data && <SkillUse use={patterns.data.skill_use} />}
      </section>

      <section>
        <h2 className="mb-1 font-semibold">Recurring themes</h2>
        <p className="mb-2 text-xs text-muted">How often each theme appears, by month.</p>
        {patterns.data?.themes.length === 0 && <p className="text-sm text-muted">Themes appear after sessions end or imports are summarized.</p>}
        <Themes themes={patterns.data?.themes ?? []} />
        {(patterns.data?.themes.length ?? 0) > 1 && <TidyThemes />}
      </section>
    </div>
  );
}

type FeelingPoint = { date: string; session_id: number; name: string; about: string; person_id?: number | null; intensity: number; rated?: boolean };

/**
 * One line per feeling, whoever it was about. Same-day sessions merge (highest wins), and
 * only feelings from two or more days get a line; the rest are listed by name.
 */
function feelingSeries(points: FeelingPoint[]): { series: Series[]; once: string[] } {
  const byName = new Map<string, Map<string, { value: number; about: Set<string> }>>();
  for (const p of points) {
    const day = dayOf(p.date);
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
    // The API matches "about" to a person (name, alias, first name, relationship...). Other topics show capitalized.
    const person = p.person_id != null ? people.find((x) => x.id === p.person_id) : undefined;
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

// Subjects shown per list before "Show more".
const TOP_SUBJECTS = 4;

function SubjectList({ title, items }: { title: string; items: Subject[] }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const shown = all ? items : items.slice(0, TOP_SUBJECTS);
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {shown.map((s) => (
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
                  title={`${f.name}: ${f.rated ? "you rated it" : "estimated"} ${f.intensity}/10, ${formatDay(f.date)}. Open the session`}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-sm hover:border-water ${chipShade(f.intensity)}`}
                >
                  {f.name} <span className="tabular-nums text-muted">{f.intensity}</span>
                </Link>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {items.length > TOP_SUBJECTS && (
        <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${items.length - TOP_SUBJECTS} more`}
        </button>
      )}
    </div>
  );
}

function Feelings({ points }: { points: FeelingPoint[] }) {
  const { series, once } = feelingSeries(points);
  return (
    <div className="space-y-4">
      {series.length > 0 ? <MultiLineChart series={series} max={10} unit="/10" /> : <p className="text-sm text-muted">Lines appear once a feeling comes up on two different days.</p>}
      {once.length > 0 && <p className="text-xs text-muted">Also named once: {once.join(", ")}</p>}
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
  new Date(`${key}-01T12:00:00`).toLocaleDateString(undefined, withYear ? { month: "short", year: "numeric" } : { month: "short" });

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

// Skills shown before "Show more".
const TOP_SKILLS = 6;

/** One bar per skill: sessions in which Eddy read it, against all sessions. */
function SkillUse({ use }: { use: Patterns["skill_use"] }) {
  const [all, setAll] = useState(false);
  if (use.skills.length === 0) return null;
  const shown = all ? use.skills : use.skills.slice(0, TOP_SKILLS);
  const max = Math.max(1, ...use.skills.map((s) => s.sessions));
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {shown.map((s) => (
          <li key={s.slug} title={`${s.title}: read in ${s.sessions} of ${use.sessions} sessions, ${s.reads} times in all. Last ${formatDay(s.last_read_at)}`}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <Link to={`/library/${s.slug}`} className="truncate hover:underline">
                {s.title}
              </Link>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {s.sessions} of {use.sessions} · last {formatDay(s.last_read_at)}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-r bg-band-a">
              <div className="h-2 rounded-r" style={{ width: `${(100 * s.sessions) / max}%`, background: "var(--color-data)" }} />
            </div>
          </li>
        ))}
      </ul>
      {use.skills.length > TOP_SKILLS && (
        <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show ${use.skills.length - TOP_SKILLS} more`}
        </button>
      )}
    </div>
  );
}
