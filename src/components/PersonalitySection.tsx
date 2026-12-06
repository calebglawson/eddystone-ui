import { Link } from "react-router-dom";
import { useQuestionnaire, useQuestionnaireResponses } from "../api/queries";
import { Card, SectionHead } from "./ui";
import { formatDateTime, linkClass } from "../format";

/** Personality and childhood experiences: traits and history, taken once or rarely. */
export function PersonalitySection() {
  const responses = useQuestionnaireResponses("ipip-neo-120");
  const def = useQuestionnaire("ipip-neo-120");
  const ace = useQuestionnaireResponses("ace");
  const latest = responses.data?.[responses.data.length - 1];
  return (
    <section className="space-y-3">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3">
          <SectionHead title="Personality: Big Five (IPIP-NEO-120)" />
          <Link to={latest ? "/questionnaires/ipip-neo-120" : "/questionnaires/ipip-neo-120?take=1"} className={`${linkClass} text-sm`}>
            {latest ? "See results" : "Take it (about 15 minutes)"}
          </Link>
        </div>
        {latest && (
          <Card className="space-y-1 text-sm">
            <p className="text-muted">
              Taken {formatDateTime(latest.completed_at)}. Low, middle and high are thirds of the scale, not comparisons with other people.
            </p>
            {latest.scores.scores
              .filter((d) => !d.parent)
              .map((d) => {
                const meta = def.data?.scores.find((m) => m.code === d.code);
                const meaning = d.band === "high" ? meta?.high_means : d.band === "low" ? meta?.low_means : "Neither end stands out.";
                return (
                  <p key={d.code}>
                    <span className="font-medium">
                      {d.name} {d.band}
                    </span>
                    {meaning && <span className="text-muted"> · {meaning}</span>}
                  </p>
                );
              })}
          </Card>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span>
          Adverse Childhood Experiences <span className="text-muted">(optional, taken once; sensitive)</span>
        </span>
        <Link to="/questionnaires/ace" className={linkClass}>
          {ace.data?.length ? "See result" : "Open"}
        </Link>
      </div>
    </section>
  );
}
