import { useState } from "react";
import { StartLibrary } from "../components/StartLibrary";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useCommitments,
  useDrafts,
  useEditSkill,
  useLibrary,
  usePatterns,
  useRestoreSkill,
  useRetiredSkill,
  useRetireSkill,
  useSkillMarkdown,
  useSkillTitle,
} from "../api/queries";
import type { Patterns, Skill } from "../api/types";
import { parseDraft } from "../lib/drafts";
import { BackLink, Button, Card, Chip, Markdown, PageTitle, Status, SubHead } from "../components/ui";
import { buttonClass, formatDateTime, formatDay, inputClass, textLinkClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";

// Tags shown as chips before "More tags"; the rest are still searchable.
const TOP_TAGS = 10;

/** One label per approach, so book drafts that spell it out ("Nonviolent Communication (NVC)") group with the seed entries. */
function approachLabel(f: string) {
  const l = f.toLowerCase();
  if (l === "nvc" || l.includes("nonviolent communication")) return "NVC";
  if (l === "act" || l.includes("acceptance and commitment")) return "ACT";
  if (l === "dbt" || l.includes("dialectical behavior")) return "DBT";
  return f;
}

/** The approaches a skill belongs to: a book draft can name several ("DBT / Schema Therapy"), and it lists under each. */
function approaches(framework: string) {
  return framework
    .split(" / ")
    .map((f) => approachLabel(f.trim()))
    .filter(Boolean);
}

/** Draft skills waiting for review, as a card that shows only when there are some. */
function DraftsWaiting() {
  const drafts = useDrafts();
  const hidden = useHidden();
  const count = drafts.data?.filter((d) => !hidden.has(`draft:${d.slug}`)).length ?? 0;
  if (!count) return null;
  return (
    <Link to="/library/drafts" className="block">
      <Card waiting className="text-sm hover:bg-water-soft">
        {count === 1 ? "1 draft skill" : `${count} draft skills`} to review <span aria-hidden>→</span>
      </Card>
    </Link>
  );
}

export default function LibraryPage() {
  const lib = useLibrary();
  const hidden = useHidden();
  const [query, setQuery] = useState("");
  const [framework, setFramework] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [allTags, setAllTags] = useState(false);
  // A flat list instead of framework groups: skills you tried, or the ones Eddy reads most.
  const [list, setList] = useState<"tried" | "used" | null>(null);
  const patterns = usePatterns().data;
  const tried = new Map((patterns?.skills ?? []).map((t) => [t.slug, t]));
  const used = new Map((patterns?.skill_use.skills ?? []).map((u) => [u.slug, u]));
  const skills = (lib.data ?? []).filter((s) => !hidden.has(`skill:${s.slug}`));
  const frameworks = [...new Set(skills.flatMap((s) => approaches(s.framework)))].sort();
  const tagCounts = new Map<string, number>();
  skills.forEach((s) => s.tags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));
  const tags = [...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
  const q = query.trim().toLowerCase();
  const shown = skills.filter(
    (s) =>
      (!framework || approaches(s.framework).includes(framework)) &&
      (!tag || s.tags.includes(tag)) &&
      (list !== "tried" || tried.has(s.slug)) &&
      (list !== "used" || used.has(s.slug)) &&
      (!q || [s.title, s.when_to_use, s.framework, ...s.tags].some((t) => t.toLowerCase().includes(q))),
  );
  // Tried: one list, most helpful first (unrated last), then most tried.
  const byHelp = (a: Skill, b: Skill) => {
    const x = tried.get(a.slug)!;
    const y = tried.get(b.slug)!;
    return (y.average ?? -1) - (x.average ?? -1) || y.completed - x.completed;
  };
  const byUse = (a: Skill, b: Skill) => used.get(b.slug)!.sessions - used.get(a.slug)!.sessions || used.get(b.slug)!.reads - used.get(a.slug)!.reads;
  const toggle = (l: "tried" | "used") => () => setList(list === l ? null : l);
  const groups = frameworks.map((f) => [f, shown.filter((s) => approaches(s.framework).includes(f))] as const).filter(([, list]) => list.length > 0);

  const chip = (label: string, active: boolean, onClick: () => void) => (
    <Chip key={label} active={active} onClick={onClick}>
      {label}
    </Chip>
  );

  return (
    <div className="space-y-4">
      <PageTitle subtitle="Skills, and the ideas behind them, drafted from books you add, each citing its source. Eddy draws on these in sessions.">
        Library
      </PageTitle>
      <DraftsWaiting />
      <StartLibrary />
      {skills.length > 0 && (
        <Link to="/library/drafts" className={buttonClass("ghost")}>
          Add a book
        </Link>
      )}
      {skills.length > 0 && (
        <input
          aria-label="Search skills"
          type="search"
          className={inputClass}
          placeholder={`Search ${skills.length} skills and ideas by name, situation or tag`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <Status loading={lib.isLoading} error={lib.error} />
      <div className="-mx-(--gutter) flex gap-1.5 overflow-x-auto px-(--gutter) pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {tried.size > 0 && chip(`Tried (${tried.size})`, list === "tried", toggle("tried"))}
        {used.size > 0 && chip(`Most used (${used.size})`, list === "used", toggle("used"))}
        {frameworks.map((f) => chip(f, framework === f, () => setFramework(framework === f ? null : f)))}
      </div>
      <div className="-mx-(--gutter) flex items-center gap-1.5 overflow-x-auto px-(--gutter) pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {(allTags ? tags : tags.slice(0, TOP_TAGS)).map((t) => chip(t, tag === t, () => setTag(tag === t ? null : t)))}
        {tags.length > TOP_TAGS && (
          <Chip active={false} onClick={() => setAllTags(!allTags)}>
            {allTags ? "Fewer tags" : `More tags (${tags.length - TOP_TAGS})`}
          </Chip>
        )}
      </div>
      {lib.data && skills.length > 0 && shown.length === 0 && <p className="text-sm text-muted">No skills match.</p>}
      {list ? (
        <div className="space-y-2">
          {list === "used" && (
            <p className="text-xs text-muted">
              Sessions where Eddy read the skill before replying, out of {patterns?.skill_use.sessions ?? 0}. How often it shaped a conversation, not whether it
              helped.
            </p>
          )}
          {[...shown].sort(list === "tried" ? byHelp : byUse).map((s) => (
            <SkillRow key={s.slug} skill={s} tried={tried.get(s.slug)} used={used.get(s.slug)} />
          ))}
        </div>
      ) : (
        groups.map(([f, group]) => (
          // Closed until filtering, so the page opens as a short list of frameworks.
          <details key={`${f}-${!q && !tag && !framework}`} open={Boolean(q || tag || framework)} className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
              <span className="text-muted transition group-open:rotate-90">›</span>
              {f} <span className="text-sm font-normal text-muted">({group.length})</span>
            </summary>
            <div className="mt-2 space-y-2">
              {group.map((s) => (
                <SkillRow key={s.slug} skill={s} tried={tried.get(s.slug)} used={used.get(s.slug)} />
              ))}
            </div>
          </details>
        ))
      )}
    </div>
  );
}

/** Your record with a skill, from completed commitments: your own 1-5 ratings, not a validated measure. */
type Tried = Patterns["skills"][number];
/** Sessions in which Eddy read a skill before replying. */
type Used = Patterns["skill_use"]["skills"][number];

function usedLine(u: Used) {
  return `Eddy used it in ${u.sessions} session${u.sessions === 1 ? "" : "s"} · last ${formatDay(u.last_read_at)}`;
}

function SkillRow({ skill: s, tried: t, used: u }: { skill: Skill; tried?: Tried; used?: Used }) {
  return (
    <Link to={`/library/${s.slug}`} className="block">
      <Card className="hover:border-water">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-medium">
            {s.title}
            {s.idea && <span className="ml-2 text-xs font-normal text-muted">idea</span>}
          </span>
          {t && (
            <span className="text-xs text-muted">
              tried {t.completed}
              {t.average !== null && ` · average ${t.average}/5 from ${t.rated} rating${t.rated === 1 ? "" : "s"}`}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">{s.when_to_use}</p>
        {u && <p className="mt-1 text-xs text-muted">{usedLine(u)}</p>}
      </Card>
    </Link>
  );
}

export function SkillPage() {
  const { slug } = useParams();
  const lib = useLibrary();
  const commitments = useCommitments();
  const patterns = usePatterns();
  const navigate = useNavigate();
  const retire = useRetireSkill();
  const restore = useRestoreSkill();
  const [editing, setEditing] = useState(false);
  const skill = lib.data?.find((s) => s.slug === slug);
  if (!skill) return <MissingSkill slug={slug!} loading={lib.isLoading} error={lib.error} />;
  if (editing) return <SkillEditor skill={skill} onDone={() => setEditing(false)} />;
  const tried = (commitments.data ?? [])
    .filter((c) => c.skill_slug === skill.slug && c.status !== "proposed")
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const ratings = tried.flatMap((c) => (c.helpfulness ? [c.helpfulness] : []));
  const used = patterns.data?.skill_use.skills.find((u) => u.slug === skill.slug);
  return (
    <article>
      <BackLink to="/library">Library</BackLink>
      <PageTitle
        subtitle={
          <>
            {skill.idea && "Idea · "}
            {skill.framework} · {skill.tags.join(", ")}
            {skill.authored && " · authored in Eddystone"}
            {skill.edited && " · edited in Eddystone"}
          </>
        }
      >
        {skill.title}
      </PageTitle>
      {used && <p className="mb-3 text-sm text-muted">{usedLine(used)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => setEditing(true)}>
          Edit
        </Button>
        {skill.edited && (
          <Button variant="ghost" disabled={restore.isPending} onClick={() => restore.mutate(skill.slug)}>
            Restore original
          </Button>
        )}
        <Button
          variant="ghost"
          onClick={() => {
            deferDelete(`Removed "${skill.title}"`, [`skill:${skill.slug}`], () => retire.mutate(skill.slug));
            navigate("/library");
          }}
        >
          Remove from library
        </Button>
        <a href={`/api/library/${skill.slug}/markdown?download=1`} download className={buttonClass("ghost")}>
          Download .md
        </a>
      </div>
      <Status error={restore.error} />
      <p className="mt-3 italic">{skill.when_to_use}</p>
      <div className="mt-4">
        <Markdown>{skill.body}</Markdown>
      </div>
      {tried.length > 0 && (
        <Card className="mt-6">
          <SubHead className="mb-1">
            When you tried it
            {ratings.length > 0 && (
              <span className="ml-2 font-normal text-muted">
                average helpfulness {(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)}/5 from {ratings.length} rating
                {ratings.length === 1 ? "" : "s"}
              </span>
            )}
          </SubHead>
          <div className="space-y-2 text-sm">
            {tried.map((c) => (
              <div key={c.id}>
                <span className="text-xs text-muted">
                  {c.status[0].toUpperCase() + c.status.slice(1)} · {formatDateTime(c.created_at)}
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
        <SubHead className="mb-1">Sources</SubHead>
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
      <BackLink to="/library">Library</BackLink>
      {retired.data ? (
        retired.data.mergedInto ? (
          <p>
            This skill was merged into{" "}
            <Link to={`/library/${retired.data.mergedInto}`} className={textLinkClass}>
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
      <PageTitle>Edit {skill.title}</PageTitle>
      {!skill.authored && <p className="text-sm text-muted">This is a built-in skill. Your edit is kept separately; Restore original undoes it.</p>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <textarea className={`${inputClass} min-h-96 font-mono text-base sm:text-xs`} value={value} onChange={(e) => setText(e.target.value)} />
        <div className="rounded-lg bg-card p-3 text-sm">
          <p className="font-medium">{parsed.title}</p>
          <p className="mb-2 italic text-muted">{parsed.when}</p>
          <Markdown>{parsed.body}</Markdown>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={text === null || save.isPending} onClick={() => save.mutate({ slug: skill.slug, markdown: value }, { onSuccess: onDone })}>
          Save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <Status error={save.error} />
    </article>
  );
}
