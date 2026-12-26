import type { MicVAD } from "@ricky0123/vad-web";
import { ApiError, addRecordingSegment, api, createRecording, finishRecording } from "../api/client";
import type { Doc } from "../api/types";
import { encodeWav } from "../lib/wav";
import { warm } from "./api";
import { cancel as cancelDictation } from "./dictation";
import * as outbox from "./outbox";
import type { Clip, Speaker } from "./outbox";
import { store } from "./store";

/**
 * Records a meeting live: the mic is "you", a shared browser tab's audio is "them".
 * Each utterance is kept in the outbox until the server has transcribed it, so a dropped
 * connection or a reload loses nothing; only the text is kept on the server.
 *   idle → starting → recording → finishing → done | error
 *   A reload mid-recording comes back as interrupted, which can resume or finish.
 */
export type { Speaker };
export type RecorderState = {
  phase: "idle" | "starting" | "recording" | "interrupted" | "finishing" | "done" | "error";
  docId: number | null;
  startedAt: number | null;
  speaking: Record<Speaker, boolean>;
  /** Clips of this recording not yet on the server. */
  backlog: number;
  /** The last send failed for a reason worth retrying (network, server, sign-in). */
  offline: boolean;
  /** Clips deleted unsent because they were older than MAX_AGE_MS. */
  expired: number;
  segments: { speaker: Speaker; text: string }[];
  error: string | null;
};

const initial: RecorderState = {
  phase: "idle",
  docId: null,
  startedAt: null,
  speaking: { you: false, them: false },
  backlog: 0,
  offline: false,
  expired: 0,
  segments: [],
  error: null,
};
export const recorderState = store<RecorderState>(initial);
const set = (patch: Partial<RecorderState>) => recorderState.set({ ...recorderState.get(), ...patch });

// The recording tab holds a browser lock, which ends with the tab, so other tabs can tell live from interrupted.
const LOCK = "eddystone.recording.";
const ELSEWHERE = "This is being recorded in another tab. Stop it there.";
let release: (() => void) | null = null;
function claim(docId: number) {
  release?.();
  const held = new Promise<void>((resolve) => (release = resolve));
  void navigator.locks?.request(`${LOCK}${docId}`, () => held);
}
recorderState.subscribe(() => {
  if (["starting", "recording", "finishing"].includes(recorderState.get().phase)) return;
  release?.();
  release = null;
});
/** The recordings some tab of this browser is making (or saving) right now. */
export async function liveRecordings(): Promise<number[]> {
  const { held = [] } = (await navigator.locks?.query()) ?? {};
  return held.flatMap((l) => (l.name?.startsWith(LOCK) ? [Number(l.name.slice(LOCK.length))] : []));
}

const MAX_UTTERANCE_MS = 90_000; // split long monologues so each Whisper request stays small
const PRE_SPEECH_PAD_MS = 300;
/** Unsent audio of other people's voices isn't kept longer than this. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const ALREADY_SAVED = "This recording was already saved.";

let vads: MicVAD[] = [];
let streams: MediaStream[] = [];
/** Clips being written to the outbox; Stop waits for them before draining. */
const saving = new Set<Promise<void>>();

// Retries wait out a backoff, cut short when the network comes back or the tab is looked at again.
const wakers = new Set<() => void>();
const wakeAll = () => [...wakers].forEach((f) => f());
window.addEventListener("online", wakeAll);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && wakeAll());
/** Resolves true when woken early. */
function sleep(ms: number) {
  return new Promise<boolean>((resolve) => {
    const done = (woken: boolean) => {
      clearTimeout(timer);
      wakers.delete(wake);
      resolve(woken);
    };
    const wake = () => done(true);
    const timer = setTimeout(() => done(false), ms);
    wakers.add(wake);
  });
}

const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : 0);
/** The recording is gone or finished: nothing more can be added to it. */
const isGone = (status: number) => status === 404 || status === 409;

