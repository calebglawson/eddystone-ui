import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Disconnected, discardReply, joinReply, resumeStream, streamGreeting, streamMessage, streamReaction } from "../api/client";
import { keys } from "../api/queries";
import type { Commitment, ContextUse, Goal, Offer, Suggestion, SessionDetail, StreamEvent } from "../api/types";
import type { CardEvent } from "../lib/cardActions";
import { usePrefs } from "../lib/settings";
import { insertAt } from "../lib/text";
import { localToday } from "../format";
import { readAloudVoice } from "../voice/prefs";
import { bargeIns, dictationState, interruptions, quiet } from "../voice/dictation";
import { useVoiceStatus } from "../voice/hooks";
import { begin, end as endSpeech, flush as flushSpeech, playedMs, playerState, push, stopSpeaking, stopSpeakingReply } from "../voice/player";
import { markFirstText } from "../voice/timing";
import type { Composer } from "./useComposer";

export type Pending = {
  user: string;
  reply: string;
  commitments: Commitment[];
  goals: Goal[];
  suggestions: Suggestion[];
  offers: Offer[];
  // Tool lines, each at the length the reply had when the tool ran, so they show in order between its text.
  tools: { text: string; at: number }[];
  // Words the user said mid-reply that joined it, each at the length the reply had then.
  joins: { text: string; at: number }[];
  error?: string;
};

// Read-aloud time after which talking over a reply stops the audio but keeps the reply.
const KEEP_REPLY_AFTER_MS = 10_000;
// Reattach attempts after a dropped connection, with a growing pause between them.
const RESUME_TRIES = 5;

const postDiscard = (id: number, text: string, undo: boolean) => discardReply(id, text, undo).catch(() => {});

const emptyPending = (user = ""): Pending => ({ user, reply: "", commitments: [], goals: [], suggestions: [], offers: [], tools: [], joins: [] });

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

/**
 * A live session's replies: sending, streaming and reattaching, reading replies aloud, words said over a
 * reply, card actions Eddy answers, and Undo. The page renders `pending` while a reply comes in.
 */
