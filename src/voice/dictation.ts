import type { MicVAD } from "@ricky0123/vad-web";
import { encodeWav } from "../lib/wav";
import { PAUSED_MAX_MS, shouldTranscribe } from "./commandRouter";
import { transcribe } from "./api";
import { hold, playerState, stopSpeaking, unhold } from "./player";
import { onHeadphones } from "./prefs";
import { store } from "./store";
import { markHeard, markTranscribed } from "./timing";

/**
 * One microphone for the whole app.
 *   off → listening (hands-free, waiting for speech) → recording → transcribing → listening | off
 *   any → error
 * "once" sessions (click or Space) end after the first utterance; hands-free keeps listening.
 */
export type DictationPhase = "off" | "starting" | "listening" | "recording" | "transcribing" | "error";
/** notice: a passing problem in hands-free (a failed transcription) shown while it keeps listening. */
export type DictationState = {
  phase: DictationPhase;
  mode: "once" | "handsfree";
  owner: string | null;
  startedAt: number | null;
  error: string | null;
  notice: string | null;
};

export const dictationState = store<DictationState>({ phase: "off", mode: "once", owner: null, startedAt: null, error: null, notice: null });

// How long a pause ends an utterance. Shorter answers sooner; too short cuts people off mid-thought.
const SILENCE_MS = 1400;
const MAX_MS = 10 * 60 * 1000;
const NO_SPEECH_MS = 10000;
// Shorter sounds are dropped as noise; a quick "no" or "yes" is about 250-400 ms. Speech this long also interrupts Eddy.
const MIN_SPEECH_MS = 200;
const NOTICE_MS = 4000;
// Of the silence that ends an utterance, how much is sent: Whisper invents words ("Thank you.",
// "Yeah.") from trailing room noise, and the detector judged none of it speech.
const KEEP_TAIL_MS = 300;

let vad: MicVAD | null = null;
let deliver: ((text: string) => void) | null = null;
let timers: ReturnType<typeof setTimeout>[] = [];
// Each open() or cancel() bumps this, so a slow open that lost the race destroys its own mic instead of leaking it.
let generation = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
// Set when we stop the mic mid-speech: that audio ends on speech, not on SILENCE_MS of quiet.
let stoppedEarly = false;
// Increments when the user really starts speaking (not on noise the VAD later discards),
// so a reply that was about to be read aloud can tell it was interrupted.
export const bargeIns = store(0);
// Increments only on real speech (not on Space, clicks or cancel): an interruption that discards the reply.
export const interruptions = store(0);
// Eddy is paused by a voice command: the mic listens only for the resume phrase. Talking then stops
// nothing and interrupts nothing, and clips too long to be a command aren't transcribed.
export const quiet = store(false);
export const setQuiet = (on: boolean) => quiet.set(on);

const set = (patch: Partial<DictationState>) => dictationState.set({ ...dictationState.get(), ...patch });
const clearTimers = () => {
  timers.forEach(clearTimeout);
  timers = [];
};

async function shutdown() {
  unhold(); // a speech start the mic never finished hearing mustn't leave Eddy paused
  clearTimers();
  const v = vad;
  vad = null;
  deliver = null;
  await v?.destroy();
}

function fail(message: string) {
  void shutdown();
  set({ phase: "error", error: message, startedAt: null, notice: null });
}

/** Drops the silence the detector waited through before ending an utterance, keeping KEEP_TAIL_MS. */
export function trimTail(audio: Float32Array, endedOnSilence: boolean, sampleRate = 16000): Float32Array {
  if (!endedOnSilence) return audio;
  const cut = Math.floor(((SILENCE_MS - KEEP_TAIL_MS) * sampleRate) / 1000);
  // Ending on silence means the last SILENCE_MS held no speech, so this never cuts words.
  return audio.length > cut ? audio.subarray(0, audio.length - cut) : audio;
}

async function handleSpeech(raw: Float32Array) {
  clearTimers();
  const audio = trimTail(raw, !stoppedEarly);
  stoppedEarly = false;
  if (quiet.get() && !shouldTranscribe(audio.length, 16000, PAUSED_MAX_MS)) {
    set({ phase: "listening", startedAt: null });
    return;
  }
  markHeard(SILENCE_MS);
  // The mic may be paused or reopened while this transcribes; then its result and state are stale.
  const mine = generation;
  const { mode } = dictationState.get();
  const onText = deliver;
  if (mode === "once") {
    await vad?.pause();
  }
  set({ phase: "transcribing", startedAt: null });
  try {
    const text = await transcribe(encodeWav(audio));
    if (mine !== generation) return;
    markTranscribed();
    if (text) onText?.(text);
    if (mode === "once") {
      await shutdown();
      set({ phase: "off", owner: null });
    } else {
      set({ phase: "listening" });
    }
  } catch (e) {
    if (mine !== generation) return;
    const message = (e instanceof Error && e.message) || "Transcription failed";
    if (mode === "once") return fail(message);
    // Hands-free keeps the mic open: one failed utterance shouldn't leave it dead until toggled.
    set({ phase: "listening", notice: `Couldn't catch that (${message}). Try again.` });
    noticeTimer = setTimeout(() => set({ notice: null }), NOTICE_MS);
  }
}

