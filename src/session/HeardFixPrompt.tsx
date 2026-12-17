import { Button } from "../components/ui";
import type { HeardFix } from "../lib/heard";

/** Offers to fix a mishearing the user just corrected from now on (see useHeardFixes). */
export function HeardFixPrompt({ offer, onAccept, onDismiss }: { offer: HeardFix; onAccept: () => void; onDismiss: () => void }) {
  return (
    <div role="status" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">
        Dictation wrote “{offer.heard}” for {offer.fixed}. Fix that automatically from now on?
      </span>
      <Button onClick={onAccept}>Fix it</Button>
      <Button variant="ghost" onClick={onDismiss}>
        No
      </Button>
    </div>
  );
}
