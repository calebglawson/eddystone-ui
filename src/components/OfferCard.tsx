import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuestionnaire } from "../api/queries";
import type { Offer } from "../api/types";
import { usePlayer, useVoices, useVoiceStatus } from "../voice/hooks";
import { play, stopSpeaking } from "../voice/player";
import { readAloudVoice } from "../voice/prefs";
import { useUpdateSettings } from "../lib/settings";
import { Button, Card } from "./ui";

const SAMPLE = "Hi, this is how I'd sound reading replies to you.";

/** A card Eddy showed: choose a read-aloud voice, or open a questionnaire. */
export function OfferCard({ offer }: { offer: Offer }) {
  return offer.kind === "voice" ? <VoiceOffer id={offer.id} /> : <QuestionnaireOffer code={offer.code} />;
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
                    update.mutate({ voice: v });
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
      <p className="mt-2 text-xs text-muted">You can change it later in the session bar's settings.</p>
    </Card>
  );
}

function QuestionnaireOffer({ code }: { code: string }) {
  const def = useQuestionnaire(code);
  return (
    <Card className="border-water bg-water-soft/40">
      <div className="mb-1 text-xs uppercase tracking-wide text-muted">Questionnaire</div>
      <p className="text-sm font-medium">{def.data?.name ?? code}</p>
      <Link to={`/questionnaires/${code}?take=1`} className="mt-2 inline-flex min-h-10 items-center text-sm text-water underline">
        Take it now ›
      </Link>
    </Card>
  );
}
