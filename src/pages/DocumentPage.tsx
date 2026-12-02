import { useParams } from "react-router-dom";
import { useDocument, useResummarize, useSuggestions } from "../api/queries";
import { SuggestionCard } from "../components/SuggestionCard";
import { BackLink, Button, Card, Markdown, PageTitle, Status } from "../components/ui";
import { formatDayTime } from "../format";

export default function DocumentPage() {
  const id = Number(useParams().id);
  const doc = useDocument(id);
  const resummarize = useResummarize();
  const suggestions = useSuggestions({ document_id: id });

  if (!doc.data) return <Status loading={doc.isLoading} error={doc.error} />;
  const d = doc.data;
  const g = d.digest;

  return (
    <article className="space-y-4">
      <div>
        <BackLink to="/you/history">Import and Export</BackLink>
        <PageTitle
          subtitle={
            <>
          {d.filename === "recording.json"
            ? `Recorded session (you and ${d.other_label ?? "your therapist"})`
            : d.kind === "transcript"
              ? `Transcript${d.self_label ? ` (you are ${d.self_label})` : ""} · ${d.filename}`
              : d.kind === "conversation"
                ? `Conversation${d.self_label ? ` (you are ${d.self_label})` : ""}`
                : `Personal note · ${d.filename}`}
          {d.occurred_on && ` · ${formatDayTime(d.occurred_on, d.occurred_time)}`}
            </>
          }
        >
          {d.title}
        </PageTitle>
      </div>
      {d.has_image && <img src={`/api/documents/${d.id}/image`} alt={d.title} className="max-h-[70vh] rounded-xl border border-line" />}
      {d.status === "pending" && <p className="text-muted">Summarizing…</p>}
      {d.status === "recording" && <p className="text-muted">This recording hasn't been saved yet. Finish it from Import and Export.</p>}
      {d.status === "failed" && <p className="text-danger">{d.error}</p>}
      {d.untranscribed_audio > 0 && (
        <p className="text-sm text-muted">
          {d.untranscribed_audio === 1 ? "1 voice message wasn't" : `${d.untranscribed_audio} voice messages weren't`} transcribed: speech-to-text
          isn't set up, or the audio was too long.
        </p>
      )}
      {g && (
        <>
          <Card>
            <Markdown>{g.summary_md}</Markdown>
            <p className="mt-2 text-sm text-muted">Themes: {g.themes.join(", ")}</p>
          </Card>
          <List title="Insights" items={g.insights} />
          <List title="Homework and suggestions" items={g.homework} />
          {g.key_moments.length > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Key moments</h2>
              <ol className="list-decimal pl-7 marker:text-sm marker:text-muted space-y-2">
                {g.key_moments.map((m, i) => (
                  <li key={i}>
                    <Card>
                      <blockquote className="border-l-2 border-water pl-3 italic">
                        "{m.quote}" <span className="not-italic text-muted">({m.speaker})</span>
                      </blockquote>
                      <p className="mt-1 text-sm text-muted">{m.why}</p>
                    </Card>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {(suggestions.data?.length ?? 0) > 0 && (
            <section>
              <h2 className="mb-2 font-semibold">Suggested for your About me</h2>
              <ol className="list-decimal pl-7 marker:text-sm marker:text-muted space-y-2">
                {suggestions.data!.map((s) => (
                  <li key={s.id}>
                    <SuggestionCard suggestion={s} />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
      {d.status !== "pending" && (
        <div>
          <Button variant="ghost" disabled={resummarize.isPending} onClick={() => resummarize.mutate(d.id)}>
            {resummarize.isPending ? "Summarizing…" : "Summarize again"}
          </Button>
          <Status error={resummarize.error} />
        </div>
      )}
    </article>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 font-semibold">{title}</h2>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
    </section>
  );
}
