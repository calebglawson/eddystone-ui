import { useSyncExternalStore } from "react";

/** Whether a media query matches, updating on resize and rotation. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}

/** True below Tailwind's sm breakpoint (phones). */
export const useNarrow = () => useMedia("(max-width: 639px)");
/** True from Tailwind's lg breakpoint (desktop), where pages can use a side column. */
export const useWide = () => useMedia("(min-width: 1024px)");
