import { useState } from "react";
import { useBooks, useCreateDraftJob, useDeleteBook, useEstimate, useRetryDraftJob, useUploadBook } from "../api/queries";
import type { Book, DraftJob, PageRange } from "../api/types";
import { inputClass, listCardClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";
import { Button, Card, Checkbox, FileButton, IconAction, SectionHead, Status, SubHead } from "./ui";

/** Books to draft from: one row each with its drafting status, and a page-range form opened from the row. */
export function Books() {
  const books = useBooks();
  const remove = useDeleteBook();
  const hidden = useHidden();
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  if (!books.data) return <Status loading={books.isLoading} error={books.error} />;
  const { enabled, hint, books: list, jobs, batch_pages } = books.data;
  // The worker drafts one run at a time, oldest first.
  const running = Math.min(...jobs.filter((j) => j.status === "pending").map((j) => j.id));
  const rows = list.filter((b) => !hidden.has(`book:${b.id}`)).map((book) => ({ book, progress: bookProgress(book, jobs) }));
  const working = rows.filter((r) => !r.progress.done);
  const finished = rows.filter((r) => r.progress.done);
  const row = ({ book, progress }: (typeof rows)[number]) => (
    <BookRow
      key={book.id}
      book={book}
      progress={progress}
      running={running}
      batchPages={batch_pages}
      open={openId === book.id}
      onToggle={() => setOpenId(openId === book.id ? null : book.id)}
      onRemove={() => deferDelete(`Removed "${book.title}"`, [`book:${book.id}`], () => remove.mutate(book.id))}
    />
  );

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHead title="Books" />
        {enabled && (
          <Button variant="ghost" aria-expanded={adding} aria-label={adding ? undefined : "Add a book"} onClick={() => setAdding(!adding)}>
            {adding ? "Cancel" : "Add"}
          </Button>
        )}
      </div>
      {!enabled ? (
        <p className="text-sm text-muted">{hint}</p>
      ) : (
        <>
          {adding && <UploadBook onDone={() => setAdding(false)} />}
          <Status error={remove.error} />
          {list.length === 0 && !adding && <p className="text-sm text-muted">Add a PDF of a book you own to draft its skills and ideas.</p>}
          {working.length > 0 && <div className={listCardClass}>{working.map(row)}</div>}
          {finished.length > 0 && (
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm text-muted">
                <span className="transition group-open:rotate-90">›</span>
                Fully drafted ({finished.length})
              </summary>
              <div className={`mt-2 ${listCardClass}`}>{finished.map(row)}</div>
            </details>
          )}
        </>
      )}
    </section>
  );
}

type Progress = { covered: number; firstUndrafted: number; pending?: DraftJob; failed?: DraftJob; done: boolean };

/** How much of a book its finished runs cover, and any run still going or failed. */
function bookProgress(book: Book, jobs: DraftJob[]): Progress {
  const mine = jobs.filter((j) => j.book_id === book.id);
  const covered = new Set<number>();
  mine
    .filter((j) => j.status === "done")
    .forEach((j) => {
      for (let p = j.first_page; p <= j.last_page; p++) covered.add(p);
    });
  let firstUndrafted = 1;
  while (covered.has(firstUndrafted) && firstUndrafted < book.page_count) firstUndrafted++;
  const pending = mine.find((j) => j.status === "pending");
  const failed = mine.find((j) => j.status === "failed");
  return { covered: covered.size, firstUndrafted, pending, failed, done: !pending && !failed && covered.size >= book.page_count };
}

