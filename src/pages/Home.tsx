import { Link, useNavigate } from "react-router-dom";
import { useCommitments, useCreateSession, useInstruments, useSessions } from "../api/queries";
import { SessionRow } from "../components/SessionRow";
import { Button, Card, Status } from "../components/ui";
import { byDue, formatDate, formatDay, isOverdue, linkClass } from "../format";

// Home stays short: a few of each, with a link to the rest.
const RECENT_SESSIONS = 4;
const URGENT_COMMITMENTS = 4;

export default function Home() {
  const navigate = useNavigate();
  const create = useCreateSession();
  const sessions = useSessions();
  const active = useCommitments("active");
  const due = (useInstruments().data ?? []).filter((i) => i.due);

  // The server makes a first session a setup session; setup asks for one again.
  const start = (setup = false) => create.mutate({ setup }, { onSuccess: (s) => navigate(`/sessions/${s.id}`) });
  const inProgress = sessions.data?.find((s) => !s.ended_at);
  const recent = (sessions.data ?? []).filter((s) => s !== inProgress).slice(0, RECENT_SESSIONS);
  const trying = [...(active.data ?? [])].sort(byDue);

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-12">
      <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">What's on your mind?</h1>
        <p className="mt-1 text-muted">Talk through a situation, a feeling, or several tangled things at once.</p>
        {inProgress ? (
          <div className="mt-4 space-y-3">
            <Link to={`/sessions/${inProgress.id}`} className="block">
              <Card className="border-water bg-water-soft/40 hover:bg-water-soft">
                <span className="text-xs uppercase tracking-wide text-muted">In progress · {formatDate(inProgress.started_at)}</span>
                <span className="block font-medium">Resume {inProgress.title ? `"${inProgress.title}"` : "your session"}</span>
              </Card>
            </Link>
            <Button variant="ghost" className="w-full sm:w-auto" onClick={() => start()} disabled={create.isPending}>
              Start a new session instead
            </Button>
          </div>
        ) : (
          <div className="mt-4">
            <Button className="min-h-11 w-full px-5 text-base sm:w-auto" onClick={() => start()} disabled={create.isPending}>
              Start a session
            </Button>
          </div>
        )}
        <Status error={create.error} />
        {due.length > 0 && (
          <div className="mt-4">
            <p className="mb-1 text-sm text-muted">Check-ins due</p>
            <div className="flex flex-wrap gap-2">
              {due.map((i) => (
                <Link key={i.code} to={`/measures/${i.code}?take=1`} className="inline-flex min-h-10 items-center rounded-full border border-water px-3 text-sm text-water hover:bg-water-soft">
                  {i.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      {trying.length > 0 && (
        <section>
          <SectionHead title="Things you're trying" to="/trying" more={`All ${trying.length}`} />
          <div className="divide-y divide-line rounded-xl border border-line bg-card">
            {trying.slice(0, URGENT_COMMITMENTS).map((c) => (
              <Link key={c.id} to={`/trying#c-${c.id}`} className="block px-4 py-3 hover:bg-water-soft/40">
                <p className="line-clamp-2 text-sm">{c.description}</p>
                {c.due_on && (
                  <p className={`text-xs ${isOverdue(c) ? "font-medium text-danger" : "text-muted"}`}>
                    {isOverdue(c) ? "Overdue: check in was " : "Check in "}
                    {formatDay(c.due_on)}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      </div>

      <section>
        <SectionHead title="Recent sessions" to="/sessions" more={sessions.data?.length ? `All ${sessions.data.length}` : null} />
        <Status loading={sessions.isLoading} error={sessions.error} />
        {sessions.data?.length === 0 && <p className="text-sm text-muted">No sessions yet.</p>}
        {recent.length > 0 && (
          <div className="divide-y divide-line rounded-xl border border-line bg-card">
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} compact />
            ))}
          </div>
        )}
      </section>

      {!inProgress && sessions.data?.some((s) => s.ended_at) && (
        <footer className="border-t border-line pt-2 text-sm text-muted lg:col-span-2">
          <button type="button" className="min-h-11 underline" onClick={() => start(true)} disabled={create.isPending}>
            Walk me through setup again
          </button>
        </footer>
      )}
    </div>
  );
}

function SectionHead({ title, to, more }: { title: string; to: string; more: string | null }) {
  return (
    <div className="mb-1 flex items-center justify-between">
      <h2 className="font-semibold">{title}</h2>
      {more && (
        <Link to={to} className={`${linkClass} text-sm`}>
          {more} →
        </Link>
      )}
    </div>
  );
}
