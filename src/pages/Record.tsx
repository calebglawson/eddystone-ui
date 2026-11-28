import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { keys } from "../api/queries";
import { Button, Card, PageTitle } from "../components/ui";
import { ConsentCheckbox } from "../components/Consent";
import { inputClass } from "../format";
import { useRecorder, useVoiceStatus } from "../voice/hooks";
import { resetRecorder, startRecording, stopRecording } from "../voice/recorder";

const labelKey = "eddy.recording.other-label";
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

export default function RecordPage() {
  const rec = useRecorder();
  const voice = useVoiceStatus();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [title, setTitle] = useState(`Therapy session ${today()}`);
  const [other, setOther] = useState(() => localStorage.getItem(labelKey) ?? "Therapist");
  const [showText, setShowText] = useState(false);
  // Asked before every recording, never remembered.
  const [consent, setConsent] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const active = rec.phase === "recording" || rec.phase === "finishing";

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  const start = () => {
    if (!consent) return;
    setConsent(false);
    localStorage.setItem(labelKey, other);
    void startRecording({ title, otherLabel: other, occurredOn: today() });
  };
  const stop = async () => {
    const id = await stopRecording();
    qc.invalidateQueries({ queryKey: keys.documents });
    if (id) navigate(`/history/${id}`);
  };

  if (voice.data && !voice.data.dictation) {
    return <p className="text-muted">Recording needs local Whisper, which isn't configured on this server.</p>;
  }

  const elapsed = rec.startedAt ? Math.floor((now - rec.startedAt) / 1000) : 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <div className="max-w-2xl space-y-4">
      <Link to="/you/history" className="text-sm text-muted">
        ← History
      </Link>
      <PageTitle>Record a session</PageTitle>

      {!active && rec.phase !== "starting" ? (
        <Card className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Open your call in another Chrome or Edge tab and put on headphones.</li>
            <li>Click Start. Allow the microphone, then pick the call's tab and tick "Share tab audio".</li>
            <li>Keep this tab open during the call. Click Stop & save when you're done.</li>
          </ol>
          <p className="text-xs text-muted">Your voice comes from the mic, theirs from the shared tab. Speech is transcribed as you go; audio is never stored.</p>
          <label className="block text-xs text-muted">
            Title
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block text-xs text-muted">
            Who you're talking with
            <input className={inputClass} value={other} onChange={(e) => setOther(e.target.value)} />
          </label>
          <ConsentCheckbox checked={consent} onChange={setConsent} />
          <Button onClick={start} disabled={!consent}>
            Start recording
          </Button>
          {rec.phase === "error" && (
            <p className="text-sm text-danger">
              {rec.error}{" "}
              <button className="underline" onClick={resetRecorder}>
                Dismiss
              </button>
            </p>
          )}
        </Card>
      ) : (
        <Card className="space-y-3">
          {rec.phase === "starting" ? (
            <p className="text-sm">Waiting for the microphone and the tab you share...</p>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-semibold tabular-nums">{clock}</span>
                <span className="flex gap-4 text-sm">
                  <Dot on={rec.speaking.you} label="You" />
                  <Dot on={rec.speaking.them} label={other} />
                </span>
              </div>
              <p className="text-xs text-muted">
                {rec.segments.length} lines transcribed
                {rec.backlog > 0 && ` · ${rec.backlog} waiting to transcribe`}
              </p>
              {rec.phase === "finishing" ? (
                <p className="text-sm">{rec.backlog > 0 ? `Saving ${rec.backlog} remaining...` : "Saving..."}</p>
              ) : (
                <Button onClick={() => void stop()}>Stop & save</Button>
              )}
              <button className="min-h-10 px-2 text-xs underline" onClick={() => setShowText((v) => !v)}>
                {showText ? "Hide live transcript" : "Show live transcript"}
              </button>
              {showText && (
                <div className="max-h-80 space-y-1 overflow-y-auto rounded bg-paper p-2 text-sm">
                  {rec.segments.map((s, i) => (
                    <p key={i}>
                      <span className="font-medium">{s.speaker === "you" ? "You" : other}:</span> {s.text}
                    </p>
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  );
}

function Dot({ on, label }: { on: boolean; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2.5 w-2.5 rounded-full ${on ? "bg-water" : "bg-line"}`} />
      {label}
    </span>
  );
}
