import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useApplyTidyTags,
  useApplyTidyThemes,
  useDismissOverlap,
  useFindOverlaps,
  useMergeSkills,
  useOverlaps,
  usePreviewTidyTags,
  usePreviewTidyThemes,
  useSkillMarkdown,
  useSkillTitle,
} from "../api/queries";
import type { MergeSuggestion, TagChange } from "../api/types";
import { parseDraft } from "../lib/drafts";
import { deferDelete, useHidden } from "../lib/undo";
import { Button, Card, IconAction, Markdown, SectionHead, Status } from "./ui";

/** Groups of skills Claude found overlapping, each with Merge (writes a draft for review) and Dismiss. */
export function Overlaps() {
  const overlaps = useOverlaps();
  const find = useFindOverlaps();
  const hidden = useHidden();
  const list = (overlaps.data ?? []).filter((g) => !hidden.has(`overlap:${g.id}`));
  return (
    <section className="space-y-2">
      <SectionHead title={<>Overlapping skills{list.length > 0 && ` (${list.length})`}</>} />
      <p className="text-sm text-muted">Skills that cover the same ground. Merging writes one combined draft above; nothing changes until you approve it.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" className="min-h-10" disabled={find.isPending} onClick={() => find.mutate()}>
          {find.isPending ? "Looking…" : list.length ? "Look again" : "Find"}
        </Button>
        {find.data && list.length === 0 && <span className="text-sm text-muted">No overlaps found.</span>}
      </div>
      <Status error={find.error ?? overlaps.error} />
      {list.map((g) => (
        <OverlapRow key={g.id} group={g} />
      ))}
    </section>
  );
}

function OverlapRow({ group: g }: { group: MergeSuggestion }) {
  const skillTitle = useSkillTitle();
  const merge = useMergeSkills();
  const dismiss = useDismissOverlap();
  const [comparing, setComparing] = useState(false);
  return (
    <Card className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {g.slugs.map((s) => (
          <Link key={s} to={`/library/${s}`} className="inline-flex min-h-10 items-center rounded-full border border-line px-3 text-sm hover:bg-water-soft">
            {skillTitle(s)}
          </Link>
        ))}
      </div>
      <p className="line-clamp-2 text-sm text-muted" title={g.reason}>
        {g.reason}
      </p>
      {comparing && <Compare slugs={g.slugs} />}
      <div className="flex items-center gap-4">
        <Button variant="ghost" className="min-h-9 px-3 text-sm" aria-expanded={comparing} onClick={() => setComparing(!comparing)}>
          {comparing ? "Hide comparison" : "Compare"}
        </Button>
        <Button className="min-h-9 px-3 text-sm" disabled={merge.isPending} onClick={() => merge.mutate(g.slugs)}>
          {merge.isPending ? "Merging…" : "Merge"}
        </Button>
        <IconAction
          icon="close"
          boxed
          label="Dismiss overlap"
          disabled={merge.isPending}
          onClick={() => deferDelete("Dismissed overlap", [`overlap:${g.id}`], () => dismiss.mutate(g.id))}
        />
      </div>
      {merge.isPending && <p className="text-xs text-muted">Reading the pages each skill cites and writing one draft…</p>}
      {merge.isSuccess && <p className="text-xs text-muted">Draft written: review it under Drafts to review.</p>}
      <Status error={merge.error} />
    </Card>
  );
}

/** Claude proposes one vocabulary for frameworks and tags; you see every change before it's saved. */
/** The skills of an overlap side by side, one scrolling column each, to read before merging. */
function Compare({ slugs }: { slugs: string[] }) {
  return (
    <div className="flex flex-col gap-3 md:grid md:overflow-x-auto md:pb-1" style={{ gridTemplateColumns: `repeat(${slugs.length}, minmax(16rem, 1fr))` }}>
      {slugs.map((s) => (
        <CompareColumn key={s} slug={s} />
      ))}
    </div>
  );
}

function CompareColumn({ slug }: { slug: string }) {
  const skillTitle = useSkillTitle();
  const md = useSkillMarkdown(slug, true);
  const draft = md.data ? parseDraft(md.data) : null;
  return (
    <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-line p-3">
      <h3 className="font-semibold">{skillTitle(slug)}</h3>
      {draft?.when && <p className="mb-2 text-sm text-muted">{draft.when}</p>}
      <Status loading={md.isPending} />
      <Status error={md.error} />
      {draft && <Markdown>{draft.body}</Markdown>}
    </div>
  );
}

