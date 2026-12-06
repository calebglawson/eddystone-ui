import type { MicVAD } from "@ricky0123/vad-web";
import { ApiError, addRecordingSegment, createRecording, finishRecording } from "../api/client";
import { encodeWav } from "../lib/wav";
import { warm } from "./api";
import { cancel as cancelDictation } from "./dictation";
import { store } from "./store";

/**
 * Records a meeting live: the mic is "you", a shared browser tab's audio is "them".
 * Each side's utterances are transcribed as they end and stored on the server, so
 * nothing is lost if the page closes; only the text is kept.
 *   idle → starting → recording → finishing → done | error
 */
export type Speaker = "you" | "them";
export type RecorderState = {
  phase: "idle" | "starting" | "recording" | "finishing" | "done" | "error";
  docId: number | null;
  startedAt: number | null;
  speaking: Record<Speaker, boolean>;
  backlog: number;
  segments: { speaker: Speaker; text: string }[];
  error: string | null;
};

const initial: RecorderState = { phase: "idle", docId: null, startedAt: null, speaking: { you: false, them: false }, backlog: 0, segments: [], error: null };
export const recorderState = store<RecorderState>(initial);
const set = (patch: Partial<RecorderState>) => recorderState.set({ ...recorderState.get(), ...patch });

const MAX_UTTERANCE_MS = 90_000; // split long monologues so each Whisper request stays small
const PRE_SPEECH_PAD_MS = 300;

type Pending = { speaker: Speaker; startMs: number; wav: Blob };
let queue: Pending[] = [];
let uploading = false;
let vads: MicVAD[] = [];
let streams: MediaStream[] = [];
let drained: (() => void) | null = null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Uploads queued utterances one at a time, retrying until the server accepts each. */
async function pump() {
  if (uploading) return;
  uploading = true;
  while (queue.length > 0) {
    const item = queue[0];
    const { docId } = recorderState.get();
    if (docId === null) break; // speech is only queued once the recording exists
    const form = new FormData();
    form.append("speaker", item.speaker);
    form.append("start_ms", String(item.startMs));
    form.append("audio", item.wav, "utterance.wav");
    for (let delay = 1000; ; delay = Math.min(delay * 2, 30_000)) {
      try {
        const { text } = await addRecordingSegment(docId, form);
        if (text) set({ segments: [...recorderState.get().segments, { speaker: item.speaker, text }] });
        break;
      } catch (e) {
        const status = e instanceof ApiError ? e.status : 0;
        if (status === 409) {
          // Finished elsewhere (another tab or History): nothing more can be added.
          queue = [];
          void shutdown();
          set({ phase: "error", error: "This recording was already saved." });
          break;
        }
        if (status === 400 || status === 413) break; // malformed or oversized: retrying won't help
        await sleep(delay); // network error or Whisper unavailable (cold start): try again
      }
    }
    queue.shift();
    set({ backlog: queue.length });
  }
  uploading = false;
  drained?.();
}

function enqueue(item: Pending) {
  queue.push(item);
  set({ backlog: queue.length });
  void pump();
}

async function shutdown() {
  const vs = vads;
  vads = [];
  for (const s of streams) s.getTracks().forEach((t) => t.stop());
  streams = [];
  await Promise.all(vs.map((v) => v.destroy()));
}

/** Starts a VAD on one side's stream, queueing each finished utterance. */
async function listen(speaker: Speaker, stream: MediaStream) {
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
      start = Math.max(0, Date.now() - (recorderState.get().startedAt ?? Date.now()) - PRE_SPEECH_PAD_MS);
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
      enqueue({ speaker, startMs: start, wav: encodeWav(audio) });
    },
  });
  vads.push(vad);
  await vad.start();
}

export async function startRecording(input: { title: string; otherLabel: string; occurredOn: string }) {
  if (["starting", "recording", "finishing"].includes(recorderState.get().phase)) return;
  cancelDictation();
  warm();
  recorderState.set({ ...initial, phase: "starting" });
  try {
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

    const doc = await createRecording({ title: input.title, other_label: input.otherLabel, occurred_on: input.occurredOn || null, consent: true });
    set({ docId: doc.id, startedAt: Date.now() });
    await listen("you", mic);
    await listen("them", tab);
    set({ phase: "recording" });
  } catch (e) {
    await shutdown();
    const denied = e instanceof DOMException && e.name === "NotAllowedError";
    set({
      phase: "error",
      error: denied ? "Microphone or tab sharing was blocked or cancelled." : e instanceof Error ? e.message : "Couldn't start recording",
    });
  }
}

/** Stops listening, waits for every utterance to be stored, then saves the transcript. */
export async function stopRecording(): Promise<number | null> {
  if (recorderState.get().phase !== "recording") return null;
  set({ phase: "finishing", speaking: { you: false, them: false } });
  await shutdown(); // destroying the VADs submits any speech in progress
  if (uploading || queue.length > 0) await new Promise<void>((r) => (drained = r));
  drained = null;
  const { docId } = recorderState.get();
  if (docId === null) return null; // phase "recording" is only set once the recording exists
  try {
    await finishRecording(docId);
    set({ phase: "done" });
    return docId;
  } catch (e) {
    set({ phase: "error", error: e instanceof Error ? e.message : "Couldn't save the recording" });
    return null;
  }
}

export function resetRecorder() {
  if (["idle", "done", "error"].includes(recorderState.get().phase)) recorderState.set(initial);
}

// Leaving mid-recording would drop utterances that haven't been uploaded yet.
window.addEventListener("beforeunload", (e) => {
  const { phase, backlog } = recorderState.get();
  if (phase === "recording" || phase === "finishing" || backlog > 0) e.preventDefault();
});