async function refreshBacklog() {
  const { docId } = recorderState.get();
  if (docId === null) return;
  const n = (await outbox.listClips(docId)).length;
  if (recorderState.get().docId === docId) set({ backlog: n });
}

/** Sends one clip until the server takes it: "sent", "dropped" (it can never be accepted) or "gone". */
async function send(clip: Clip): Promise<"sent" | "dropped" | "gone"> {
  const current = () => recorderState.get().docId === clip.docId;
  for (let delay = 1000; ;) {
    const form = new FormData();
    form.append("speaker", clip.speaker);
    form.append("start_ms", String(clip.startMs));
    form.append("audio", clip.wav, "utterance.wav");
    try {
      const { text } = await addRecordingSegment(clip.docId, form);
      if (current())
        set({ offline: false, segments: text ? [...recorderState.get().segments, { speaker: clip.speaker, text }] : recorderState.get().segments });
      return "sent";
    } catch (e) {
      const status = statusOf(e);
      if (isGone(status)) return "gone";
      if (status === 400 || status === 413) return "dropped"; // malformed or oversized: retrying won't help
      // Network down, Whisper cold, or signed out: keep the clip and try again.
      if (current()) set({ offline: true });
      delay = (await sleep(delay)) ? 1000 : Math.min(delay * 2, 30_000);
    }
  }
}

/** Sends a recording's clips, deleting each once handled. */
async function drain(docId: number): Promise<"drained" | "gone"> {
  try {
    for (;;) {
      const clips = await outbox.listClips(docId);
      if (clips.length === 0) return "drained";
      for (const clip of clips) {
        if ((await send(clip)) === "gone") {
          await outbox.deleteSession(docId);
          return "gone";
        }
        await outbox.deleteClip(clip);
        await refreshBacklog();
      }
    }
  } finally {
    // Runs in the same tick as the return, so a clip saved after the last check starts a new drain.
    draining.delete(docId);
  }
}

const draining = new Map<number, Promise<"drained" | "gone">>();
/** One drain per recording; clips saved meanwhile are picked up by the running one. */
function pump(docId: number) {
  let p = draining.get(docId);
  if (!p) {
    p = drain(docId);
    draining.set(docId, p);
  }
  return p;
}

/** Drains in the background; if the recording was finished elsewhere, stops the live one. */
function pumpLive(docId: number) {
  void pump(docId).then((r) => {
    const { docId: current, phase } = recorderState.get();
    if (r === "gone" && current === docId && (phase === "recording" || phase === "interrupted" || phase === "starting")) {
      void shutdown();
      set({ phase: "error", error: ALREADY_SAVED, backlog: 0 });
    }
  });
}

function enqueue(clip: Clip) {
  const p = outbox.putClip(clip).then(async () => {
    saving.delete(p);
    await refreshBacklog();
    pumpLive(clip.docId);
  });
  saving.add(p);
}

/** Sends what's left, then finishes the recording on the server. */
async function finishSession(docId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if ((await pump(docId)) === "gone") return { ok: false, error: ALREADY_SAVED };
  for (let delay = 1000; ;) {
    try {
      await finishRecording(docId);
      break;
    } catch (e) {
      const status = statusOf(e);
      if (status === 409) break; // finished elsewhere, after every clip was sent: nothing lost
      if (status === 400 || status === 404) {
        await outbox.deleteSession(docId);
        return { ok: false, error: e instanceof Error ? e.message : "Couldn't save the recording" };
      }
      if (recorderState.get().docId === docId) set({ offline: true });
      delay = (await sleep(delay)) ? 1000 : Math.min(delay * 2, 30_000);
    }
  }
  await outbox.deleteSession(docId);
  return { ok: true };
}

async function shutdown() {
  const vs = vads;
  vads = [];
  for (const s of streams) s.getTracks().forEach((t) => t.stop());
  streams = [];
  await Promise.all(vs.map((v) => v.destroy()));
}

