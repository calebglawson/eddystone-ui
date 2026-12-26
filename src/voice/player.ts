import { speak } from "./api";
import { FIRST_MIN, splitSentences } from "./sentences";
import { markFirstSound } from "./timing";
import { store } from "./store";

/** One spoken reply at a time: idle → loading → playing. */
export type PlayerState = { phase: "idle" } | { phase: "loading" | "playing"; key: string } | { phase: "error"; key: string; message: string };

export const playerState = store<PlayerState>({ phase: "idle" });

// Clips are fetched this far ahead of the one playing, so the next is ready when it ends.
const AHEAD = 2;

type Clip = { text: string; audio?: Promise<Blob> };

/** A reply being spoken: text arrives in pieces, is cut into sentences, and each is played in turn. */
type Run = { key: string; voice: string; ctrl: AbortController; buf: string; clips: Clip[]; next: number; ended: boolean; busy: boolean };

let run: Run | null = null;
let audio: HTMLAudioElement | null = null;
let url: string | null = null;
let playingSince: number | null = null;
// While held (the user may be starting to talk), nothing new plays and the clip playing is paused.
let held = false;

/** Pauses what's being spoken, keeping its place, until unhold. */
export function hold() {
  held = true;
  audio?.pause();
}

/** Carries on from where hold paused. */
export function unhold() {
  if (!held) return;
  held = false;
  if (audio) void audio.play().catch(() => {});
  else if (run) pump(run);
}

/** How long the current reply has been audibly playing, in ms; 0 when nothing is playing. */
export function playedMs() {
  return playingSince === null ? 0 : Date.now() - playingSince;
}

function dropClip() {
  if (audio) {
    audio.pause();
    audio.onended = audio.onplaying = null;
    audio = null;
  }
  if (url) URL.revokeObjectURL(url);
  url = null;
}

function release() {
  held = false;
  playingSince = null;
  run?.ctrl.abort();
  run = null;
  dropClip();
}

/** Stops whatever is being spoken. Takes no arguments, so it can be a click handler as is. */
export function stopSpeaking() {
  release();
  if (playerState.get().phase !== "idle") playerState.set({ phase: "idle" });
}

/** Stops speaking reply key, if it is still the one being spoken. */
export function stopSpeakingReply(key: string) {
  if (run?.key === key) stopSpeaking();
}

/** Starts speaking a reply whose text will arrive through push and end. */
export function begin(key: string, voice: string) {
  release();
  run = { key, voice, ctrl: new AbortController(), buf: "", clips: [], next: 0, ended: false, busy: false };
  playerState.set({ phase: "loading", key });
}

/** Adds streamed text to reply key, if it is still the one being spoken. */
export function push(key: string, text: string) {
  if (run?.key !== key) return;
  const { chunks, rest } = splitSentences(run.buf + text, run.clips.length ? undefined : FIRST_MIN);
  run.buf = rest;
  run.clips.push(...chunks.map((t) => ({ text: t })));
  pump(run);
}

/** Speaks reply key's unfinished sentence now (the text paused, e.g. for a tool); more may follow. */
export function flush(key: string) {
  if (run?.key !== key) return;
  const { chunks } = splitSentences(run.buf + "\n", 1);
  run.buf = "";
  run.clips.push(...chunks.map((t) => ({ text: t })));
  pump(run);
}

/** Marks reply key complete, speaking any unfinished sentence. */
export function end(key: string) {
  if (run?.key !== key) return;
  flush(key);
  run.ended = true;
  pump(run);
}

/** Speaks a whole text; key identifies the message so its button can show state. */
export function play(key: string, text: string, voice: string) {
  begin(key, voice);
  push(key, text);
  end(key);
}

function pump(r: Run) {
  if (run !== r) return;
  for (let i = r.next; i < Math.min(r.clips.length, r.next + AHEAD); i++) {
    r.clips[i].audio ??= speak(r.clips[i].text, r.voice, r.ctrl.signal);
  }
  if (r.busy || held) return;
  if (r.next < r.clips.length) void playNext(r);
  else if (r.ended) stopSpeakingReply(r.key);
}

async function playNext(r: Run) {
  r.busy = true;
  try {
    const blob = await r.clips[r.next].audio!;
    if (run !== r) return;
    if (held) {
      r.busy = false; // unhold plays it
      return;
    }
    url = URL.createObjectURL(blob);
    audio = new Audio(url);
    audio.onended = () => {
      if (run !== r) return;
      dropClip();
      r.next++;
      r.busy = false;
      pump(r);
    };
    // On the event, not after play(): a hold can cut play() short, and unhold then starts this clip.
    audio.onplaying = () => {
      if (run !== r) return;
      if (r.next === 0) markFirstSound();
      playingSince ??= Date.now();
      playerState.set({ phase: "playing", key: r.key });
    };
    await audio.play();
  } catch (e) {
    if (r.ctrl.signal.aborted || run !== r) return;
    if (e instanceof DOMException && e.name === "AbortError") return; // paused by hold before it started
    release();
    const blocked = e instanceof DOMException && e.name === "NotAllowedError";
    playerState.set({
      phase: "error",
      key: r.key,
      message: blocked ? "Your browser blocked autoplay; use Listen." : e instanceof Error ? e.message : "Couldn't play",
    });
  }
}
