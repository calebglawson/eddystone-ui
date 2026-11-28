import { useState } from "react";
import { Link } from "react-router-dom";
import { useDeleteDocument, useDocuments, useFinishRecording, useRedigest, useTranscriptSpeakers, useUploadDocuments } from "../api/queries";
import { ConsentCheckbox } from "../components/Consent";
import { useRecorder } from "../voice/hooks";
import { Button, Card, FileButton, Status } from "../components/ui";
import { formatDay, inputClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";
import type { Doc } from "../api/types";

// Recording captures another tab's audio, which only desktop Chromium browsers support.
const canRecord =
  typeof navigator !== "undefined" &&
  /Chrome\//.test(navigator.userAgent) &&
  !/Mobi|Android/.test(navigator.userAgent) &&
  typeof navigator.mediaDevices?.getDisplayMedia === "function";

type Kind = "recorded" | "transcript" | "note";
const docKind = (d: Doc): Kind => (d.filename === "recording.json" ? "recorded" : d.kind === "transcript" ? "transcript" : "note");
const kindLabel: Record<Kind, string> = { recorded: "Recorded session", transcript: "Uploaded transcript", note: "Note" };
const kinds: ["all" | Kind, string][] = [
  ["all", "All"],
  ["recorded", "Recorded"],
  ["transcript", "Transcripts"],
  ["note", "Notes"],
];

/** Documents grouped under "Month Year" headings by when they happened (or were added), newest first as listed. */
function byMonth(docs: Doc[]): [string, Doc[]][] {
  const groups = new Map<string, Doc[]>();
  for (const d of docs) {
    const [y, m] = (d.occurred_on ?? d.created_at).slice(0, 7).split("-").map(Number);
    const month = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    groups.set(month, [...(groups.get(month) ?? []), d]);
  }
  return [...groups];
}

export default function HistoryPage() {
  const [kind, setKind] = useState<"all" | Kind>("all");
  const docs = useDocuments();
  const hidden = useHidden();
  const redigest = useRedigest();
  const del = useDeleteDocument();
  const finish = useFinishRecording();
  const rec = useRecorder();
  return (
    <div className="space-y-8">
      <div>
        <p className="text-sm text-muted">
          Recorded sessions and notes are summarized once when saved. In sessions, eddy sees a one-line list of them and searches for details only
          when they're relevant.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">Record a session</h2>
          <p className="text-sm text-muted">Record both sides of a call in another Chrome or Edge tab. It's transcribed as you talk and summarized when you stop.</p>
          {canRecord ? (
            <Link to="/record" className="inline-block rounded-lg bg-water px-4 py-2 text-sm font-medium text-on-water">
              {rec.phase === "recording" ? "Recording now: open" : "Record a session"}
            </Link>
          ) : (
            <p className="text-sm text-muted">
              Recording needs tab-audio sharing, which only Chrome and Edge on a computer offer. In other browsers, upload a transcript instead.
            </p>
          )}
        </Card>
        <UploadTranscript />
        <ImportNotes />
      </div>
      <section>
        <h2 className="mb-2 font-semibold">Sessions and notes</h2>
        <Status loading={docs.isLoading} error={docs.error} />
        {docs.data?.length === 0 && <p className="text-sm text-muted">Nothing imported yet.</p>}
        {docs.data && docs.data.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {kinds.map(([k, label]) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={`min-h-8 rounded-full border px-3 text-xs ${kind === k ? "border-water bg-water text-on-water" : "border-line"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {byMonth((docs.data ?? []).filter((d) => !hidden.has(`doc:${d.id}`) && (kind === "all" || docKind(d) === kind))).map(([month, items]) => (
          <div key={month} className="mb-4">
            <h3 className="mb-2 text-sm font-semibold text-muted">{month}</h3>
        <ol className="space-y-2">
          {items.map((d) => (
            <li key={d.id}>
              <Card className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/history/${d.id}`} className="font-medium hover:underline">
                    {d.title}
                  </Link>
                  <p className="text-xs text-muted">
                    {kindLabel[docKind(d)]}
                    {d.occurred_on && ` · ${formatDay(d.occurred_on)}`}
                    {d.status === "digested" && d.digest && ` · ${d.digest.themes.join(", ")}`}
                  </p>
                  {d.status === "failed" && <p className="text-xs text-danger">{d.error}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2 text-sm">
                  {d.status === "pending" && <span className="text-muted">Summarizing...</span>}
                  {d.status === "recording" &&
                    (rec.docId === d.id && (rec.phase === "recording" || rec.phase === "finishing") ? (
                      <span className="text-muted">Recording...</span>
                    ) : (
                      <>
                        <span className="text-muted">Recording interrupted</span>
                        <Button variant="ghost" disabled={finish.isPending} onClick={() => finish.mutate(d.id)}>
                          Finish
                        </Button>
                      </>
                    ))}
                  {d.status === "failed" && (
                    <Button variant="ghost" onClick={() => redigest.mutate(d.id)}>
                      Retry
                    </Button>
                  )}
                  <button className="min-h-10 px-2 text-xs text-muted underline" onClick={() => deferDelete(`Deleted "${d.title}"`, [`doc:${d.id}`], () => del.mutate(d.id))}>
                    Delete
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ol>
          </div>
        ))}
        <Status error={finish.error} />
      </section>
    </div>
  );
}

function ImportNotes() {
  const upload = useUploadDocuments();
  const [files, setFiles] = useState<File[]>([]);
  const [date, setDate] = useState("");
  const [formKey, setFormKey] = useState(0);

  function choose(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    setFiles(chosen);
    const m = chosen[0]?.name.match(/\d{4}-\d{2}-\d{2}/);
    setDate(chosen.length === 1 && m ? m[0] : "");
  }

  function submit() {
    const form = new FormData();
    form.append("kind", "personal_note");
    files.forEach((f) => form.append("files", f));
    if (date) form.append("occurred_on", date);
    upload.mutate(form, {
      onSuccess: () => {
        setFiles([]);
        setFormKey((k) => k + 1);
      },
    });
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Import notes</h2>
      <p className="text-xs text-muted">Your own notes as Markdown or text files. You can choose several at once.</p>
      <FileButton key={formKey} multiple accept=".md,.txt" label="Choose files…" files={files} onFiles={choose} />
      <label className="block text-sm">
        Date {files.length > 1 && <span className="text-xs text-muted">(applies to all; leave empty to use a date in each file name)</span>}
        <input type="date" className={`${inputClass} mt-1`} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <Button variant="ghost" disabled={files.length === 0 || upload.isPending} onClick={submit}>
        {upload.isPending ? "Uploading..." : `Import ${files.length || ""} file${files.length === 1 ? "" : "s"}`}
      </Button>
      <Status error={upload.error} />
    </Card>
  );
}

/** A transcript from Zoom, Teams, Meet, Vibe or a "Name: text" file: pick which speaker is you, confirm consent, upload. */
function UploadTranscript() {
  const speakers = useTranscriptSpeakers();
  const upload = useUploadDocuments();
  const [file, setFile] = useState<File | null>(null);
  const [self, setSelf] = useState("");
  const [date, setDate] = useState("");
  const [consent, setConsent] = useState(false);
  const [formKey, setFormKey] = useState(0);

  function choose(list: FileList | null) {
    const f = list?.[0] ?? null;
    setFile(f);
    setSelf("");
    setDate(f?.name.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "");
    if (f) speakers.mutate(f);
    else speakers.reset();
  }

  function submit() {
    if (!file || !self || !consent) return;
    const form = new FormData();
    form.append("kind", "transcript");
    form.append("files", file);
    form.append("self_label", self);
    form.append("consent", "true");
    if (date) form.append("occurred_on", date);
    upload.mutate(form, {
      onSuccess: () => {
        setFile(null);
        setSelf("");
        setConsent(false);
        speakers.reset();
        setFormKey((k) => k + 1);
      },
    });
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">Upload a transcript</h2>
      <p className="text-xs text-muted">
        A transcript with speaker names: Zoom, Teams or Google Meet captions (.vtt), a Vibe export (.json or text), or lines like "Name: what they
        said" (.txt, .md). Works in any browser.
      </p>
      <FileButton key={formKey} accept=".vtt,.json,.txt,.md" label="Choose file…" files={file ? [file] : []} onFiles={choose} />
      <Status loading={speakers.isPending} error={speakers.error} />
      {speakers.data && (
        <fieldset className="space-y-1">
          <legend className="text-sm">Which speaker is you?</legend>
          {speakers.data.speakers.map((s) => (
            <label key={s} className="flex min-h-10 items-center gap-3 text-sm">
              <input type="radio" name="self" className="h-5 w-5 accent-[var(--color-water)]" checked={self === s} onChange={() => setSelf(s)} />
              {s}
            </label>
          ))}
        </fieldset>
      )}
      {speakers.data && (
        <>
          <label className="block text-sm">
            Date
            <input type="date" className={`${inputClass} mt-1`} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <ConsentCheckbox checked={consent} onChange={setConsent} />
        </>
      )}
      <Button variant="ghost" disabled={!file || !self || !consent || upload.isPending} onClick={submit}>
        {upload.isPending ? "Uploading..." : "Upload transcript"}
      </Button>
      <Status error={upload.error} />
    </Card>
  );
}
