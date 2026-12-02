import { useState } from "react";
import { useDeletePerson, useFindPeople, usePeople, useProfile, useSaveIdentity, useSavePerson, useSuggestions } from "../api/queries";
import type { Identity, Person, PersonInput } from "../api/types";
import { inputClass } from "../format";
import { deferDelete, useHidden } from "../lib/undo";
import { usePlayer, useVoiceStatus } from "../voice/hooks";
import { play } from "../voice/player";
import { readAloudVoice } from "../voice/prefs";
import { DictatedTextarea } from "./Dictation";
import { SuggestionCard } from "./SuggestionCard";
import { Button, Card, Status } from "./ui";

/**
 * Saves, then speaks the name the way sessions will: the server swaps in the saved
 * "said like" respelling, so this plays exactly what Eddy will say.
 */
function HearName({ id, name, save }: { id: string; name: string; save: () => Promise<unknown> }) {
  const status = useVoiceStatus();
  const p = usePlayer();
  if (!status.data?.speech || !name.trim()) return null;
  const busy = p.phase === "loading" && p.key === id;
  return (
    <Button
      variant="ghost"
      className="min-h-10 shrink-0"
      disabled={busy}
      title="Save and hear how Eddy says it"
      onClick={async () => {
        await save();
        play(id, name, readAloudVoice(status.data!.default_voice));
      }}
    >
      {busy ? "…" : "▶ Hear it"}
    </Button>
  );
}

const field = (label: string, input: React.ReactNode, hint?: string) => (
  <label className="block text-sm">
    {label}
    {hint && <span className="ml-1 text-xs text-muted">{hint}</span>}
    <div className="mt-1">{input}</div>
  </label>
);

/** Name, how it's said, pronouns, and what to call Eddy. */
export function YouCard() {
  const profile = useProfile();
  const save = useSaveIdentity();
  const [draft, setDraft] = useState<Identity | null>(null);
  if (!profile.data) return <Status loading={profile.isLoading} error={profile.error} />;
  const p = profile.data;
  const set = (k: keyof Identity) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft!, [k]: e.target.value });
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">You</h2>
        {draft === null && (
          <Button variant="ghost" onClick={() => setDraft({ name: p.name, say_as: p.say_as, pronouns: p.pronouns, gender_identity: p.gender_identity, assistant_name: p.assistant_name })}>
            Edit
          </Button>
        )}
      </div>
      {draft === null ? (
        <Card className="space-y-1 text-sm">
          {p.name ? (
            <p>
              <span className="font-medium">{p.name}</span>
              {p.say_as && <span className="text-muted"> · said like “{p.say_as}”</span>}
              {p.pronouns && <span className="text-muted"> · {p.pronouns}</span>}
              {p.gender_identity && <span className="text-muted"> · {p.gender_identity}</span>}
            </p>
          ) : (
            <p className="text-muted">Your name, how it's said, and your pronouns. All optional.</p>
          )}
          {p.assistant_name.toLowerCase() !== "eddy" && <p className="text-muted">You call Eddy “{p.assistant_name}”.</p>}
        </Card>
      ) : (
        <Card className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {field("Name", <input className={inputClass} value={draft.name} onChange={set("name")} />)}
            {field(
              "Said like",
              <div className="flex gap-2">
                <input className={inputClass} placeholder="e.g. EE-fa" value={draft.say_as} onChange={set("say_as")} />
                <HearName id="you-name" name={draft.name} save={() => save.mutateAsync(draft)} />
              </div>,
              "spell it how it sounds",
            )}
            {field("Pronouns", <input className={inputClass} placeholder="e.g. she/her, he/him, they/them, any" value={draft.pronouns} onChange={set("pronouns")} />)}
            {field("Gender identity", <input className={inputClass} value={draft.gender_identity} onChange={set("gender_identity")} />, "only if you want Eddy to know")}
            {field("What to call Eddy", <input className={inputClass} placeholder="Eddy" value={draft.assistant_name} onChange={set("assistant_name")} />)}
          </div>
          <div className="flex gap-2">
            <Button disabled={save.isPending} onClick={() => save.mutate(draft, { onSuccess: () => setDraft(null) })}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
          <Status error={save.error} />
        </Card>
      )}
    </section>
  );
}

const emptyPerson: PersonInput = { name: "", aliases: [], heard_as: [], say_as: "", relationship: "", pronouns: "", gender_identity: "", notes_md: "" };
const list = (s: string) => s.split(",").map((v) => v.trim()).filter(Boolean);