export function useSessionStream(id: number, detail: SessionDetail | undefined, composer: Composer) {
  const qc = useQueryClient();
  const voice = useVoiceStatus();
  const readAloud = usePrefs().readAloud;
  const { draftRef, setDraft, upload } = composer;
  const ended = Boolean(detail?.session.ended_at);
  // Eddy can decide cards and change settings when asked, so after a reply the lists those live in may have changed.
  const refreshCards = () => {
    for (const key of [
      keys.goals,
      keys.commitments,
      keys.suggestions,
      keys.practices,
      keys.ratings(id),
      keys.settings,
      keys.people,
      keys.glossary,
      keys.profile,
      keys.timeline,
    ])
      void qc.invalidateQueries({ queryKey: key });
  };
  const [pending, setPending] = useState<Pending | null>(null);
  // Undo hides the messages it takes back (from this id on) until the session reloads without them.
  const [hiddenFrom, setHiddenFrom] = useState<number | null>(null);
  // The latest reply's context size; the server's copy covers a reload.
  const [liveContext, setLiveContext] = useState<ContextUse | null>(null);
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
  // The reply in progress's speech, so words said over it know whether any of it was heard.
  const speechRef = useRef<{ begun(): boolean; silence(): void } | null>(null);
  // A reply discard waiting on the words that interrupted it: a voice command keeps the reply (see settleInterruption).
  const interruptedRef = useRef<string | null>(null);
  // Card actions wait a moment, so several taps get one reply, and for any reply in progress.
  const cardQueue = useRef<CardEvent[]>([]);
  const cardTimer = useRef<number | undefined>(undefined);
  const lastUserTextRef = useRef("");
  const greetedRef = useRef(false);
  lastUserTextRef.current = (detail?.messages ?? []).filter((m) => m.role === "user" && !m.cue).at(-1)?.text ?? "";

  // Talking over Eddy while a reply is still being written stops the audio (dictation does that) and
  // the words join the reply (see heard), which answers them without starting over; a reply not yet
  // heard is then read from its start. Talking in the first seconds of a finished reply being read aloud
  // discards it as if unsaid; later, talking only stops the audio and the reply is kept, so an exclamation
  // can't erase something already mostly heard. A reply that finished unheard because the user was talking
  // is discarded when their words go out (see dropUnheard), so Eddy answers everything they said at once.
  // The discard waits until the words are transcribed: a voice command ("Eddy, pause") keeps the reply.
  useEffect(() => {
    const unsubscribe = interruptions.subscribe(() => {
      if (abortRef.current) return;
      const p = playerState.get();
      const reading = (p.phase === "loading" || p.phase === "playing") && p.key.startsWith("reply-");
      if (!reading || playedMs() >= KEEP_REPLY_AFTER_MS) return;
      const text = lastUserTextRef.current;
      if (!text) return;
      interruptedRef.current = text;
    });
    // Words that came to nothing (no text, a failed transcription, dictation in Type mode) settle it too.
    const unsettle = dictationState.subscribe(() => {
      if (!["recording", "transcribing", "starting"].includes(dictationState.get().phase)) settleInterruption(true);
    });
    return () => {
      unsubscribe();
      unsettle();
      interruptedRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, qc]);

  /** The words that interrupted a reply are in: discard it if they go out to Eddy, keep it if they were a command. */
  function settleInterruption(discard: boolean) {
    const text = interruptedRef.current;
    interruptedRef.current = null;
    if (discard && text) discardingRef.current = postDiscard(id, text, false).then(() => qc.invalidateQueries({ queryKey: keys.session(id) }));
  }

  // Paused by voice: what Eddy is saying stops, and the reply in progress isn't read aloud later either.
  useEffect(() => {
    const unsubscribe = quiet.subscribe(() => {
      if (!quiet.get()) return;
      speechRef.current?.silence();
      stopSpeaking();
    });
    return () => void unsubscribe();
  }, []);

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
    if (!detail || ended || detail.note_pending || greetedRef.current) return;
    greetedRef.current = true;
    void reattachOrGreet(detail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, ended]);

  /** Words spoken in Talk mode: said while a reply is being written, they join it; otherwise they're sent. */
  function heard(t: string) {
    if (pendingRef.current) void joinOrQueue(t);
    else {
      dropUnheard();
      void send(insertAt(draftRef.current, t, null));
    }
  }

  /** Spoken words are going out: the reply they cut off before it was heard goes, as if unsaid. */
  function dropUnheard() {
    const last = unheardRef.current;
    unheardRef.current = null;
    if (last?.unheard()) discardingRef.current = postDiscard(id, last.text, false);
  }

  // A reply that can't take the words (a greeting, or one just finishing) gets them as the next message.
  // Before a word of the reply is read aloud, the words take its place: its text so far is taken back
  // and Eddy answers after them.
  async function joinOrQueue(t: string) {
    const retract = spoken() && !(speechRef.current?.begun() ?? true);
    if (await joinReply(id, t, retract).catch(() => false)) return;
    queuedRef.current = queuedRef.current ? `${queuedRef.current} ${t}` : t;
    if (!pendingRef.current) sendQueued();
  }

  async function send(override?: string) {
    let text = (override ?? composer.draft).trim();
    const files = composer.attached;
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
      composer.setAttached([]);
    }
    setDraft("");
    const interruptedAt = bargeIns.get();
    setPending(emptyPending(text));
    await discardingRef.current;
    const ctrl = new AbortController();
    abortRef.current = { ctrl, text };
    const speech = speechFor(interruptedAt);
    speechRef.current = speech;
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
    // Paused by voice while this reply was going: it's never read aloud (resuming replays nothing).
    let muted = false;
    let said = "";
    let waiting: (() => void) | null = null;
    const talking = () => ["recording", "transcribing"].includes(dictationState.get().phase);
    const start = () => {
      if (quiet.get()) muted = true;
      if (!started && !muted && spoken() && !talking() && bargeIns.get() === interruptedAt) {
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
        if (muted || !spoken() || bargeIns.get() !== interruptedAt || !said) return;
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
      /** Paused: stop reading this reply aloud and never start again. */
      silence() {
        muted = true;
        stopWaiting();
        if (started) stopSpeakingReply(key);
      },
      /** Whether reading the reply aloud has begun. */
      begun() {
        return started;
      },
      /** Whether the reply finished without a word read aloud because the user talked over it. */
      unheard() {
        return !started && !muted && spoken() && bargeIns.get() !== interruptedAt && said.trim() !== "";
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
    speechRef.current = speech;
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
   * Takes back the user's latest run of messages (latest is the newest, which the server checks) and
   * Eddy's reply to them. from: the first stored message taken back. What happens to the words is the
   * page's call (see SessionPage).
   */
  function undo(latest: string, from: number | null) {
    bargeIns.set(bargeIns.get() + 1); // keeps a reply that is about to finish from being read aloud
    unheardRef.current = null;
    stopSpeaking();
    abortRef.current?.ctrl.abort();
    abortRef.current = null;
    if (from !== null) setHiddenFrom(from);
    discardingRef.current = postDiscard(id, latest, true)
      .then(() => qc.invalidateQueries({ queryKey: keys.session(id) }))
      .finally(() => setHiddenFrom(null));
  }

  return { pending, hiddenFrom, liveContext, send, heard, tellCard, undo, settleInterruption };
}
