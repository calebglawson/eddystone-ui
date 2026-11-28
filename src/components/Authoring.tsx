import { useState } from "react";
import {
  useApproveDraft,
  useBooks,
  useCreateDraftJob,
  useDeleteDraft,
  useDrafts,
  useEstimate,
  useFindOverlaps,
  useLibrary,
  useRetryDraftJob,
  useSaveDraft,
  useUploadBook,
} from "../api/queries";
import type { Book, DraftJob, PageRange, SkillDraft } from "../api/types";
import { inputClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";
import { Button, Card, FileButton, Markdown, Status } from "./ui";

export function AddFromBook() {
  const books = useBooks();
  const [open, setOpen] = useState(false);
  if (!books.data) return <Status error={books.error} />;
  const { enabled, hint, books: list, jobs, batch_pages } = books.data;
  const working = list.filter((b) => hasWorkLeft(b, jobs));
  const earlier = list.filter((b) => !hasWorkLeft(b, jobs));

  return (
    <section className="mb-6">
      <Button variant="ghost" onClick={() => setOpen(!open)}>
        {open ? "Close" : "Add skills from a book"}
      </Button>
      {open && (
        <Card className="mt-3 space-y-4">
          {!enabled ? (
            <p className="text-sm text-danger">{hint}</p>
          ) : (
            <>
              <UploadBook />
              {working.map((b) => (
                <DraftFromBook key={b.id} book={b} batchPages={batch_pages} />
              ))}
              {earlier.length > 0 && (
                <details className="border-t border-line pt-3">
                  <summary className="min-h-10 cursor-pointer text-sm text-muted">Earlier books, fully drafted ({earlier.length})</summary>
                  {earlier.map((b) => (
                    <DraftFromBook key={b.id} book={b} batchPages={batch_pages} />
                  ))}
                </details>
              )}
            </>
          )}
          {jobs.length > 0 && <Jobs jobs={jobs} books={list} />}
        </Card>
      )}
    </section>
  );
}

/** A book still has work if some page isn't covered by a drafting run yet, or a run is going. */
function hasWorkLeft(book: Book, jobs: DraftJob[]) {
  const mine = jobs.filter((j) => j.book_id === book.id);
  if (mine.some((j) => j.status === "pending" || j.status === "failed")) return true;
  const covered = new Set<number>();
  mine.filter((j) => j.status === "done").forEach((j) => {
    for (let p = j.first_page; p <= j.last_page; p++) covered.add(p);
  });
  return covered.size < book.page_count;
}

function UploadBook() {
  const upload = useUploadBook();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [owned, setOwned] = useState(false);
  const [key, setKey] = useState(0);
  const submit = () => {
    const form = new FormData();
    form.append("file", file!);
    form.append("title", title);
    form.append("author", author);
    upload.mutate(form, {
      onSuccess: () => {
        setFile(null);
        setTitle("");
        setAuthor("");
        setOwned(false);
        setKey((k) => k + 1);
      },
    });
  };
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Upload a PDF you own</h3>
      <FileButton key={key} accept=".pdf,application/pdf" label="Choose PDF…" files={file ? [file] : []} onFiles={(l) => setFile(l?.[0] ?? null)} />
      <div className="flex gap-2">
        <input className={inputClass} placeholder="Title (with edition and year)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className={inputClass} placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
      </div>
      <p className="text-xs text-muted">
        Upload only books you own. The pages you draft from are sent to Claude, and the skills it drafts are summaries of someone else's copyrighted
        work: keep them for your own use, and don't publish or share them. The PDF stays on your server.
      </p>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-water)]" checked={owned} onChange={(e) => setOwned(e.target.checked)} />
        I own this book, and I'll keep skills drafted from it for my personal use.
      </label>
      <Button disabled={!file || !title.trim() || !author.trim() || !owned || upload.isPending} onClick={submit}>
        {upload.isPending ? "Uploading..." : "Upload"}
      </Button>
      <Status error={upload.error} />
    </div>
  );
}

