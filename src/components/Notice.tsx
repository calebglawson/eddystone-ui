import { linkClass } from "../format";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAcknowledge, useApp, useAuth } from "../api/queries";
import { Button, Card, Checkbox, PageTitle, Status } from "./ui";

/** What Eddystone is and isn't. Shown before first use and on the Safety page. */
export function NoticeText() {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-sm">
      <li>
        Eddystone is a self-reflection journal with an AI companion. It is not therapy, counseling, or medical care, and it does not diagnose or treat anything.
      </li>
      <li>It is not for emergencies. If you might be in danger, use the crisis resources below.</li>
      <li>The AI can be wrong, miss things, or say something unhelpful. Use your own judgment, and talk to a qualified professional about your health.</li>
      <li>Questionnaire scores show published reference ranges for reflection. They are not a diagnosis.</li>
      <li>
        What you write is sent to Anthropic's API under your own API key to generate replies. Eddystone runs on your own server; it is not a HIPAA-covered
        service.
      </li>
      <li>This is a personal project provided as is, without warranty.</li>
    </ol>
  );
}

export function CrisisCard({ children }: { children?: ReactNode }) {
  // From /auth, which answers signed out too, so the Safety page shows the configured lines before sign-in.
  const auth = useAuth();
  return (
    <Card className="space-y-1 border-l-4 border-l-danger">
      {children ?? <p className="font-medium">If you're thinking about hurting yourself, or you're in danger</p>}
      <p className="text-sm">{auth.data?.crisis_resources ?? "Contact your local emergency number or a crisis line now."}</p>
    </Card>
  );
}

/** Holds the app back until the user has accepted the current notice. */
export function NoticeGate({ children }: { children: ReactNode }) {
  const app = useApp();
  const accept = useAcknowledge();
  const [checked, setChecked] = useState(false);
  if (app.isPending || app.error) return <Status loading={app.isPending} error={app.error} />;
  if (app.data.acknowledged) return children;
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle>Before you start</PageTitle>
      <Card className="space-y-3">
        <NoticeText />
      </Card>
      <CrisisCard />
      <Checkbox checked={checked} onChange={setChecked}>
        I understand Eddystone is a reflection tool, not medical care or emergency help.
      </Checkbox>
      <Button disabled={!checked || accept.isPending} onClick={() => accept.mutate(app.data.notice_version)}>
        Continue
      </Button>
      <Status error={accept.error} />
    </div>
  );
}

export function SafetyPage() {
  return (
    <div className="max-w-2xl space-y-4">
      <PageTitle>Safety and limits</PageTitle>
      <CrisisCard />
      <Card className="space-y-3">
        <NoticeText />
      </Card>
      <Link to="/" className={`${linkClass} text-sm`}>
        Back to Eddystone
      </Link>
    </div>
  );
}
