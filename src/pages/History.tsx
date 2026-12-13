import { useState } from "react";
import { Link } from "react-router-dom";
import { useDeleteDocument, useDocuments, useFinishRecording, useResummarize, useTranscriptSpeakers, useUploadDocuments } from "../api/queries";
import { ConsentCheckbox } from "../components/Consent";
import { useRecorder } from "../voice/hooks";
import { Button, Card, Checkbox, Chip, FileButton, IconAction, SectionHead, Status } from "../components/ui";
import { buttonClass, formatDayTime, formatMonth, inputClass, textLinkClass } from "../format";
import { DateTimeInput } from "../components/DateTimeInput";
import { deferDelete, useHidden } from "../lib/undo";
import type { Doc } from "../api/types";
import { canRecord } from "../lib/record";

type Kind = "recorded" | "transcript" | "conversation" | "note";
const docKind = (d: Doc): Kind =>
  d.filename === "recording.json" ? "recorded" : d.kind === "transcript" ? "transcript" : d.kind === "conversation" ? "conversation" : "note";
const kindLabel: Record<Kind, string> = { recorded: "Recording", transcript: "Transcript", conversation: "Conversation", note: "Note" };
const kinds: ["all" | Kind, string][] = [
  ["all", "All"],
  ["recorded", "Recordings"],
  ["transcript", "Transcripts"],
  ["conversation", "Conversations"],
  ["note", "Notes"],
];

/** Documents grouped under "Month Year" headings by when they happened (or were added), newest first as listed. */
function byMonth(docs: Doc[]): [string, Doc[]][] {
  const groups = new Map<string, Doc[]>();
  for (const d of docs) {
    const month = formatMonth(d.occurred_on ?? d.created_at);
    groups.set(month, [...(groups.get(month) ?? []), d]);
  }
  return [...groups];
}

export default function HistoryPage() {
  const [kind, setKind] = useState<"all" | Kind>("all");
  const docs = useDocuments();
  const hidden = useHidden();
  const resummarize = useResummarize();
  const del = useDeleteDocument();
  const finish = useFinishRecording();
  const rec = useRecorder();
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">
        Recordings, transcripts, conversations and notes are summarized once when you import them. Eddy looks up the details in a session when they're relevant.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <SectionHead title="Record a call" />
          <p className="text-sm text-muted">
            Record both sides of a call in another Chrome or Edge tab. It's transcribed as you talk and summarized when you stop.
          </p>
          {canRecord ? (
            <Link to="/record" className={buttonClass()}>
              {rec.phase === "recording" ? "Recording now: open" : "Record a call"}
            </Link>
          ) : (
            <p className="text-sm text-muted">
              Recording needs tab-audio sharing, which only Chrome and Edge on a computer offer. In other browsers, import a transcript instead.
            </p>
          )}
        </Card>
        <UploadTranscript />
        <UploadTranscript conversation />
        <ImportNotes />
        <Card className="space-y-3">
          <SectionHead title="Export your data" />
          <p className="text-sm text-muted">
            A zip of everything Eddystone holds about you, as JSON for keeping and Markdown for reading. Book PDFs are listed by title only.
          </p>
          <a href="/api/export" download className={buttonClass()}>
            Export all your data
          </a>
        </Card>
      </div>
      <section>
        <SectionHead title="Imported" className="mb-2" />
        <Status loading={docs.isLoading} error={docs.error} />
        {docs.data?.length === 0 && (
          <p className="text-sm text-muted">No imports yet. Recordings, transcripts, conversations and notes you import show up here.</p>
        )}
        {docs.data && docs.data.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {kinds.map(([k, label]) => (
              <Chip key={k} active={kind === k} onClick={() => setKind(k)}>
                {label}
              </Chip>
            ))}
          </div>
        )}
        {byMonth((docs.data ?? []).filter((d) => !hidden.has(`doc:${d.id}`) && (kind === "all" || docKind(d) === kind))).map(([month, items]) => (
          <div key={month} className="mb-4">
            <h3 className="mb-2 text-sm font-semibold text-muted">{month}</h3>
            <ol className="space-y-2">
              {items.map((d) => (
                <li key={d.id}>
                  {/* No wrapping: Delete stays on the right however long the themes run. */}
                  <Card className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Link to={`/history/${d.id}`} className={`${textLinkClass} font-medium`}>
                        {d.title}
                      </Link>
                      <p className="text-xs text-muted">
                        {kindLabel[docKind(d)]}
                        {d.occurred_on && ` · ${formatDayTime(d.occurred_on, d.occurred_time)}`}
                        {d.status === "digested" && d.digest && ` · ${d.digest.themes.join(", ")}`}
                      </p>
                      {d.status === "failed" && <p className="text-xs text-danger">{d.error}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-sm">
                      {d.status === "pending" && <span className="text-muted">Summarizing…</span>}
                      {d.status === "recording" &&
                        (rec.docId === d.id && (rec.phase === "recording" || rec.phase === "finishing") ? (
                          <span className="text-muted">Recording…</span>
                        ) : (
                          <>
                            <span className="text-muted">Recording interrupted</span>
                            <Button variant="ghost" disabled={finish.isPending} onClick={() => finish.mutate(d.id)}>
                              Finish
                            </Button>
                          </>
                        ))}
                      {d.status === "failed" && (
                        <Button variant="ghost" disabled={resummarize.isPending} onClick={() => resummarize.mutate(d.id)}>
                          {resummarize.isPending && resummarize.variables === d.id ? "Retrying…" : "Retry"}
                        </Button>
                      )}
                      <IconAction
                        icon="trash"
                        boxed
                        label={`Delete “${d.title}”`}
                        onClick={() => deferDelete(`Deleted "${d.title}"`, [`doc:${d.id}`], () => del.mutate(d.id))}
                      />
                    </div>
                  </Card>
                </li>
              ))}
            </ol>
          </div>
        ))}
        <Status error={finish.error ?? resummarize.error} />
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
      <SectionHead title="Import notes" />
      <p className="text-xs text-muted">
        Your own notes as Markdown or text files, or pictures such as a photo of a journal page. You can choose several at once.
      </p>
      <FileButton key={formKey} multiple accept=".md,.txt,image/*" label="Choose files…" files={files} onFiles={choose} />
      <div className="flex items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm">
          Date {files.length > 1 && <span className="text-xs text-muted">(applies to all; leave empty to use a date in each file name)</span>}
          <input type="date" className={`${inputClass} mt-1`} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <Button variant="ghost" className="shrink-0" disabled={files.length === 0 || upload.isPending} onClick={submit}>
          {upload.isPending ? "Importing…" : `Import${files.length ? ` ${files.length}` : ""}`}
        </Button>
      </div>
      <Status error={upload.error} />
    </Card>
  );
}

