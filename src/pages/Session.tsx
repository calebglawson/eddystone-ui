import { Fragment, useEffect, useEffectEvent, useRef, useState } from "react";
import { DictatedTextarea, DictationButton } from "../components/Dictation";
import { insertAt } from "../lib/text";
import { useSmoothText } from "../lib/useSmoothText";
import { SpeakButton } from "../components/SpeakButton";
import { SessionBar, type BarState } from "../components/SessionBar";
import { VoiceControls } from "../components/VoiceControls";
import { defaultVoiceMode, readAloudVoice, type VoiceMode } from "../voice/prefs";
import { usePrefs, useUpdateSettings } from "../lib/settings";
import { warm } from "../voice/api";
import { bargeIns, cancel, dictationState, interruptions, setHandsFree, startOnce, type DictationState } from "../voice/dictation";
import { useWakeLock } from "../voice/wakeLock";
import { useDictation, usePlayer, useVoiceStatus } from "../voice/hooks";
import { begin, end as endSpeech, flush as flushSpeech, playedMs, playerState, push, stopSpeaking, stopSpeakingReply, type PlayerState } from "../voice/player";
import { markFirstText } from "../voice/timing";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/icons";
import { useNarrow, useWide } from "../lib/useMedia";
import { Disconnected, discardReply, joinReply, resumeStream, streamGreeting, streamMessage, streamReaction } from "../api/client";
import { CardActionsProvider, type CardEvent } from "../lib/cardActions";
import { flash } from "../lib/focus";
import { outOfView, useAnyOutOfView } from "../lib/useOutOfView";
import { keys, useDeleteSession, useEndSession, usePeople, useProfile, useSession, useSkillTitle, useUploadDocuments } from "../api/queries";
import { deferDelete } from "../lib/undo";
import type { Attachment, Commitment, ContextUse, Goal, Message, Offer, ProfileSuggestion, Note, SessionDetail, StreamEvent } from "../api/types";
import { CommitmentCard } from "../components/CommitmentCard";
import { GoalCard } from "../components/GoalCard";
import { OfferCard } from "../components/OfferCard";
import { SuggestionCard } from "../components/SuggestionCard";
import { Button, Card, IconAction, Markdown, SectionHead, ShowMore, Status } from "../components/ui";
import { firstSentence, formatDate, formatDayTime, localToday } from "../format";

type Pending = {
  user: string;
  reply: string;
  commitments: Commitment[];
  goals: Goal[];
  suggestions: ProfileSuggestion[];
  offers: Offer[];
  // Tool lines, each at the length the reply had when the tool ran, so they show in order between its text.
  tools: { text: string; at: number }[];
  // Words the user said mid-reply that joined it, each at the length the reply had then.
  joins: { text: string; at: number }[];
  error?: string;
};

// Read-aloud time after which talking over a reply stops the audio but keeps the reply.
const KEEP_REPLY_AFTER_MS = 10_000;
const WARM_EVERY_MS = 5 * 60_000;
// A pause this long between exchanges gets a time divider in the transcript.
const DIVIDER_GAP_MS = 10 * 60_000;

const postDiscard = (id: number, text: string, undo: boolean) => discardReply(id, text, undo).catch(() => {});

const emptyPending = (user = ""): Pending => ({ user, reply: "", commitments: [], goals: [], suggestions: [], offers: [], tools: [], joins: [] });
// Reattach attempts after a dropped connection, with a growing pause between them.
const RESUME_TRIES = 5;

/** Folds one reply event into what's shown while the reply comes in. */
function apply(p: Pending, ev: StreamEvent): Pending {
  switch (ev.type) {
    case "text":
      return { ...p, reply: p.reply + ev.text };
    case "commitment":
      return { ...p, commitments: [...p.commitments, ev.commitment] };
    case "goal":
      return { ...p, goals: [...p.goals, ev.goal] };
    case "suggestion":
      return { ...p, suggestions: [...p.suggestions, ev.suggestion] };
    case "offer":
      return { ...p, offers: [...p.offers, ev.offer] };
    case "error":
      return { ...p, error: ev.text };
    case "tool":
      return { ...p, tools: [...p.tools, { text: ev.text, at: p.reply.length }] };
    case "joined":
      return { ...p, joins: [...p.joins, { text: ev.text, at: p.reply.length }] };
    case "rewind": {
      if (!p.reply.endsWith(ev.text)) return p;
      const reply = p.reply.slice(0, p.reply.length - ev.text.length);
      return { ...p, reply, tools: p.tools.map((t) => ({ ...t, at: Math.min(t.at, reply.length) })) };
    }
    default:
      return p;
  }
}

/** Resolves once the page is visible and online again (a locked phone, a dropped network), or the signal aborts. */
function backInView(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (signal.aborted || (!document.hidden && navigator.onLine)) {
        document.removeEventListener("visibilitychange", check);
        window.removeEventListener("online", check);
        signal.removeEventListener("abort", check);
        resolve();
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    signal.addEventListener("abort", check);
    check();
  });
}

