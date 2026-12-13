import { Books } from "../components/Books";
import { Drafts } from "../components/Drafts";
import { BackLink, PageTitle } from "../components/ui";
import { Overlaps, TidyTags } from "../components/Upkeep";

/** Authoring and upkeep, apart from browsing: drafts waiting for review, library maintenance, then the books drafts come from. */
export default function DraftsPage() {
  return (
    <div className="space-y-8">
      <div>
        <BackLink to="/library">Library</BackLink>
        <PageTitle>Books & upkeep</PageTitle>
      </div>
      <Drafts />
      <Overlaps />
      <TidyTags />
      <Books />
    </div>
  );
}