function BookRow({
  book,
  progress: p,
  running,
  batchPages,
  open,
  onToggle,
  onRemove,
}: {
  book: Book;
  progress: Progress;
  running: number;
  batchPages: number;
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const retry = useRetryDraftJob();
  const job = p.pending ?? p.failed;
  const range = job && `pages ${job.first_page}–${job.last_page}`;
  let status: string;
  if (p.pending) {
    status =
      p.pending.id !== running
        ? `Waiting to draft ${range}`
        : p.pending.batches_total > 1
          ? `Drafting ${range}: batch ${Math.min(p.pending.batches_done + 1, p.pending.batches_total)} of ${p.pending.batches_total}…`
          : `Drafting ${range}…`;
  } else if (p.failed) status = `Drafting ${range} failed: ${p.failed.error}`;
  else if (p.done) status = "Fully drafted";
  else if (p.covered > 0) status = `${p.covered} of ${book.page_count} pages drafted`;
  else status = "Not drafted yet";

  return (
    <div className="px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{book.title}</p>
          <p className="text-xs text-muted">
            {book.author} · {book.page_count} pages
          </p>
          <p className={`mt-1 text-sm ${p.failed && !p.pending ? "text-danger" : "text-muted"}`}>
            {status}
            {p.failed && !p.pending && (
              <Button variant="link" className="ml-1" disabled={retry.isPending} onClick={() => retry.mutate(p.failed!.id)}>
                Retry
              </Button>
            )}
          </p>
          <Status error={retry.error} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" aria-expanded={open} onClick={onToggle}>
            {open ? "Close" : "Draft pages…"}
          </Button>
          {/* The worker may be reading the PDF while a run waits or drafts. */}
          <IconAction icon="trash" boxed label={`Remove ${book.title}`} disabled={!!p.pending} onClick={onRemove} />
        </div>
      </div>
      {open && <RangeForm book={book} start={p.done ? 1 : p.firstUndrafted} batchPages={batchPages} onDone={onToggle} />}
    </div>
  );
}

function UploadBook({ onDone }: { onDone: () => void }) {
  const upload = useUploadBook();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [owned, setOwned] = useState(false);
  const submit = () => {
    const form = new FormData();
    form.append("file", file!);
    form.append("title", title);
    form.append("author", author);
    upload.mutate(form, { onSuccess: onDone });
  };
  return (
    <Card className="space-y-3">
      <SubHead>Add a PDF you own</SubHead>
      <FileButton accept=".pdf,application/pdf" label="Choose PDF…" files={file ? [file] : []} onFiles={(l) => setFile(l?.[0] ?? null)} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <input aria-label="Title" className={inputClass} placeholder="Title (with edition and year)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input aria-label="Author" className={inputClass} placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
      </div>
      <p className="text-xs text-muted">
        The PDF stays on your server, and the pages you draft from are sent to Claude. Drafted skills and ideas summarize someone else's copyrighted work, so
        keep them for your own use and don't publish or share them.
      </p>
      <Checkbox checked={owned} onChange={setOwned}>
        I own this book, and I'll keep what's drafted from it for my personal use.
      </Checkbox>
      <Button disabled={!file || !title.trim() || !author.trim() || !owned || upload.isPending} onClick={submit}>
        {upload.isPending ? "Uploading…" : "Upload"}
      </Button>
      <Status error={upload.error} />
    </Card>
  );
}

function RangeForm({ book, start, batchPages, onDone }: { book: Book; start: number; batchPages: number; onDone: () => void }) {
  const estimate = useEstimate();
  const create = useCreateDraftJob();
  const [range, setRange] = useState<PageRange>({ first_page: start, last_page: book.page_count, page_offset: 0, focus: "" });
  const set = (patch: Partial<PageRange>) => {
    setRange({ ...range, ...patch });
    estimate.reset();
  };
  const pages = range.last_page - range.first_page + 1;
  const valid = range.first_page >= 1 && pages >= 1 && range.last_page <= book.page_count;
  const num = (v: string) => Math.max(0, Number(v) || 0);
  const unreadable = !!estimate.data && !estimate.data.ocr && estimate.data.scanned_pages === estimate.data.pages;

  return (
    <div className="mt-3 space-y-2 rounded-lg bg-paper p-3">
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
      <input
        aria-label="Focus"
        className={inputClass}
        placeholder="Focus (optional), e.g. perfectionism"
        value={range.focus}
        onChange={(e) => set({ focus: e.target.value })}
      />
      <p className="text-xs text-muted">Pages as your PDF viewer numbers them. Long ranges are drafted {batchPages} pages at a time.</p>
      {estimate.data && (
        <div className="text-sm">
          <p>
            {estimate.data.pages} pages, about {estimate.data.estimated_tokens.toLocaleString()} tokens to read
            {estimate.data.batches > 1 && `, in ${estimate.data.batches} batches`}.
          </p>
          {estimate.data.scanned_pages > 0 && (
            <p className="mt-1 text-xs text-muted">
              {estimate.data.ocr
                ? `${estimate.data.scanned_pages} pages are scanned; they'll be read with OCR while drafting, which takes longer.`
                : `${estimate.data.scanned_pages} pages are scanned images. Install tesseract on the server to read them.`}
            </p>
          )}
          {estimate.data.first_page_preview && (
            <p className="mt-1 whitespace-pre-wrap rounded bg-card p-2 text-xs text-muted">
              Page {estimate.data.preview_page} starts: {estimate.data.first_page_preview}
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {estimate.data ? (
          <Button disabled={create.isPending || unreadable} onClick={() => create.mutate({ bookId: book.id, range }, { onSuccess: onDone })}>
            {create.isPending ? "Starting…" : `Draft ${pages} pages`}
          </Button>
        ) : (
          <Button variant="ghost" disabled={!valid || estimate.isPending} onClick={() => estimate.mutate({ bookId: book.id, range })}>
            {estimate.isPending ? "Estimating…" : "Estimate"}
          </Button>
        )}
      </div>
      <Status error={estimate.error ?? create.error} />
    </div>
  );
}
