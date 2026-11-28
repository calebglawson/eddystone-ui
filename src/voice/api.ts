import { ApiError } from "../api/client";

export type VoiceStatus = { dictation: boolean; speech: boolean; default_voice: string };

async function fail(res: Response): Promise<never> {
  const body = await res.text();
  // HTTP/2 responses carry no status text, so fall back to the code.
  let msg = res.statusText || `Request failed (${res.status})`;
  try {
    msg = JSON.parse(body).error ?? msg;
  } catch {
    /* not JSON */
  }
  throw new ApiError(msg, res.status);
}

export async function transcribe(wav: Blob): Promise<string> {
  const form = new FormData();
  form.append("audio", wav, "dictation.wav");
  const res = await fetch("/api/transcribe", { method: "POST", body: form });
  if (!res.ok) return fail(res);
  return ((await res.json()) as { text: string }).text;
}

export async function speak(text: string, voice: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
    signal,
  });
  if (!res.ok) return fail(res);
  return res.blob();
}

/** Starts the on-demand speech services in the background so they're ready when needed. */
export function warm() {
  void fetch("/api/voice/warm", { method: "POST" });
}
