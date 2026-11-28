import { AddFromBook, Drafts } from "../components/Authoring";

/** Authoring, split from browsing: books and drafting runs, then drafts waiting for review. */
export default function DraftsPage() {
  return (
    <div className="space-y-6">
      <AddFromBook />
      <Drafts />
    </div>
  );
}