async function open(mode: "once" | "handsfree", owner: string, onText: (text: string) => void) {
  const mine = ++generation;
  await shutdown();
  if (mine !== generation) return;
  // Opening the mic switches a phone to call audio, which silences a clip already playing (often the
  // greeting, when the speech detector loads slowly): pause Eddy until the mic is live, then carry on.
  hold();
  deliver = onText;
  set({ phase: "starting", mode, owner, error: null, startedAt: null });
  try {
    // Loaded on first use: the ONNX runtime is large and most visits never open the mic.
    const { MicVAD: VAD } = await import("@ricky0123/vad-web");
    const created = await VAD.new({
      model: "v5",
      baseAssetPath: "/vad/",
      onnxWASMBasePath: "/vad/",
      redemptionMs: SILENCE_MS,
      minSpeechMs: MIN_SPEECH_MS,
      preSpeechPadMs: 300,
      submitUserSpeechOnPause: true,
      onSpeechStart: () => {
        stoppedEarly = false;
        // On headphones, hold Eddy's voice the moment the user starts to speak: a real
        // interruption stops it below, a false start lets it carry on.
        if (onHeadphones() && !quiet.get()) hold();
        clearTimers();
        clearTimeout(noticeTimer);
        set({ phase: "recording", startedAt: Date.now(), notice: null });
        timers.push(
          setTimeout(() => {
            stoppedEarly = true;
            void vad?.pause();
          }, MAX_MS),
        );
      },
      // Fires once speech has lasted minSpeechMs: the user is really talking, so stop anything Eddy is saying.
      onSpeechRealStart: () => {
        if (quiet.get()) return;
        bargeIns.set(bargeIns.get() + 1);
        interruptions.set(interruptions.get() + 1);
        stopSpeaking();
      },
      onVADMisfire: () => {
        unhold();
        clearTimers();
        set({ phase: "listening", startedAt: null });
      },
      onSpeechEnd: (audio) => void handleSpeech(audio),
    });
    if (mine !== generation) {
      await created.destroy();
      return; // the newer open holds and unholds for itself
    }
    vad = created;
    await created.start();
    unhold();
    set({ phase: "listening" });
    if (mode === "once") {
      timers.push(
        setTimeout(() => {
          if (dictationState.get().phase === "listening") {
            void shutdown();
            set({ phase: "error", error: "Didn't hear anything.", owner });
          }
        }, NO_SPEECH_MS),
      );
    }
  } catch (e) {
    if (mine === generation) unhold();
    const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
    fail(
      denied ? "Microphone access was blocked. Allow it in your browser's site settings." : e instanceof Error ? e.message : "Couldn't start the microphone",
    );
  }
}

/** Click or Space: record one utterance, stopping on its own after a pause. */
export function startOnce(owner: string, onText: (text: string) => void) {
  stopSpeaking();
  bargeIns.set(bargeIns.get() + 1);
  void open("once", owner, onText);
}

/** Ends the current recording early and transcribes what was said so far. */
export function finishNow() {
  if (dictationState.get().phase === "recording") {
    stoppedEarly = true;
    void vad?.pause();
  } else cancel();
}

/** Esc or toggling off: discard the recording and release the microphone. */
export function cancel() {
  generation++;
  void shutdown();
  set({ phase: "off", owner: null, startedAt: null, error: null, notice: null });
}

export function setHandsFree(on: boolean, owner: string, onText: (text: string) => void) {
  if (on) void open("handsfree", owner, onText);
  else cancel();
}

// On speakers, while Eddy is speaking, require clearer speech to count as an interruption,
// so leftover echo doesn't cut a reply off. Headphones need no guard.
playerState.subscribe(() => {
  const speaking = playerState.get().phase === "playing" && !onHeadphones();
  vad?.setOptions(speaking ? { positiveSpeechThreshold: 0.6, negativeSpeechThreshold: 0.45 } : { positiveSpeechThreshold: 0.3, negativeSpeechThreshold: 0.25 });
});
