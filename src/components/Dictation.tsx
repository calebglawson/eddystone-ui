import { useEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { cancel, dictationState, finishNow, startOnce } from "../voice/dictation";
import { useDictation, useVoiceStatus } from "../voice/hooks";
import { inputClass } from "../format";
import { insertAt } from "../lib/text";
import { Icon } from "./icons";

function elapsed(since: number | null) {
  if (!since) return "";
  const s = Math.floor((Date.now() - since) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** compact: just the button, for a bar whose status line already says what the mic is doing. */
export function DictationButton({ owner, onText, compact = false }: { owner: string; onText: (text: string) => void; compact?: boolean }) {
  const status = useVoiceStatus();
  const d = useDictation();
  const [, tick] = useState(0);
  const mine = d.owner === owner;
  // The words arrive seconds after the click: hand them to the field as it is then, or typing done meanwhile is overwritten.
  const latest = useRef(onText);
  useEffect(() => {
    latest.current = onText;
  });
  const start = () => startOnce(owner, (t) => latest.current(t));
  // The field went away (saved, cancelled, left): so does the recording meant for it.
  useEffect(
    () => () => {
      const s = dictationState.get();
      if (s.owner === owner && s.mode === "once") cancel();
    },
    [owner],
  );
  useEffect(() => {
    if (!(mine && d.phase === "recording")) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [mine, d.phase]);
  if (!status.data?.dictation) return null;

  const busy = mine && d.phase !== "off" && d.phase !== "error";
  if (compact) {
    // Beside a text box: a square icon button like attach and send, so the box keeps its width.
    const recording = mine && d.phase === "recording";
    return (
      <button
        type="button"
        aria-label={busy ? "Stop dictation" : "Start dictation"}
        title={busy ? "Click to finish now (Esc cancels)" : "Dictate (stops by itself when you pause)"}
        onClick={() => (busy ? finishNow() : start())}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${recording ? "animate-pulse border-danger text-danger" : busy ? "border-water bg-water-soft text-water" : "border-line hover:bg-water-soft"}`}
      >
        <Icon name={busy ? "stop" : "mic"} />
      </button>
    );
  }
  const label = !mine
    ? "Dictate"
    : {
        off: "Dictate",
        starting: "Starting mic…",
        listening: "Listening…",
        recording: `Recording ${elapsed(d.startedAt)}`,
        transcribing: "Transcribing…",
        error: "Dictate",
      }[d.phase];
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <button
        type="button"
        aria-label={busy ? "Stop dictation" : "Start dictation"}
        title={busy ? "Click to finish now (Esc cancels)" : "Dictate (stops by itself when you pause)"}
        onClick={() => (busy ? finishNow() : start())}
        className={`inline-flex items-center gap-1.5 min-h-11 rounded-full border px-3 py-1 ${busy ? "border-water bg-water-soft" : "border-line hover:bg-water-soft"}`}
      >
        <span className={`h-2 w-2 rounded-full ${mine && d.phase === "recording" ? "animate-pulse bg-danger" : "bg-water"}`} />
        {label}
      </button>
      {mine && d.phase === "transcribing" && <WakingHint />}
      {mine && d.phase === "error" && <span className="text-danger">{d.error}</span>}
    </span>
  );
}

/** Shown when a transcription takes long enough that the service is probably starting up. */
function WakingHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 2000);
    return () => clearTimeout(t);
  }, []);
  return show ? <span className="text-muted">Waking up voice…</span> : null;
}

/** A textarea with a dictation button; dictated text lands at the caret. */
export function DictatedTextarea({
  owner,
  value,
  onValue,
  className = "",
  noDictation = false,
  autoGrow = false,
  ...props
}: { owner: string; value: string; onValue: (v: string) => void; noDictation?: boolean; autoGrow?: boolean } & Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "value" | "onChange"
>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // autoGrow: start at the rows given and grow with the text, up to a third of the screen.
  useEffect(() => {
    const el = ref.current;
    if (!autoGrow || !el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, window.innerHeight / 3)}px`;
  }, [autoGrow, value]);
  return (
    <div className="space-y-1">
      <textarea
        ref={ref}
        {...props}
        className={`${inputClass} ${className}`}
        value={value}
        onChange={(e) => onValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") cancel();
          props.onKeyDown?.(e);
        }}
      />
      {!noDictation && <DictationButton owner={owner} onText={(t) => onValue(insertAt(value, t, ref.current))} />}
    </div>
  );
}
