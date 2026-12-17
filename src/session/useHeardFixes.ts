import { useState } from "react";
import { useGlossary, usePeople, useSavePerson, useSaveTerm } from "../api/queries";
import { type HeardFix, heardFixes } from "../lib/heard";

/**
 * After a message the user dictated and then corrected, offers to fix the same mishearing
 * from now on by adding it to that name's or term's "heard as". Nothing is saved without a tap.
 */
export function useHeardFixes() {
  const people = usePeople();
  const glossary = useGlossary();
  const saveTerm = useSaveTerm();
  const savePerson = useSavePerson();
  const [offers, setOffers] = useState<HeardFix[]>([]);

  const known = [...(glossary.data ?? []).map((t) => t.term), ...(people.data ?? []).map((p) => p.name)];
  const saved = (f: HeardFix) =>
    [...(glossary.data ?? []).filter((t) => t.term === f.fixed), ...(people.data ?? []).filter((p) => p.name === f.fixed)].some((x) =>
      x.heard_as.some((h) => h.toLowerCase() === f.heard.toLowerCase()),
    );

  /** Call as a dictated draft is sent: what dictation wrote, and what went out. */
  function check(dictated: string[], sent: string) {
    if (dictated.length === 0) return;
    const found = heardFixes(dictated.join(" "), sent, known).filter((f) => !saved(f));
    if (found.length > 0) setOffers((o) => [...o, ...found]);
  }

  function accept(f: HeardFix) {
    setOffers((o) => o.slice(1));
    const term = glossary.data?.find((t) => t.term === f.fixed);
    if (term) {
      saveTerm.mutate({ id: term.id, term: term.term, say_as: term.say_as, heard_as: [...term.heard_as, f.heard] });
      return;
    }
    const person = people.data?.find((p) => p.name === f.fixed);
    if (person) {
      // The server ignores updated_at; every other field goes back unchanged.
      savePerson.mutate({ ...person, heard_as: [...person.heard_as, f.heard] });
    }
  }

  return { offer: offers[0] ?? null, check, accept, dismiss: () => setOffers((o) => o.slice(1)) };
}
