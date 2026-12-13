import { useEffect, useState } from "react";
import { useSessions, useSessionSearch } from "../api/queries";
import type { SessionListItem } from "../api/types";
import { SessionRow } from "../components/SessionRow";
import { BackLink, Chip, PageTitle, Status } from "../components/ui";
import { formatMonth, inputClass } from "../format";
import { useHidden } from "../lib/undo";

// Ending a session writes its note, so every ended session has one; the only split worth filtering is in progress.
type Filter = "all" | "open";
const filters: [Filter, string][] = [
  ["all", "All"],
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
      (filter === "all" || !s.ended_at) &&
      (!q || snippets.has(s.id) || [s.title, s.summary_md ?? "", ...(s.themes ?? [])].some((t) => t.toLowerCase().includes(q))),
  );

  return (
    <div className="space-y-6">
      <div>
        <BackLink to="/">Home</BackLink>
        <PageTitle>All sessions</PageTitle>
      </div>
      <div className="sticky top-[var(--topbar-h,0px)] z-10 -mx-(--gutter) space-y-2 border-b border-line bg-paper px-(--gutter) py-2">
        <input
          aria-label="Search sessions"
          type="search"
          className={inputClass}
          placeholder="Search titles, notes and everything said"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {filters.map(([f, label]) => (
            <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
              {label}
            </Chip>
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
    const month = formatMonth(s.started_at);
    groups.set(month, [...(groups.get(month) ?? []), s]);
  }
  return [...groups];
}
