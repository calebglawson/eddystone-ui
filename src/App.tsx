import { linkClass } from "./format";
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { SettingsSync } from "./lib/settings";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useParams } from "react-router-dom";
import Home from "./pages/Home";
import { Tabs } from "./components/Tabs";
import { Button, PageTitle, Status } from "./components/ui";
import { useApp, useDrafts, useTherapyItems, useTimeUse } from "./api/queries";
import { API_CONTRACT } from "./api/generated/contract";
import { UndoToast } from "./components/UndoToast";
import { useHidden } from "./lib/undo";
import { Icon, type IconName } from "./components/icons";
import { NoticeGate, SafetyPage } from "./components/Notice";

// Every page but Home loads on first visit, so the initial bundle stays small.
const SessionPage = lazy(() => import("./pages/Session"));
const SessionsPage = lazy(() => import("./pages/Sessions"));
const ProfilePage = lazy(() => import("./pages/Profile"));
const QuestionnairePage = lazy(() => import("./pages/QuestionnairePage"));
const CheckInsPage = lazy(() => import("./pages/CheckIns"));
const PatternsPage = lazy(() => import("./pages/Patterns"));
const LibraryPage = lazy(() => import("./pages/Library"));
const DraftsPage = lazy(() => import("./pages/Drafts"));
const SkillPage = lazy(() => import("./pages/Library").then((m) => ({ default: m.SkillPage })));
const TryingPage = lazy(() => import("./pages/Trying"));
const TherapyPage = lazy(() => import("./pages/Therapy"));
const HistoryPage = lazy(() => import("./pages/History"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const DocumentPage = lazy(() => import("./pages/DocumentPage"));
const RecordPage = lazy(() => import("./pages/Record"));

/** Top-level sections; a section is active for any of its path prefixes. */
const nav: { to: string; label: string; icon: IconName; prefixes: string[] }[] = [
  { to: "/", label: "Home", icon: "home", prefixes: ["/sessions"] },
  { to: "/trying", label: "Trying", icon: "trying", prefixes: ["/trying"] },
  { to: "/library", label: "Library", icon: "library", prefixes: ["/library"] },
  { to: "/insights", label: "Insights", icon: "insights", prefixes: ["/insights", "/progress", "/questionnaires"] },
  { to: "/you", label: "You", icon: "you", prefixes: ["/you", "/history", "/record"] },
];

const BACKGROUND_QUESTIONNAIRES = ["/questionnaires/ipip-neo-120", "/questionnaires/ace"];

function useSection() {
  const path = useLocation().pathname;
  if (BACKGROUND_QUESTIONNAIRES.some((p) => path.startsWith(p))) return "/you";
  return nav.find((n) => (n.to === "/" ? path === "/" : false) || n.prefixes.some((p) => path.startsWith(p)))?.to ?? null;
}

export default function App() {
  const section = useSection();
  const link = (n: (typeof nav)[number], className: string, icon = false) => (
    <NavLink
      key={n.to}
      to={n.to}
      aria-current={section === n.to ? "page" : undefined}
      className={`${className} ${section === n.to ? "font-semibold text-water" : "text-muted"}`}
    >
      {icon && <Icon name={n.icon} className="h-5 w-5" />}
      {n.label}
    </NavLink>
  );
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-(--gutter)">
      <header className="brandbar -mx-(--gutter) flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center gap-6 border-b border-line bg-paper px-(--gutter) pt-[env(safe-area-inset-top)] md:sticky md:top-0 md:z-30">
        <NavLink to="/" className="inline-flex items-center gap-2 text-xl font-semibold text-water">
          <img src="/icon.svg" alt="" className="size-7 rounded-md" />
          Eddystone
        </NavLink>
        <nav className="hidden gap-5 md:flex">{nav.map((n) => link(n, "inline-flex min-h-11 items-center text-sm"))}</nav>
      </header>
      <main className="flex-1 pb-[calc(var(--tabbar-h)+1.5rem)] pt-6">
        <ContractBanner />
        <PageErrors resetKey={useLocation().pathname}>
          <Suspense fallback={<Status loading />}>
            <SettingsSync />
            <NoticeGate>
              <Routes>
                <Route path="/safety" element={<SafetyPage />} />
                <Route path="/" element={<Home />} />
                <Route path="/sessions" element={<SessionsPage />} />
                <Route path="/sessions/:id" element={<SessionPage />} />
                <Route path="/trying" element={<TryingLayout />}>
                  <Route index element={<TryingPage />} />
                  <Route path="therapy" element={<TherapyPage />} />
                </Route>
                <Route path="/goals" element={<Navigate to="/trying" replace />} />
                <Route path="/commitments" element={<Navigate to="/trying" replace />} />
                <Route path="/library" element={<LibraryLayout />}>
                  <Route index element={<LibraryPage />} />
                  <Route path="drafts" element={<DraftsPage />} />
                </Route>
                <Route path="/library/:slug" element={<SkillPage />} />
                <Route path="/insights" element={<InsightsLayout />}>
                  <Route index element={<PatternsPage />} />
                  <Route path="check-ins" element={<CheckInsPage />} />
                  <Route path="patterns" element={<Navigate to="/insights" replace />} />
                </Route>
                <Route path="/progress" element={<Navigate to="/insights" replace />} />
                <Route path="/questionnaires/:code" element={<QuestionnairePage />} />
                <Route path="/measures/:code" element={<RedirectMeasure />} />
                <Route path="/you" element={<YouLayout />}>
                  <Route index element={<Navigate to="profile" replace />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="background" element={<Navigate to="/you/profile" replace />} />
                  <Route path="imports" element={<HistoryPage />} />
                  <Route path="history" element={<Navigate to="/you/imports" replace />} />
                  <Route path="settings" element={<SettingsPage />} />
                </Route>
                <Route path="/profile" element={<Navigate to="/you/profile" replace />} />
                <Route path="/profile/big-five" element={<Navigate to="/questionnaires/ipip-neo-120" replace />} />
                <Route path="/history" element={<Navigate to="/you/imports" replace />} />
                <Route path="/history/:id" element={<DocumentPage />} />
                <Route path="/record" element={<RecordPage />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </NoticeGate>
          </Suspense>
        </PageErrors>
        <footer className="-mx-(--gutter) mt-10 border-t border-line px-(--gutter) pt-4 text-xs text-muted">
          <NavLink to="/safety" className="inline-flex min-h-11 items-center underline">
            Not medical care · Crisis help
          </NavLink>
        </footer>
      </main>
      <nav className="tabbar fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] md:hidden">
        {nav.map((n) => link(n, "flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs", true))}
      </nav>
      <BackToTop />
      <UndoToast />
    </div>
  );
}

function YouLayout() {
  return (
    <div>
      <PageTitle>You</PageTitle>
      <Tabs
        items={[
          { to: "/you/profile", label: "Profile" },
          { to: "/you/imports", label: "Imports" },
          { to: "/you/settings", label: "Settings" },
        ]}
      />
      <Outlet />
    </div>
  );
}

/** "45 minutes", "about 1 hour", "about 2.5 hours". */
function spent(minutes: number) {
  if (minutes < 60) return `${minutes} minutes`;
  const h = Math.round(minutes / 30) / 2;
  return `about ${h} ${h === 1 ? "hour" : "hours"}`;
}

function InsightsLayout() {
  const time = useTimeUse().data;
  const week = (w: { sessions: number; minutes: number }) => `${w.sessions} ${w.sessions === 1 ? "session" : "sessions"}, ${spent(w.minutes)}`;
  return (
    <div>
      {/* Plain totals, no streaks: time spent is something to notice, not a score. */}
      <PageTitle subtitle={time && `This week: ${week(time.this_week)}. Last week: ${week(time.last_week)}.`}>Insights</PageTitle>
      <Tabs
        items={[
          { to: "/insights", label: "Patterns", end: true },
          { to: "/insights/check-ins", label: "Check-ins" },
        ]}
      />
      <Outlet />
    </div>
  );
}

function TryingLayout() {
  const items = useTherapyItems();
  const hidden = useHidden();
  const count = items.data?.filter((t) => !hidden.has(`therapy:${t.id}`)).length ?? 0;
  return (
    <div>
      <PageTitle subtitle="Your goals and what you're trying toward them, and what to bring to therapy. Eddy sees all of it.">Trying</PageTitle>
      <Tabs
        items={[
          { to: "/trying", label: "Trying now", end: true },
          { to: "/trying/therapy", label: count ? `Bring to therapy (${count})` : "Bring to therapy" },
        ]}
      />
      <Outlet />
    </div>
  );
}

function LibraryLayout() {
  const drafts = useDrafts();
  const hidden = useHidden();
  const count = drafts.data?.filter((d) => !hidden.has(`draft:${d.slug}`)).length ?? 0;
  return (
    <div>
      <PageTitle subtitle="Widely taught skills from approaches like ACT, DBT and NVC, each citing its source. Eddy draws on these in every session, so its suggestions come from established practice rather than improvisation.">
        Library
      </PageTitle>
      <Tabs
        items={[
          { to: "/library", label: "Skills", end: true },
          { to: "/library/drafts", label: count ? `Drafts & upkeep (${count})` : "Drafts & upkeep" },
        ]}
      />
      <Outlet />
    </div>
  );
}

/** Appears once the page is scrolled well down; sits above any bottom bars (see --bottom-bar, --tabbar-h). */
function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Not in a live session (it sets data-immersive): there it would cover cards above the composer.
  if (!shown || "immersive" in document.documentElement.dataset) return null;
  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      style={{ bottom: "calc(var(--bottom-bar, var(--tabbar-h, 0px)) + 1rem)" }}
      className="fixed right-4 z-20 min-h-11 rounded-full border border-line bg-paper px-3 text-sm text-muted shadow hover:text-ink"
    >
      ↑ Top
    </button>
  );
}

/**
 * Catches a page that fails to render. The usual cause is a tab left open across a deploy: its
 * lazy pages' old file names are gone, so the import fails until the app reloads.
 */
class PageErrors extends Component<{ resetKey: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = /dynamically imported module|importing a module script|module script failed|error loading dynamically/i.test(error.message);
    return (
      <div className="space-y-3">
        <p className="font-medium">{stale ? "Eddystone was updated." : "Something went wrong on this page."}</p>
        {!stale && <p className="text-sm text-muted">{error.message}</p>}
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
    );
  }
}

function NotFound() {
  return (
    <div className="space-y-2">
      <PageTitle>Nothing here</PageTitle>
      <p className="text-muted">This page doesn't exist, or it moved.</p>
      <NavLink to="/" className={linkClass}>
        Go home
      </NavLink>
    </div>
  );
}

/** Questionnaires lived at /measures/:code; old links keep working. */
function RedirectMeasure() {
  const { code } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/questionnaires/${code}${search}`} replace />;
}

/** Warns when this UI was built for a different API (the repos are on different releases). */
function ContractBanner() {
  const app = useApp();
  if (!app.data || app.data.api_contract === API_CONTRACT) return null;
  return (
    <div role="alert" className="mb-6 rounded-lg border border-line border-l-4 border-l-danger bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">This page is out of date.</p>
        <Button onClick={() => location.reload()}>Reload</Button>
      </div>
      <p className="text-muted">
        Reload to get the current version. If this stays after a reload, the app and server are on different releases: run <code>scripts/update.sh</code> in
        eddystone, then rebuild and restart both.
      </p>
    </div>
  );
}
