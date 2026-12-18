import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useSmoothText } from "../lib/useSmoothText";
import { SpeakButton } from "../components/SpeakButton";
import { SessionBar, type BarState } from "../components/SessionBar";
import { VoiceControls } from "../components/VoiceControls";
import { type DictationState } from "../voice/dictation";
import { useDictation, usePlayer } from "../voice/hooks";
import { type PlayerState } from "../voice/player";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/icons";
import { useNarrow, useWide } from "../lib/useMedia";
import { CardActionsProvider, type CardEvent } from "../lib/cardActions";
import { flash } from "../lib/focus";
import { outOfView, useAnyOutOfView } from "../lib/useOutOfView";
import { useDeleteSession, useEndSession, useLibrary, usePeople, useProfile, useSession, useSkillTitle } from "../api/queries";
import type { Attachment, Commitment, Goal, Message, Offer, Suggestion, Note } from "../api/types";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { OfferCard } from "../components/OfferCard";
import { SuggestionCard } from "../components/SuggestionCard";
import { Button, Card, CardTitle, IconAction, Markdown, SectionHead, ShowMore, Status } from "../components/ui";
import { firstSentence, formatDate, formatDayTime, textLinkClass } from "../format";
import { AttachButton, SessionComposer } from "../session/SessionComposer";
import { useComposer } from "../session/useComposer";
import { useSessionStream, type Pending } from "../session/useSessionStream";
import { useSessionVoice } from "../session/useSessionVoice";
import { commandPhrases } from "../voice/commands";
import { COMMANDS_TIP_KEY } from "../voice/prefs";

// A pause this long between exchanges gets a time divider in the transcript.
const DIVIDER_GAP_MS = 10 * 60_000;

