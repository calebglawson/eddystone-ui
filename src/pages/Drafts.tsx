import { Books, Drafts } from "../components/Authoring";
import { Overlaps, TidyTags } from "../components/Upkeep";

/** Authoring and upkeep, split from browsing: drafts waiting for review, library maintenance, then the books drafts come from. */
export default function DraftsPage() {
  return (
    <div className="space-y-8">
      <Drafts />
      <Overlaps />
      <TidyTags />
      <Books />
    </div>
  );
}
