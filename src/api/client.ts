import type { StreamEvent } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(message: string, status: number, body?: unknown) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined || isForm ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const text = await res.text();
  const parsed: unknown = text ? JSON.parse(text) : undefined;
  if (!res.ok) {
    const msg =
      typeof parsed === "object" && parsed !== null && "error" in parsed && typeof parsed.error === "string"
        ? parsed.error
        : `${res.status} ${res.statusText}`;
    throw new ApiError(msg, res.status, parsed);
  }
  return parsed as T;
}

async function getText(path: string): Promise<string> {
  const res = await fetch(`/api${path}`);
  if (!res.ok) throw new ApiError(`${res.status} ${res.statusText}`, res.status);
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

/** POSTs a message and yields the server-sent events of the reply. voice: the reply will be read aloud. */
export const streamMessage = (sessionId: number, text: string, voice: boolean, signal?: AbortSignal) =>
  streamPost(`/api/sessions/${sessionId}/messages`, { text, voice }, signal);

/** Asks for the opening message of a session with no messages yet. */
export const streamGreeting = (sessionId: number, voice: boolean, signal?: AbortSignal) =>
  streamPost(`/api/sessions/${sessionId}/greet`, { voice }, signal);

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
  if (!res.ok || !res.body) {
    const body = await res.text();
    throw new ApiError(body || res.statusText, res.status);
  }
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
