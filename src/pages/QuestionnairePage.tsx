import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useExplain, useQuestionnaire, useQuestionnaireResponses, useSubmitResponse } from "../api/queries";
import type { QuestionnaireDefinition, QuestionnaireResponse, ScoreMeta, Scored } from "../api/types";
import { LineChart } from "../components/LineChart";
import { BackLink, Button, Card, Markdown, PageTitle, SectionHead, Status, SwitchRow } from "../components/ui";
import { formatDateTime, textLinkClass } from "../format";
import { CrisisCard } from "../components/Notice";

const PAGE_SIZE = 10;
const storageKey = (code: string) => `eddystone.measure.${code}.answers`;

export default function QuestionnairePage() {
  const code = useParams().code!;
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // Taken from an offer in a session: finishing goes back there, and Eddy replies to it.
  const session = Number(params.get("session")) || null;
  const def = useQuestionnaire(code);
  const responses = useQuestionnaireResponses(code);
  if (!def.data || !responses.data) return <Status loading={def.isLoading || responses.isLoading} error={def.error ?? responses.error} />;
  const taking = params.get("take") === "1" || responses.data.length === 0;
  // Back in the session, Eddy replies to the finished questionnaire.
  const finished = { cardAction: { kind: "questionnaire", code } };
  const background = code === "ace" || code === "ipip-neo-120";

  return (
    <div className="space-y-4">
      <div>
        {session ? (
          <BackLink to={`/sessions/${session}`} state={taking ? undefined : finished}>
            Session
          </BackLink>
        ) : background ? (
          <BackLink to="/you/profile">Profile</BackLink>
        ) : (
          <BackLink to="/insights/check-ins">Check-ins</BackLink>
        )}
        <PageTitle>{def.data.name}</PageTitle>
      </div>
      {taking ? (
        <Questionnaire
          def={def.data}
          onDone={(r) => {
            // A safety answer always shows the results, for their crisis card, before going back to a session.
            if (session && !r.scores.safety_concern) return void navigate(`/sessions/${session}`, { state: finished });
            setParams(session ? { session: String(session) } : {});
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
        <Results def={def.data} responses={responses.data} onRetake={() => setParams({ take: "1" })} />
      )}
      <About def={def.data} />
    </div>
  );
}

function About({ def }: { def: QuestionnaireDefinition }) {
  return (
    <Card className="text-xs text-muted">
      {def.note && <p className="mb-2">{def.note}</p>}
      <p>{def.citation}</p>
      <p className="mt-1">
        Use: {def.license_note}{" "}
        <a className={textLinkClass} href={def.source_url} target="_blank" rel="noreferrer">
          Source
        </a>
      </p>
    </Card>
  );
}

function loadAnswers(code: string): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(storageKey(code)) ?? "{}");
  } catch {
    return {};
  }
}