/** Groups of themes that say the same thing, each shown with its counts and the wording they'd count as; saved only on Apply. */
export function TidyThemes() {
  const preview = usePreviewTidyThemes();
  const apply = useApplyTidyThemes();
  const [shown, setShown] = useState(true);
  const data = shown ? preview.data : undefined;
  const groups = new Map<string, string[]>();
  for (const [from, to] of Object.entries(data?.aliases ?? {})) groups.set(to, [...(groups.get(to) ?? []), from]);
  const counted = (t: string) => `${t} (${data?.counts[t] ?? 0})`;
  return (
    <div className="mt-3 space-y-2">
      {!data && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="ghost"
            className="min-h-10"
            disabled={preview.isPending}
            onClick={() => {
              apply.reset();
              setShown(true);
              preview.mutate();
            }}
          >
            {preview.isPending ? "Looking…" : "Tidy themes"}
          </Button>
          {apply.isSuccess && <span className="text-sm text-muted">Saved: {apply.data.saved} themes now count together.</span>}
        </div>
      )}
      <Status error={preview.error ?? apply.error} />
      {data && groups.size === 0 && (
        <p className="text-sm text-muted">
          Nothing to tidy.{" "}
          <Button variant="link" className="text-sm" onClick={() => setShown(false)}>
            Close
          </Button>
        </p>
      )}
      {data && groups.size > 0 && (
        <Card className="space-y-3">
          <p className="text-sm text-muted">
            Eddy grouped themes that say the same thing in different words. Your session notes stay as written; only the counts here combine.
          </p>
          <ul className="space-y-1 text-sm">
            {[...groups]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([to, froms]) => (
                <li key={to}>
                  {froms.sort().map(counted).join(", ")} → <span className="font-medium">{counted(to)}</span>
                </li>
              ))}
          </ul>
          <div className="flex items-center gap-4">
            <Button className="min-h-10" disabled={apply.isPending} onClick={() => apply.mutate(data.aliases, { onSuccess: () => setShown(false) })}>
              {apply.isPending ? "Saving…" : "Apply"}
            </Button>
            <Button variant="link" className="text-sm" disabled={apply.isPending} onClick={() => setShown(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

export function TidyTags() {
  const preview = usePreviewTidyTags();
  const apply = useApplyTidyTags();
  const [shown, setShown] = useState(true);
  const data = shown ? preview.data : undefined;
  return (
    <section className="space-y-2">
      <SectionHead title="Tidy tags & frameworks" />
      <p className="text-sm text-muted">
        Book drafts add new tags over time. Eddy merges synonyms and spellings into one name each; you see every change first.
      </p>
      {!data && (
        <Button
          variant="ghost"
          className="min-h-10"
          disabled={preview.isPending}
          onClick={() => {
            apply.reset();
            setShown(true);
            preview.mutate();
          }}
        >
          {preview.isPending ? "Looking…" : "Suggest a tidy-up"}
        </Button>
      )}
      {apply.isSuccess && !data && <p className="text-sm text-muted">Saved: {apply.data.changed} skills updated.</p>}
      <Status error={preview.error ?? apply.error} />
      {data && data.changes.length === 0 && (
        <p className="text-sm text-muted">
          Nothing to tidy.{" "}
          <Button variant="link" className="text-sm" onClick={() => setShown(false)}>
            Close
          </Button>
        </p>
      )}
      {data && data.changes.length > 0 && (
        <Card className="space-y-3">
          <Renames title="Frameworks" map={data.map.frameworks} />
          <Renames title="Tags" map={data.map.tags} />
          <details>
            <summary className="min-h-8 cursor-pointer text-sm">
              {data.changes.length} skill{data.changes.length === 1 ? "" : "s"} change
            </summary>
            <ul className="mt-1 space-y-1 text-sm">
              {data.changes.map((c) => (
                <ChangeLine key={c.slug} change={c} />
              ))}
            </ul>
          </details>
          <div className="flex items-center gap-4">
            <Button className="min-h-10" disabled={apply.isPending} onClick={() => apply.mutate(data.map, { onSuccess: () => setShown(false) })}>
              {apply.isPending ? "Saving…" : "Apply"}
            </Button>
            <Button variant="link" className="text-sm" disabled={apply.isPending} onClick={() => setShown(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}
    </section>
  );
}

function Renames({ title, map }: { title: string; map: Record<string, string> }) {
  const pairs = Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  if (pairs.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-1 space-y-0.5 text-sm">
        {pairs.map(([from, to]) => (
          <li key={from}>{to ? `${from} → ${to}` : <s className="text-muted">{from}</s>}</li>
        ))}
      </ul>
    </div>
  );
}

function ChangeLine({ change: c }: { change: TagChange }) {
  const removed = c.from.tags.filter((t) => !c.to.tags.includes(t));
  const added = c.to.tags.filter((t) => !c.from.tags.includes(t));
  return (
    <li>
      <span className="font-medium">{c.title}</span>
      {c.draft && <span className="text-muted"> (draft)</span>}
      <span className="text-muted">
        {c.from.framework !== c.to.framework && ` · ${c.from.framework} → ${c.to.framework}`}
        {removed.length > 0 && (
          <>
            {" "}
            · <s>{removed.join(", ")}</s>
          </>
        )}
        {added.length > 0 && ` · ${added.join(", ")}`}
      </span>
    </li>
  );
}
