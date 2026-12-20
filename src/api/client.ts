import type { CardEvent } from "../lib/cardActions";
import type { DiscardResult, Doc, StreamEvent, Transcription } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** Dispatched on window for every 401: the sign-in may have ended. SignInGate listens. */
export const SIGNED_OUT = "eddystone:signed-out";

/** The error for a failed response: the API's {"error": "..."} message when it sent one. */
export async function toApiError(res: Response): Promise<ApiError> {
  if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
  const text = await res.text().catch(() => "");
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  // HTTP/2 responses carry no status text, so fall back to the code.
  const fallback = res.statusText || `Request failed (${res.status})`;
  const msg = typeof body === "object" && body !== null && "error" in body && typeof body.error === "string" ? body.error : fallback;
  return new ApiError(msg, res.status, body);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const json = body === undefined || isForm ? undefined : JSON.stringify(body);
  const res = await fetch(`/api${path}`, {
    method,
    headers: json === undefined ? undefined : { "Content-Type": "application/json" },
    body: isForm ? body : json,
    // Lets a delete sent on leaving the page (lib/undo) finish after it closes; browsers cap keepalive bodies at 64 KB.
    keepalive: !isForm && (json?.length ?? 0) < 60_000,
  });
  if (!res.ok) throw await toApiError(res);
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

async function getText(path: string): Promise<string> {
  const res = await fetch(`/api${path}`);
  if (!res.ok) throw await toApiError(res);
  return res.text();
}

export const api = {
  getText,
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  del: (path: string) => request<void>("DELETE", path),
  upload: <T>(path: string, form: FormData) => request<T>("POST", path, form),
};

// Calls made outside React Query: fire-and-forget controls and the recorder's upload loop.

/** Stops the reply being written; what was said so far is kept. */
export const stopReply = (sessionId: number) => api.post<void>(`/sessions/${sessionId}/stop`);
/** Removes a reply (and with undo, the message that asked for it) as if it was never said. */
export const discardReply = (sessionId: number, text: string, undo: boolean) => api.post<DiscardResult>(`/sessions/${sessionId}/discard-reply`, { text, undo });
export const createRecording = (body: { title: string; other_label: string; occurred_on: string | null; consent: true }) => api.post<Doc>("/recordings", body);
export const addRecordingSegment = (docId: number, form: FormData) => api.upload<Transcription>(`/recordings/${docId}/segments`, form);
export const finishRecording = (docId: number) => api.post<Doc>(`/recordings/${docId}/finish`);

/** POSTs a message and yields the server-sent events of the reply. voice: the reply will be read aloud. documentIds: notes attached to it. */
export const streamMessage = (sessionId: number, text: string, voice: boolean, signal?: AbortSignal, documentIds: number[] = []) =>
  streamPost(`/api/sessions/${sessionId}/messages`, { text, voice, document_ids: documentIds }, signal);

/**
 * Adds words to the reply being written. retract: none of the reply has been heard yet, so its text
 * so far is taken back and Eddy answers after the words.
 */
export async function joinReply(sessionId: number, text: string, retract: boolean): Promise<boolean> {
  const res = await fetch(`/api/sessions/${sessionId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, join: true, retract }),
  });
  if (res.status === 409) return false;
  if (!res.ok) throw await toApiError(res);
  return true;
}

/** Asks Eddy to reply to what the user just did on cards, with no message from them. */
export const streamReaction = (sessionId: number, events: CardEvent[], voice: boolean, signal?: AbortSignal) =>
  streamPost(`/api/sessions/${sessionId}/react`, { events, voice }, signal);

/** Asks for the opening message of a session with no messages yet. */
export const streamGreeting = (sessionId: number, voice: boolean, signal?: AbortSignal) => streamPost(`/api/sessions/${sessionId}/greet`, { voice }, signal);

/** The connection closed before the reply's done event: the reply goes on server-side and can be resumed. */
export class Disconnected extends Error {}

/** Reattaches to a reply still being written (or just finished), replaying it from the start; null when there is none. */
export async function resumeStream(sessionId: number, signal?: AbortSignal): Promise<AsyncGenerator<StreamEvent> | null> {
  const res = await fetch(`/api/sessions/${sessionId}/stream`, { signal });
  if (res.status === 204) return null;
  return events(res);
}

async function* streamPost(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  const res = await fetch(path, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  yield* events(res);
}

async function* events(res: Response): AsyncGenerator<StreamEvent> {
  if (!res.ok) throw await toApiError(res);
  if (!res.body) throw new ApiError("Empty response", res.status);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "";
  for (;;) {
    let chunk: ReadableStreamReadResult<string>;
    try {
      chunk = await reader.read();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new Disconnected("Connection lost");
    }
    if (chunk.done) throw new Disconnected("Connection lost");
    buf += chunk.value;
    let sep: number;
    while ((sep = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, sep);
      buf = buf.slice(sep + 2);
      if (!frame.startsWith("data: ")) continue;
      const ev = JSON.parse(frame.slice(6)) as StreamEvent;
      if (ev.type === "done") return;
      yield ev;
    }
  }
}
