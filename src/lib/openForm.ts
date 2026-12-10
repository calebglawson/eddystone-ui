import { useSyncExternalStore } from "react";
import { store } from "../voice/store";

/** The one card form open anywhere in the app, as "<card key>:<form>", so opening another closes it. */
const open = store<string | null>(null);

/** Which form (if any) is open on this card, and a setter that closes any other card's form. */
export function useCardForm<F extends string>(card: string): [F | null, (form: F | null) => void] {
  const cur = useSyncExternalStore(open.subscribe, open.get);
  const prefix = `${card}:`;
  const form = cur?.startsWith(prefix) ? (cur.slice(prefix.length) as F) : null;
  const set = (f: F | null) => {
    if (f) open.set(prefix + f);
    else if (open.get()?.startsWith(prefix)) open.set(null);
  };
  return [form, set];
}
