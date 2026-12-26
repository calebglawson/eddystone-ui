import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api } from "../api/client";
import { keys } from "../api/queries";
import type { VoiceStatus } from "../api/types";
import { dictationState } from "./dictation";
import { playerState } from "./player";
import { liveRecordings, recorderState } from "./recorder";

export const useVoiceStatus = () => useQuery({ queryKey: keys.voiceStatus, queryFn: () => api.get<VoiceStatus>("/voice/status"), staleTime: Infinity });
export const useVoices = (enabled: boolean) => useQuery({ queryKey: keys.voices, queryFn: () => api.get<string[]>("/voices"), enabled, staleTime: Infinity });
/** Recordings being made in any tab of this browser; checked every few seconds while enabled. */
export const useLiveRecordings = (enabled: boolean) =>
  useQuery({ queryKey: keys.liveRecordings, queryFn: liveRecordings, enabled, staleTime: 0, refetchInterval: 3000, networkMode: "always" });
export const useDictation = () => useSyncExternalStore(dictationState.subscribe, dictationState.get);
export const usePlayer = () => useSyncExternalStore(playerState.subscribe, playerState.get);
export const useRecorder = () => useSyncExternalStore(recorderState.subscribe, recorderState.get);
