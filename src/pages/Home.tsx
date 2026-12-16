import { Link, useNavigate } from "react-router-dom";
import { trustedDeviceZone, useSettings } from "../lib/settings";
import { useCommitments, useCreateSession, useGoals, useQuestionnaires, useSessions, useSuggestions, useTherapyItems } from "../api/queries";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { SuggestionCard } from "../components/SuggestionCard";
import { SessionRow } from "../components/SessionRow";
import { StartLibrary } from "../components/StartLibrary";
import { Button, Card, PageTitle, SectionHead, Status } from "../components/ui";
import { byDue, dueState, formatDateTime, overdueEdge, listCardClass } from "../format";
import { DueBadge } from "../components/Due";
import { useHidden } from "../lib/undo";

// Home stays short: the first few of each section, with a link to the rest.
const HOME_ROWS = 3;

export default function Home() {
  const navigate = useNavigate();
  const create = useCreateSession();
  const sessions = useSessions();
  const active = useCommitments("active");
  const due = (useQuestionnaires().data ?? []).filter((i) => i.due);
  // Counts and lists leave out what's hidden while its Undo is offered, as the full pages do.
  const hidden = useHidden();
  const therapy = useTherapyItems().data ?? [];
  // Saved automatically from the browser unless it reports UTC, which may hide the real zone; then ask.
  const noZone = useSettings().data?.time_zone === "" && !trustedDeviceZone();

  // The server makes a first session a setup session.
  const start = () => create.mutate({}, { onSuccess: (s) => navigate(`/sessions/${s.id}`) });
  const inProgress = sessions.data?.find((s) => !s.ended_at);
  // Cards Eddy suggested that wait for a decision, from any session: Home is where they're all decided.
  const waitingGoals = (useGoals().data ?? []).filter((g) => g.status === "proposed" && !hidden.has(`goal:${g.id}`));
  const waitingCommitments = (useCommitments("proposed").data ?? []).filter((c) => !hidden.has(`commitment:${c.id}`));
  const waitingSuggestions = (useSuggestions({ status: "proposed" }).data ?? []).filter((s) => !hidden.has(`suggestion:${s.id}`));
  const waitingCount = waitingGoals.length + waitingCommitments.length + waitingSuggestions.length;
  const allSessions = (sessions.data ?? []).filter((s) => !hidden.has(`session:${s.id}`));
  const recent = allSessions.filter((s) => s !== inProgress).slice(0, HOME_ROWS);
  const trying = (active.data ?? []).filter((c) => !hidden.has(`commitment:${c.id}`)).sort(byDue);
  // Every overdue and due-soon one shows (they sort first), and at least HOME_ROWS.
  const urgent = trying.filter((c) => dueState(c)).length;
  const overdue = trying.filter((c) => dueState(c) === "overdue").length;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-12">
      <div className="space-y-8">
        <section>
          <PageTitle subtitle="Talk through a situation, a feeling, or several tangled things at once.">What's on your mind?</PageTitle>
          {inProgress ? (
            <div className="mt-4 space-y-3">
              <Link to={`/sessions/${inProgress.id}`} className="block">
                <Card waiting className="hover:bg-water-soft">
                  <span className="text-xs text-muted">In progress · {formatDateTime(inProgress.started_at)}</span>
                  <span className="block font-medium">Resume {inProgress.title ? `"${inProgress.title}"` : "your session"}</span>
                </Card>
              </Link>
              <Button variant="ghost" className="w-full sm:w-auto" onClick={() => start()} disabled={create.isPending}>
                Start a new session instead
              </Button>
            </div>
          ) : (
            <div className="mt-4">
              <Button className="w-full px-5 text-base sm:w-auto" onClick={() => start()} disabled={create.isPending}>
                Start a session
              </Button>
            </div>
          )}
          <Status error={create.error} />
          <div className="mt-4 empty:hidden">
            <StartLibrary hideOnceStarted />
          </div>
          {noZone && (
            <p className="mt-4 text-sm text-muted">
              <Link to="/you/settings" className="text-water underline">
                Set your time zone
              </Link>{" "}
              so Eddy knows what day it is for you.
            </p>
          )}
          {due.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-sm text-muted">Check-ins due</p>
              <div className="flex flex-wrap gap-2">
                {due.map((i) => (
                  <Link
                    key={i.code}
                    to={`/questionnaires/${i.code}?take=1`}
                    className="inline-flex min-h-11 items-center rounded-full border border-water px-3 text-sm text-water hover:bg-water-soft"
                  >
                    {i.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        {waitingCount > 0 && (
          <section>
            <SectionHead className="mb-2" title={`Waiting for you (${waitingCount})`} />
            <p className="mb-3 text-sm text-muted">Eddy suggested these in sessions. Accept, edit or dismiss each here, or tell Eddy in a session.</p>
            <div className="space-y-3">
              {waitingGoals.map((g) => (
                <GoalCard key={`g${g.id}`} goal={g} />
              ))}
              {waitingCommitments.map((c) => (
                <CommitmentCard key={`c${c.id}`} commitment={c} />
              ))}
              {waitingSuggestions.map((s) => (
                <SuggestionCard key={`s${s.id}`} suggestion={s} />
              ))}
            </div>
          </section>
        )}

        {trying.length > 0 && (
          <section>
            <SectionHead
              className="mb-2"
              title={<>Things you're trying{overdue > 0 && <span className="text-danger"> · {overdue} overdue</span>}</>}
              to="/trying"
              more={`All ${trying.length}`}
            />
            <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {trying.slice(0, Math.max(HOME_ROWS, urgent)).map((c) => (
                <Link
                  key={c.id}
                  to={`/trying#c-${c.id}`}
                  className={`flex items-baseline justify-between gap-3 px-4 py-3 hover:bg-water-soft/40 ${overdueEdge(c)}`}
                >
                  <p className="min-w-0 line-clamp-2 text-sm">{c.description}</p>
                  <span className="shrink-0">
                    <DueBadge c={c} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {therapy.length > 0 && (
          <section>
            <SectionHead className="mb-2" title="Bring to therapy" to="/trying/therapy" more={`All ${therapy.length}`} />
            <div className={listCardClass}>
              {therapy.slice(0, HOME_ROWS).map((t) => (
                <Link key={t.id} to={`/trying/therapy#t-${t.id}`} className="block px-4 py-3 hover:bg-water-soft/40">
                  <p className="line-clamp-2 text-sm">{t.body_md}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <section>
        <SectionHead className="mb-2" title="Recent sessions" to="/sessions" more={allSessions.length ? `All ${allSessions.length}` : null} />
        <Status loading={sessions.isLoading} error={sessions.error} />
        {sessions.data?.length === 0 && <p className="text-sm text-muted">No sessions yet.</p>}
        {recent.length > 0 && (
          <div className={listCardClass}>
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} compact />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