/** Starts a VAD on one side's stream, saving each finished utterance. */
async function listen(speaker: Speaker, stream: MediaStream, docId: number, startedAt: number) {
  const { MicVAD: VAD } = await import("@ricky0123/vad-web");
  let start = 0;
  let split: ReturnType<typeof setTimeout> | null = null;
  const speaking = (on: boolean) => set({ speaking: { ...recorderState.get().speaking, [speaker]: on } });
  const vad: MicVAD = await VAD.new({
    model: "v5",
    baseAssetPath: "/vad/",
    onnxWASMBasePath: "/vad/",
    redemptionMs: 1200,
    minSpeechMs: 400,
    preSpeechPadMs: PRE_SPEECH_PAD_MS,
    submitUserSpeechOnPause: true,
    // The streams belong to the recorder: pausing must not stop their tracks.
    getStream: async () => stream,
    pauseStream: async () => {},
    resumeStream: async (s) => s,
    onSpeechStart: () => {
      start = Math.max(0, Date.now() - startedAt - PRE_SPEECH_PAD_MS);
      speaking(true);
      split = setTimeout(async () => {
        await vad.pause(); // submits what was said so far
        if (vads.includes(vad)) await vad.start();
      }, MAX_UTTERANCE_MS);
    },
    onVADMisfire: () => {
      if (split) clearTimeout(split);
      speaking(false);
    },
    onSpeechEnd: (audio) => {
      if (split) clearTimeout(split);
      speaking(false);
      enqueue({ docId, speaker, startMs: start, wav: encodeWav(audio) });
    },
  });
  vads.push(vad);
  await vad.start();
}

/** Asks for the mic and the call's tab; needs a click. */
async function openStreams(): Promise<[MediaStream, MediaStream]> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  streams.push(mic);
  // Chrome's tab picker; only a tab with "Share tab audio" ticked gives an audio track.
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: true,
    preferCurrentTab: false,
    selfBrowserSurface: "exclude",
    systemAudio: "exclude",
  } as DisplayMediaStreamOptions);
  display.getVideoTracks().forEach((t) => t.stop());
  const tabAudio = display.getAudioTracks();
  if (tabAudio.length === 0) throw new Error('No tab audio. Pick the meeting tab and tick "Share tab audio".');
  const tab = new MediaStream(tabAudio);
  streams.push(tab);
  // Ending the share from Chrome's bar stops the recording and saves it.
  tabAudio[0].addEventListener("ended", () => void stopRecording());
  return [mic, tab];
}

/** Listens into a recording; startedAt is the recording's own start, so a resumed one keeps its timeline. */
async function begin(docId: number, startedAt: number, [mic, tab]: [MediaStream, MediaStream]) {
  set({ docId, startedAt });
  claim(docId);
  await listen("you", mic, docId, startedAt);
  await listen("them", tab, docId, startedAt);
  set({ phase: "recording" });
}

const startError = (e: unknown) =>
  e instanceof DOMException && e.name === "NotAllowedError"
    ? "Microphone or tab sharing was blocked or cancelled."
    : e instanceof Error
      ? e.message
      : "Couldn't start recording";

export async function startRecording(input: { title: string; otherLabel: string; occurredOn: string }) {
  if (["starting", "recording", "interrupted", "finishing"].includes(recorderState.get().phase)) return;
  cancelDictation();
  warm();
  recorderState.set({ ...initial, phase: "starting" });
  try {
    const media = await openStreams();
    const doc = await createRecording({ title: input.title, other_label: input.otherLabel, occurred_on: input.occurredOn || null, consent: true });
    const startedAt = Date.now();
    await outbox.putSession({ docId: doc.id, startedAt, stopped: false });
    await begin(doc.id, startedAt, media);
  } catch (e) {
    await shutdown();
    set({ phase: "error", error: startError(e) });
  }
}

/** Picks an interrupted recording back up, adding to the same transcript. */
export async function resumeRecording() {
  const { phase, docId, startedAt } = recorderState.get();
  if (phase !== "interrupted" || docId === null || startedAt === null) return;
  if ((await liveRecordings()).includes(docId)) return set({ error: ELSEWHERE });
  cancelDictation();
  warm();
  set({ phase: "starting", error: null });
  try {
    await begin(docId, startedAt, await openStreams());
  } catch (e) {
    await shutdown();
    // A recording finished elsewhere meanwhile has already moved to error.
    if (recorderState.get().phase === "starting") set({ phase: "interrupted", error: startError(e) });
  }
}

