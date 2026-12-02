import { useEffect, useRef, useState } from "react";

/**
 * Reveals streamed text at a steady pace, one render per animation frame at most, instead of in
 * network-sized lumps. It speeds up with the backlog so it never falls far behind, and stops on a
 * word boundary so half-words don't flicker in.
 */
export function useSmoothText(target: string): string {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);
  useEffect(() => {
    // A reply that was replaced rather than extended (a resume replays from the start) shows at once.
    if (!target.startsWith(shownRef.current)) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    let frame = 0;
    const step = () => {
      const cur = shownRef.current.length;
      if (cur >= target.length) return;
      // ~2 characters a frame (~120/s at 60Hz), or a quarter-second to clear a bigger backlog.
      let next = Math.min(target.length, cur + Math.max(2, Math.ceil((target.length - cur) / 15)));
      const space = target.slice(next).search(/\s/);
      if (space >= 0 && space < 12) next += space;
      else if (space < 0) next = target.length;
      shownRef.current = target.slice(0, next);
      setShown(shownRef.current);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}
