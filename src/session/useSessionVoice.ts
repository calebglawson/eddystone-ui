import { useEffect, useEffectEvent, useState } from "react";
import { usePrefs, useUpdateSettings } from "../lib/settings";
import { warm } from "../voice/api";
import { LISTENING, route, type VoiceState } from "../voice/commandRouter";
import { cancel, setHandsFree, setQuiet, startOnce } from "../voice/dictation";
import { useVoiceStatus } from "../voice/hooks";
import { defaultVoiceMode, type VoiceMode } from "../voice/prefs";
import { playTone } from "../voice/tones";
import { useWakeLock } from "../voice/wakeLock";

const WARM_EVERY_MS = 5 * 60_000;

/**
 * Talk or Type in a session. Talk: the mic listens and what you say goes to onSpoken when you stop.
 * Type: Dictate (or Space when no field has focus) puts the words in the draft through onDictated.
 * In Talk, spoken commands pause and resume Eddy and end the session (see voice/commandRouter).
 */
export function useSessionVoice({
  ended,
  onSpoken,
  onDictated,
  assistantName,
  canEnd,
  onEnd,
  settleInterruption,
}: {
  ended: boolean;
  onSpoken: (t: string) => void;
  onDictated: (t: string) => void;
  assistantName: string;
  canEnd: boolean;
  onEnd: () => void;
  settleInterruption: (discard: boolean) => void;
}) {
  const voice = useVoiceStatus();
  const prefs = usePrefs();
  const mode = prefs.voiceMode ?? defaultVoiceMode(voice.data);
  const updateSettings = useUpdateSettings();
  // The bar's Talk | Type switch saves the mode, so the next session starts the way this one was left.
  // Typing after switching focuses the box; a session that opens in Type doesn't pop up a phone keyboard.
  const [focusBox, setFocusBox] = useState(false);
  const setMode = (m: VoiceMode) => {
    updateSettings.mutate({ voice_mode: m });
    setState(LISTENING); // switching back to Talk starts listening, not paused
    setFocusBox(m === "type");
  };
  const talk = mode === "talk";
  const readAloud = prefs.readAloud;
  const micOn = talk && Boolean(voice.data?.dictation) && !ended;

  // Paused, or waiting for "yes, end it". For this visit only: a session always opens listening.
  const [state, setState] = useState<VoiceState>(LISTENING);
  const paused = micOn && state.kind === "paused";
  useEffect(() => {
    setQuiet(paused);
    return () => setQuiet(false);
  }, [paused]);
  // The End card closes when the time to confirm runs out; route() refuses a late "yes, end it" on its own.
  useEffect(() => {
    if (state.kind !== "armed") return;
    const t = setTimeout(() => setState((s) => (s === state ? LISTENING : s)), state.until - Date.now());
    return () => clearTimeout(t);
  }, [state]);

  // Wake the on-demand speech services while the user reads or types, and keep them up while
  // replies are read aloud or the mic is on: the containers stop after 30 idle minutes and take seconds to start.
  useEffect(() => {
    if (ended || (!voice.data?.dictation && !voice.data?.speech)) return;
    warm();
    if (!(readAloud && voice.data.speech) && !micOn) return;
    const t = setInterval(warm, WARM_EVERY_MS);
    return () => clearInterval(t);
  }, [voice.data, readAloud, micOn, ended]);

  // A hands-free session keeps the screen on while the mic listens.
  useWakeLock(micOn);

  // Hands-free: the mic stays open; each utterance goes into the draft, or is sent.
  // An effect event, so a spoken message reaches the latest handlers and state.
  const onHeard = useEffectEvent((t: string) => {
    if (!talk) return onDictated(t);
    const r = route(state, t, { now: Date.now(), assistantName, canEnd });
    // Before anything is sent: whether the reply these words cut off is discarded.
    settleInterruption(r.discardInterrupted);
    setState(r.state);
    const a = r.action;
    if (a.kind === "send") onSpoken(a.text);
    else if (a.kind === "end") onEnd();
    else if (a.kind !== "drop") playTone(a.kind);
  });
  const onSpace = useEffectEvent((t: string) => onDictated(t));
  useEffect(() => {
    if (!micOn) return;
    setHandsFree(true, "composer", (t) => onHeard(t));
    return () => cancel();
  }, [micOn, talk]);

  // Space starts dictation when no text field has focus; Esc cancels.
  useEffect(() => {
    if (ended) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const inField = el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(el.tagName);
      if (e.key === "Escape") cancel();
      else if (e.key === " " && !e.repeat && !inField && voice.data?.dictation && !micOn) {
        e.preventDefault();
        startOnce("composer", (t) => onSpace(t));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [voice.data, micOn, ended]);

  /** The Resume button. */
  const resume = () => {
    setState(LISTENING);
    playTone("resume");
  };
  /** The End card was closed or used by hand. */
  const disarm = () => setState((s) => (s.kind === "armed" ? LISTENING : s));

  const hasVoice = Boolean(voice.data && (voice.data.dictation || voice.data.speech));
  return { status: voice.data, mode, setMode, talk, micOn, hasVoice, focusBox, setFocusBox, paused, endArmed: micOn && state.kind === "armed", resume, disarm };
}
