import { Link } from "react-router-dom";
import type { SessionListItem } from "../api/types";
import { firstSentence, formatDateTime } from "../format";
import { Card } from "./ui";

/** One session in a list: title, date, and its note's themes and opening line once it has ended. */
/** snippet: a search match, with matched words wrapped in ⟦ ⟧ by the server. */
/** compact: a row inside a divided list (as on Home), without its own card or themes. */
export function SessionRow({ session: s, snippet, compact = false }: { session: SessionListItem; snippet?: string; compact?: boolean }) {
  if (compact)
    return (
      <Link to={`/sessions/${s.id}`} className="block px-4 py-3 hover:bg-water-soft/40">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-medium">{s.title || (s.ended_at ? "Untitled session" : "In progress")}</span>
          <span className="shrink-0 text-xs text-muted">{formatDateTime(s.started_at)}</span>
        </div>
        {s.summary_md && <p className="line-clamp-1 text-xs text-muted">{firstSentence(s.summary_md)}</p>}
      </Link>
    );
  return (
    <Link to={`/sessions/${s.id}`} className="block">
      <Card className="hover:border-water">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{s.title || (s.ended_at ? "Untitled session" : "In progress")}</span>
          <span className="shrink-0 text-xs text-muted">{formatDateTime(s.started_at)}</span>
        </div>
        {s.summary_md && <p className="mt-1 line-clamp-2 text-sm text-muted">{firstSentence(s.summary_md)}</p>}
        {s.themes && s.themes.length > 0 && <p className="mt-1 truncate text-xs text-muted">{s.themes.join(" · ")}</p>}
        {snippet && (
          <p className="mt-1 border-l-2 border-water-soft pl-2 text-sm">
            …
            {snippet.split(/⟦|⟧/).map((part, i) =>
              i % 2 ? (
                <mark key={i} className="rounded bg-water-soft px-0.5 text-ink">
                  {part}
                </mark>
              ) : (
                part
              ),
            )}
            …
          </p>
        )}
      </Card>
    </Link>
  );
}