export default function SessionPage() {
  const id = Number(useParams().id);
  const detail = useSession(id);
  const end = useEndSession(id);
  const navigate = useNavigate();
  // Desktop: cards waiting for a decision, and the note, sit in a side rail beside the conversation.
  const wide = useWide();
  const narrow = useNarrow();
  const bottom = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // Marks the top of the reply being streamed, so a long reply can't scroll its own start away.
  const replyTop = useRef<HTMLDivElement>(null);
  // Desktop's side rail, kept fitted below the session header.
  const { rail, head } = useFitRail(wide && Boolean(detail.data), detail.data?.note?.summary_md);
  const assistantName = useProfile().data?.assistant_name || "Eddy";
  const people = usePeople();
  const dictation = useDictation();
  const player = usePlayer();
  // Ended while on the page: the note goes after the conversation, where the user is looking.
  const [justEnded, setJustEnded] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useDeleteSession();

  const messages = detail.data?.messages ?? [];
  const ended = Boolean(detail.data?.session.ended_at);
  // The note is being written in the background; the conversation is closed meanwhile.
  const closing = !ended && (end.isPending || Boolean(detail.data?.note_pending));

  const composer = useComposer(id);
  const stream = useSessionStream(id, detail.data, composer);
  const { pending, hiddenFrom, liveContext } = stream;
  const canEnd = !pending && !closing && messages.some((m) => m.role === "user");
  const endSession = () => end.mutate(undefined, { onSuccess: () => (setJustEnded(true), setConfirmEnd(false)) });
  const voice = useSessionVoice({
    ended,
    onSpoken: stream.heard,
    onDictated: composer.append,
    assistantName,
    canEnd,
    onEnd: endSession,
    settleInterruption: stream.settleInterruption,
  });
  const phrases = commandPhrases(assistantName);
  // Shown once per browser, the first time the mic listens in a session.
  const [tipSeen, setTipSeen] = useState(() => localStorage.getItem(COMMANDS_TIP_KEY) === "1");
  const showEnd = (confirmEnd || voice.endArmed) && !closing && !ended;

  // A live session takes the whole phone screen: the tab bar hides (see index.css) and the header has a back button.
  useEffect(() => {
    if (ended) return;
    document.documentElement.dataset.immersive = "";
    return () => void delete document.documentElement.dataset.immersive;
  }, [ended]);

  // Back from a questionnaire Eddy offered: reply to it once, then forget it so a reload doesn't repeat it.
  const location = useLocation();
  useEffect(() => {
    const action = (location.state as { cardAction?: CardEvent } | null)?.cardAction;
    if (!action) return;
    stream.tellCard(action);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const noteText = detail.data?.note?.summary_md;
  // Live sessions follow the newest message while you're at the bottom; scrolling up to reread
  // stops that until you come back down or send. An ended one opens at the top, on its note.
  // Jumps are instant: a smooth scroll per streamed chunk stacks up and shakes on phones.
  const following = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const el = document.documentElement;
      following.current = el.scrollHeight - (window.scrollY + window.innerHeight) < 120;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // Jump to the bottom on opening a session, on sending and when the note arrives; not when a reply
  // lands, since it is already on screen where it streamed.
  const loaded = messages.length > 0;
  useEffect(() => {
    if (ended && !justEnded) return void window.scrollTo({ top: 0 });
    following.current = true;
    bottom.current?.scrollIntoView();
  }, [ended, loaded, justEnded && noteText]);
  // Only on sending: when the reply is stored, pending clears and must not scroll.
  useEffect(() => {
    if (!pending?.user) return;
    following.current = true;
    bottom.current?.scrollIntoView();
  }, [pending?.user]);
  useEffect(() => {
    const el = column.current;
    if (!el || (ended && !justEnded)) return;
    // Any growth (streamed text, a card, a picture loading) keeps the bottom in view, until a long
    // reply would push its first line under the header: then it stays put there for reading.
    const ro = new ResizeObserver(() => {
      if (!following.current) return;
      bottom.current?.scrollIntoView();
      const top = replyTop.current?.getBoundingClientRect().top;
      const headBottom = head.current?.getBoundingClientRect().bottom ?? 0;
      if (top !== undefined && top < headBottom + 8) {
        window.scrollBy(0, top - headBottom - 8);
        following.current = false;
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
    // isLoading: the column only mounts once the session has loaded.
  }, [ended, justEnded, head, detail.isLoading]);

  /**
   * Undo takes back the user's latest run of messages and Eddy's reply to them. In Talk mode listening
   * goes on and the next thing said gets a fresh reply; in Type mode the words go back in the draft to rework.
   */
  function undoGroup(texts: string[], latest: string, from: number | null) {
    stream.undo(latest, from);
    if (voice.talk) return;
    composer.append(texts.join(" "));
    voice.setFocusBox(true);
  }

  // The bar's "N waiting" shows only while a waiting card is scrolled out of sight; ones on screen need no pointer.
  const waitingHidden = useAnyOutOfView("[data-waiting]", !wide);
  if (detail.isLoading || detail.error) return <Status loading={detail.isLoading} error={detail.error} />;
  const { session, note, commitments, goals, suggestions } = detail.data!;
  const offers = detail.data!.offers ?? [];
  const shown = hiddenFrom === null ? messages : messages.filter((m) => m.id < hiddenFrom);
  const exs = exchanges(shown, commitments, goals, suggestions, offers);
  const personName = (id: number) => people.data?.find((p) => p.id === id)?.name;
  const lastReplyId = messages.filter((m) => m.role === "assistant" && m.text).at(-1)?.id;
  // Messages shown as bubbles. A time sits under the last of each run from the same side.
  const said = shown.filter((m) => m.text && !m.cue);
  const timed = new Set(said.filter((m, i) => said[i + 1]?.role !== m.role).map((m) => m.id));
  // Undo sits on the newest thing the user said and takes back their whole latest run, Eddy's reply with it.
  const storedRun = !pending || said.at(-1)?.role === "user" ? lastRun(said) : [];
  const pendingSaid = pending ? [pending.user, ...pending.joins.map((j) => j.text)].filter(Boolean) : [];
  const runTexts = [...storedRun.map((m) => m.text), ...pendingSaid];
  const canUndo = !ended && !closing && hiddenFrom === null && runTexts.length > 0;
  const undoRun = () => undoGroup(runTexts, runTexts.at(-1)!, storedRun[0]?.id ?? null);
  const lastJoin = pending?.joins.at(-1)?.text;
  // Cards still waiting for a decision, for the bar's "N waiting" on a phone or tablet. Offers (voice,
  // rating, questionnaire) have no decided state, so they'd never leave the count; they're left out.
  const stored = proposals(commitments, goals, suggestions);
  // Proposals still streaming in that aren't stored yet.
  const fresh = pending ? proposals(newOnly(pending.commitments, commitments), newOnly(pending.goals, goals), newOnly(pending.suggestions, suggestions)) : [];
  const waitingCount = [...stored, ...fresh].filter((p) => p.item.status === "proposed").length;
  // Cards waiting for a decision: inline under the conversation on a phone, in the rail on a desktop.
  // On a desktop the ones already stored in the session move here from their exchange too.
  const railCard = (p: Proposal, prefix = "") => (
    <RailCard key={prefix + proposalId(p)} id={proposalId(p)}>
      <ProposalCard p={p} />
    </RailCard>
  );
  const railWaiting = [
    ...(wide ? stored.filter((p) => p.item.status === "proposed").map((p) => railCard(p)) : []),
    ...(wide && !ended ? offers.map((o) => <OfferCard key={`o${o.id}`} offer={o} sessionId={id} />) : []),
    ...fresh.map((p) => railCard(p, "p")),
    ...(pending?.offers.filter((o) => !offers.some((x) => x.id === o.id)).map((o) => <OfferCard key={`po${o.id}`} offer={o} sessionId={id} />) ?? []),
  ];
  const waiting = <>{railWaiting}</>;
  // In Talk the box is tucked away, unless there's text or a file waiting to send.
  const composerOpen = !voice.micOn || composer.draft !== "" || composer.attached.length > 0;
  return (
    <CardActionsProvider value={stream.tellCard}>
      {/* Live, the column fills the screen so the bar sits at its bottom (125px: the footer's 40px margin, its 61px height with the 44px link,
          and main's 24px padding below it; any more and a short thread scrolls, sliding its first line under the header),
          and the header sits flush at the top (-mt-6 cancels main's top padding; on phones the brand bar hides, see index.css). */}
      <div ref={column} className={`flex flex-col gap-4 ${ended ? "" : "-mt-6 min-h-[calc(100dvh-var(--topbar-h)-125px)]"}`}>
        <header
          ref={head}
          data-session-head
          className="sticky top-[var(--topbar-h,0px)] z-10 -mx-(--gutter) flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-(--gutter) pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:pt-2"
        >
          <button
            type="button"
            aria-label="Back"
            // Back where you came from, or Home when the session was opened directly.
            onClick={() => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate("/"))}
            className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-water-soft md:hidden"
          >
            <Icon name="back" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{session.title || "Session"}</h1>
            <p className="text-xs text-muted">
              {headerWhen(session.started_at)}
              {detail.data!.debrief && (
                <>
                  {" · "}
                  <Link to={`/history/${detail.data!.debrief.id}`} className={textLinkClass}>
                    Debrief: {detail.data!.debrief.title}
                  </Link>
                </>
              )}
            </p>
          </div>
          {!ended ? (
            <Button
              variant="ghost"
              className="shrink-0"
              disabled={!canEnd}
              aria-expanded={showEnd}
              onClick={() => (setConfirmEnd(!showEnd), voice.disarm(), setConfirmDelete(false))}
            >
              {closing ? "Writing note…" : "End"}
            </Button>
          ) : null}
          {/* An icon, so End reads as the main action; deleting asks first, in a red card unlike End's. */}
          <IconAction
            icon="trash"
            boxed
            label="Delete session"
            disabled={closing}
            onClick={() => (setConfirmDelete(!confirmDelete), setConfirmEnd(false), voice.disarm())}
          />
          {showEnd && (
            <Card className="basis-full space-y-2">
              <p className="text-sm">End this session? Eddy will write the session note, and you can't add to it afterwards.</p>
              {voice.endArmed ? (
                <p className="text-sm text-muted">Or say “{phrases.confirmEnd}”. Anything else keeps the session going.</p>
              ) : (
                voice.micOn && <p className="text-sm text-muted">Next time you can also say “{phrases.end}”.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => (voice.disarm(), endSession())}>End and write the note</Button>
                <Button variant="ghost" onClick={() => (setConfirmEnd(false), voice.disarm())}>
                  Keep talking
                </Button>
              </div>
            </Card>
          )}
          {confirmDelete && !closing && (
            <Card className="basis-full space-y-2 border-danger!">
              <CardTitle className="flex items-center gap-2 text-danger!">
                <Icon name="trash" className="h-4 w-4" />
                Delete this session?
              </CardTitle>
              <p className="text-sm">Its messages and note are erased for good.{!ended && " To keep them, use End instead."}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" onClick={() => (del.mutate(id), navigate("/sessions"))}>
                  Delete session
                </Button>
                <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
              </div>
            </Card>
          )}
        </header>
        <Status error={end.error} />
        {detail.data?.note_error && !closing && !ended && <p className="text-sm text-danger">{detail.data.note_error}</p>}
        <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] lg:gap-8">
          <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4">
            {note && !justEnded && !wide && <NoteCard note={note} foldOnMobile />}

            {messages.length === 0 && !pending && (
              <p className="text-muted">Start wherever you like. What happened, how you're feeling, what keeps coming back.</p>
            )}

            {exs.map((ex, i) => (
              <Fragment key={ex.messages[0].id}>
                {i > 0 && <Divider label={dividerLabel(exs[i - 1], ex)} />}
                {ex.messages.map((m, j) => (
                  <Bubble
                    key={m.id}
                    id={m.id}
                    role={m.role}
                    text={m.text}
                    attachments={detail.data?.attachments[m.id]}
                    tools={m.tool_notes}
                    // The name sits over the first of Eddy's replies with text in each exchange.
                    label={
                      m.role === "assistant" && m.text && !ex.messages.slice(0, j).some((x) => x.role === "assistant" && x.text) ? assistantName : undefined
                    }
                    speakable={!ended && m.id === lastReplyId && !pending}
                    time={timed.has(m.id) ? clock(m.created_at) : undefined}
                    onUndo={canUndo && pendingSaid.length === 0 && m.id === storedRun.at(-1)?.id ? undoRun : undefined}
                  />
                ))}
                {/* Cards Eddy proposed line up under Eddy's replies, part of the same turn. */}
                <div className="flex max-w-full flex-col gap-4 empty:hidden sm:mr-[15%]">
                  {proposals(ex.commitments, ex.goals, ex.suggestions).map((p) =>
                    p.item.status === "proposed" ? (
                      wide ? (
                        <CardMarker key={proposalId(p)} target={proposalId(p)} label={proposalLabel(p, personName)} />
                      ) : (
                        railCard(p)
                      )
                    ) : p.kind === "s" ? (
                      <ProposalCard key={proposalId(p)} p={p} />
                    ) : (
                      <Folded key={proposalId(p)} label={proposalLabel(p, personName)}>
                        <ProposalCard p={p} />
                      </Folded>
                    ),
                  )}
                  {!ended && !wide && ex.offers.map((o) => <OfferCard key={o.id} offer={o} sessionId={id} />)}
                </div>
              </Fragment>
            ))}
            {pending?.user && <Bubble role="user" text={pending.user} onUndo={canUndo && !lastJoin ? undoRun : undefined} />}
            {/* Pulled up by the column's gap, so the marker adds no space between two of the user's bubbles. */}
            {pending && <div ref={replyTop} className="-mt-4" />}
            {pending &&
              replyParts(pending).map((part, i, all) =>
                part.tool ? (
                  <ToolLine key={i} text={part.text} />
                ) : part.user ? (
                  <Bubble key={i} role="user" text={part.text} onUndo={canUndo && part.text === lastJoin ? undoRun : undefined} />
                ) : (
                  <Bubble
                    key={i}
                    role="assistant"
                    text={part.text}
                    label={all.findIndex((x) => !x.tool && !x.user) === i ? assistantName : undefined}
                    speakable={!ended && !all.slice(i + 1).some((x) => !x.tool && !x.user)}
                    streaming
                  />
                ),
              )}
            {wide && pending && (
              <div className="flex flex-col gap-1 empty:hidden">
                {proposals(pending.commitments, pending.goals, pending.suggestions).map((p) => (
                  <CardMarker key={`p${proposalId(p)}`} target={proposalId(p)} label={proposalLabel(p, personName)} />
                ))}
              </div>
            )}
            {pending?.error && <p className="text-sm text-danger">{pending.error}</p>}
            {player.phase === "error" && player.key.startsWith("reply-") && (
              <p className="text-sm text-danger">Couldn't read the reply aloud: {player.message}</p>
            )}
            {!wide && waiting}

            {note && justEnded && !wide && <NoteCard note={note} />}
            {closing && (
              <Card className="bg-water-soft/50">
                <p className="font-medium">Writing the session note…</p>
                <p className="text-sm text-muted">This takes a minute. You can leave; it'll be here when it's done.</p>
              </Card>
            )}

            <div ref={bottom} />

            {voice.paused && !closing && (
              <Card className="flex flex-wrap items-center gap-3 bg-water-soft/50">
                <p className="text-sm">Paused. Say “{phrases.resume}”, or</p>
                <Button onClick={voice.resume}>Resume</Button>
              </Card>
            )}
            {voice.micOn && !voice.paused && !tipSeen && !closing && (
              <Card className="space-y-2">
                <p className="text-sm">
                  Voice commands: “{phrases.pause}” · “{phrases.resume}” · “{phrases.end}”. Say each on its own; inside a longer sentence it's just part of what
                  you're saying.
                </p>
                <Button variant="ghost" onClick={() => (localStorage.setItem(COMMANDS_TIP_KEY, "1"), setTipSeen(true))}>
                  Got it
                </Button>
              </Card>
            )}

            {!ended && !closing && (
              <SessionBar
                state={barState(dictation, player, pending, voice.paused)}
                // In Talk the mic listens; in Type, Dictate in the box is the one mic button.
                mode={voice.status?.dictation ? voice.mode : null}
                onMode={voice.setMode}
                composerOpen={composerOpen}
                attach={<AttachButton composer={composer} />}
                attachInMore={narrow}
                context={ended ? null : (liveContext ?? detail.data?.context ?? null)}
                waiting={!wide && waitingCount > 0 ? { count: waitingCount, onReview: reviewNext, show: waitingHidden } : null}
                settings={voice.hasVoice && voice.status ? <VoiceControls status={voice.status} showMode={false} /> : null}
              >
                <SessionComposer
                  composer={composer}
                  narrow={narrow}
                  micOn={voice.micOn}
                  dictation={Boolean(voice.status?.dictation)}
                  focusBox={voice.focusBox}
                  busy={Boolean(pending)}
                  onSend={() => void stream.send()}
                />
              </SessionBar>
            )}
          </div>
          {wide && (
            <aside ref={rail} className="sticky space-y-4 self-start overflow-y-auto pb-4">
              {note && <NoteCard note={note} />}
              {railWaiting.length > 0 && (
                <section className="space-y-3">
                  <SectionHead title="Waiting for you" />
                  {waiting}
                </section>
              )}
              {!note && railWaiting.length === 0 && (
                <p className="text-sm text-muted">
                  Commitments, goals, profile updates and changes to commitments that Eddy suggests collect here for you to accept, edit or dismiss.
                </p>
              )}
            </aside>
          )}
        </div>
      </div>
    </CardActionsProvider>
  );
}

/**
 * Keeps the sticky rail just below the session header and no taller than the
 * space from there to the bottom of the window or of the page content, whichever
 * comes first. Taller, and sticky slides it up under the header as the footer
 * scrolls into view, hiding the top of the note.
 */
function useFitRail(on: boolean, note: string | undefined) {
  const rail = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
  // The note goes in above whatever the rail was scrolled to; start it at its first line.
  useEffect(() => {
    if (note && rail.current) rail.current.scrollTop = 0;
  }, [note]);
  useEffect(() => {
    const el = rail.current;
    const header = head.current;
    const box = el?.parentElement;
    if (!on || !el || !header || !box) return;
    const gap = 16;
    const fit = () => {
      const top = parseFloat(getComputedStyle(header).top) + header.offsetHeight + gap;
      const bottom = Math.min(window.innerHeight, box.getBoundingClientRect().bottom) - gap;
      el.style.top = `${top}px`;
      // Until it sticks, the rail sits lower than top.
      el.style.maxHeight = `${Math.max(bottom - Math.max(top, el.getBoundingClientRect().top), 160)}px`;
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(header);
    sizes.observe(box);
    window.addEventListener("scroll", fit, { passive: true });
    window.addEventListener("resize", fit);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
    };
  }, [on]);
  return { rail, head };
}

/** What the session is doing right now, most urgent first; null when there's nothing to show. */
function barState(d: DictationState, p: PlayerState, pending: Pending | null, paused: boolean): BarState | null {
  const composerMic = d.owner === "composer";
  // Paused, the mic only listens for the resume phrase: what it hears isn't news.
  if (paused && composerMic && d.phase !== "error") return { label: "Paused", tone: "idle" };
  if (composerMic && d.phase === "recording") return { label: "Hearing you…", tone: "live" };
  if (composerMic && d.phase === "transcribing") return { label: "Transcribing…", tone: "busy" };
  if (p.phase === "playing") return { label: "Speaking", tone: "speak" };
  if (p.phase === "loading") return { label: "Getting ready to speak…", tone: "busy" };
  if (pending && !pending.error) return { label: pending.reply ? "Replying…" : "Thinking…", tone: "busy" };
  if (composerMic && d.phase === "error") return { label: d.error || "Mic error", tone: "error" };
  if (composerMic && d.notice) return { label: d.notice, tone: "error" };
  if (composerMic && d.phase === "starting") return { label: "Starting mic…", tone: "busy" };
  if (composerMic && d.phase === "listening") return { label: "Listening", tone: "idle" };
  return null;
}

/** "6:52 PM". */
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** The user's latest run of messages: everything they said since Eddy's reply before it. */
function lastRun(said: Message[]): Message[] {
  let end = said.length - 1;
  while (end >= 0 && said[end].role !== "user") end--;
  let start = end;
  while (start > 0 && said[start - 1].role === "user") start--;
  return end < 0 ? [] : said.slice(start, end + 1);
}

/** "Dec 4 · 6:52 PM", with the year only when it isn't this year, so it fits a phone's header on one line. */
function headerWhen(iso: string) {
  const t = new Date(iso);
  const day = t.toLocaleDateString(undefined, { month: "short", day: "numeric", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  return `${day} · ${t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

const isNarrow = () => window.matchMedia("(max-width: 639px)").matches;

/** The session note. foldOnMobile: on a phone, show only its first line until opened, so the conversation stays in view. */
function NoteCard({ note, foldOnMobile = false }: { note: Note; foldOnMobile?: boolean }) {
  const skillTitle = useSkillTitle();
  // Older notes could name techniques from outside the library; only slugs link to a skill.
  const skills = note.skills_discussed.filter((s) => /^[a-z0-9-]+$/.test(s));
  const [folded, setFolded] = useState(() => foldOnMobile && isNarrow());
  if (folded)
    return (
      <Card className="bg-water-soft/50">
        <SectionHead title="Session note" className="mb-1" />
        <p className="text-sm">{firstSentence(note.summary_md)}</p>
        {note.themes.length > 0 && <p className="mt-1 text-xs text-muted">{note.themes.join(" · ")}</p>}
        <ShowMore open={false} onToggle={() => setFolded(false)} className="mt-1">
          Read note
        </ShowMore>
      </Card>
    );
  return (
    <Card className="bg-water-soft/50">
      <SectionHead title="Session note" className="mb-1" />
      <Markdown>{note.summary_md}</Markdown>
      {note.themes.length > 0 && <p className="mt-2 text-sm text-muted">Themes: {note.themes.join(", ")}</p>}
      {note.feelings.length > 0 && (
        <p className="text-sm text-muted">
          Feelings: {note.feelings.map((f) => `${f.name}${f.about ? ` about ${f.about}` : ""} (${f.rated ? "" : "~"}${f.intensity}/10)`).join(", ")}
        </p>
      )}
      {skills.length > 0 && (
        <p className="text-sm text-muted">
          Skills:{" "}
          {skills.map((s, i) => (
            <span key={s}>
              {i > 0 && ", "}
              <Link className={textLinkClass} to={`/library/${s}`}>
                {skillTitle(s)}
              </Link>
            </span>
          ))}
        </p>
      )}
    </Card>
  );
}

function Divider({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <div className="flex items-center gap-3 text-xs text-muted">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** A time label when there was a long pause between two exchanges, with the date if the day changed. */
function dividerLabel(prev: Exchange, ex: Exchange): string | null {
  const a = new Date(prev.messages[prev.messages.length - 1].created_at);
  const b = new Date(ex.messages[0].created_at);
  if (b.getTime() - a.getTime() < DIVIDER_GAP_MS) return null;
  const time = b.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return a.toDateString() === b.toDateString() ? time : `${formatDate(ex.messages[0].created_at)}, ${time}`;
}

/** One message. You: solid teal on the right. Eddy: an outlined card on the left, named above its first reply in an exchange. */
function Bubble({
  id,
  role,
  text,
  label,
  speakable = false,
  attachments,
  streaming,
  tools,
  time,
  onUndo,
}: {
  id?: number;
  role: "user" | "assistant";
  text: string;
  label?: string;
  speakable?: boolean;
  attachments?: Attachment[];
  streaming?: boolean;
  tools?: string[];
  /** When it was said, shown under the bubble. */
  time?: string;
  /** Takes back the user's latest run of messages; shown under the newest one. */
  onUndo?: () => void;
}) {
  if (role === "user") {
    const only = attachments?.length && /^\(Attached: .*\)$/.test(text);
    return (
      <div className="flex max-w-[80%] flex-col items-end gap-1 self-end">
        {attachments?.map((a) => (
          <Link key={a.document_id} to={`/history/${a.document_id}`} title={`Open ${a.title}`}>
            {a.has_image ? (
              <img src={`/api/documents/${a.document_id}/image`} alt={a.title} className="max-h-60 rounded-2xl border border-line" />
            ) : (
              <span className="inline-flex min-h-9 items-center rounded-full border border-line bg-card px-3 text-sm">{a.title}</span>
            )}
          </Link>
        ))}
        {!only && <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-water px-4 py-2 text-on-water">{text}</div>}
        {(time || onUndo) && (
          <div className="flex items-center gap-1 text-xs text-muted">
            {onUndo && (
              <button type="button" onClick={onUndo} className="inline-flex min-h-11 items-center rounded-lg px-2 font-medium text-water hover:bg-water-soft">
                Undo
              </button>
            )}
            {time && <span className="px-1">{time}</span>}
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      {text && (
        <div className="max-w-[85%] self-start">
          {label && <p className="mb-1 pl-1 text-xs font-medium text-muted">{label}</p>}
          <div className="rounded-2xl rounded-bl-md border border-line bg-card px-4 py-1 [&_.prose-eddystone>:first-child]:mt-2 [&_.prose-eddystone>:last-child]:mb-2">
            {streaming ? <StreamingText text={text} /> : <Markdown>{text}</Markdown>}
            {speakable && (id !== undefined || streaming) && (
              <div className="-mt-1 mb-1 flex justify-end empty:hidden">
                {/* Read-aloud of the latest reply runs as reply-…, so that run is this bubble's too. A reply still arriving only offers Stop. */}
                <SpeakButton id={streaming ? "reply-arriving" : `m${id}`} text={text} alsoPrefix="reply-" stopOnly={streaming} />
              </div>
            )}
          </div>
          {time && <p className="mt-1 pl-1 text-xs text-muted">{time}</p>}
        </div>
      )}
      {tools?.map((t, i) => (
        <ToolLine key={i} text={t} />
      ))}
    </>
  );
}

/** Tool lines that name library entries by title, after this prefix. */
const LIBRARY_NOTE = /^(Found in|Read from) the library: /;

/** What a tool did during a reply ("Found in the library: …"), between the text before and after it. Library titles link to their entries. */
function ToolLine({ text }: { text: string }) {
  const lib = useLibrary();
  const prefix = LIBRARY_NOTE.exec(text)?.[0];
  if (!prefix || !lib.data) return <p className="pl-1 text-xs text-muted">{text}</p>;
  // Longest titles first, so one title inside another links the longer one.
  const entries = [...lib.data].sort((a, b) => b.title.length - a.title.length);
  const parts: ReactNode[] = [prefix];
  let rest = text.slice(prefix.length);
  while (rest) {
    const at = entries
      .map((e) => ({ e, i: rest.indexOf(e.title) }))
      .filter((m) => m.i >= 0)
      .sort((a, b) => a.i - b.i)[0];
    if (!at) {
      parts.push(rest);
      break;
    }
    if (at.i > 0) parts.push(rest.slice(0, at.i));
    parts.push(
      <Link key={parts.length} to={`/library/${at.e.slug}`} className={textLinkClass}>
        {at.e.title}
      </Link>,
    );
    rest = rest.slice(at.i + at.e.title.length);
  }
  return <p className="pl-1 text-xs text-muted">{parts}</p>;
}

/** The streaming reply cut at each tool line, in the order they came. */
function replyParts(p: Pending): { text: string; tool?: boolean; user?: boolean }[] {
  const out: { text: string; tool?: boolean; user?: boolean }[] = [];
  let from = 0;
  // Tool lines and joined words in the order they came; a stable sort keeps that order at equal offsets.
  const marks = [...p.tools.map((t) => ({ ...t, user: false })), ...p.joins.map((j) => ({ ...j, user: true }))].sort((a, b) => a.at - b.at);
  for (const t of marks) {
    const before = p.reply.slice(from, t.at).trim();
    if (before) out.push({ text: before });
    out.push(t.user ? { text: t.text, user: true } : { text: t.text, tool: true });
    from = Math.max(from, t.at);
  }
  const rest = p.reply.slice(from).trim();
  if (rest) out.push({ text: rest });
  return out;
}

/**
 * A reply still arriving. Finished paragraphs are parsed once and left alone (the compiler keeps
 * that element stable); only the paragraph being written re-renders as text comes in.
 */
function StreamingText({ text }: { text: string }) {
  const shown = useSmoothText(text);
  const cut = shown.lastIndexOf("\n\n");
  if (cut < 0) return <Markdown>{shown}</Markdown>;
  return (
    <>
      <Markdown>{shown.slice(0, cut)}</Markdown>
      <Markdown>{shown.slice(cut + 2)}</Markdown>
    </>
  );
}

// Notes and pictures one message can carry (the API's limit).

type Exchange = { messages: Message[]; commitments: Commitment[]; goals: Goal[]; suggestions: Suggestion[]; offers: Offer[] };

/**
 * Groups messages into exchanges (a user message and the replies after it) and puts each card
 * under the exchange it was proposed in: the last one whose user message came before the card.
 * A cue (deciding on cards) has no bubble but starts a new exchange, so the reply to a decision
 * comes after the decided cards rather than above them.
 */
function exchanges(messages: Message[], commitments: Commitment[], goals: Goal[], suggestions: Suggestion[], offers: Offer[]): Exchange[] {
  const out: (Exchange & { at: number })[] = [];
  // When the last cue came, if no message has followed it yet; cards Eddy proposes in reply to it are homed from then.
  let cueAt: number | null = null;
  for (const m of messages) {
    if (m.cue) {
      cueAt = Date.parse(m.created_at);
      continue;
    }
    if (m.role === "user" || cueAt !== null || out.length === 0)
      out.push({
        at: m.role === "user" ? Date.parse(m.created_at) : (cueAt ?? Date.parse(m.created_at)),
        messages: [],
        commitments: [],
        goals: [],
        suggestions: [],
        offers: [],
      });
    cueAt = null;
    out[out.length - 1].messages.push(m);
  }
  const home = (createdAt: string) => {
    const t = Date.parse(createdAt);
    for (let i = out.length - 1; i > 0; i--) if (out[i].at <= t) return out[i];
    return out[0];
  };
  if (out.length > 0) {
    commitments.forEach((c) => home(c.created_at).commitments.push(c));
    goals.forEach((g) => home(g.created_at).goals.push(g));
    suggestions.forEach((sg) => home(sg.created_at).suggestions.push(sg));
    offers.forEach((o) => home(o.created_at).offers.push(o));
  }
  return out;
}

const commitmentLabel = (c: Commitment) =>
  ({ active: "Commitment", done: "Done", dropped: "Dropped", proposed: "Suggested", later: "Later" })[c.status] +
  `: ${c.description}` +
  (c.status === "active" && c.due_on ? ` (due ${formatDayTime(c.due_on, c.due_time)})` : "");

const suggestionLabel = (sg: Suggestion, personName: (id: number) => string | undefined) => {
  const name = typeof sg.fields?.name === "string" ? sg.fields.name : "";
  switch (sg.kind) {
    case "about":
      return "Suggested for About me";
    case "timeline":
      return `Suggested for your timeline: ${sg.title}`;
    case "identity":
      return "Suggested for your profile";
    case "term":
      return `Suggested for the glossary: ${typeof sg.fields?.term === "string" ? sg.fields.term : "a term"}`;
    case "commitment":
      return sg.fields?.status ? "Suggested: close out a commitment" : "Suggested: update a commitment";
    default:
      return sg.person_id ? `Suggested update to ${personName(sg.person_id) ?? "someone in people"}` : `Suggested: add ${name || "someone"} to people`;
  }
};

/** Scrolls to the next waiting card out of sight below the middle of the screen, else the first out of sight. */
function reviewNext() {
  const all = [...document.querySelectorAll<HTMLElement>("[data-waiting]")];
  const hidden = all.filter(outOfView);
  const next = hidden.find((el) => el.getBoundingClientRect().top > window.innerHeight / 2) ?? hidden[0] ?? all[0];
  if (next) flash(next);
}

/** A card Eddy proposed. kind is the letter in its element id (card-c12). */
type Proposal = { kind: "c"; item: Commitment } | { kind: "g"; item: Goal } | { kind: "s"; item: Suggestion };

/** Commitments, then goals, then profile suggestions, the order they're shown in. */
const proposals = (commitments: Commitment[], goals: Goal[], suggestions: Suggestion[]): Proposal[] => [
  ...commitments.map((item) => ({ kind: "c" as const, item })),
  ...goals.map((item) => ({ kind: "g" as const, item })),
  ...suggestions.map((item) => ({ kind: "s" as const, item })),
];

/** Items of a pending reply that aren't stored yet. */
const newOnly = <T extends { id: number }>(pending: T[], stored: T[]) => pending.filter((p) => !stored.some((x) => x.id === p.id));

const proposalId = (p: Proposal) => `card-${p.kind}${p.item.id}`;

function proposalLabel(p: Proposal, personName: (id: number) => string | undefined) {
  if (p.kind === "c") return commitmentLabel(p.item);
  if (p.kind === "g") return goalLabel(p.item);
  return suggestionLabel(p.item, personName);
}

function ProposalCard({ p }: { p: Proposal }) {
  if (p.kind === "c") return <CommitmentCard commitment={p.item} />;
  if (p.kind === "g") return <GoalCard goal={p.item} />;
  return <SuggestionCard suggestion={p.item} />;
}

/** On a desktop a waiting card sits in the rail; this line marks where Eddy suggested it and takes you to it. */
function CardMarker({ target, label }: { target: string; label: string }) {
  function show() {
    const el = document.getElementById(target);
    if (el) flash(el);
  }
  return (
    <button type="button" onClick={show} className="min-h-11 self-start pl-1 text-left text-sm text-muted hover:underline">
      {label} · <span className="text-water">Review →</span>
    </button>
  );
}

function RailCard({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <div id={id} data-waiting className="scroll-mt-24 rounded-xl transition-shadow">
      {children}
    </div>
  );
}

const goalLabel = (g: Goal) => ({ active: "Goal", achieved: "Achieved", dropped: "Dismissed goal", proposed: "Suggested goal" })[g.status] + `: ${g.title}`;

/** A card the user has already acted on, shown as one line until clicked. */
function Folded({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="space-y-1">
      {children}
      <ShowMore open onToggle={() => setOpen(false)}>
        Hide
      </ShowMore>
    </div>
  ) : (
    <ShowMore open={false} onToggle={() => setOpen(true)} className="self-start text-left">
      ✓ {label}
    </ShowMore>
  );
}
