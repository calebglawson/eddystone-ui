import { useState } from "react";
import { useApproveDraft, useDeleteDraft, useDrafts, useFindOverlaps, useLibrary, useSaveDraft } from "../api/queries";
import type { SkillDraft } from "../api/types";
import { inputClass, linkClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";
import { Button, Card, Checkbox, Markdown, SectionHead, Status } from "./ui";
import { parseDraft } from "../lib/drafts";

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
  if (!list.length)
    return (
      <section>
        <SectionHead title="Drafts to review" className="mb-1" />
        <p className="text-sm text-muted">No drafts waiting. Draft skills from a book below.</p>
      </section>
    );

  const toggle = (slug: string) => {
    const next = new Set(selected);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    setSelected(next);
  };
  async function each(action: "approve" | "discard", slugs: string[]) {
    setBulk({ busy: true, errors: [] });
    const errors: string[] = [];
    const added: string[] = [];
    for (const slug of slugs) {
      try {
        await (action === "approve" ? approve : discard).mutateAsync(slug);
        if (action === "approve" && !list.find((d) => d.slug === slug)?.replaces?.length) added.push(slug);
      } catch (e) {
        errors.push(`${slug}: ${e instanceof Error ? e.message : "failed"}`);
      }
    }
    setBulk({ busy: false, errors });
    // Skills new from a book may duplicate older ones: look for those in the background.
    // A merge only combines skills already reviewed, so approving one doesn't start a search.
    if (added.length) findOverlaps.mutate(added);
  }
  function run(action: "approve" | "discard") {
    const slugs = chosen;
    setSelected(new Set());
    if (action === "approve") return void each("approve", slugs);
    deferDelete(
      `Discarded ${slugs.length} draft${slugs.length === 1 ? "" : "s"}`,
      slugs.map((s) => `draft:${s}`),
      () => void each("discard", slugs),
    );
  }

  return (
    <section>
      <SectionHead title={<>Drafts to review ({list.length})</>} className="mb-1" />
      <p className="mb-3 text-sm text-muted">Check each against the book, edit as needed, then approve it into the library.</p>
      <div className="sticky top-[var(--topbar-h,0px)] z-10 -mx-(--gutter) mb-3 flex flex-wrap items-center gap-2 border-b border-line bg-paper px-(--gutter) py-2 text-sm">
        <label className="flex min-h-11 items-center gap-2">
          <Checkbox checked={chosen.length === list.length} onChange={(on) => setSelected(on ? new Set(list.map((d) => d.slug)) : new Set())} />
          {chosen.length ? `${chosen.length} selected` : "Select all"}
        </label>
        <span className="flex-1" />
        <Button disabled={!chosen.length || bulk.busy} onClick={() => run("approve")}>
          Approve selected
        </Button>
        <Button variant="ghost" disabled={!chosen.length || bulk.busy} onClick={() => run("discard")}>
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
        <Checkbox aria-label={`Select ${parsed.title || draft.slug}`} checked={selected} onChange={onToggle} />
        <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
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
            <Button variant="ghost" onClick={() => setEditing(!editing)}>
              {editing ? "Close editor" : "Edit"}
            </Button>
            {dirty && (
              <Button variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ slug: draft.slug, markdown: text })}>
                Save edits
              </Button>
            )}
          </div>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={dirty || approve.isPending} title={dirty ? "Save your edits first" : ""} onClick={() => approve.mutate(draft.slug)}>
          Approve
        </Button>
        <Button
          variant="ghost"
          onClick={() => deferDelete(`Discarded "${parsed.title || draft.slug}"`, [`draft:${draft.slug}`], () => discard.mutate(draft.slug))}
        >
          Discard
        </Button>
      </div>
      <Status error={save.error ?? approve.error ?? discard.error} />
    </Card>
  );
}

/** For a merged draft: one line naming the skills it replaces; Compare opens each in full so nothing lost goes unnoticed. */
function Replaces({ slugs }: { slugs: string[] }) {
  const lib = useLibrary();
  const [open, setOpen] = useState(false);
  const title = (slug: string) => lib.data?.find((s) => s.slug === slug)?.title ?? slug;
  return (
    <div className="mt-2 text-sm">
      <p className="text-muted">
        Replaces {slugs.map(title).join(", ")}.{" "}
        <button type="button" className={linkClass} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : "Compare"}
        </button>
      </p>
      {open && (
        <div className="mt-2 space-y-1 rounded-lg bg-paper p-2">
          <p className="text-xs text-muted">Approving retires these; their commitments move to the merged skill.</p>
          {slugs.map((slug) => {
            const sk = lib.data?.find((s) => s.slug === slug);
            return (
              <details key={slug}>
                <summary className="min-h-11 cursor-pointer py-3 leading-5">{title(slug)}</summary>
                {sk && (
                  <div className="mt-1 border-l-2 border-line pl-3">
                    <Markdown>{sk.body}</Markdown>
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
