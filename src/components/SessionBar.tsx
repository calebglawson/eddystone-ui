import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ContextUse } from "../api/types";
import { contextNotice } from "../format";
import { Icon, type IconName } from "./icons";
import { Segmented } from "./ui";
import type { VoiceMode } from "../voice/prefs";

export type BarTone = "live" | "busy" | "speak" | "idle" | "error";
export type BarState = { label: string; tone: BarTone };

const dot: Record<BarTone, string> = {
  live: "animate-pulse bg-red-600",
  busy: "animate-pulse bg-muted",
  speak: "bg-[var(--color-data)]",
  idle: "bg-line",
  error: "bg-danger",
};

const barButton = "min-h-10 rounded-lg border border-line px-3 text-sm hover:bg-water-soft";

/** A square icon button; the label is its accessible name and tooltip. */
function IconButton({ icon, label, onClick, expanded }: { icon: IconName; label: string; onClick: () => void; expanded?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onClick}
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border hover:bg-water-soft ${expanded ? "border-water text-water" : "border-line"}`}
    >
      <Icon name={icon} />
    </button>
  );
}

/**
 * The session's bottom bar: what Eddy is doing right now (the main thing to see in a
 * hands-free session), quick voice controls, and the composer when typing.
 * Publishes how far its top sits above the viewport bottom (tab bar included) as --bottom-bar so floating buttons can sit above it. -mb-6 cancels main's extra
 * bottom padding, which would otherwise keep the sticky bar from reaching the tab bar.
 */
export function SessionBar(props: {
  state: BarState | null;
  speaking: boolean;
  onStopSpeaking: () => void;
  /** Talk (the mic listens, what you say sends) or Type; null without dictation. */
  mode: VoiceMode | null;
  onMode: (m: VoiceMode) => void;
  undo: boolean;
  onUndo: () => void;
  composerOpen: boolean;
  /** The attach button, in the More panel. */
  attach: ReactNode;
  /** Put attach in More even while the composer is open (phones), so the text box gets the width. */
  attachInMore: boolean;
  /** Voice settings, in the More panel. */
  settings: ReactNode | null;
  context: ContextUse | null;
  /** Cards waiting for a decision (phone and tablet, where they sit in the transcript); onReview scrolls to the next. */
  waiting?: { count: number; onReview: () => void } | null;
  children: ReactNode;
}) {
  const contextNote = contextNotice(props.context);
  // With nothing to say and no voice controls, the row would only push the composer up. The status stays mounted for aria-live.
  const rowEmpty = !props.state && !contextNote && !props.undo && !props.speaking && !props.mode && !props.settings && !props.waiting;
  const ref = useRef<HTMLDivElement>(null);
  // Attach and voice settings sit behind one More button, so the row fits a phone.
  const [moreOpen, setMoreOpen] = useState(false);
  const more = !props.composerOpen || props.attachInMore || props.settings;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    // Measured from the viewport bottom, not the bar's height: at the end of the page the footer lifts the bar.
    const publish = () => root.setProperty("--bottom-bar", `${Math.max(0, window.innerHeight - el.getBoundingClientRect().top)}px`);
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    window.addEventListener("scroll", publish, { passive: true });
    window.addEventListener("resize", publish);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", publish);
      window.removeEventListener("resize", publish);
      root.removeProperty("--bottom-bar");
    };
  }, []);

  return (
    <div ref={ref} className="sticky bottom-[var(--tabbar-h,0px)] z-10 -mx-(--gutter) -mb-6 space-y-2 border-t border-line bg-paper px-(--gutter) pb-3 pt-2">
      {moreOpen && more && (
        <div className="space-y-3 rounded-lg border border-line bg-card p-3 text-sm">
          {(!props.composerOpen || props.attachInMore) && (
            <div className="flex items-center gap-2">
              {props.attach}
              <span aria-hidden className="text-muted">
                Attach a note or picture
              </span>
            </div>
          )}
          {props.settings}
        </div>
      )}
      <div className={`flex items-center gap-2 ${rowEmpty ? "hidden" : ""}`}>
        <span role="status" aria-live="polite" className="inline-flex min-h-10 min-w-16 flex-1 items-center gap-2 font-medium">
          {props.state && (
            <>
              <span className={`h-3 w-3 shrink-0 rounded-full ${dot[props.state.tone]}`} />
              <span className={`truncate ${props.state.tone === "error" ? "text-danger" : ""}`}>{props.state.label}</span>
            </>
          )}
        </span>
        {contextNote && (
          <span title={contextNote.detail} className="inline-flex min-h-10 shrink-0 items-center text-sm font-medium text-warn">
            {contextNote.label}
          </span>
        )}
        {props.undo && (
          <button type="button" className={`${barButton} shrink-0 border-water font-medium text-water`} onClick={props.onUndo}>
            Undo
          </button>
        )}
        {props.waiting && (
          <button
            type="button"
            className={`${barButton} shrink-0 border-water text-water`}
            aria-label={`${props.waiting.count} ${props.waiting.count === 1 ? "card" : "cards"} waiting. Show the next one`}
            onClick={props.waiting.onReview}
          >
            {props.waiting.count} waiting
          </button>
        )}
        {props.speaking && <IconButton icon="stop" label="Stop speaking" onClick={props.onStopSpeaking} />}
        {/* The one way to switch between talking and typing. Icons only, to fit beside Stop and More; Talk's talking head keeps it apart from Dictate's mic. */}
        {props.mode && (
          <Segmented
            label="Talk or type"
            value={props.mode}
            onChange={props.onMode}
            compact
            options={(
              [
                ["talk", "talk", "Talk"],
                ["type", "keyboard", "Type"],
              ] as const
            ).map(([m, icon, word]) => [
              m,
              <span key={m} title={word} className="inline-flex">
                <Icon name={icon} className="h-5 w-5" />
                <span className="sr-only">{word}</span>
              </span>,
            ])}
          />
        )}
        {more && <IconButton icon="more" label="More" expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)} />}
      </div>
      {props.composerOpen && props.children}
    </div>
  );
}
