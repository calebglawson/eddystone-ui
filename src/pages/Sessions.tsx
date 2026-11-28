import { useEffect, useState } from "react";
import { useSessions, useSessionSearch } from "../api/queries";
import type { SessionListItem } from "../api/types";
import { SessionRow } from "../components/SessionRow";
import { PageTitle, Status } from "../components/ui";
import { inputClass } from "../format";
import { useHidden } from "../lib/undo";

type Filter = "all" | "noted" | "open";
const filters: [Filter, string][] = [
  ["all", "All"],
  ["noted", "Has note"],
  ["open", "In progress"],
];

/**
 * Every session, newest first, grouped by month. Typing filters by title, themes and summary at once;
 * from 3 characters it also searches everything said in each session, showing the matching passage.
 */
export default function SessionsPage() {
  const sessions = useSessions();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const q = query.trim().toLowerCase();
  const debounced = useDebounced(q, 300);
  const search = useSessionSearch(debounced);
  const snippets = new Map((debounced.length >= 3 ? (search.data ?? []) : []).map((m) => [m.session_id, m.snippet]));
  const hidden = useHidden();
  const shown = (sessions.data ?? []).filter(
    (s) =>
      !hidden.has(`session:${s.id}`) &&
      (filter === "all" || (filter === "noted" ? Boolean(s.summary_md) : !s.ended_at)) &&
      (!q || snippets.has(s.id) || [s.title, s.summary_md ?? "", ...(s.themes ?? [])].some((t) => t.toLowerCase().includes(q))),
  );

  return (
    <div className="space-y-6">
      <PageTitle>All sessions</PageTitle>
      <div className="sticky top-[var(--topbar-h,0px)] z-10 -mx-4 space-y-2 border-b border-line bg-paper px-4 py-2">
        <input type="search" className={inputClass} placeholder="Search titles, notes and everything said" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex gap-1.5">
          {filters.map(([f, label]) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`min-h-8 rounded-full border px-3 text-xs ${filter === f ? "border-water bg-water text-on-water" : "border-line"}`}
            >
              {label}
            </button>
          ))}
          {search.isFetching && <span className="self-center text-xs text-muted">Searching…</span>}
        </div>
      </div>
      <Status loading={sessions.isLoading} error={sessions.error ?? search.error} />
      {sessions.data && shown.length === 0 && <p className="text-sm text-muted">{q || filter !== "all" ? "No sessions match." : "No sessions yet."}</p>}
      {byMonth(shown).map(([month, items]) => (
        <section key={month}>
          <h2 className="mb-2 text-sm font-semibold text-muted">{month}</h2>
          <div className="space-y-2">
            {items.map((s) => (
              <SessionRow key={s.id} session={s} snippet={snippets.get(s.id)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function byMonth(sessions: SessionListItem[]): [string, SessionListItem[]][] {
  const groups = new Map<string, SessionListItem[]>();
  for (const s of sessions) {
    const month = new Date(s.started_at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    groups.set(month, [...(groups.get(month) ?? []), s]);
  }
  return [...groups];
}