function PersonForm({ person, onDone }: { person: PersonInput & { id?: number }; onDone: () => void }) {
  const save = useSavePerson();
  const [p, setP] = useState(person);
  const [aliases, setAliases] = useState(person.aliases.join(", "));
  const [heard, setHeard] = useState(person.heard_as.join(", "));
  const full = () => ({ ...p, aliases: list(aliases), heard_as: list(heard) });
  const set = (k: keyof PersonInput) => (e: React.ChangeEvent<HTMLInputElement>) => setP({ ...p, [k]: e.target.value });
  return (
    <Card className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {field("Name", <input className={inputClass} value={p.name} onChange={set("name")} />, "as you spell it")}
        {field(
          "Said like",
          <div className="flex gap-2">
            <input className={inputClass} placeholder="e.g. shi-VAWN" value={p.say_as} onChange={set("say_as")} />
            <HearName id={`person-${p.id ?? "new"}`} name={p.name} save={() => save.mutateAsync(full()).then((saved) => setP({ ...p, id: saved.id }))} />
          </div>,
        )}
        {field("Relationship to me", <input className={inputClass} placeholder="e.g. older sister, manager" value={p.relationship} onChange={set("relationship")} />)}
        {field("Pronouns", <input className={inputClass} value={p.pronouns} onChange={set("pronouns")} />)}
        {field("Also called", <input className={inputClass} placeholder="nicknames, comma-separated" value={aliases} onChange={(e) => setAliases(e.target.value)} />)}
        {field("Heard as", <input className={inputClass} placeholder="wrong spellings to fix, comma-separated" value={heard} onChange={(e) => setHeard(e.target.value)} />, "dictation fixes these")}
        {field("Gender identity", <input className={inputClass} value={p.gender_identity} onChange={set("gender_identity")} />, "optional")}
      </div>
      {field("Notes", <DictatedTextarea owner={`person-${p.id ?? "new"}`} rows={3} value={p.notes_md} onValue={(v) => setP({ ...p, notes_md: v })} />)}
      <div className="flex gap-2">
        <Button disabled={!p.name.trim() || save.isPending} onClick={() => save.mutate(full(), { onSuccess: onDone })}>
          Save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <Status error={save.error} />
    </Card>
  );
}

/** The people you talk about, with Eddy's suggested additions and corrections. */
// People listed before "Show all".
const TOP_PEOPLE = 10;

export function PeopleSection() {
  const people = usePeople();
  const del = useDeletePerson();
  const find = useFindPeople();
  const pending = (useSuggestions({ status: "proposed" }).data ?? []).filter((s) => s.kind === "person");
  const hidden = useHidden();
  const [editing, setEditing] = useState<(PersonInput & { id?: number }) | null>(null);
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const everyone = (people.data ?? []).filter((p) => !hidden.has(`person:${p.id}`)).sort((a, b) => a.name.localeCompare(b.name));
  const q = query.trim().toLowerCase();
  const matches = q ? everyone.filter((p) => [p.name, p.relationship, p.say_as, ...p.aliases].some((v) => v.toLowerCase().includes(q))) : everyone;
  // The first few alphabetically; a search or "Show all" shows the rest. The one being edited stays in view.
  const shown = q || all ? matches : matches.filter((p, i) => i < TOP_PEOPLE || p.id === editing?.id);
  const edit = (p: Person) => setEditing({ ...p });
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">People</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" disabled={find.isPending} onClick={() => find.mutate()}>
            {find.isPending ? "Looking…" : "Find people in my sessions"}
          </Button>
          {!editing && (
            <Button variant="ghost" onClick={() => setEditing(emptyPerson)}>
              Add person
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted">Who you talk about, so Eddy keeps their names, spellings and pronouns straight.</p>
      {find.data && find.data.length === 0 && <p className="text-sm text-muted">No one new turned up.</p>}
      <Status error={find.error ?? del.error} />
      {pending.map((s) => (
        <SuggestionCard key={s.id} suggestion={s} />
      ))}
      {editing && !editing.id && <PersonForm person={editing} onDone={() => setEditing(null)} />}
      {everyone.length > TOP_PEOPLE && (
        <input type="search" className={inputClass} placeholder={`Search ${everyone.length} people by name or relationship`} value={query} onChange={(e) => setQuery(e.target.value)} />
      )}
      {q && matches.length === 0 && <p className="text-sm text-muted">No one matches.</p>}
      {people.data && everyone.length === 0 && !editing && pending.length === 0 && <p className="text-sm text-muted">No one yet. Add the people you talk about, or let Eddy find them in your sessions.</p>}
      <ul className="divide-y divide-line rounded-xl border border-line bg-card empty:hidden">
        {shown.map((p) =>
          editing?.id === p.id ? (
            <li key={p.id} className="p-2">
              <PersonForm person={editing} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={p.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0 text-sm">
                <p>
                  <span className="font-medium">{p.name}</span>
                  {[p.relationship, p.pronouns].filter(Boolean).map((v) => (
                    <span key={v} className="text-muted"> · {v}</span>
                  ))}
                </p>
                {(p.aliases.length > 0 || p.say_as) && (
                  <p className="text-xs text-muted">
                    {p.aliases.length > 0 && `also ${p.aliases.join(", ")}`}
                    {p.aliases.length > 0 && p.say_as && " · "}
                    {p.say_as && `said like “${p.say_as}”`}
                  </p>
                )}
                {p.notes_md && <p className="line-clamp-2 text-xs text-muted">{p.notes_md}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" onClick={() => edit(p)}>
                  Edit
                </Button>
                <Button variant="ghost" onClick={() => deferDelete(`Removed ${p.name}`, [`person:${p.id}`], () => del.mutate(p.id))}>
                  Remove
                </Button>
              </div>
            </li>
          ),
        )}
      </ul>
      {!q && everyone.length > TOP_PEOPLE && (
        <button type="button" className="min-h-10 text-sm text-muted hover:underline" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${everyone.length}`}
        </button>
      )}
    </section>
  );
}
