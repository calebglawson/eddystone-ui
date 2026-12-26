import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { keys } from "../api/queries";
import { BackLink, Button, Card, PageTitle } from "../components/ui";
import { ConsentCheckbox } from "../components/Consent";
import { inputClass, localToday, textLinkClass } from "../format";
import { useRecorder, useVoiceStatus } from "../voice/hooks";
import { dismissExpired, resetRecorder, resumeRecording, startRecording, stopRecording } from "../voice/recorder";

const labelKey = "eddystone.recording.other-label";

export default function RecordPage() {
  const rec = useRecorder();
  const voice = useVoiceStatus();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [title, setTitle] = useState(`Therapy recording ${localToday()}`);
  const [other, setOther] = useState(() => localStorage.getItem(labelKey) ?? "Therapist");
  const [showText, setShowText] = useState(false);
  // Asked before every recording, never remembered.
  const [consent, setConsent] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const active = rec.phase === "recording" || rec.phase === "finishing";
  const waiting = `${rec.backlog} ${rec.backlog === 1 ? "clip" : "clips"}`;

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);

  // Also when the share is ended from Chrome's bar, which stops and saves without this page's button.
  useEffect(() => {
    if (rec.phase === "done" || rec.phase === "error") void qc.invalidateQueries({ queryKey: keys.documents });
  }, [rec.phase, qc]);

  const start = () => {
    if (!consent) return;
    setConsent(false);
    localStorage.setItem(labelKey, other);
    void startRecording({ title, otherLabel: other, occurredOn: localToday() });
  };
  const resume = () => {
    if (!consent) return;
    setConsent(false);
    void resumeRecording();
  };
  const stop = async () => {
    const id = await stopRecording();
    if (id) navigate(`/history/${id}`);
  };

  if (voice.data && !voice.data.dictation) {
    return <p className="text-muted">Recording needs local Whisper, which isn't configured on this server.</p>;
  }

  const elapsed = rec.startedAt ? Math.max(0, Math.floor((now - rec.startedAt) / 1000)) : 0;
  const clock = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <div className="max-w-2xl space-y-4">
      <div>
        <BackLink to="/you/imports">Imports</BackLink>
        <PageTitle>Record a call</PageTitle>
      </div>

      {rec.expired > 0 && (
        <p className="text-sm text-danger">
          {rec.expired} unsent {rec.expired === 1 ? "clip" : "clips"} older than a day {rec.expired === 1 ? "was" : "were"} deleted from this device.{" "}
          <Button variant="link" onClick={dismissExpired}>
            Dismiss
          </Button>
        </p>
      )}

      {rec.phase === "interrupted" ? (
        <Card className="space-y-3">
          <p className="text-sm font-medium">Recording interrupted</p>
          <p className="text-xs text-muted">
            {rec.backlog > 0
              ? `${waiting} saved on this device, waiting to transcribe${rec.offline ? " (can't reach the server, retrying)" : "…"}`
              : "Everything said so far is transcribed."}{" "}
            Resume to keep adding to the same transcript, or finish to save it.
          </p>
          <ConsentCheckbox checked={consent} onChange={setConsent} />
          <div className="flex gap-2">
            <Button onClick={resume} disabled={!consent}>
              Resume recording
            </Button>
            <Button variant="ghost" onClick={() => void stop()}>
              Finish & save
            </Button>
          </div>
          {rec.error && <p className="text-sm text-danger">{rec.error}</p>}
        </Card>
      ) : !active && rec.phase !== "starting" ? (
        <Card className="space-y-3">
          {rec.phase === "done" && (
            <p role="status" className="text-sm font-medium">
              Saved.{" "}
              <Link to={`/history/${rec.docId}`} className={textLinkClass}>
                Open the recording
              </Link>
            </p>
          )}
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>Open your call in another Chrome or Edge tab and put on headphones.</li>
            <li>Click Start. Allow the microphone, then pick the call's tab and tick "Share tab audio".</li>
            <li>Keep this tab open during the call. Click Stop & save when you're done.</li>
          </ol>
          <p className="text-xs text-muted">
            Your voice comes from the mic, theirs from the shared tab. Speech is transcribed as you go. Audio waits on this device only until it's transcribed
            (a day at most), and the server never keeps it.
          </p>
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
              <Button variant="link" onClick={resetRecorder}>
                Dismiss
              </Button>
            </p>
          )}
        </Card>
      ) : (
        <Card className="space-y-3">
          {rec.phase === "starting" ? (
            <p className="text-sm">Waiting for the microphone and the tab you share…</p>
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
                {rec.offline && " · can't reach the server, audio is saved on this device and will send when it's back"}
              </p>
              {rec.phase === "finishing" ? (
                <p className="text-sm">
                  {rec.backlog > 0 ? `Saving ${rec.backlog} remaining…` : "Saving…"}
                  {rec.offline && " You can close this tab; it finishes next time you open Eddystone."}
                </p>
              ) : (
                <Button onClick={() => void stop()}>Stop & save</Button>
              )}
              <button type="button" className="min-h-11 px-2 text-xs underline" onClick={() => setShowText((v) => !v)}>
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