function DraftFromBook({ book, batchPages }: { book: Book; batchPages: number }) {
  const estimate = useEstimate();
  const create = useCreateDraftJob();
  const [range, setRange] = useState<PageRange>({ first_page: 1, last_page: book.page_count, page_offset: 0, focus: "" });
  const set = (patch: Partial<PageRange>) => {
    setRange({ ...range, ...patch });
    estimate.reset();
  };
  const pages = range.last_page - range.first_page + 1;
  const num = (v: string) => Math.max(0, Number(v) || 0);

  return (
    <div className="space-y-2 border-t border-line pt-3">
      <h3 className="text-sm font-semibold">
        {book.title} <span className="font-normal text-muted">· {book.author} · {book.page_count} pages</span>
      </h3>
      <div className="grid grid-cols-2 gap-2 text-xs text-muted">
        <label>
          First page
          <input type="number" className={inputClass} value={range.first_page} onChange={(e) => set({ first_page: num(e.target.value) })} />
        </label>
        <label>
          Last page
          <input type="number" className={inputClass} value={range.last_page} onChange={(e) => set({ last_page: num(e.target.value) })} />
        </label>
      </div>
      <p className="text-xs text-muted">
        Pages as your PDF viewer numbers them. Defaults to the whole book; long ranges are drafted {batchPages} pages at a time.
      </p>
      <input className={inputClass} placeholder="Focus (optional), e.g. perfectionism" value={range.focus} onChange={(e) => set({ focus: e.target.value })} />
      <div className="flex items-center gap-2">
        <Button variant="ghost" disabled={pages < 1 || range.last_page > book.page_count || estimate.isPending} onClick={() => estimate.mutate({ bookId: book.id, range })}>
          Estimate
        </Button>
        <Button disabled={!estimate.data || create.isPending} onClick={() => create.mutate({ bookId: book.id, range }, { onSuccess: () => estimate.reset() })}>
          Draft skills
        </Button>
      </div>
      {estimate.data && (
        <div className="text-sm">
          <p>
            {estimate.data.pages} pages, about {estimate.data.estimated_tokens.toLocaleString()} tokens to read (estimate)
            {estimate.data.batches > 1 && `, drafted in ${estimate.data.batches} batches of up to ${estimate.data.batch_pages} pages`}.
          </p>
          <p className="mt-1 whitespace-pre-wrap rounded bg-paper p-2 text-xs text-muted">
            {estimate.data.first_page_preview
              ? `Page ${estimate.data.preview_page} starts: ${estimate.data.first_page_preview}`
              : "No text found in these pages; the PDF may be scanned images."}
          </p>
        </div>
      )}
      <Status error={estimate.error ?? create.error} />
    </div>
  );
}