/**
 * A transcript from Zoom, Teams, Meet, Vibe or a "Name: text" file: pick which speaker is you, confirm consent, upload.
 * With conversation, a chat with someone instead: a chat export (.json, or its folder zipped with photos and voice
 * messages) or "Name: text" lines, and the user confirms they took part.
 */
function UploadTranscript({ conversation = false }: { conversation?: boolean }) {
  const speakers = useTranscriptSpeakers();
  const upload = useUploadDocuments();
  const [file, setFile] = useState<File | null>(null);
  const [self, setSelf] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [consent, setConsent] = useState(false);
  const [formKey, setFormKey] = useState(0);

  function choose(list: FileList | null) {
    const f = list?.[0] ?? null;
    setFile(f);
    setSelf("");
    setDate(f?.name.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "");
    setTime("");
    if (f) speakers.mutate(f);
    else speakers.reset();
  }

  function submit() {
    if (!file || !self || !consent) return;
    const form = new FormData();
    form.append("kind", conversation ? "conversation" : "transcript");
    form.append("files", file);
    form.append("self_label", self);
    form.append("consent", "true");
    if (date) form.append("occurred_on", date);
    if (date && time) form.append("occurred_time", time);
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
      {conversation ? (
        <>
          <SectionHead title="Import a conversation" />
          <p className="text-xs text-muted">
            A conversation you had with someone, to talk through with Eddy: a chat export (.json, or the export folder zipped to include photos, stickers and
            voice messages), or lines like "Name: what they said" (.txt, .md). Include just the stretch you want to talk about.
          </p>
        </>
      ) : (
        <>
          <SectionHead title="Import a transcript" />
          <p className="text-xs text-muted">
            Zoom, Teams or Google Meet captions (.vtt), a{" "}
            <a href="https://github.com/thewh1teagle/vibe" target="_blank" rel="noreferrer" className={textLinkClass}>
              Vibe
            </a>{" "}
            export (.json, or text with speakers), or lines like "Name: what they said" (.txt, .md). Works in any browser.
          </p>
        </>
      )}
      <FileButton
        key={formKey}
        accept={conversation ? ".json,.zip,.txt,.md" : ".vtt,.json,.txt,.md"}
        label="Choose file…"
        files={file ? [file] : []}
        onFiles={choose}
      />
      <Status loading={speakers.isPending} error={speakers.error} />
      {speakers.data && (
        <fieldset className="space-y-1">
          <legend className="text-sm">Which speaker is you?</legend>
          {speakers.data.speakers.map((s) => (
            <label key={s} className="flex min-h-11 items-center gap-3 text-sm">
              <input type="radio" name="self" className="h-5 w-5 accent-[var(--color-water)]" checked={self === s} onChange={() => setSelf(s)} />
              {s}
            </label>
          ))}
        </fieldset>
      )}
      {speakers.data && (
        <div className="text-sm">
          Date
          <DateTimeInput className="mt-1" day={date} time={time} onDay={setDate} onTime={setTime} />
        </div>
      )}
      {conversation ? (
        <div className="space-y-1.5 rounded-lg border-l-4 border-l-water bg-water-soft/40 px-3 py-2.5">
          <Checkbox checked={consent} onChange={setConsent}>
            I took part in this conversation, and I'm responsible for having the right to share it here.
          </Checkbox>
          <p className="pl-8 text-xs text-muted">
            Claude summarizes it and describes its photos and stickers; your speech-to-text server transcribes its voice messages. Each happens once: the
            descriptions and transcripts are kept, the files aren't. The other person's messages go to Claude too, so leave out anything they told you in
            confidence.
          </p>
        </div>
      ) : (
        <ConsentCheckbox checked={consent} onChange={setConsent} />
      )}
      <Button disabled={!file || !self || !consent || upload.isPending} onClick={submit}>
        {upload.isPending ? "Importing…" : "Import"}
      </Button>
      <Status error={upload.error} />
    </Card>
  );
}
