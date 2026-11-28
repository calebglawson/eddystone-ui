import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useCommitments,
  useDismissOverlap,
  useEditSkill,
  useFindOverlaps,
  useLibrary,
  useMergeSkills,
  useOverlaps,
  useRestoreSkill,
  useRetiredSkill,
  useRetireSkill,
  useSkillMarkdown,
  useSkillTitle,
} from "../api/queries";
import type { MergeSuggestion, Skill } from "../api/types";
import { parseDraft } from "../components/Authoring";
import { Button, Card, Markdown, Status } from "../components/ui";
import { formatDay, inputClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";

// Tags shown as chips before "More tags"; the rest are still searchable.
const TOP_TAGS = 10;

/** One label per framework, so book drafts that spell it out ("Nonviolent Communication (NVC)") group with the seed entries. */
function frameworkLabel(f: string) {
  const l = f.toLowerCase();
  if (l === "nvc" || l.includes("nonviolent communication")) return "NVC";
  if (l === "act" || l.includes("acceptance and commitment")) return "ACT";
  if (l === "dbt" || l.includes("dialectical behavior")) return "DBT";
  return f;
}

export default function LibraryPage() {
  const lib = useLibrary();
  const hidden = useHidden();
  const [query, setQuery] = useState("");
  const [framework, setFramework] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [allTags, setAllTags] = useState(false);
  const skills = (lib.data ?? []).filter((s) => !hidden.has(`skill:${s.slug}`));
  const frameworks = [...new Set(skills.map((s) => frameworkLabel(s.framework)))].sort();
  const tagCounts = new Map<string, number>();
  skills.forEach((s) => s.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));
  const tags = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
  const q = query.trim().toLowerCase();
  const shown = skills.filter(
    (s) =>
      (!framework || frameworkLabel(s.framework) === framework) &&
      (!tag || s.tags.includes(tag)) &&
      (!q || [s.title, s.when_to_use, s.framework, ...s.tags].some((t) => t.toLowerCase().includes(q))),
  );
  const groups = frameworks.map((f) => [f, shown.filter((s) => frameworkLabel(s.framework) === f)] as const).filter(([, list]) => list.length > 0);

  const chip = (label: string, active: boolean, onClick: () => void) => (
    <button
      key={label}
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-8 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs ${active ? "border-water bg-water text-on-water" : "border-line"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <Overlaps />
      <input
        type="search"
        className={inputClass}
        placeholder={`Search ${skills.length} skills by name, situation or tag`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Status loading={lib.isLoading} error={lib.error} />
      <div className="-mx-(--gutter) flex gap-1.5 overflow-x-auto px-(--gutter) pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {frameworks.map((f) => chip(f, framework === f, () => setFramework(framework === f ? null : f)))}
      </div>
      <div className="-mx-(--gutter) flex items-center gap-1.5 overflow-x-auto px-(--gutter) pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {(allTags ? tags : tags.slice(0, TOP_TAGS)).map((t) => chip(t, tag === t, () => setTag(tag === t ? null : t)))}
        {tags.length > TOP_TAGS && (
          <button className="min-h-8 shrink-0 whitespace-nowrap px-2 text-xs text-muted underline" onClick={() => setAllTags(!allTags)}>
            {allTags ? "Fewer tags" : `More tags (${tags.length - TOP_TAGS})`}
          </button>
        )}
      </div>
      {lib.data && shown.length === 0 && <p className="text-sm text-muted">No skills match.</p>}
      {groups.map(([f, list]) => (
        // Closed until filtering, so the page opens as a short list of frameworks.
        <details key={`${f}-${!q && !tag && !framework}`} open={Boolean(q || tag || framework)} className="group">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-semibold">
            <span className="text-muted transition group-open:rotate-90">›</span>
            {f} <span className="text-sm font-normal text-muted">({list.length})</span>
          </summary>
          <div className="mt-2 space-y-2">
            {list.map((s) => (
              <SkillRow key={s.slug} skill={s} />
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function SkillRow({ skill: s }: { skill: Skill }) {
  return (
    <Link to={`/library/${s.slug}`} className="block">
      <Card className="hover:border-water">
        <span className="font-medium">{s.title}</span>
        <p className="mt-1 text-sm text-muted">{s.when_to_use}</p>
      </Card>
    </Link>
  );
}

/** Groups of skills Claude found overlapping, each with Merge (writes a draft for review) and Dismiss. */
function Overlaps() {
  const overlaps = useOverlaps();
  const find = useFindOverlaps();
  const list = overlaps.data ?? [];
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {list.length > 0 && <h2 className="font-semibold">Possible overlaps ({list.length})</h2>}
        <Button variant="ghost" className="min-h-10" disabled={find.isPending} onClick={() => find.mutate()}>
          {find.isPending ? "Looking for overlaps…" : list.length ? "Look again" : "Find overlapping skills"}
        </Button>
        {find.data && list.length === 0 && <span className="text-sm text-muted">No overlaps found.</span>}
      </div>
      <Status error={find.error ?? overlaps.error} />
      {list.map((g) => (
        <OverlapCard key={g.id} group={g} />
      ))}
    </section>
  );
}

function OverlapCard({ group: g }: { group: MergeSuggestion }) {
  const skillTitle = useSkillTitle();
  const merge = useMergeSkills();
  const dismiss = useDismissOverlap();
  const navigate = useNavigate();
  const hidden = useHidden();
  if (hidden.has(`overlap:${g.id}`)) return null;
  return (
    <Card className="border-water bg-water-soft/40">
      <p className="text-sm">
        {g.slugs.map((s, i) => (
          <span key={s}>
            {i > 0 && " + "}
            <Link to={`/library/${s}`} className="font-medium underline">
              {skillTitle(s)}
            </Link>
          </span>
        ))}
      </p>
      <p className="mt-1 text-sm text-muted">{g.reason}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={merge.isPending} onClick={() => merge.mutate(g.slugs, { onSuccess: () => navigate("/library/drafts") })}>
          {merge.isPending ? "Merging, reading the book pages…" : "Merge into a draft"}
        </Button>
        <Button variant="ghost" disabled={merge.isPending} onClick={() => deferDelete("Dismissed overlap", [`overlap:${g.id}`], () => dismiss.mutate(g.id))}>
          Dismiss
        </Button>
      </div>
      <Status error={merge.error} />
    </Card>
  );
}

export function SkillPage() {
  const { slug } = useParams();
  const lib = useLibrary();
  const commitments = useCommitments();
  const navigate = useNavigate();
  const retire = useRetireSkill();
  const restore = useRestoreSkill();
  const [editing, setEditing] = useState(false);
  const skill = lib.data?.find((s) => s.slug === slug);
  if (!skill) return <MissingSkill slug={slug!} loading={lib.isLoading} error={lib.error} />;
  if (editing) return <SkillEditor skill={skill} onDone={() => setEditing(false)} />;
  const tried = (commitments.data ?? []).filter((c) => c.skill_slug === skill.slug && c.status !== "proposed").sort((a, b) => b.created_at.localeCompare(a.created_at));
  const ratings = tried.flatMap((c) => (c.helpfulness ? [c.helpfulness] : []));
  return (
    <article>
      <Link to="/library" className="inline-flex min-h-10 items-center text-sm text-muted">
        ← Library
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{skill.title}</h1>
      <p className="text-sm text-muted">
        {skill.framework} · {skill.tags.join(", ")}
        {skill.authored && " · authored in eddy"}
        {skill.edited && " · edited in eddy"}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" className="min-h-10" onClick={() => setEditing(true)}>
          Edit
        </Button>
        {skill.edited && (
          <Button variant="ghost" className="min-h-10" disabled={restore.isPending} onClick={() => restore.mutate(skill.slug)}>
            Restore original
          </Button>
        )}
        <Button
          variant="ghost"
          className="min-h-10"
          onClick={() => {
            deferDelete(`Removed "${skill.title}"`, [`skill:${skill.slug}`], () => retire.mutate(skill.slug));
            navigate("/library");
          }}
        >
          Remove from library
        </Button>
        <a href={`/api/library/${skill.slug}/markdown?download=1`} download className="inline-flex">
          <Button variant="ghost" className="min-h-10">
            Download .md
          </Button>
        </a>
      </div>
      <Status error={restore.error} />
      <p className="mt-3 italic">{skill.when_to_use}</p>
      <div className="mt-4">
        <Markdown>{skill.body}</Markdown>
      </div>
      {tried.length > 0 && (
        <Card className="mt-6">
          <h2 className="mb-1 text-sm font-semibold">
            When you tried it
            {ratings.length > 0 && (
              <span className="ml-2 font-normal text-muted">
                average helpfulness {(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)}/5 from {ratings.length} rating{ratings.length === 1 ? "" : "s"}
              </span>
            )}
          </h2>
          <div className="space-y-2 text-sm">
            {tried.map((c) => (
              <div key={c.id}>
                <span className="text-xs uppercase text-muted">
                  {c.status} · {formatDay(c.created_at)}
                  {c.helpfulness ? ` · ${c.helpfulness}/5` : ""}
                </span>
                <p>{c.description}</p>
                {c.outcome_md && <p className="text-muted">{c.outcome_md}</p>}
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card className="mt-6">
        <h2 className="mb-1 text-sm font-semibold">Sources</h2>
        <ol className="list-decimal pl-5 text-sm text-muted">
          {skill.sources.map((s) => (
            <li key={s.title}>
              {s.author}, <em>{s.title}</em>
              {s.location && ` (${s.location})`}
            </li>
          ))}
        </ol>
      </Card>
    </article>
  );
}

/** A slug that isn't in the library: removed, merged into another skill, or never there. */
function MissingSkill({ slug, loading, error }: { slug: string; loading: boolean; error: Error | null }) {
  const retired = useRetiredSkill(slug, !loading && !error);
  const skillTitle = useSkillTitle();
  if (loading || retired.isLoading || error) return <Status loading={loading || retired.isLoading} error={error} />;
  return (
    <article className="space-y-3">
      <Link to="/library" className="inline-flex min-h-10 items-center text-sm text-muted">
        ← Library
      </Link>
      {retired.data ? (
        retired.data.mergedInto ? (
          <p>
            This skill was merged into{" "}
            <Link to={`/library/${retired.data.mergedInto}`} className="text-water underline">
              {skillTitle(retired.data.mergedInto)}
            </Link>
            .
          </p>
        ) : (
          <p>This skill was removed from the library. Past commitments that used it keep their notes.</p>
        )
      ) : (
        <p className="text-muted">Skill not found.</p>
      )}
    </article>
  );
}

/** Edits a skill's full Markdown with a live preview; the slug stays the same. */
function SkillEditor({ skill, onDone }: { skill: Skill; onDone: () => void }) {
  const source = useSkillMarkdown(skill.slug, true);
  const save = useEditSkill();
  const [text, setText] = useState<string | null>(null);
  if (source.isLoading || source.error) return <Status loading={source.isLoading} error={source.error} />;
  const value = text ?? source.data ?? "";
  const parsed = parseDraft(value);
  return (
    <article className="space-y-3">
      <h1 className="text-2xl font-semibold">Edit {skill.title}</h1>
      {!skill.authored && <p className="text-sm text-muted">This is a built-in skill. Your edit is kept separately; Restore original undoes it.</p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <textarea className={`${inputClass} min-h-96 font-mono text-base sm:text-xs`} value={value} onChange={(e) => setText(e.target.value)} />
        <div className="rounded-lg bg-card p-3 text-sm">
          <p className="font-medium">{parsed.title}</p>
          <p className="mb-2 italic text-muted">{parsed.when}</p>
          <Markdown>{parsed.body}</Markdown>
        </div>
      </div>
      <div className="flex gap-2">
        <Button className="min-h-10" disabled={text === null || save.isPending} onClick={() => save.mutate({ slug: skill.slug, markdown: value }, { onSuccess: onDone })}>
          Save
        </Button>
        <Button variant="ghost" className="min-h-10" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <Status error={save.error} />
    </article>
  );
}