function Jobs({ jobs, books }: { jobs: DraftJob[]; books: Book[] }) {
  const retry = useRetryDraftJob();
  // The worker drafts one run at a time, oldest first.
  const running = Math.min(...jobs.filter((j) => j.status === "pending").map((j) => j.id));
  return (
    <div className="border-t border-line pt-3">
      <h3 className="mb-1 text-sm font-semibold">Recent drafting runs</h3>
      <ol className="space-y-1 text-sm">
        {jobs.slice(0, 5).map((j) => (
          <li key={j.id} className="space-x-2">
            <span className="font-medium">{books.find((b) => b.id === j.book_id)?.title ?? "Book"}</span>
            <span className="text-muted">
              pages {j.first_page}-{j.last_page}:
            </span>
            <span>
              {j.status !== "pending"
                ? j.status
                : j.id !== running
                  ? "waiting for the run above to finish"
                  : j.batches_total > 1
                    ? `drafting batch ${Math.min(j.batches_done + 1, j.batches_total)} of ${j.batches_total}...`
                    : "drafting..."}
            </span>
            {j.status === "failed" && (
              <>
                <span className="text-xs text-danger">{j.error}</span>
                <button className="min-h-10 px-2 text-xs underline" onClick={() => retry.mutate(j.id)}>
                  Retry
                </button>
              </>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Title, framework, when-to-use and body of a draft's Markdown, for triage without reading YAML. */
export function parseDraft(md: string) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const fm = m?.[1] ?? "";
  const field = (k: string) => fm.match(new RegExp(`^${k}:\\s*"?(.*?)"?\\s*$`, "m"))?.[1]?.replace(/\\"/g, '"') ?? "";
  return { title: field("title"), framework: field("framework"), when: field("when_to_use"), body: (m?.[2] ?? md).trim() };
}

export function Drafts() {
  const drafts = useDrafts();
  const approve = useApproveDraft();
  const discard = useDeleteDraft();
  const findOverlaps = useFindOverlaps();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ busy: boolean; errors: string[] }>({ busy: false, errors: [] });
  const hidden = useHidden();
  const list = (drafts.data ?? []).filter((d) => !hidden.has(`draft:${d.slug}`));
  // Drop selections whose drafts are gone (approved or discarded elsewhere).
  const chosen = list.filter((d) => selected.has(d.slug)).map((d) => d.slug);
  if (!list.length) return <p className="text-sm text-muted">No drafts waiting. Draft skills from a book above.</p>;

  const toggle = (slug: string) => {
    const next = new Set(selected);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    setSelected(next);
  };
  async function each(action: "approve" | "discard", slugs: string[]) {
    setBulk({ busy: true, errors: [] });
    const errors: string[] = [];
    for (const slug of slugs) {
      try {
        await (action === "approve" ? approve : discard).mutateAsync(slug);
      } catch (e) {
        errors.push(`${slug}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }
    setBulk({ busy: false, errors });
    // New skills may overlap old ones: look again in the background.
    if (action === "approve" && errors.length < slugs.length) findOverlaps.mutate();
  }
  function run(action: "approve" | "discard") {
    const slugs = chosen;
    setSelected(new Set());
    if (action === "approve") return void each("approve", slugs);
    deferDelete(`Discarded ${slugs.length} draft${slugs.length === 1 ? "" : "s"}`, slugs.map((s) => `draft:${s}`), () => void each("discard", slugs));
  }

  return (
    <section>
      <h2 className="mb-1 font-semibold">Drafts to review ({list.length})</h2>
      <p className="mb-3 text-sm text-muted">Check each against the book, edit as needed, then approve it into the library.</p>
      <div className="sticky top-[var(--topbar-h,0px)] z-10 -mx-4 mb-3 flex flex-wrap items-center gap-2 border-b border-line bg-paper px-4 py-2 text-sm">
        <label className="flex min-h-10 items-center gap-2">
          <input
            type="checkbox"
            className="h-5 w-5"
            checked={chosen.length === list.length}
            onChange={(e) => setSelected(e.target.checked ? new Set(list.map((d) => d.slug)) : new Set())}
          />
          {chosen.length ? `${chosen.length} selected` : "Select all"}
        </label>
        <span className="flex-1" />
        <Button className="min-h-10" disabled={!chosen.length || bulk.busy} onClick={() => run("approve")}>
          Approve selected
        </Button>
        <Button variant="ghost" className="min-h-10" disabled={!chosen.length || bulk.busy} onClick={() => run("discard")}>
          Discard selected
        </Button>
      </div>
      {bulk.errors.length > 0 && (
        <div className="mb-3 text-sm text-danger">
          {bulk.errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      <div className="space-y-3">
        {list.map((d) => (
          <DraftEditor key={d.slug} draft={d} selected={selected.has(d.slug)} onToggle={() => toggle(d.slug)} />
        ))}
      </div>
    </section>
  );
}

function DraftEditor({ draft, selected, onToggle }: { draft: SkillDraft; selected: boolean; onToggle: () => void }) {
  const save = useSaveDraft();
  const approve = useApproveDraft();
  const discard = useDeleteDraft();
  const [text, setText] = useState(draft.markdown);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const dirty = text !== draft.markdown;
  const parsed = parseDraft(text);

  return (
    <Card className={selected ? "border-water" : ""}>
      <div className="flex items-start gap-3">
        <input type="checkbox" aria-label={`Select ${parsed.title || draft.slug}`} className="mt-1 h-5 w-5 shrink-0" checked={selected} onChange={onToggle} />
        <button className="min-w-0 flex-1 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="font-medium hover:underline">{parsed.title || draft.slug}</span>
          {parsed.framework && <span className="ml-2 text-xs text-muted">{parsed.framework}</span>}
          {parsed.when && <span className="mt-0.5 block text-sm text-muted">{parsed.when}</span>}
        </button>
      </div>
      {draft.replaces?.length > 0 && <Replaces slugs={draft.replaces} />}
      {open && (
        <div className="mt-3 space-y-3">
          <div className={editing ? "grid gap-3 lg:grid-cols-2" : ""}>
            {editing && <textarea className={`${inputClass} min-h-80 font-mono text-base sm:text-xs`} value={text} onChange={(e) => setText(e.target.value)} />}
            <div className="rounded-lg bg-paper p-3 text-sm">
              <Markdown>{parsed.body}</Markdown>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" className="min-h-10" onClick={() => setEditing(!editing)}>
              {editing ? "Close editor" : "Edit"}
            </Button>
            {dirty && (
              <Button variant="ghost" className="min-h-10" disabled={save.isPending} onClick={() => save.mutate({ slug: draft.slug, markdown: text })}>
                Save edits
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button className="min-h-10" disabled={dirty || approve.isPending} title={dirty ? "Save your edits first" : ""} onClick={() => approve.mutate(draft.slug)}>
          Approve
        </Button>
        <Button variant="ghost" className="min-h-10" onClick={() => deferDelete(`Discarded "${parsed.title || draft.slug}"`, [`draft:${draft.slug}`], () => discard.mutate(draft.slug))}>
          Discard
        </Button>
      </div>
      <Status error={save.error ?? approve.error ?? discard.error} />
    </Card>
  );
}

/** For a merged draft: the skills it will replace, each expandable so nothing lost goes unnoticed. */
function Replaces({ slugs }: { slugs: string[] }) {
  const lib = useLibrary();
  return (
    <div className="mt-2 space-y-1 rounded-lg bg-paper p-2 text-sm">
      <p className="text-xs text-muted">Approving replaces these skills; their commitments move to this one.</p>
      {slugs.map((slug) => {
        const sk = lib.data?.find((s) => s.slug === slug);
        return (
          <details key={slug}>
            <summary className="min-h-8 cursor-pointer">{sk?.title ?? slug}</summary>
            {sk && (
              <div className="mt-1 border-l-2 border-line pl-3">
                <Markdown>{sk.body}</Markdown>
              </div>
            )}
          </details>
        );
      })}
    </div>
  );
}
