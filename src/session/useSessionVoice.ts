import { useEffect, useEffectEvent, useState } from "react";
import { usePrefs, useUpdateSettings } from "../lib/settings";
import { warm } from "../voice/api";
import { cancel, setHandsFree, startOnce } from "../voice/dictation";
import { useVoiceStatus } from "../voice/hooks";
import { defaultVoiceMode, type VoiceMode } from "../voice/prefs";
import { useWakeLock } from "../voice/wakeLock";

const WARM_EVERY_MS = 5 * 60_000;

/**
 * Talk or Type in a session. Talk: the mic listens and what you say goes to onSpoken when you stop.
 * Type: Dictate (or Space when no field has focus) puts the words in the draft through onDictated.
 */
export function useSessionVoice({ ended, onSpoken, onDictated }: { ended: boolean; onSpoken: (t: string) => void; onDictated: (t: string) => void }) {
  const voice = useVoiceStatus();
  const prefs = usePrefs();
  const mode = prefs.voiceMode ?? defaultVoiceMode(voice.data);
  const updateSettings = useUpdateSettings();
  // The bar's Talk | Type switch saves the mode, so the next session starts the way this one was left.
  // Typing after switching focuses the box; a session that opens in Type doesn't pop up a phone keyboard.
  const [focusBox, setFocusBox] = useState(false);
  const setMode = (m: VoiceMode) => {
    updateSettings.mutate({ voice_mode: m });
    setFocusBox(m === "type");
  };
  const talk = mode === "talk";
  // Talk reads replies aloud; Type doesn't.
  const readAloud = talk;
  const micOn = talk && Boolean(voice.data?.dictation) && !ended;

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
  // An effect event, so a spoken message reaches the latest handlers.
  const onHeard = useEffectEvent((t: string) => (talk ? onSpoken(t) : onDictated(t)));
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

  const hasVoice = Boolean(voice.data && (voice.data.dictation || voice.data.speech));
  return { status: voice.data, mode, setMode, talk, micOn, hasVoice, focusBox, setFocusBox };
}