/** Stops listening, sends every saved utterance, then saves the transcript. Safe to leave meanwhile: a reload finishes it. */
export async function stopRecording(): Promise<number | null> {
  const { phase, docId, startedAt } = recorderState.get();
  if ((phase !== "recording" && phase !== "interrupted") || docId === null || startedAt === null) return null;
  if (phase === "interrupted" && (await liveRecordings()).includes(docId)) {
    set({ error: ELSEWHERE });
    return null;
  }
  set({ phase: "finishing", speaking: { you: false, them: false }, error: null });
  await shutdown(); // destroying the VADs submits any speech in progress
  await Promise.all(saving);
  await outbox.putSession({ docId, startedAt, stopped: true });
  const r = await finishSession(docId);
  if (!r.ok) {
    set({ phase: "error", error: r.error, backlog: 0 });
    return null;
  }
  set({ phase: "done", backlog: 0, offline: false });
  return docId;
}

/** Finish from History: sends any clips this browser still holds first, so none are refused afterwards. */
export async function finishStored(docId: number) {
  const { phase, docId: current } = recorderState.get();
  if ((await liveRecordings()).includes(docId)) throw new Error(ELSEWHERE);
  if (current === docId && phase === "interrupted") {
    if ((await stopRecording()) === null) throw new Error(recorderState.get().error ?? "Couldn't save the recording");
    return;
  }
  const s = (await outbox.getSessions()).find((x) => x.docId === docId);
  if (s) await outbox.putSession({ ...s, stopped: true });
  const r = await finishSession(docId);
  if (!r.ok) throw new Error(r.error);
}

/**
 * Once per page load: deletes audio past MAX_AGE_MS, finishes recordings that were stopped,
 * and offers the latest interrupted one for resuming. Every kept clip starts sending.
 */
export async function recoverRecordings() {
  let expired = 0;
  const kept: outbox.Session[] = [];
  const live = await liveRecordings();
  for (const s of await outbox.getSessions()) {
    if (live.includes(s.docId)) continue; // another tab is on it
    if (Date.now() - s.startedAt > MAX_AGE_MS) {
      expired += (await outbox.listClips(s.docId)).length;
      await outbox.deleteSession(s.docId);
    } else kept.push(s);
  }
  if (expired > 0) set({ expired });
  for (const s of kept) {
    if (s.stopped) void finishSession(s.docId);
    else pumpLive(s.docId);
  }
  const latest = kept.filter((s) => !s.stopped).sort((a, b) => b.startedAt - a.startedAt)[0];
  if (!latest || recorderState.get().phase !== "idle") return;
  // Already finished or deleted (in another browser, say): nothing to resume.
  const doc = await api.get<Doc>(`/documents/${latest.docId}`).catch((e: unknown) => (isGone(statusOf(e)) ? null : undefined));
  if (doc === null || (doc && doc.status !== "recording")) {
    await outbox.deleteSession(latest.docId);
    return;
  }
  if (recorderState.get().phase !== "idle") return;
  set({ phase: "interrupted", docId: latest.docId, startedAt: latest.startedAt });
  await refreshBacklog();
}

/** On sign-out: stops any recording and deletes every clip kept on this device. */
export async function clearRecordings() {
  await shutdown();
  await outbox.clearAll();
  recorderState.set(initial);
}

export function resetRecorder() {
  if (["idle", "done", "error"].includes(recorderState.get().phase)) recorderState.set({ ...initial, expired: recorderState.get().expired });
}

export const dismissExpired = () => set({ expired: 0 });

// Saved clips survive leaving; only live capture would be cut short.
window.addEventListener("beforeunload", (e) => {
  if (recorderState.get().phase === "recording") e.preventDefault();
});
