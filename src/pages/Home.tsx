import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { streamGreeting } from "../api/client";
import { useSettings } from "../lib/settings";
import {
  keys,
  useCommitments,
  useCreateSession,
  useGoals,
  useOpeningSession,
  useQuestionnaires,
  useSession,
  useSessions,
  useSuggestions,
  useTherapyItems,
} from "../api/queries";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { SuggestionCard } from "../components/SuggestionCard";
import { SessionRow } from "../components/SessionRow";
import { Button, Card, SectionHead, Status } from "../components/ui";
import { byDue, dueState, formatDateTime, overdueEdge } from "../format";
import { DueBadge } from "../components/Due";
import type { Session } from "../api/types";
import { useHidden } from "../lib/undo";

// Home stays short: the first few of each section, with a link to the rest.
const HOME_ROWS = 3;
// How long an unanswered greeting stays fresh; matches greetingTTL on the server.
const GREETING_TTL_MS = 60 * 60 * 1000;

export default function Home() {
  const navigate = useNavigate();
  const create = useCreateSession();
  const sessions = useSessions();
  const active = useCommitments("active");
  const due = (useQuestionnaires().data ?? []).filter((i) => i.due);
  // Counts and lists leave out what's hidden while its Undo is offered, as the full pages do.
  const hidden = useHidden();
  const therapy = (useTherapyItems().data ?? []).filter((t) => !hidden.has(`therapy:${t.id}`));
  // Never set automatically (a browser can hide its real zone), so ask until it is.
  const noZone = useSettings().data?.time_zone === "";

  // The server makes a first session a setup session; Profile offers setup again.
  const start = () => create.mutate({}, { onSuccess: (s) => navigate(`/sessions/${s.id}`) });
  const inProgress = sessions.data?.find((s) => !s.ended_at);
  // No greeting while a session is in progress.
  const opening = useOpeningSession(sessions.isSuccess && !inProgress).data;
  const greeting = useGreeting(sessions.isSuccess, Boolean(inProgress), opening);
  const begin = () => {
    // The greeting now lives in that session; it never shows on Home again.
    clearCachedGreeting();
    if (opening) navigate(`/sessions/${opening.id}`);
    else start();
  };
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
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-12">
      <div className="space-y-8">
        <section>
          <h1 className="text-2xl font-semibold tracking-tight">What's on your mind?</h1>
          {/* One slot, its height kept, so the greeting arriving doesn't move the page. Empty until
            the sessions list says whether a session is in progress. */}
          <div className="mt-1 min-h-14">
            {greeting ? (
              <p key="greeting" className="text-lg leading-snug transition-opacity duration-500 starting:opacity-0">
                {greeting}
              </p>
            ) : (
              sessions.isSuccess && <p className="text-muted">Talk through a situation, a feeling, or several tangled things at once.</p>
            )}
          </div>
          {inProgress ? (
            <div className="mt-4 space-y-3">
              <Link to={`/sessions/${inProgress.id}`} className="block">
                <Card className="border-water bg-water-soft/40 hover:bg-water-soft">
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
              <Button className="min-h-11 w-full px-5 text-base sm:w-auto" onClick={begin} disabled={create.isPending}>
                Start a session
              </Button>
            </div>
          )}
          <Status error={create.error} />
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
                    className="inline-flex min-h-10 items-center rounded-full border border-water px-3 text-sm text-water hover:bg-water-soft"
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
            <div className="divide-y divide-line rounded-xl border border-line bg-card">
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
          <div className="divide-y divide-line rounded-xl border border-line bg-card">
            {recent.map((s) => (
              <SessionRow key={s.id} session={s} compact />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

const GREETING_KEY = "eddystone.greeting";

/** The last greeting Home showed, so a reload shows it at once instead of after three requests. */
type CachedGreeting = { id: number; startedAt: string; text: string };

function readCachedGreeting(): CachedGreeting | null {
  try {
    const c = JSON.parse(localStorage.getItem(GREETING_KEY) ?? "null") as CachedGreeting | null;
    return c && Date.now() - new Date(c.startedAt).getTime() < GREETING_TTL_MS ? c : null;
  } catch {
    return null;
  }
}

function clearCachedGreeting() {
  localStorage.removeItem(GREETING_KEY);
}

/**
 * Eddy's greeting for Home, or "" for none. It is kept in the waiting session so the session opens
 * with the same words, streamed there if the session has none yet. Nothing shows until the sessions
 * list has loaded, or while a session is in progress. `opening` is undefined while loading and null
 * when the server has no greeting to give.
 */
function useGreeting(loaded: boolean, inProgress: boolean, opening: Session | null | undefined): string {
  const qc = useQueryClient();
  const allowed = loaded && !inProgress;
  const [cached, setCached] = useState(readCachedGreeting);
  const id = opening?.id ?? 0;
  const detail = useSession(id, allowed && id > 0);
  const [streamed, setStreamed] = useState({ id: 0, text: "" });
  const asked = useRef(0);
  const stored = detail.data?.messages.find((m) => m.role === "assistant")?.text;

  useEffect(() => {
    if (!allowed || !opening || !detail.data || detail.data.messages.length > 0 || asked.current === opening.id) return;
    const sessionId = opening.id;
    asked.current = sessionId;
    // Not aborted on leaving Home: the server finishes and keeps the greeting, and a session opened
    // meanwhile picks the stream up.
    void (async () => {
      try {
        for await (const e of streamGreeting(sessionId, false)) {
          if (e.type === "text") setStreamed((s) => ({ id: sessionId, text: (s.id === sessionId ? s.text : "") + e.text }));
        }
      } catch {
        // A dropped connection: the stored greeting shows once the session is refetched.
      }
      void qc.invalidateQueries({ queryKey: keys.session(sessionId) });
    })();
  }, [allowed, opening, detail.data, qc]);

  // Remember the stored greeting; forget it once there is none to give or a session is in progress.
  useEffect(() => {
    if (inProgress || opening === null) clearCachedGreeting();
    else if (opening && stored) localStorage.setItem(GREETING_KEY, JSON.stringify({ id: opening.id, startedAt: opening.started_at, text: stored }));
  }, [inProgress, opening, stored]);

  // Past its hour, a greeting is dropped and the server is asked for a fresh one.
  const startedAt = opening?.started_at ?? cached?.startedAt;
  useEffect(() => {
    if (!startedAt) return;
    const left = new Date(startedAt).getTime() + GREETING_TTL_MS - Date.now();
    const t = setTimeout(
      () => {
        clearCachedGreeting();
        setCached(null);
        void qc.invalidateQueries({ queryKey: keys.opening });
      },
      Math.max(left, 0),
    );
    return () => clearTimeout(t);
  }, [startedAt, qc]);

  if (!allowed) return "";
  if (opening === null) return "";
  if (opening && stored) return stored;
  if (opening && streamed.id === opening.id && streamed.text) return streamed.text;
  if (cached && (!opening || cached.id === opening.id)) return cached.text;
  return "";
}
