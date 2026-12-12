import { useEffect, useEffectEvent, useRef, useState } from "react";

/** Whether el sits wholly outside the strip between the session header and the bar at the bottom. */
export function outOfView(el: Element) {
  const top = document.querySelector("[data-session-head]")?.getBoundingClientRect().bottom ?? 0;
  const bottom = document.querySelector("[data-session-bar]")?.getBoundingClientRect().top ?? window.innerHeight;
  const r = el.getBoundingClientRect();
  return r.bottom <= top || r.top >= bottom;
}

/** Whether any element matching selector is out of view; checked on scroll, resize and every render. */
export function useAnyOutOfView(selector: string, active: boolean) {
  const [out, setOut] = useState(false);
  const frame = useRef(0);
  const schedule = useEffectEvent(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => setOut(active && [...document.querySelectorAll(selector)].some(outOfView)));
  });
  useEffect(() => {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame.current);
    };
  }, []);
  // Cards come and go and the transcript grows between renders.
  useEffect(() => schedule());
  return out;
}
