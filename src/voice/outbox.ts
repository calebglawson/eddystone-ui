/**
 * The recorder's outbox: utterance audio waiting to be sent, kept in IndexedDB so a reload or a
 * dropped connection loses nothing. Each clip is deleted as soon as the server has it.
 * Where IndexedDB can't be used (some private windows) it falls back to memory, as before.
 */
export type Speaker = "you" | "them";
/** stopped: the user pressed Stop, so the recording is finished once its clips are sent. */
export type Session = { docId: number; startedAt: number; stopped: boolean };
/** Keyed like the server's segments (document, speaker, start), so sending one twice stores it once. */
export type Clip = { docId: number; speaker: Speaker; startMs: number; wav: Blob };

const SESSIONS = "sessions";
const CLIPS = "clips";
const clipKey = (c: Pick<Clip, "docId" | "speaker" | "startMs">) => [c.docId, c.speaker, c.startMs];
const memKey = (c: Pick<Clip, "docId" | "speaker" | "startMs">) => clipKey(c).join("|");
const memory = { sessions: new Map<number, Session>(), clips: new Map<string, Clip>() };

let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open("eddystone-recorder", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(SESSIONS, { keyPath: "docId" });
        req.result.createObjectStore(CLIPS, { keyPath: ["docId", "speaker", "startMs"] });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** Runs f in one transaction, resolving once it has committed; null when IndexedDB can't be used. */
async function tx<T>(stores: string[], mode: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void): Promise<{ value: T | undefined } | null> {
  const d = await db();
  if (!d) return null;
  try {
    return await new Promise((resolve, reject) => {
      const t = d.transaction(stores, mode);
      const req = f(t);
      t.oncomplete = () => resolve({ value: req ? req.result : undefined });
      t.onerror = t.onabort = () => reject(t.error);
    });
  } catch {
    return null; // quota or a closed database: memory keeps the data for this page's life
  }
}

const docClips = (docId: number) => IDBKeyRange.bound([docId], [docId, []]);

export async function putSession(s: Session) {
  if (!(await tx([SESSIONS], "readwrite", (t) => t.objectStore(SESSIONS).put(s)))) memory.sessions.set(s.docId, s);
}

export async function getSessions(): Promise<Session[]> {
  const r = await tx<Session[]>([SESSIONS], "readonly", (t) => t.objectStore(SESSIONS).getAll());
  const byId = new Map((r?.value ?? []).map((s) => [s.docId, s]));
  for (const s of memory.sessions.values()) byId.set(s.docId, s);
  return [...byId.values()];
}

/** Forgets a recording and any audio still kept for it. */
export async function deleteSession(docId: number) {
  memory.sessions.delete(docId);
  for (const [k, c] of memory.clips) if (c.docId === docId) memory.clips.delete(k);
  await tx([SESSIONS, CLIPS], "readwrite", (t) => {
    t.objectStore(SESSIONS).delete(docId);
    t.objectStore(CLIPS).delete(docClips(docId));
  });
}

export async function putClip(c: Clip) {
  if (!(await tx([CLIPS], "readwrite", (t) => t.objectStore(CLIPS).put(c)))) memory.clips.set(memKey(c), c);
}

/** A recording's waiting clips, earliest first. */
export async function listClips(docId: number): Promise<Clip[]> {
  const r = await tx<Clip[]>([CLIPS], "readonly", (t) => t.objectStore(CLIPS).getAll(docClips(docId)));
  const clips = [...(r?.value ?? []), ...[...memory.clips.values()].filter((c) => c.docId === docId)];
  return clips.sort((a, b) => a.startMs - b.startMs);
}

export async function deleteClip(c: Clip) {
  memory.clips.delete(memKey(c));
  await tx([CLIPS], "readwrite", (t) => t.objectStore(CLIPS).delete(clipKey(c)));
}

/** Removes every kept recording and clip: on sign-out, so no audio stays behind on a shared computer. */
export async function clearAll() {
  memory.sessions.clear();
  memory.clips.clear();
  await tx([SESSIONS, CLIPS], "readwrite", (t) => {
    t.objectStore(SESSIONS).clear();
    t.objectStore(CLIPS).clear();
  });
}
