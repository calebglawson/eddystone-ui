import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { api } from "../api/client";
import { keys } from "../api/queries";
import type { Settings, SettingsUpdate } from "../api/types";
import { HEADPHONES_KEY, MODE_KEY, READ_ALOUD_KEY, VOICE_KEY, onHeadphones, readAloudOn, readVoiceMode, type VoiceMode } from "../voice/prefs";
import { applyTheme, readTheme, type Theme } from "./theme";

// The server holds the settings. localStorage is a cache of them, so code outside React
// (theme before first paint, dictation, the player) can read them synchronously.

export const useSettings = () => useQuery({ queryKey: keys.settings, queryFn: () => api.get<Settings>("/settings"), staleTime: Infinity });

/** Writes settings into the local cache and applies the theme. */
function cache(s: Partial<Settings>) {
  if (s.theme !== undefined) applyTheme(s.theme as Theme);
  if (s.voice_mode) localStorage.setItem(MODE_KEY, s.voice_mode);
  if (s.read_aloud !== undefined) localStorage.setItem(READ_ALOUD_KEY, s.read_aloud ? "1" : "0");
  if (s.voice !== undefined) {
    if (s.voice) localStorage.setItem(VOICE_KEY, s.voice);
    else localStorage.removeItem(VOICE_KEY);
  }
  if (s.headphones !== undefined) localStorage.setItem(HEADPHONES_KEY, s.headphones ? "1" : "0");
}

/** Saves settings: the cache and the page change at once, the server in the background. */
export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (u: SettingsUpdate) => api.patch<Settings>("/settings", u),
    onMutate: (u) => {
      const defined = Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined && v !== null)) as Partial<Settings>;
      cache(defined);
      qc.setQueryData<Settings>(keys.settings, (s) => (s ? { ...s, ...defined } : s));
    },
    onSuccess: (s) => qc.setQueryData(keys.settings, s),
    onError: () => qc.invalidateQueries({ queryKey: keys.settings }),
  });
}

/** The zone this browser reports. Privacy browsers may report UTC instead of the real one. */
export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whether the browser's zone can be trusted enough to save unasked: privacy browsers report UTC. */
export const trustedDeviceZone = () => {
  const z = deviceTimeZone();
  return z && !/^(Etc\/)?(UTC|GMT)$/.test(z) ? z : null;
};

/** The settings to use now: the server's once loaded, the cache until then. */
export function usePrefs() {
  const s = useSettings().data;
  return {
    theme: (s?.theme as Theme | undefined) ?? readTheme(),
    voiceMode: ((s?.voice_mode as VoiceMode | null | undefined) ?? readVoiceMode()) as VoiceMode | null,
    readAloud: s?.read_aloud ?? readAloudOn(),
    voice: s ? s.voice : (localStorage.getItem(VOICE_KEY) ?? ""),
    headphones: s?.headphones ?? onHeadphones(),
    debriefOffers: s?.debrief_offers ?? true,
  };
}

const untouched = (s: Settings) => s.theme === "system" && s.voice_mode === null && s.read_aloud && s.voice === "" && !s.headphones;

/**
 * Keeps the cache in step with the server. The first time, while the server still has
 * the defaults, it takes what this browser had saved before settings moved to the server.
 */
export function SettingsSync() {
  const settings = useSettings();
  const { mutate } = useUpdateSettings();
  const adopted = useRef(false);
  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    if (!adopted.current && untouched(s)) {
      adopted.current = true;
      const local: SettingsUpdate = {};
      if (readTheme() !== "system") local.theme = readTheme();
      const mode = readVoiceMode();
      if (mode) local.voice_mode = mode;
      if (!readAloudOn()) local.read_aloud = false;
      const voice = localStorage.getItem(VOICE_KEY);
      if (voice) local.voice = voice;
      if (onHeadphones()) local.headphones = true;
      if (Object.keys(local).length > 0) {
        mutate(local);
        return;
      }
    }
    adopted.current = true;
    cache(s);
    // No zone saved yet: save this browser's once, unless it may be hiding the real one.
    // After that only Settings changes it, so a choice made there sticks.
    const here = trustedDeviceZone();
    if (s.time_zone === "" && here) mutate({ time_zone: here });
  }, [settings.data, mutate]);
  return null;
}