function Questionnaire({ def, onDone }: { def: QuestionnaireDefinition; onDone: (r: QuestionnaireResponse) => void }) {
  const submit = useSubmitResponse(def.code);
  const [answers, setAnswers] = useState<Record<number, number>>(() => loadAnswers(def.code));
  const [skipOptional, setSkipOptional] = useState(false);
  const [page, setPage] = useState(0);
  const [started, setStarted] = useState(def.code !== "ace");

  if (!started) {
    return (
      <Card className="space-y-3">
        <p>
          These questions ask about difficult experiences in childhood, including abuse and neglect. You can skip any question, stop at any time, and nothing is
          shared. If it brings up a lot, it may help to go through it with your therapist.
        </p>
        <Button onClick={() => setStarted(true)}>Continue</Button>
      </Card>
    );
  }

  const items = def.items.filter((it) => !(skipOptional && it.optional));
  const pages = Math.ceil(items.length / PAGE_SIZE);
  const pageItems = items.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const answered = items.filter((it) => answers[it.id] !== undefined).length;
  const pageDone = def.allow_skip || pageItems.every((it) => answers[it.id] !== undefined);
  const complete = def.allow_skip ? answered > 0 : answered === items.length;

  const answer = (id: number, v: number) => {
    const next = { ...answers, [id]: v };
    setAnswers(next);
    localStorage.setItem(storageKey(def.code), JSON.stringify(next));
    // Bring the next unanswered question on this page into view, so a phone doesn't need scrolling between taps.
    const nextItem = pageItems.find((it) => it.id !== id && next[it.id] === undefined && pageItems.indexOf(it) > pageItems.findIndex((x) => x.id === id));
    if (nextItem) setTimeout(() => document.getElementById(`q-${nextItem.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
  };
  const goToPage = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0 });
  };
  const send = () => {
    const payload = Object.fromEntries(items.filter((it) => answers[it.id] !== undefined).map((it) => [it.id, answers[it.id]]));
    submit.mutate(payload, {
      onSuccess: (r) => {
        localStorage.removeItem(storageKey(def.code));
        onDone(r);
      },
    });
  };

  return (
    <div className="space-y-4">
      {def.about && answered === 0 && (
        <Card className="bg-water-soft/40 text-sm">
          <SectionHead title="About this questionnaire" className="mb-1" />
          <p>
            {def.about} {items.length} questions.
          </p>
        </Card>
      )}
      <p className="text-sm">{def.instructions}</p>
      {def.optional_prompt && <SwitchRow checked={skipOptional} onChange={setSkipOptional} label={def.optional_prompt} />}
      <div className="h-2 rounded-full bg-line">
        <div className="h-2 rounded-full bg-water" style={{ width: `${(answered / items.length) * 100}%` }} />
      </div>
      <p className="text-xs text-muted">
        {answered} of {items.length} answered · page {page + 1} of {pages} · progress is saved in this browser
        {def.allow_skip && " · you can skip any question"}
      </p>
      {pageItems.map((it) => {
        const scale = def.scales.find((s) => s.code === it.scale)!;
        const sparse = scale.options.some((o) => !o.label);
        return (
          <Card key={it.id}>
            <p id={`q-${it.id}`} className="mb-2 scroll-mt-24 whitespace-pre-line">
              {it.text}
            </p>
            {/* Worded options stack as full-width rows on a phone; numbered ones stay in a row. */}
            <div
              role="group"
              aria-labelledby={`q-${it.id}`}
              className={`grid gap-1 ${!sparse ? "max-sm:grid-cols-1!" : scale.options.length > 7 ? "max-sm:grid-cols-6!" : ""}`}
              style={{ gridTemplateColumns: `repeat(${scale.options.length}, minmax(0, 1fr))` }}
            >
              {scale.options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={answers[it.id] === o.value}
                  onClick={() => answer(it.id, o.value)}
                  className={`min-h-11 rounded-lg border px-1 py-1.5 text-xs max-sm:text-sm ${sparse ? "" : "max-sm:px-3 max-sm:text-left"} ${answers[it.id] === o.value ? "border-water bg-water text-on-water" : "border-line"}`}
                >
                  {sparse ? o.value : o.label}
                </button>
              ))}
            </div>
            {sparse && (
              <div className="mt-1 flex justify-between text-xs text-muted">
                <span>{scale.options[0].label}</span>
                <span>{scale.options[scale.options.length - 1].label}</span>
              </div>
            )}
          </Card>
        );
      })}
      <div className="flex justify-between">
        <Button variant="ghost" disabled={page === 0} onClick={() => goToPage(page - 1)}>
          Back
        </Button>
        {page < pages - 1 ? (
          <Button disabled={!pageDone} onClick={() => goToPage(page + 1)}>
            Next
          </Button>
        ) : (
          <Button disabled={!complete || submit.isPending} onClick={send}>
            See my results
          </Button>
        )}
      </div>
      <Status error={submit.error} />
    </div>
  );
}

function Results({ def, responses, onRetake }: { def: QuestionnaireDefinition; responses: QuestionnaireResponse[]; onRetake: () => void }) {
  const latest = responses[responses.length - 1];
  const tops = latest.scores.scores.filter((s) => !s.parent);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Last taken {formatDateTime(latest.completed_at)}
        {responses.length > 1 && `, ${responses.length} times in all`}
        {latest.scores.skipped ? ` · ${latest.scores.skipped} skipped` : ""}. Scores and bands come from published sources and are for reflection, not a
        diagnosis.
      </p>
      {latest.scores.safety_concern && (
        <CrisisCard>
          <p className="font-medium">You said you've had thoughts of being better off dead or of hurting yourself. You don't have to handle that alone.</p>
        </CrisisCard>
      )}
      {def.about && (
        <Card className="bg-water-soft/40 text-sm">
          <SectionHead title="How to read this" className="mb-1" />
          <p>{def.about}</p>
        </Card>
      )}
      {tops.map((s) => {
        const meta = def.scores.find((m) => m.code === s.code);
        const history = responses
          .map((r) => ({ date: r.completed_at, value: r.scores.scores.find((x) => x.code === s.code)?.raw }))
          .filter((p): p is { date: string; value: number } => p.value !== undefined);
        const children = latest.scores.scores.filter((c) => c.parent === s.code);
        return (
          <Card key={s.code} className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <SectionHead title={<>{s.name}</>} />
              <span className="text-sm">
                <span className="text-lg font-semibold">{s.raw}</span>{" "}
                <span className="text-muted">
                  ({s.min}-{s.max})
                </span>
                {s.band && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs">{s.band}</span>}
              </span>
            </div>
            {meta && <Interpretation score={s} meta={meta} />}
            {history.length > 1 && <LineChart title={s.name} points={history} min={s.min} max={s.max} bands={meta?.bands} />}
            {children.length > 0 && (
              <div className="space-y-1.5">
                {children.map((c) => (
                  <Bar key={c.code} name={c.name} raw={c.raw} min={c.min} max={c.max} band={c.band} />
                ))}
              </div>
            )}
            {s.band_source && <p className="text-xs text-muted">Bands: {s.band_source}</p>}
          </Card>
        );
      })}
      <Explanation code={def.code} response={latest} />
      <Button variant="ghost" onClick={onRetake}>
        {def.cadence_days === 0 ? "Take again" : "Retake"}
      </Button>
    </div>
  );
}

// Approximate standard normal CDF (Abramowitz-Stegun 7.1.26), for a rough percentile against published norms.
function normalCdf(z: number) {
  const t = 1 / (1 + (0.3275911 * Math.abs(z)) / Math.SQRT2);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** What a score means: its description, its band, which end it sits at, and any published comparison. */
function Interpretation({ score: s, meta }: { score: Scored; meta: ScoreMeta }) {
  const band = meta.bands?.find((b) => b.label === s.band);
  const position = (s.raw - s.min) / (s.max - s.min);
  const leaning = position >= 2 / 3 ? meta.high_means : position <= 1 / 3 ? meta.low_means : undefined;
  const ref = meta.reference;
  const percentile = ref?.mean !== undefined && ref.sd ? Math.min(99, Math.max(1, Math.round(normalCdf((s.raw - ref.mean) / ref.sd) * 100))) : null;
  if (!meta.description && !band?.description && !ref) return null;
  return (
    <div className="space-y-1.5 text-sm">
      {meta.description && <p className="text-muted">{meta.description}</p>}
      {band?.description && <p>{band.description}</p>}
      {leaning && !band?.description && <p>{leaning}</p>}
      {(meta.high_means || meta.low_means) && (
        <p className="text-xs text-muted">
          {meta.high_means && <>Higher: {meta.high_means} </>}
          {meta.low_means && <>Lower: {meta.low_means}</>}
        </p>
      )}
      {ref?.cutoff !== undefined && (
        <p>
          <span className="font-medium">
            {s.raw >= ref.cutoff ? `At or above the published cutoff of ${ref.cutoff}.` : `Below the published cutoff of ${ref.cutoff}.`}
          </span>{" "}
          {ref.cutoff_label}
        </p>
      )}
      {percentile !== null && (
        <p>
          About the {ordinal(percentile)} percentile compared with {ref!.sample} (average {ref!.mean}).
        </p>
      )}
      {ref && (
        <p className="text-xs text-muted">
          Reference: {ref.citation}{" "}
          {ref.source_url && (
            <a className={textLinkClass} href={ref.source_url} target="_blank" rel="noreferrer">
              Source
            </a>
          )}
        </p>
      )}
    </div>
  );
}

/** Claude's plain-language reading of a result, written on request and kept. */
function Explanation({ code, response }: { code: string; response: QuestionnaireResponse }) {
  const explain = useExplain(code);
  return (
    <Card className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHead title="What this might mean for you" />
        <Button variant={response.explanation_md ? "ghost" : "primary"} disabled={explain.isPending} onClick={() => explain.mutate(response.id)}>
          {explain.isPending ? "Writing…" : response.explanation_md ? "Regenerate" : "Explain my results"}
        </Button>
      </div>
      {response.explanation_md ? (
        <Markdown>{response.explanation_md}</Markdown>
      ) : (
        <p className="text-sm text-muted">Eddystone sends these scores, with your profile and earlier results, to Claude for a plain-language explanation.</p>
      )}
      <Status error={explain.error} />
    </Card>
  );
}

function Bar({ name, raw, min, max, band }: { name: string; raw: number; min: number; max: number; band?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[11rem_minmax(0,1fr)_7rem]">
      {/* Subscale names wrap instead of being cut off; on a desktop they also show in full on hover. */}
      <span title={name}>{name}</span>
      <div className="col-span-2 row-start-2 h-2 rounded-full bg-line sm:col-span-1 sm:row-start-auto">
        <div className="h-2 rounded-full bg-data" style={{ width: `${((raw - min) / (max - min)) * 100}%` }} />
      </div>
      <span className="text-right text-xs text-muted">
        {raw} / {max}
        {band && ` · ${band}`}
      </span>
    </div>
  );
}
