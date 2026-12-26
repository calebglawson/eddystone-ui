import { Disconnected } from "../api/client";
import type { Message, StreamEvent } from "../api/types";
import { apply, type Pending } from "./pending";

// Reattach attempts after a dropped connection, with a growing pause between them.
export const RESUME_TRIES = 5;

type Stream = AsyncGenerator<StreamEvent>;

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
 * Shows a reply as it streams in. If the connection drops (a locked phone, a network change), the
 * reply carries on server-side: wait until the page is back, then replay it from the start.
 * onEvent gets each event with the reply as it then stands. Returns what was shown last.
 */
export async function followReply(o: {
  open: () => Stream;
  /** The reply still being written on the server; null when there is none. */
  resume: () => Promise<Stream | null>;
  base: Pending;
  signal: AbortSignal;
  onEvent: (ev: StreamEvent, p: Pending) => void;
  show: (p: Pending) => void;
}): Promise<Pending> {
  let p = o.base;
  let next: () => Promise<Stream | null> = async () => o.open();
  for (let attempt = 0; ; attempt++) {
    let q = o.base;
    try {
      const stream = await next();
      if (!stream) return p; // nothing to resume: the reply finished a while ago, or the message never arrived
      if (attempt > 0) o.show(p);
      for await (const ev of stream) {
        q = apply(q, ev);
        o.onEvent(ev, q);
        p = q;
        o.show(p);
        if (o.signal.aborted) return p;
      }
      return p;
    } catch (e) {
      if (o.signal.aborted) return p;
      if (!isNetworkError(e) || attempt >= RESUME_TRIES) {
        const lost = isNetworkError(e) || !(e instanceof Error);
        p = { ...p, error: lost ? "Connection lost. Reload to see whether the reply finished." : (e as Error).message };
        o.show(p);
        return p;
      }
      o.show({ ...p, tools: [...p.tools, { text: "Reconnecting…", at: p.reply.length }] });
      await backInView(o.signal);
      await new Promise((r) => setTimeout(r, attempt * 1000));
      if (o.signal.aborted) return p;
      next = o.resume;
    }
  }
}

/** The newest message id, to tell a message sent after it from an older one with the same words. */
export const newestId = (messages: Message[] = []) => Math.max(0, ...messages.map((m) => m.id));

/**
 * Whether a sent message never reached the server, so its words go back in the draft. fresh: messages
 * were reloaded since. Without an error, only an empty reply is in doubt.
 */
export function neverArrived(p: Pending, messages: Message[] = [], text: string, after: number, fresh: boolean) {
  if (messages.some((m) => m.role === "user" && m.id > after && m.text === text)) return false;
  return Boolean(p.error) || (fresh && !p.reply);
}
