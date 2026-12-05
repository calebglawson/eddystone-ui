import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** Scrolls an element into view and rings it briefly; returns a cleanup that drops the ring early. */
export function flash(el: HTMLElement) {
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("ring-2", "ring-water");
  const t = setTimeout(() => el.classList.remove("ring-2", "ring-water"), 2500);
  return () => clearTimeout(t);
}

/** A link like #c-12 (prefix "c") scrolls to and rings that element once the page's data is ready; returns its id (12). */
export function useHashTarget(prefix: string, ready: boolean) {
  const hash = useLocation().hash;
  const target = new RegExp(`^#${prefix}-\\d+$`).test(hash) ? hash.slice(1) : null;
  useEffect(() => {
    if (!ready || !target) return;
    const el = document.getElementById(target);
    return el ? flash(el) : undefined;
  }, [ready, target]);
  return target ? Number(target.slice(prefix.length + 1)) : null;
}
