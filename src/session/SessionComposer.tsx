import { DictatedTextarea, DictationButton } from "../components/Dictation";
import { Icon } from "../components/icons";
import { Status } from "../components/ui";
import { HeardFixPrompt } from "./HeardFixPrompt";
import { useHeardFixes } from "./useHeardFixes";
import type { Composer } from "./useComposer";

const MAX_ATTACHMENTS = 4;
// With a mouse and keyboard, Enter sends (Shift+Enter for a new line); on touch, Enter is a new line.
const enterSends = () => window.matchMedia("(pointer: fine)").matches;

/** In the composer, and in the bar while the composer is tucked away, so a picture can go with a spoken message. */
export function AttachButton({ composer }: { composer: Composer }) {
  const { attached, setAttached, upload } = composer;
  return (
    <label
      title="Attach a note or picture"
      className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-muted hover:border-water hover:text-water focus-within:ring-2 focus-within:ring-water ${attached.length >= MAX_ATTACHMENTS ? "pointer-events-none opacity-40" : ""}`}
    >
      <Icon name="plus" />
      <span className="sr-only">Attach a note or picture</span>
      <input
        type="file"
        className="sr-only"
        multiple
        accept=".md,.txt,image/*"
        disabled={attached.length >= MAX_ATTACHMENTS}
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          upload.reset();
          setAttached([...attached, ...picked].slice(0, MAX_ATTACHMENTS));
          e.target.value = "";
        }}
      />
    </label>
  );
}

/** The files to send, the message box, Dictate and Send. */
export function SessionComposer({
  composer,
  narrow,
  micOn,
  dictation,
  focusBox,
  busy,
  onSend,
}: {
  composer: Composer;
  narrow: boolean;
  micOn: boolean;
  /** Whether the speech-to-text server is set up. */
  dictation: boolean;
  focusBox: boolean;
  /** A reply is in progress, so Send waits. */
  busy: boolean;
  onSend: () => void;
}) {
  const { draft, setDraft, attached, setAttached, upload, append, dictatedRef } = composer;
  const fixes = useHeardFixes();
  const send = () => {
    if (busy || (!draft.trim() && attached.length === 0)) return;
    fixes.check(dictatedRef.current, draft);
    dictatedRef.current = [];
    onSend();
  };
  return (
    <>
      {fixes.offer && <HeardFixPrompt offer={fixes.offer} onAccept={() => fixes.accept(fixes.offer!)} onDismiss={fixes.dismiss} />}
      {attached.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2" aria-label="Attached">
          {attached.map((f, i) => (
            <li key={`${f.name}-${i}`} className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-full border border-line bg-card pl-3 text-sm">
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Remove ${f.name}`}
                onClick={() => setAttached(attached.filter((_, j) => j !== i))}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:text-ink"
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {upload.error && <Status error={upload.error} />}
      <div className="flex items-end gap-2">
        {!narrow && <AttachButton composer={composer} />}
        <div className="min-w-0 flex-1">
          <DictatedTextarea
            aria-label="Message to Eddy"
            owner="composer"
            noDictation
            rows={narrow ? 2 : 1}
            autoGrow
            autoFocus={focusBox}
            className="resize-none"
            placeholder={
              (dictation && !micOn && !narrow ? "Write or dictate (Space when not typing)" : "Write here") +
              (enterSends() ? ". Enter to send, Shift+Enter for a new line." : "")
            }
            value={draft}
            onValue={setDraft}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey || (enterSends() && !e.shiftKey && !e.nativeEvent.isComposing))) {
                e.preventDefault();
                send();
              }
            }}
          />
        </div>
        {/* On a phone, dictate and Send stack beside the box so it gets the width. */}
        <div className={narrow ? "flex flex-col gap-2" : "contents"}>
          {!micOn && dictation && <DictationButton compact owner="composer" onText={append} />}
          <button
            type="button"
            aria-label="Send"
            title="Send"
            disabled={(!draft.trim() && attached.length === 0) || busy || upload.isPending}
            onClick={send}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-water text-on-water hover:opacity-90 disabled:opacity-40"
          >
            <Icon name="send" />
          </button>
        </div>
      </div>
    </>
  );
}
