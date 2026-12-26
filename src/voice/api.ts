import { toApiError } from "../api/client";
import type { Transcription } from "../api/types";

export async function transcribe(wav: Blob): Promise<string> {
  const form = new FormData();
  form.append("audio", wav, "dictation.wav");
  const res = await fetch("/api/transcribe", { method: "POST", body: form });
  if (!res.ok) throw await toApiError(res);
  return ((await res.json()) as Transcription).text;
}

export async function speak(text: string, voice: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
    signal,
  });
  if (!res.ok) throw await toApiError(res);
  return res.blob();
}

/** Starts the on-demand speech services in the background so they're ready when needed. */
export function warm() {
  void fetch("/api/voice/warm", { method: "POST" }).catch(() => {}); // only a head start: the real call reports trouble
}
