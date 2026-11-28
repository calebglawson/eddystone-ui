import { Books, Drafts } from "../components/Authoring";

/** Authoring, split from browsing: drafts waiting for review, then the books they come from. */
export default function DraftsPage() {
  return (
    <div className="space-y-8">
      <Drafts />
      <Books />
    </div>
  );
}
