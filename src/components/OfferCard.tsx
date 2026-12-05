import { useState } from "react";
import { Link } from "react-router-dom";
import { useAddFeelingRating, useDeleteFeelingRating, useFeelingRatings, useQuestionnaire } from "../api/queries";
import type { Offer } from "../api/types";
import { usePlayer, useVoices, useVoiceStatus } from "../voice/hooks";
import { play, stopSpeaking } from "../voice/player";
import { readAloudVoice } from "../voice/prefs";
import { useUpdateSettings } from "../lib/settings";
import { useTell } from "../lib/cardActions";
import { inputClass } from "../format";
import { Button, Card, Status } from "./ui";

const SAMPLE = "Hi, this is how I'd sound reading replies to you.";

/** A card Eddy showed: choose a read-aloud voice, open a questionnaire, or rate a feeling. */
export function OfferCard({ offer, sessionId }: { offer: Offer; sessionId: number }) {
  if (offer.kind === "voice") return <VoiceOffer id={offer.id} />;
  if (offer.kind === "rating") return <RatingOffer offer={offer} sessionId={sessionId} />;
  return <QuestionnaireOffer code={offer.code} sessionId={sessionId} />;
}

// Kokoro voice ids look like "af_heart": a = American, b = British; f/m = female/male voice.
const voiceLabel = (v: string) => {
  const [tag, name = v] = v.split("_");
  const accent = { a: "American", b: "British" }[tag[0]] ?? "";
  const kind = { f: "female", m: "male" }[tag[1]] ?? "";
  return `${name[0].toUpperCase()}${name.slice(1)}${accent || kind ? ` (${[accent, kind].filter(Boolean).join(", ")})` : ""}`;
};

function VoiceOffer({ id }: { id: number }) {
  const status = useVoiceStatus();
  const voices = useVoices(Boolean(status.data?.speech));
  const p = usePlayer();
  const update = useUpdateSettings();
  const tell = useTell();
  const [chosen, setChosen] = useState(() => (status.data ? readAloudVoice(status.data.default_voice) : ""));
  if (!status.data?.speech) return <p className="text-xs text-muted">Reading replies aloud isn't set up here.</p>;
  const current = chosen || readAloudVoice(status.data.default_voice);
  return (
    <Card className="border-water bg-water-soft/40">
      <div className="mb-2 text-xs uppercase tracking-wide text-muted">Choose a voice</div>
      <ul className="max-h-72 divide-y divide-line overflow-y-auto">
        {(voices.data ?? []).map((v) => {
          const key = `offer-${id}-${v}`;
          const playing = p.phase !== "idle" && p.phase !== "error" && p.key === key;
          return (
            <li key={v} className="flex min-h-11 items-center justify-between gap-2 py-1 text-sm">
              <span className={v === current ? "font-semibold" : ""}>
                {voiceLabel(v)}
                {v === current && <span className="ml-1 text-xs font-normal text-muted">current</span>}
              </span>
              <span className="flex gap-1">
                <Button variant="ghost" onClick={() => (playing ? stopSpeaking() : play(key, SAMPLE, v))}>
                  {playing ? "Stop" : "▶"}
                </Button>
                <Button
                  variant="ghost"
                  disabled={v === current}
                  onClick={() => {
                    tell(update.mutateAsync({ voice: v }), { kind: "voice" });
                    setChosen(v);
                  }}
                >
                  Use this
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">You can change it later under More in the session bar.</p>
    </Card>
  );
}

function QuestionnaireOffer({ code, sessionId }: { code: string; sessionId: number }) {
  const def = useQuestionnaire(code);
  return (
    <Card className="border-water bg-water-soft/40">
      <div className="mb-1 text-xs uppercase tracking-wide text-muted">Questionnaire</div>
      <p className="text-sm font-medium">{def.data?.name ?? code}</p>
      <Link to={`/questionnaires/${code}?take=1&session=${sessionId}`} className="mt-2 inline-flex min-h-10 items-center text-sm text-water underline">
        Take it now ›
      </Link>
    </Card>
  );
}

/** Eddy asked how strong a feeling is: a 0-10 slider with the feeling filled in. Eddy sees the number, and the session note keeps it as the user's own. */
function RatingOffer({ offer, sessionId }: { offer: Offer; sessionId: number }) {
  const tell = useTell();
  const ratings = useFeelingRatings(sessionId);
  const add = useAddFeelingRating(sessionId);
  const del = useDeleteFeelingRating(sessionId);
  const [name, setName] = useState(offer.code);
  const [about, setAbout] = useState(offer.about);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(5);
  const [savedId, setSavedId] = useState<number | null>(null);
  // After a reload, a rating of this feeling made since the card appeared counts as this card's answer.
  const saved =
    ratings.data?.find((r) => r.id === savedId) ??
    (savedId === null ? ratings.data?.find((r) => r.name.toLowerCase() === offer.code && r.about === offer.about && Date.parse(r.created_at) >= Date.parse(offer.created_at)) : undefined);
  if (saved)
    return (
      <p className="flex min-h-10 items-center gap-2 text-sm text-muted">
        <span className="min-w-0 flex-1">
          Rated {saved.name}
          {saved.about && ` about ${saved.about}`} <span className="font-medium tabular-nums text-ink">{saved.intensity}</span>
        </span>
        <button type="button" className="min-h-8 text-xs underline" onClick={() => del.mutate(saved.id, { onSuccess: () => setSavedId(-1) })}>
          Remove
        </button>
      </p>
    );
  return (
    <Card className="space-y-3 border-water bg-water-soft/40 text-sm">
      {editing ? (
        <div className="flex flex-wrap gap-2">
          <input aria-label="Feeling" className={`${inputClass} min-w-0 flex-1`} placeholder="Feeling" value={name} onChange={(e) => setName(e.target.value)} />
          <input aria-label="About (optional)" className={`${inputClass} min-w-0 flex-1`} placeholder="About (optional)" value={about} onChange={(e) => setAbout(e.target.value)} />
        </div>
      ) : (
        <p className="font-medium">
          How strong is the {name}
          {about && ` about ${about}`} right now?{" "}
          <button type="button" className="text-xs font-normal text-muted underline" onClick={() => setEditing(true)}>
            Change
          </button>
        </p>
      )}
      <label className="flex items-center gap-3">
        <span className="w-6 text-right text-lg font-semibold tabular-nums">{value}</span>
        <input type="range" min={0} max={10} step={1} className="min-w-0 flex-1 accent-[var(--color-water)]" aria-label="Intensity, 0 to 10" value={value} onChange={(e) => setValue(Number(e.target.value))} />
      </label>
      <p className="flex justify-between gap-2 text-xs text-muted">
        <span>0 not at all</span>
        <span className="text-center">5 hard to set aside</span>
        <span className="text-right">10 as strong as it gets</span>
      </p>
      <Button className="min-h-10" disabled={!name.trim() || add.isPending} onClick={() =>
          tell(
            add.mutateAsync({ name, about, intensity: value }).then((r) => {
              setSavedId(r.id);
              return r;
            }),
            (r) => ({ kind: "rating", id: r.id }),
          )
        }>
        Save
      </Button>
      <Status error={add.error ?? del.error} />
    </Card>
  );
}
