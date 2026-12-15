import { Link } from "react-router-dom";
import { useBooks, useLibrary } from "../api/queries";
import { buttonClass } from "../format";
import { Card, CardTitle } from "./ui";

/**
 * The library starts empty: until it has an entry, this asks for a book you own to draft from.
 * Once a book is added it says where the drafted entries come in, or (hideOnceStarted, for Home) goes.
 */
export function StartLibrary({ hideOnceStarted = false }: { hideOnceStarted?: boolean }) {
  const lib = useLibrary();
  const books = useBooks();
  if (!lib.data || lib.data.length > 0 || !books.data) return null;
  const started = books.data.books.length > 0;
  if (started && hideOnceStarted) return null;
  return (
    <Card className="space-y-2">
      <CardTitle>{started ? "Your library fills as you approve drafts" : "Start your library"}</CardTitle>
      <p className="text-sm text-muted">
        {started
          ? "Eddy drafts skills and ideas from the books you've added. Approve the ones you want and they show up here, for Eddy to draw on in sessions."
          : "Your library starts empty. Add a book you own and Eddy drafts its skills and ideas for you to review, each citing its pages. Eddy then draws on them in sessions."}
      </p>
      <Link to="/library/drafts" className={buttonClass(started ? "ghost" : "primary")}>
        {started ? "See books and drafts" : "Add a book"}
      </Link>
    </Card>
  );
}
