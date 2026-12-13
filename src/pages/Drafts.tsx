import { Books } from "../components/Books";
import { Drafts } from "../components/Drafts";
import { BackLink, PageTitle } from "../components/ui";
import { Overlaps, TidyTags } from "../components/Upkeep";

/** Authoring and upkeep, apart from browsing: books first (adding one is the main job here), then drafts waiting for review and library maintenance. */
export default function DraftsPage() {
  return (
    <div className="space-y-8">
      <div>
        <BackLink to="/library">Library</BackLink>
        <PageTitle>Books & upkeep</PageTitle>
      </div>
      <Books />
      <Drafts />
      <Overlaps />
      <TidyTags />
    </div>
  );
}
