import { DictatedTextarea } from "../components/Dictation";
import { useState } from "react";
import { useDeleteTimelineEvent, useMemory, useProfile, useReshapeAbout, useSaveIdentity, useSaveMemory, useSaveProfile, useSaveTimelineEvent, useSuggestions, useTimeline } from "../api/queries";
import { IdentityFields, IdentityLine, PeopleSection } from "../components/People";
import { PersonalitySection } from "../components/PersonalitySection";
import { SuggestionCard } from "../components/SuggestionCard";
import type { Identity, TimelineEvent, TimelineInput } from "../api/types";
import { Button, Card, Clamped, Markdown, Status } from "../components/ui";
import { formatDateTime, formatDayTime, inputClass } from "../format";
import { DateTimeInput } from "../components/DateTimeInput";
import { deferDelete, useHidden } from "../lib/undo";

export default function ProfilePage() {
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">Eddy reads everything here before each reply, so it knows your context.</p>
      <PendingSuggestions />
      <AboutYou />
      <PeopleSection />
      <Timeline />
      <PersonalitySection />
      <hr className="border-line" />
      <MemorySection />
    </div>
  );
}


function PendingSuggestions() {
  // Person suggestions sit with People instead.
  const pending = useSuggestions({ status: "proposed" });
  const list = (pending.data ?? []).filter((s) => s.kind !== "person");
  if (!list.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">Suggested additions</h2>
      <ol className="space-y-2">
        {list.map((s) => (
          <li key={s.id}>
            <SuggestionCard suggestion={s} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function MemorySection() {
  const memory = useMemory();
  const save = useSaveMemory();
  const [draft, setDraft] = useState<string | null>(null);
  if (!memory.data) return <Status loading={memory.isLoading} error={memory.error} />;
  const m = memory.data;
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">Eddy's notes</h2>
        {draft === null && (
          <Button variant="ghost" onClick={() => setDraft(m.body_md)}>
            Edit
          </Button>
        )}
      </div>
      <p className="mb-2 text-sm text-muted">
        Rewritten after each session: patterns, what's live, what has shifted, open threads. Facts about your life belong in
        About me and the timeline instead.
        {m.body_md && ` Updated ${formatDateTime(m.updated_at)}.`}
      </p>
      {draft === null ? (
        <Card>
          {m.body_md ? (
            <Clamped>
              <Markdown>{m.body_md}</Markdown>
            </Clamped>
          ) : <p className="text-sm text-muted">No notes yet. They fill in when you end a session.</p>}
        </Card>
      ) : (
        <div className="space-y-2">
          <DictatedTextarea owner="memory" rows={16} value={draft} onValue={setDraft} />
          <div className="flex gap-2">
            <Button disabled={save.isPending} onClick={() => save.mutate(draft, { onSuccess: () => setDraft(null) })}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          <Status error={save.error} />
        </div>
      )}
    </section>
  );
}

/** Name, pronouns and what to call Eddy, then About me, under one Edit. */
function AboutYou() {
  const profile = useProfile();
  const saveIdentity = useSaveIdentity();
  const saveAbout = useSaveProfile();
  const [draft, setDraft] = useState<{ identity: Identity; about: string } | null>(null);
  if (!profile.data) return <Status loading={profile.isLoading} error={profile.error} />;
  const p = profile.data;
  const edit = () =>
    setDraft({ identity: { name: p.name, say_as: p.say_as, pronouns: p.pronouns, gender_identity: p.gender_identity, assistant_name: p.assistant_name }, about: p.about_md });
  const saving = saveIdentity.isPending || saveAbout.isPending;
  const save = async () => {
    if (!draft) return;
    await saveIdentity.mutateAsync(draft.identity);
    await saveAbout.mutateAsync(draft.about);
    setDraft(null);
  };
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">About you</h2>
        {draft === null && (
          <Button variant="ghost" onClick={edit}>
            Edit
          </Button>
        )}
      </div>
      {draft === null ? (
        <Card className="space-y-2">
          <IdentityLine identity={p} />
          {p.about_md ? (
            <Clamped>
              <Markdown>{p.about_md}</Markdown>
            </Clamped>
          ) : (
            <p className="text-sm text-muted">
              Your name and pronouns, who you are, what you're working on, important relationships, what you want from these
              sessions, patterns you already know about. All optional.
            </p>
          )}
        </Card>
      ) : (
        <Card className="space-y-3">
          <IdentityFields draft={draft.identity} onDraft={(identity) => setDraft({ ...draft, identity })} />
          <label className="block text-sm">
            About me
            <div className="mt-1">
              <DictatedTextarea owner="about" rows={12} value={draft.about} onValue={(about) => setDraft({ ...draft, about })} />
            </div>
          </label>
          <Reshape text={draft.about} onUse={(about) => setDraft({ ...draft, about })} />
          <div className="flex gap-2">
            <Button disabled={saving} onClick={() => void save().catch(() => {})}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          <Status error={saveIdentity.error ?? saveAbout.error} />
        </Card>
      )}
    </section>
  );
}

// Dated events by date; undated ones by a year in their period ("2015-2018"), else at the end in the order added.
function chronological(events: TimelineEvent[]) {
  const key = (e: TimelineEvent) => {
    if (e.occurred_on) return Date.parse(e.occurred_on);
    const year = e.period_label.match(/\b(?:19|20)\d\d\b/)?.[0];
    return year ? Date.UTC(Number(year), 0, 1) : Infinity;
  };
  return [...events].sort((a, b) => (key(a) === key(b) ? 0 : key(a) - key(b)) || a.id - b.id);
}

const RECENT_EVENTS = 5;

const emptyEvent: TimelineInput = { occurred_on: null, occurred_time: null, period_label: "", title: "", body_md: "", category: "" };

function Timeline() {
  const timeline = useTimeline();
  const save = useSaveTimelineEvent();
  const del = useDeleteTimelineEvent();
  const [editing, setEditing] = useState<(TimelineInput & { id?: number }) | null>(null);
  const hidden = useHidden();
  const [all, setAll] = useState(false);
  const allEvents = chronological((timeline.data ?? []).filter((e) => !hidden.has(`timeline:${e.id}`)));
  // The most recent few by default; earlier ones open on request.
  const events = all ? allEvents : allEvents.slice(-RECENT_EVENTS);
  const form = (editing: TimelineInput & { id?: number }) => (
        <Card className="mb-3 space-y-2">
          <input className={inputClass} placeholder="Title" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
          <DateTimeInput
            day={editing.occurred_on ?? ""}
            time={editing.occurred_time ?? ""}
            onDay={(v) => setEditing((cur) => cur && { ...cur, occurred_on: v || null, occurred_time: v ? cur.occurred_time : null })}
            onTime={(v) => setEditing((cur) => cur && { ...cur, occurred_time: v || null })}
          />
          <div className="flex gap-2">
            <input className={inputClass} placeholder="Period (e.g. childhood, 2015-2018)" value={editing.period_label} onChange={(e) => setEditing({ ...editing, period_label: e.target.value })} />
            <input className={inputClass} placeholder="Category (family, work...)" value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} />
          </div>
          <DictatedTextarea owner="timeline" rows={4} placeholder="What happened and what it meant to you" value={editing.body_md} onValue={(v) => setEditing({ ...editing, body_md: v })} />
          <div className="flex gap-2">
            <Button disabled={!editing.title.trim() || save.isPending} onClick={() => save.mutate(editing, { onSuccess: () => setEditing(null) })}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
          <Status error={save.error} />
        </Card>
  );

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Life timeline</h2>
        {!editing && (
          <Button variant="ghost" onClick={() => setEditing(emptyEvent)}>
            Add event
          </Button>
        )}
      </div>
      <p className="mb-3 text-sm text-muted">Family, relationships, work, losses, turning points. A date or a period label like "college" is enough.</p>
      {editing && editing.id === undefined && form(editing)}
      <Status loading={timeline.isLoading} error={timeline.error} />
      {allEvents.length > RECENT_EVENTS && (
        <Button variant="link" className="mb-2" onClick={() => setAll(!all)}>
          {all ? `Show only the latest ${RECENT_EVENTS}` : `Show all ${allEvents.length} (${allEvents.length - RECENT_EVENTS} earlier)`}
        </Button>
      )}
      <ol className="space-y-2 border-l-2 border-line pl-4">
        {events.map((e: TimelineEvent) => (
          <li key={e.id}>
            {editing?.id === e.id ? (
              form(editing)
            ) : (
            <Card>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{e.title}</span>
                <span className="shrink-0 text-xs text-muted">
                  {[e.occurred_on && formatDayTime(e.occurred_on, e.occurred_time), e.period_label, e.category].filter(Boolean).join(" · ")}
                </span>
              </div>
              {e.body_md && <Markdown>{e.body_md}</Markdown>}
              <div className="mt-1 flex gap-2">
                <Button variant="link" onClick={() => setEditing(e)}>
                  Edit
                </Button>
                <Button variant="link" onClick={() => deferDelete(`Deleted "${e.title}"`, [`timeline:${e.id}`], () => del.mutate(e.id))}>
                  Delete
                </Button>
              </div>
            </Card>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

const RESHAPES: [label: string, instruction: string, fillGaps?: boolean][] = [
  ["Tighten", "Tighten it: shorter and clearer, same facts."],
  ["Organize into sections", "Organize it under short headings, grouping related things."],
  ["Fill gaps from my sessions", "Fill gaps: add lasting facts the background states that the text is missing.", true],
];

/** Asks Eddy for a rewrite of the About me draft; Use this only fills the editor, so nothing saves until Save. */
function Reshape({ text, onUse }: { text: string; onUse: (t: string) => void }) {
  const reshape = useReshapeAbout();
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState("");
  if (!open)
    return (
      <Button variant="ghost" onClick={() => setOpen(true)}>
        Reshape with Eddy
      </Button>
    );
  const run = (instruction: string, fill_gaps = false) => reshape.mutate({ text, instruction, fill_gaps });
  return (
    <Card className="space-y-2">
      <p className="text-sm font-medium">What should change?</p>
      <div className="flex flex-wrap gap-2">
        {RESHAPES.map(([label, instruction, fill]) => (
          <Button key={label} variant="ghost" disabled={reshape.isPending} onClick={() => run(instruction, fill)}>
            {label}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <input className={inputClass} placeholder="Or say it your way" value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && own.trim() && run(own)} />
        <Button disabled={!own.trim() || reshape.isPending} onClick={() => run(own)}>
          Go
        </Button>
      </div>
      {reshape.isPending && <p className="text-sm text-muted">Eddy is rewriting…</p>}
      <Status error={reshape.error} />
      {reshape.data && !reshape.isPending && (
        <div className="space-y-2 rounded-lg border border-water bg-water-soft/40 p-3">
          <Markdown>{reshape.data.text}</Markdown>
          {reshape.data.notes && <p className="text-xs text-muted">{reshape.data.notes}</p>}
          <div className="flex gap-2">
            <Button
              onClick={() => {
                onUse(reshape.data!.text);
                reshape.reset();
                setOpen(false);
              }}
            >
              Use this
            </Button>
            <Button variant="ghost" onClick={() => reshape.reset()}>
              Discard
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
