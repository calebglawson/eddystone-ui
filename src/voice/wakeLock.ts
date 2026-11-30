import { useEffect } from "react";

/**
 * Keeps the screen on while `on`, so a hands-free session isn't cut off when the phone dims.
 * The browser drops the lock whenever the page is hidden, so it's asked for again on return.
 * Where Wake Lock is unsupported or refused (low battery, not allowed), the screen sleeps as usual.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let active = true;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const s = await navigator.wakeLock.request("screen");
        if (active) sentinel = s;
        else void s.release();
      } catch {
        // Refused: carry on without it.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release();
    };
  }, [on]);
}