const isNetworkError = (e: unknown) => e instanceof Disconnected || e instanceof TypeError;
const draftKey = (id: number) => `eddystone.draft.${id}`;
// With a mouse and keyboard, Enter sends (Shift+Enter for a new line); on touch, Enter is a new line.
const enterSends = () => window.matchMedia("(pointer: fine)").matches;

export default function SessionPage() {
  const id = Number(useParams().id);
  const qc = useQueryClient();
  // Eddy can decide cards and change settings when asked, so after a reply the lists those live in may have changed.
  const refreshCards = () => {
    for (const key of [
      keys.goals,
      keys.commitments,
      keys.suggestions,
      keys.reps,
      keys.ratings(id),
      keys.settings,
      keys.people,
      keys.glossary,
      keys.profile,
      keys.timeline,
    ])
      void qc.invalidateQueries({ queryKey: key });
  };
  const detail = useSession(id);
  const end = useEndSession(id);
  const navigate = useNavigate();
  // Desktop: cards waiting for a decision, and the note, sit in a side rail beside the conversation.
  const wide = useWide();
  const narrow = useNarrow();
  // The draft survives a reload or leaving the page, per session.
  const [draft, setDraft] = useState(() => localStorage.getItem(draftKey(id)) ?? "");
  // Files picked with + for the next message.
  const [attached, setAttached] = useState<File[]>([]);
  const upload = useUploadDocuments();
  const [pending, setPending] = useState<Pending | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // Marks the top of the reply being streamed, so a long reply can't scroll its own start away.
  const replyTop = useRef<HTMLDivElement>(null);
  // Desktop's side rail, kept fitted below the session header.
  const { rail, head } = useFitRail(wide && Boolean(detail.data));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const voice = useVoiceStatus();
  const assistantName = useProfile().data?.assistant_name || "Eddy";
  const people = usePeople();
  const dictation = useDictation();
  const player = usePlayer();
  const prefs = usePrefs();
  const chosenMode = prefs.voiceMode;
  const mode = chosenMode ?? defaultVoiceMode(voice.data);
  const updateSettings = useUpdateSettings();
  // The bar's Talk | Type switch saves the mode, so the next session starts the way this one was left.
  // Typing after switching focuses the box; a session that opens in Type doesn't pop up a phone keyboard.
  const [focusBox, setFocusBox] = useState(false);
  const setMode = (m: VoiceMode) => {
    updateSettings.mutate({ voice_mode: m });
    setFocusBox(m === "type");
  };
  // Talk: the mic listens and what you say sends when you stop. Type: Dictate fills the draft instead.
  const handsFree = mode === "talk";
  const autoSend = mode === "talk";
  const readAloud = prefs.readAloud;
  // Undo hides the messages it takes back (from this id on) until the session reloads without them.
  const [hiddenFrom, setHiddenFrom] = useState<number | null>(null);
  // Hands-free calls send() from a long-lived callback; refs keep it reading current values.
  const readAloudRef = useRef(readAloud);
  readAloudRef.current = readAloud;
  const pendingRef = useRef(false);
  // What was said over a reply in flight, sent when that send finishes.
  const queuedRef = useRef("");
  // Interrupting a reply aborts it and asks the server to forget it; the next send waits for that.
  const abortRef = useRef<{ ctrl: AbortController; text: string } | null>(null);
  const discardingRef = useRef<Promise<unknown> | null>(null);
  // The last finished reply to a message: if the user talked over it before a word was read, their next
  // spoken words discard it (see dropUnheard).
  const unheardRef = useRef<{ text: string; unheard: () => boolean } | null>(null);
  // Counts replies set up to be spoken, so a late start can't take the voice from a newer one.
  const speechGen = useRef(0);
  // Card actions wait a moment, so several taps get one reply, and for any reply in progress.
  const cardQueue = useRef<CardEvent[]>([]);
  const cardTimer = useRef<number | undefined>(undefined);
  const lastUserTextRef = useRef("");
  const greetedRef = useRef(false);
  // Ended while on the page: the note goes after the conversation, where the user is looking.
  const [justEnded, setJustEnded] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const del = useDeleteSession();

  const messages = detail.data?.messages ?? [];
  const ended = Boolean(detail.data?.session.ended_at);
  // The note is being written in the background; the conversation is closed meanwhile.
  const closing = !ended && (end.isPending || Boolean(detail.data?.note_pending));

  // A live session takes the whole phone screen: the tab bar hides (see index.css) and the header has a back button.
  useEffect(() => {
    if (ended) return;
    document.documentElement.dataset.immersive = "";
    return () => void delete document.documentElement.dataset.immersive;
  }, [ended]);
  // The latest reply's context size; the server's copy covers a reload.
  const [liveContext, setLiveContext] = useState<ContextUse | null>(null);
  lastUserTextRef.current = messages.filter((m) => m.role === "user" && !m.cue).at(-1)?.text ?? "";
  const micOn = handsFree && Boolean(voice.data?.dictation) && !ended;

  // Talking over Eddy while a reply is still being written stops the audio (dictation does that) and
  // the words join the reply (see onHeard), which answers them without starting over; a reply not yet
  // heard is then read from its start. Talking in the first seconds of a finished reply being read aloud
  // discards it as if unsaid; later, talking only stops the audio and the reply is kept, so an exclamation
  // can't erase something already mostly heard. A reply that finished unheard because the user was talking
  // is discarded when their words go out (see dropUnheard), so Eddy answers everything they said at once.
  useEffect(() => {
    const unsubscribe = interruptions.subscribe(() => {
      if (abortRef.current) return;
      const p = playerState.get();
      const reading = (p.phase === "loading" || p.phase === "playing") && p.key.startsWith("reply-");
      if (!reading || playedMs() >= KEEP_REPLY_AFTER_MS) return;
      const text = lastUserTextRef.current;
      if (!text) return;
      discardingRef.current = postDiscard(id, text, false).then(() => qc.invalidateQueries({ queryKey: keys.session(id) }));
    });
    return () => void unsubscribe();
  }, [id, qc]);

  useEffect(() => {
    if (draft) localStorage.setItem(draftKey(id), draft);
    else localStorage.removeItem(draftKey(id));
  }, [id, draft]);

  // Leaving the session (or switching to another) stops Eddy's voice. The reply goes on being written on the server and is there on return.
  useEffect(
    () => () => {
      stopSpeaking();
      abortRef.current?.ctrl.abort();
      abortRef.current = null;
      unheardRef.current = null;
    },
    [id],
  );

  // Opening a live session picks up a reply still being written (the page was reloaded or the phone
  // dropped it); otherwise a fresh session opens with Eddy's greeting.
  useEffect(() => {
    if (!detail.data || ended || detail.data.note_pending || greetedRef.current) return;
    greetedRef.current = true;
    void reattachOrGreet(detail.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail.data, ended]);

  // Back from a questionnaire Eddy offered: reply to it once, then forget it so a reload doesn't repeat it.
  const location = useLocation();
  useEffect(() => {
    const action = (location.state as { cardAction?: CardEvent } | null)?.cardAction;
    if (!action) return;
    tellCard(action);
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

  // The note goes in above whatever the rail was scrolled to; start it at its first line.
  useEffect(() => {
    if (noteText && rail.current) rail.current.scrollTop = 0;
  }, [noteText, rail]);

  // Wake the on-demand speech services while the user reads or types, and keep them up while
  // replies are read aloud or the mic is on: the containers stop after 30 idle minutes and take seconds to start.
  useEffect(() => {
    if (ended || (!voice.data?.dictation && !voice.data?.speech)) return;
    warm();
    if (!(readAloud && voice.data.speech) && !micOn) return;
    const t = setInterval(warm, WARM_EVERY_MS);
    return () => clearInterval(t);
  }, [voice.data, readAloud, micOn, ended]);

  const appendToDraft = (t: string) => setDraft((d) => insertAt(d, t, null));

  // A hands-free session keeps the screen on while the mic listens.
  useWakeLock(micOn);

  // Hands-free: the mic stays open; each utterance goes into the draft, or is sent.
  // An effect event, so a spoken message uses the latest send() and the files attached since the mic turned on.
  const onHeard = useEffectEvent((t: string) => {
    if (!autoSend) appendToDraft(t);
    // Said while a reply is being written: it joins that reply.
    else if (pendingRef.current) void joinOrQueue(t);
    else {
      dropUnheard();
      void send(insertAt(draftRef.current, t, null));
    }
  });

  /** Spoken words are going out: the reply they cut off before it was heard goes, as if unsaid. */
  function dropUnheard() {
    const last = unheardRef.current;
    unheardRef.current = null;
    if (last?.unheard()) discardingRef.current = postDiscard(id, last.text, false);
  }

  // A reply that can't take the words (a greeting, or one just finishing) gets them as the next message.
  async function joinOrQueue(t: string) {
    if (await joinReply(id, t).catch(() => false)) return;
    queuedRef.current = queuedRef.current ? `${queuedRef.current} ${t}` : t;
    if (!pendingRef.current) sendQueued();
  }
  useEffect(() => {
    if (!micOn) return;
    setHandsFree(true, "composer", (t) => onHeard(t));
    return () => cancel();
  }, [micOn, autoSend]);

  // Space starts dictation when no text field has focus; Esc cancels.
  useEffect(() => {
    if (ended) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inField = el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(el.tagName);
      if (e.key === "Escape") cancel();
      else if (e.key === " " && !e.repeat && !inField && voice.data?.dictation && !micOn) {
        e.preventDefault();
        startOnce("composer", appendToDraft);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voice.data, micOn, ended]);

  async function send(override?: string) {
    let text = (override ?? draft).trim();
    const files = attached;
    if ((!text && files.length === 0) || pendingRef.current) return;
    pendingRef.current = true;
    unheardRef.current = null; // typed, so the reply was read on screen: it stays
    // A message carries the card changes with it: Eddy sees them in context.
    cardQueue.current = [];
    clearTimeout(cardTimer.current);
    // Attachments are saved as notes first, then sent with the message by id.
    let documentIds: number[] = [];
    if (files.length > 0) {
      const form = new FormData();
      form.append("kind", "personal_note");
      form.append("occurred_on", localToday());
      files.forEach((f) => form.append("files", f));
      try {
        const docs = await upload.mutateAsync(form);
        documentIds = docs.map((d) => d.id);
        if (!text) text = `(Attached: ${docs.map((d) => d.title).join(", ")})`;
      } catch {
        pendingRef.current = false;
        return; // the upload's error shows by the composer; the draft and files stay
      }
      setAttached([]);
    }
    setDraft("");
    const interruptedAt = bargeIns.get();
    setPending(emptyPending(text));
    await discardingRef.current;
    const ctrl = new AbortController();
    abortRef.current = { ctrl, text };
    const speech = speechFor(interruptedAt);
    const p = await follow(() => streamMessage(id, text, spoken(), ctrl.signal, documentIds), emptyPending(text), ctrl, speech);
    if (abortRef.current?.ctrl === ctrl) abortRef.current = null;
    if (ctrl.signal.aborted) {
      // Interrupted or undone: the reply is gone. Refresh once the server has forgotten it.
      speech.cancel();
      await discardingRef.current;
      await qc.invalidateQueries({ queryKey: keys.session(id) });
      setPending(null);
      pendingRef.current = false;
      sendQueued();
      return;
    }
    if (p.error) speech.cancel();
    else {
      speech.finish();
      unheardRef.current = { text, unheard: speech.unheard };
    }
    await qc.invalidateQueries({ queryKey: keys.session(id) });
    refreshCards();
    // A message that never reached the server goes back in the draft instead of vanishing.
    const stored = qc.getQueryData<SessionDetail>(keys.session(id))?.messages.some((m) => m.role === "user" && m.text === text);
    if (p.error && !stored) setDraft((d) => insertAt(d, text, null));
    setPending(p.error ? { ...p, user: "", reply: "", error: stored ? p.error : `${p.error} Your message is back in the box.` } : null);
    pendingRef.current = false;
    sendQueued();
  }

  function sendQueued() {
    const q = queuedRef.current;
    queuedRef.current = "";
    if (!q) return;
    dropUnheard();
    void send(insertAt(draftRef.current, q, null));
  }

  /**
   * Shows a reply as it streams in. If the connection drops (a locked phone, a network change), the
   * reply carries on server-side: wait until the page is back, then replay it from the start, speaking
   * only what hasn't been spoken yet. Returns what was shown last.
   */
  async function follow(open: () => AsyncGenerator<StreamEvent>, base: Pending, ctrl: AbortController, speech: ReturnType<typeof speechFor>): Promise<Pending> {
    let p = base;
    let heard = 0;
    let stream: AsyncGenerator<StreamEvent> | null = open();
    for (let attempt = 0; ; attempt++) {
      if (!stream) return p; // nothing to resume: the reply finished a while ago and is stored
      let q = base;
      try {
        for await (const ev of stream) {
          q = apply(q, ev);
          if (ev.type === "usage") setLiveContext({ tokens: ev.context, window: ev.window });
          if (ev.type === "rewind") {
            speech.rewind(heard - Math.min(heard, q.reply.length));
            heard = Math.min(heard, q.reply.length);
          }
          // The words that joined stopped the audio; what Eddy says to them is read aloud afresh.
          if (ev.type === "joined") {
            speech.restart();
            heard = q.reply.length;
          }
          if (ev.type === "text" && q.reply.length > heard) {
            if (heard === 0) markFirstText();
            speech.text(q.reply.slice(heard));
            heard = q.reply.length;
          }
          // The text so far is complete (a tool may run next): speak its last sentence now.
          if (ev.type === "text_end") speech.flush();
          p = q;
          setPending(p);
          if (ctrl.signal.aborted) return p;
        }
        return p;
      } catch (e) {
        if (ctrl.signal.aborted) return p;
        if (!isNetworkError(e) || attempt >= RESUME_TRIES) {
          const lost = isNetworkError(e) || !(e instanceof Error);
          p = { ...p, error: lost ? "Connection lost. Reload to see whether the reply finished." : (e as Error).message };
          setPending(p);
          return p;
        }
        setPending({ ...p, tools: [...p.tools, { text: "Reconnecting…", at: p.reply.length }] });
        await backInView(ctrl.signal);
        await new Promise((r) => setTimeout(r, attempt * 1000));
        if (ctrl.signal.aborted) return p;
        stream = await resumeStream(id, ctrl.signal).catch(() => null);
        if (stream) setPending(p);
      }
    }
  }

  /**
   * Speaks a reply sentence by sentence as it streams in. It starts only if read-aloud is on and the
   * user isn't talking and hasn't interrupted (or undone the send) since asking. Text that arrives while
   * the user is talking is kept, so a reply that starts late is read from its beginning.
   */
  function speechFor(interruptedAt: number) {
    const gen = ++speechGen.current;
    let key = `reply-${Date.now()}`;
    let started = false;
    let said = "";
    let waiting: (() => void) | null = null;
    const talking = () => ["recording", "transcribing"].includes(dictationState.get().phase);
    const start = () => {
      if (!started && spoken() && !talking() && bargeIns.get() === interruptedAt) {
        begin(key, readAloudVoice(voice.data!.default_voice));
        started = true;
        if (said) push(key, said);
      }
    };
    const stopWaiting = () => {
      waiting?.();
      waiting = null;
    };
    return {
      text(t: string) {
        said += t;
        if (started) push(key, t);
        else start();
      },
      flush() {
        if (started) flushSpeech(key);
      },
      /** The reply was taken back by n characters; what wasn't read yet is dropped. */
      rewind(n: number) {
        if (!started && n > 0) said = said.slice(0, Math.max(0, said.length - n));
      },
      /** Ends the spoken reply. If the user was only making a sound (no interruption), it's read once they stop. */
      finish() {
        start();
        if (started) return endSpeech(key);
        if (!spoken() || bargeIns.get() !== interruptedAt || !said) return;
        waiting = dictationState.subscribe(() => {
          if (talking()) return;
          stopWaiting();
          if (gen !== speechGen.current) return; // a newer reply has the voice
          start();
          if (started) endSpeech(key);
        });
      },
      cancel() {
        stopWaiting();
        if (started) stopSpeakingReply(key);
      },
      /** Whether the reply finished without a word read aloud because the user talked over it. */
      unheard() {
        return !started && spoken() && bargeIns.get() !== interruptedAt && said.trim() !== "";
      },
      /**
       * Words joined the reply. Once some of it was heard, what comes next is a new spoken reply;
       * before that, the whole reply (which now answers the joined words too) is read from the start.
       */
      restart() {
        if (started) {
          stopSpeakingReply(key);
          key = `reply-${Date.now()}`;
          started = false;
          said = "";
        }
        interruptedAt = bargeIns.get();
      },
    };
  }

  /** Whether replies will be read aloud, so the server asks for plain spoken sentences. */
  const spoken = () => readAloudRef.current && Boolean(voice.data?.speech);

  async function greet() {
    const c = new AbortController();
    await run(() => streamGreeting(id, spoken(), c.signal), c);
  }

  /** Queues a card action for Eddy to reply to (see CardActionsProvider). */
  function tellCard(e: CardEvent) {
    if (ended) return;
    cardQueue.current.push(e);
    clearTimeout(cardTimer.current);
    cardTimer.current = window.setTimeout(replyToCards, 1500);
  }

  async function replyToCards() {
    if (cardQueue.current.length === 0) return;
    if (pendingRef.current) {
      cardTimer.current = window.setTimeout(replyToCards, 500); // after the reply in progress
      return;
    }
    const events = cardQueue.current;
    cardQueue.current = [];
    const c = new AbortController();
    await run(() => streamReaction(id, events, spoken(), c.signal), c);
  }

  /** Picks up a reply the server is still writing; greets a session that has nothing yet. */
  async function reattachOrGreet(d: SessionDetail) {
    const c = new AbortController();
    const stream = await resumeStream(id, c.signal).catch(() => null);
    if (stream) await run(() => stream, c);
    else if (d.messages.length === 0) await greet();
  }

  /** Shows a reply that has no user message to go with it: the greeting, or one picked up after a reload. */
  async function run(open: () => AsyncGenerator<StreamEvent>, c: AbortController) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    const interruptedAt = bargeIns.get();
    setPending(emptyPending());
    // No user text: interrupting just stops it, and nothing was stored to discard.
    abortRef.current = { ctrl: c, text: "" };
    const speech = speechFor(interruptedAt);
    const p = await follow(open, emptyPending(), c, speech);
    if (abortRef.current?.ctrl === c) abortRef.current = null;
    if (c.signal.aborted || p.error) speech.cancel();
    else speech.finish();
    await discardingRef.current;
    await qc.invalidateQueries({ queryKey: keys.session(id) });
    refreshCards();
    setPending(p.error && !c.signal.aborted ? { ...p, reply: "" } : null);
    pendingRef.current = false;
    sendQueued();
  }

  /**
   * Takes back the user's latest run of messages (texts; latest is the newest, which the server checks)
   * and Eddy's reply to them. In Talk mode listening goes on and the next thing said gets a fresh reply;
   * in Type mode the words go back in the draft to rework. from: the first stored message taken back.
   */
  function undoGroup(texts: string[], latest: string, from: number | null) {
    bargeIns.set(bargeIns.get() + 1); // keeps a reply that is about to finish from being read aloud
    unheardRef.current = null;
    stopSpeaking();
    abortRef.current?.ctrl.abort();
    abortRef.current = null;
    if (from !== null) setHiddenFrom(from);
    discardingRef.current = postDiscard(id, latest, true)
      .then(() => qc.invalidateQueries({ queryKey: keys.session(id) }))
      .finally(() => setHiddenFrom(null));
    if (autoSend) return;
    appendToDraft(texts.join(" "));
    setFocusBox(true);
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
  const hasVoice = Boolean(voice.data && (voice.data.dictation || voice.data.speech));
  // Cards still waiting for a decision, for the bar's "N waiting" on a phone or tablet. Offers (voice,
  // rating, questionnaire) have no decided state, so they'd never leave the count; they're left out.
  const waitingCount =
    [...commitments, ...(pending?.commitments.filter((c) => !commitments.some((x) => x.id === c.id)) ?? [])].filter((c) => c.status === "proposed").length +
    [...goals, ...(pending?.goals.filter((g) => !goals.some((x) => x.id === g.id)) ?? [])].filter((g) => g.status === "proposed").length +
    [...suggestions, ...(pending?.suggestions.filter((sg) => !suggestions.some((x) => x.id === sg.id)) ?? [])].filter((sg) => sg.status === "proposed").length;
  // Cards waiting for a decision: inline under the conversation on a phone, in the rail on a desktop.
  // On a desktop the ones already stored in the session move here from their exchange too.
  const railWaiting = [
    ...(wide
      ? commitments
          .filter((c) => c.status === "proposed")
          .map((c) => (
            <RailCard key={`c${c.id}`} id={`card-c${c.id}`}>
              <CommitmentCard commitment={c} />
            </RailCard>
          ))
      : []),
    ...(wide
      ? goals
          .filter((g) => g.status === "proposed")
          .map((g) => (
            <RailCard key={`g${g.id}`} id={`card-g${g.id}`}>
              <GoalCard goal={g} />
            </RailCard>
          ))
      : []),
    ...(wide
      ? suggestions
          .filter((sg) => sg.status === "proposed")
          .map((sg) => (
            <RailCard key={`s${sg.id}`} id={`card-s${sg.id}`}>
              <SuggestionCard suggestion={sg} />
            </RailCard>
          ))
      : []),
    ...(wide && !ended ? offers.map((o) => <OfferCard key={`o${o.id}`} offer={o} sessionId={id} />) : []),
    ...(pending?.commitments
      .filter((c) => !commitments.some((x) => x.id === c.id))
      .map((c) => (
        <RailCard key={`pc${c.id}`} id={`card-c${c.id}`}>
          <CommitmentCard commitment={c} />
        </RailCard>
      )) ?? []),
    ...(pending?.goals
      .filter((g) => !goals.some((x) => x.id === g.id))
      .map((g) => (
        <RailCard key={`pg${g.id}`} id={`card-g${g.id}`}>
          <GoalCard goal={g} />
        </RailCard>
      )) ?? []),
    ...(pending?.suggestions
      .filter((sg) => !suggestions.some((x) => x.id === sg.id))
      .map((sg) => (
        <RailCard key={`ps${sg.id}`} id={`card-s${sg.id}`}>
          <SuggestionCard suggestion={sg} />
        </RailCard>
      )) ?? []),
    ...(pending?.offers.filter((o) => !offers.some((x) => x.id === o.id)).map((o) => <OfferCard key={`po${o.id}`} offer={o} sessionId={id} />) ?? []),
  ];
  const waiting = <>{railWaiting}</>;
  // In Talk the box is tucked away, unless there's text or a file waiting to send.
  const composerOpen = !micOn || draft !== "" || attached.length > 0;
  // In the composer, and in the bar while it's tucked away, so a picture can go with a spoken message.
  const attachButton = (
    <label
      title="Attach a note or picture"
      className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-muted hover:border-water hover:text-water focus-within:ring-2 focus-within:ring-water ${attached.length >= MAX_ATTACHMENTS ? "pointer-events-none opacity-40" : ""}`}
    >
      <Icon name="plus" />
      <span className="sr-only">Attach a note or picture</span>
      <input
        type="file"
        className="sr-only"
        multiple
        accept=".md,.txt,image/*"
        disabled={attached.length >= MAX_ATTACHMENTS}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          upload.reset();
          setAttached([...attached, ...picked].slice(0, MAX_ATTACHMENTS));
          e.target.value = "";
        }}
      />
    </label>
  );

  return (
    <CardActionsProvider value={tellCard}>
      {/* Live, the column fills the screen so the bar sits at its bottom (97px: the footer's margin, height and main's padding below it),
          and the header sits flush at the top (-mt-6 cancels main's top padding; on phones the brand bar hides, see index.css). */}
      <div ref={column} className={`flex flex-col gap-4 ${ended ? "" : "-mt-6 min-h-[calc(100dvh-var(--topbar-h)-97px)]"}`}>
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
            className="-ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-water-soft md:hidden"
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
                  <Link to={`/history/${detail.data!.debrief.id}`} className="underline">
                    Debrief: {detail.data!.debrief.title}
                  </Link>
                </>
              )}
            </p>
          </div>
          {!ended ? (
            <Button
              variant="ghost"
              className="min-h-10 shrink-0"
              disabled={Boolean(pending) || closing || !messages.some((m) => m.role === "user")}
              aria-expanded={confirmEnd}
              onClick={() => setConfirmEnd(!confirmEnd)}
            >
              {closing ? "Writing note…" : "End session"}
            </Button>
          ) : null}
          {/* An icon, so End session reads as the main action; it still asks before deleting. */}
          <IconAction
            icon="trash"
            boxed
            label="Delete session"
            disabled={closing}
            aria-expanded={confirmDelete}
            onClick={() => setConfirmDelete(!confirmDelete)}
          />
          {confirmEnd && !closing && !ended && (
            <Card className="basis-full space-y-2">
              <p className="text-sm">End this session? Eddy will write the session note, and you can't add to it afterwards.</p>
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-10" onClick={() => end.mutate(undefined, { onSuccess: () => (setJustEnded(true), setConfirmEnd(false)) })}>
                  End and write the note
                </Button>
                <Button variant="ghost" className="min-h-10" onClick={() => setConfirmEnd(false)}>
                  Keep talking
                </Button>
              </div>
            </Card>
          )}
          {confirmDelete && (
            <Card className="basis-full space-y-2">
              <p className="text-sm">Delete this session for good? Its messages, note and commitments go, and Eddy's notes are rebuilt without it.</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="min-h-10"
                  onClick={() => {
                    deferDelete(`Deleted "${session.title || "Session"}"`, [`session:${id}`], () => del.mutate(id));
                    navigate("/sessions");
                  }}
                >
                  Delete session
                </Button>
                <Button variant="ghost" className="min-h-10" onClick={() => setConfirmDelete(false)}>
                  Keep it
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
                  {ex.commitments.map((c) =>
                    c.status === "proposed" ? (
                      wide ? (
                        <CardMarker key={c.id} target={`card-c${c.id}`} label={commitmentLabel(c)} />
                      ) : (
                        <RailCard key={c.id} id={`card-c${c.id}`}>
                          <CommitmentCard commitment={c} />
                        </RailCard>
                      )
                    ) : (
                      <Folded key={c.id} label={commitmentLabel(c)}>
                        <CommitmentCard commitment={c} />
                      </Folded>
                    ),
                  )}
                  {ex.goals.map((g) =>
                    g.status === "proposed" ? (
                      wide ? (
                        <CardMarker key={g.id} target={`card-g${g.id}`} label={goalLabel(g)} />
                      ) : (
                        <RailCard key={g.id} id={`card-g${g.id}`}>
                          <GoalCard goal={g} />
                        </RailCard>
                      )
                    ) : (
                      <Folded key={g.id} label={goalLabel(g)}>
                        <GoalCard goal={g} />
                      </Folded>
                    ),
                  )}
                  {ex.suggestions.map((sg) =>
                    sg.status !== "proposed" ? (
                      <SuggestionCard key={sg.id} suggestion={sg} />
                    ) : wide ? (
                      <CardMarker key={sg.id} target={`card-s${sg.id}`} label={suggestionLabel(sg, personName)} />
                    ) : (
                      <RailCard key={sg.id} id={`card-s${sg.id}`}>
                        <SuggestionCard suggestion={sg} />
                      </RailCard>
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
                {pending.commitments.map((c) => (
                  <CardMarker key={`pc${c.id}`} target={`card-c${c.id}`} label={commitmentLabel(c)} />
                ))}
                {pending.goals.map((g) => (
                  <CardMarker key={`pg${g.id}`} target={`card-g${g.id}`} label={goalLabel(g)} />
                ))}
                {pending.suggestions.map((sg) => (
                  <CardMarker key={`ps${sg.id}`} target={`card-s${sg.id}`} label={suggestionLabel(sg, personName)} />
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

            {!ended && !closing && (
              <SessionBar
                state={barState(dictation, player, pending)}
                // In Talk the mic listens; in Type, Dictate in the box is the one mic button.
                mode={voice.data?.dictation ? mode : null}
                onMode={setMode}
                composerOpen={composerOpen}
                attach={attachButton}
                attachInMore={narrow}
                context={ended ? null : (liveContext ?? detail.data?.context ?? null)}
                waiting={!wide && waitingCount > 0 ? { count: waitingCount, onReview: reviewNext, show: waitingHidden } : null}
                settings={hasVoice && voice.data ? <VoiceControls status={voice.data} showMode={false} /> : null}
              >
                {attached.length > 0 && (
                  <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attached">
                    {attached.map((f, i) => (
                      <li
                        key={`${f.name}-${i}`}
                        className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-full border border-line bg-card pl-3 text-sm"
                      >
                        <span className="truncate">{f.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => setAttached(attached.filter((_, j) => j !== i))}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted hover:text-ink"
                        >
                          <Icon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {upload.error && <Status error={upload.error} />}
                <div className="flex items-end gap-2">
                  {!narrow && attachButton}
                  <div className="min-w-0 flex-1">
                    <DictatedTextarea
                      owner="composer"
                      noDictation
                      rows={narrow ? 2 : 1}
                      autoGrow
                      autoFocus={focusBox}
                      className="resize-none"
                      placeholder={
                        (voice.data?.dictation && !micOn && !narrow ? "Write or dictate (Space when not typing)" : "Write here") +
                        (enterSends() ? ". Enter to send, Shift+Enter for a new line." : "")
                      }
                      value={draft}
                      onValue={setDraft}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (enterSends() && !e.shiftKey && !e.nativeEvent.isComposing))) {
                          e.preventDefault();
                          void send();
                        }
                      }}
                    />
                  </div>
                  {/* On a phone, dictate and Send stack beside the box so it gets the width. */}
                  <div className={narrow ? "flex flex-col gap-2" : "contents"}>
                    {!micOn && voice.data?.dictation && <DictationButton compact owner="composer" onText={appendToDraft} />}
                    <button
                      type="button"
                      aria-label="Send"
                      title="Send"
                      disabled={(!draft.trim() && attached.length === 0) || Boolean(pending) || upload.isPending}
                      onClick={() => void send()}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-water text-on-water hover:opacity-90 disabled:opacity-40"
                    >
                      <Icon name="send" />
                    </button>
                  </div>
                </div>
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
function useFitRail(on: boolean) {
  const rail = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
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
function barState(d: DictationState, p: PlayerState, pending: Pending | null): BarState | null {
  const composerMic = d.owner === "composer";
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
              <Link className="underline" to={`/library/${s}`}>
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
              <button type="button" onClick={onUndo} className="inline-flex min-h-9 items-center rounded-lg px-2 font-medium text-water hover:bg-water-soft">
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

/** What a tool did during a reply ("Found skills: …"), between the text before and after it. */
function ToolLine({ text }: { text: string }) {
  return <p className="pl-1 text-xs text-muted">{text}</p>;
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
const MAX_ATTACHMENTS = 4;

type Exchange = { messages: Message[]; commitments: Commitment[]; goals: Goal[]; suggestions: ProfileSuggestion[]; offers: Offer[] };

/**
 * Groups messages into exchanges (a user message and the replies after it) and puts each card
 * under the exchange it was proposed in: the last one whose user message came before the card.
 * A cue (deciding on cards) has no bubble but starts a new exchange, so the reply to a decision
 * comes after the decided cards rather than above them.
 */
function exchanges(messages: Message[], commitments: Commitment[], goals: Goal[], suggestions: ProfileSuggestion[], offers: Offer[]): Exchange[] {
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
  ({ active: "Commitment", done: "Done", dropped: "Dropped", proposed: "Suggested", someday: "Someday" })[c.status] +
  `: ${c.description}` +
  (c.status === "active" && c.due_on ? ` (due ${formatDayTime(c.due_on, c.due_time)})` : "");

const suggestionLabel = (sg: ProfileSuggestion, personName: (id: number) => string | undefined) => {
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

/** On a desktop a waiting card sits in the rail; this line marks where Eddy suggested it and takes you to it. */
function CardMarker({ target, label }: { target: string; label: string }) {
  function show() {
    const el = document.getElementById(target);
    if (el) flash(el);
  }
  return (
    <button type="button" onClick={show} className="min-h-8 self-start pl-1 text-left text-xs text-muted hover:underline">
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
      <button type="button" className="min-h-10 text-sm text-muted hover:underline" onClick={() => setOpen(false)}>
        Hide
      </button>
    </div>
  ) : (
    <button type="button" className="min-h-10 self-start text-left text-sm text-muted hover:underline" onClick={() => setOpen(true)}>
      ✓ {label}
    </button>
  );
}
