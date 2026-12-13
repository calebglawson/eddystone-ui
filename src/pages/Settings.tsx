import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp, useCreateSession, useSessions } from "../api/queries";
import { VoiceControls } from "../components/VoiceControls";
import { Glossary } from "../components/Glossary";
import { SignInSettings } from "../components/SignIn";
import { Button, Card, SectionHead, Segmented, Status, SwitchRow } from "../components/ui";
import { deviceTimeZone, usePrefs, useSettings, useUpdateSettings } from "../lib/settings";
import { inputClass } from "../format";
import type { Theme } from "../lib/theme";
import { useVoiceStatus } from "../voice/hooks";

/** Settings are saved on the server, so they follow you to any browser and survive cleared storage. */
export default function SettingsPage() {
  return (
    <div className="max-w-2xl space-y-8">
      <p className="text-sm text-muted">Saved on your server, so they stay put in any browser, even one that clears its storage.</p>
      <Appearance />
      <TimeZone />
      <Voice />
      <DebriefOffers />
      <WebLookups />
      <Reminders />
      <ActiveLimit />
      <SignInSettings />
      <GuidedSetup />
      <About />
    </div>
  );
}

// Every IANA zone the browser knows, for the picker.
const ZONES: string[] = Intl.supportedValuesOf?.("timeZone") ?? [];

/** Set by hand: a browser can hide its real zone, so this browser's is only offered. */
function TimeZone() {
  const zone = useSettings().data?.time_zone;
  const update = useUpdateSettings();
  const here = deviceTimeZone();
  if (zone === undefined) return null;
  const options = ZONES.includes(zone) || !zone ? ZONES : [zone, ...ZONES];
  return (
    <section className="space-y-2">
      <SectionHead title="Time zone" />
      <Card className="space-y-2">
        <p className="text-sm text-muted">Eddy's sense of today, dates in the app and reminders follow it.</p>
        <select aria-label="Time zone" className={inputClass} value={zone} onChange={(e) => update.mutate({ time_zone: e.target.value })}>
          {!zone && <option value="">Not set: using the server's</option>}
          {options.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        {here && here !== zone && ZONES.includes(here) && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
            This browser says {here.replace(/_/g, " ")}.
            <Button variant="link" className="text-sm" onClick={() => update.mutate({ time_zone: here })}>
              Use it
            </Button>
          </p>
        )}
        {update.error && <Status error={update.error} />}
      </Card>
    </section>
  );
}

function Appearance() {
  const prefs = usePrefs();
  const update = useUpdateSettings();
  return (
    <section className="space-y-2">
      <SectionHead title="Appearance" />
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">System follows your device's light or dark setting.</p>
        <Segmented<Theme>
          label="Theme"
          value={prefs.theme}
          options={[
            ["system", "System"],
            ["light", "Light"],
            ["dark", "Dark"],
          ]}
          onChange={(t) => update.mutate({ theme: t })}
        />
      </Card>
    </section>
  );
}

function Voice() {
  const status = useVoiceStatus();
  const s = status.data;
  return (
    <section className="space-y-2">
      <SectionHead title="Voice" />
      <Card className="space-y-2">
        <Status loading={status.isLoading} error={status.error} />
        {s && (s.dictation || s.speech) ? (
          <>
            <VoiceControls status={s} />
            <p className="text-xs text-muted">You can change these during a session too, from the session's More menu.</p>
            {s.speech && <Glossary />}
          </>
        ) : (
          s && <p className="text-sm text-muted">Talking and reading aloud aren't set up on this server. The README's Voice section explains how.</p>
        )}
      </Card>
    </section>
  );
}

function DebriefOffers() {
  const prefs = usePrefs();
  const update = useUpdateSettings();
  return (
    <section className="space-y-2">
      <SectionHead title="Debrief offers" />
      <Card>
        <SwitchRow
          label="Offer to talk through new imports"
          description="When you import a recording, transcript or conversation, Eddy offers to go over it at the start of your next session."
          checked={prefs.debriefOffers}
          onChange={(v) => update.mutate({ debrief_offers: v })}
        />
      </Card>
    </section>
  );
}

/** Web lookups send a short query, never the conversation, to Anthropic's search; the region is used only to find support groups. */
function WebLookups() {
  const s = useSettings().data;
  const update = useUpdateSettings();
  if (!s) return null;
  return (
    <section className="space-y-2">
      <SectionHead title="Web lookups" />
      <Card className="space-y-3">
        <SwitchRow
          label="Let Eddy look things up"
          description="News, what research says about an idea, recognized approaches, books, support groups and official practical information. Each lookup sends only a short general query, never your conversation or anyone's name, to Anthropic and its search provider. Lookups stop for the rest of a session if a safety concern comes up."
          checked={s.web_lookups}
          onChange={(v) => update.mutate({ web_lookups: v })}
        />
        {s.web_lookups && <RegionField key={s.support_region} saved={s.support_region} />}
      </Card>
    </section>
  );
}

/** Morning and night notifications through ntfy; only shown when the server has ntfy set up. */
function Reminders() {
  const s = useSettings().data;
  const on = useApp().data?.reminders;
  const update = useUpdateSettings();
  if (!s || !on) return null;
  const row = (label: string, checked: boolean, at: string, onToggle: (on: boolean) => void, onTime: (at: string) => void) => (
    <div className="flex items-center gap-3">
      <div className="flex-1">
        <SwitchRow label={label} checked={checked} onChange={onToggle} />
      </div>
      <input
        type="time"
        aria-label={`${label} time`}
        className={`${inputClass} w-32`}
        value={at}
        disabled={!checked}
        onChange={(e) => e.target.value && onTime(e.target.value)}
      />
    </div>
  );
  return (
    <section className="space-y-2">
      <SectionHead title="Reminders" />
      <Card className="space-y-3">
        <p className="text-sm text-muted">Sends what's due (check-ins and commitments), only when something is.</p>
        {row(
          "Morning",
          s.morning_reminder,
          s.morning_reminder_at,
          (v) => update.mutate({ morning_reminder: v }),
          (v) => update.mutate({ morning_reminder_at: v }),
        )}
        {row(
          "Night",
          s.night_reminder,
          s.night_reminder_at,
          (v) => update.mutate({ night_reminder: v }),
          (v) => update.mutate({ night_reminder_at: v }),
        )}
      </Card>
    </section>
  );
}

/** The cap on active commitments; past it, a newly accepted one waits in Someday. */
function ActiveLimit() {
  const s = useSettings().data;
  const update = useUpdateSettings();
  if (!s) return null;
  return (
    <section className="space-y-2">
      <SectionHead title="Commitments" />
      <Card className="space-y-2">
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Active at once</span>
          <select
            className={`${inputClass} !w-20 shrink-0`}
            value={s.max_active_commitments}
            onChange={(e) => update.mutate({ max_active_commitments: Number(e.target.value) })}
          >
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted">Past this, one you accept waits in Someday until you finish, drop or park another.</p>
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Due this week</span>
          <select
            className={`${inputClass} !w-20 shrink-0`}
            value={s.max_this_week_commitments}
            onChange={(e) => update.mutate({ max_this_week_commitments: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted">
          How many can be due in the next seven days. A few concrete plans at a time tend to get done; the rest can wait for a later date.
        </p>
      </Card>
    </section>
  );
}

/** Saved on blur; keyed by the saved value, so a change from elsewhere resets it. */
function RegionField({ saved }: { saved: string }) {
  const update = useUpdateSettings();
  const [region, setRegion] = useState(saved);
  return (
    <label className="block space-y-1">
      <span className="text-sm">Your city or region, for finding support groups (optional)</span>
      <input
        className={inputClass}
        value={region}
        maxLength={80}
        placeholder="e.g. Leeds, or Ontario"
        onChange={(e) => setRegion(e.target.value)}
        onBlur={() => region.trim() !== saved && update.mutate({ support_region: region.trim() })}
      />
    </label>
  );
}

/** Starts a setup session, the guided walk-through a first session gets. */
function GuidedSetup() {
  const navigate = useNavigate();
  const create = useCreateSession();
  const inProgress = useSessions().data?.find((s) => !s.ended_at);
  return (
    <section className="space-y-2">
      <SectionHead title="Guided setup" />
      <Card className="space-y-2">
        <p className="text-sm text-muted">A session that walks through your profile again, the way your first one did.</p>
        {inProgress ? (
          <p className="text-sm text-muted">End your session in progress first.</p>
        ) : (
          <Button
            variant="ghost"
            disabled={create.isPending}
            onClick={() => create.mutate({ setup: true }, { onSuccess: (s) => navigate(`/sessions/${s.id}`) })}
          >
            {create.isPending ? "Starting…" : "Walk me through setup again"}
          </Button>
        )}
        <Status error={create.error} />
      </Card>
    </section>
  );
}

const REPO = "https://github.com/calebglawson/eddystone";

function About() {
  // A release build names its tag; link the documents as they were in that release.
  const ref = /^v\d+\.\d+\.\d+$/.test(__APP_VERSION__) ? __APP_VERSION__ : "main";
  const doc = (file: string) => `${REPO}/blob/${ref}/${file}`;
  const link = "text-water underline";
  return (
    <section className="space-y-2">
      <SectionHead title="About" />
      <Card className="space-y-2 text-sm">
        <p>
          Eddystone <span className="font-medium">{__APP_VERSION__}</span>
        </p>
        <ul className="space-y-1">
          <li>
            <Link to="/safety" className={link}>
              Safety and limits
            </Link>{" "}
            <span className="text-muted">: the "Before you start" notice and crisis help</span>
          </li>
          <li>
            <a href={doc("DISCLAIMER.md")} target="_blank" rel="noreferrer" className={link}>
              Disclaimer
            </a>
            {" · "}
            <a href={doc("LICENSE")} target="_blank" rel="noreferrer" className={link}>
              License
            </a>
            {" · "}
            <a href={doc("THIRD_PARTY_NOTICES.md")} target="_blank" rel="noreferrer" className={link}>
              Third-party notices
            </a>
          </li>
          <li>
            Source:{" "}
            <a href={REPO} target="_blank" rel="noreferrer" className={link}>
              eddystone
            </a>
            {" · "}
            <a href={`${REPO}-ui`} target="_blank" rel="noreferrer" className={link}>
              eddystone-ui
            </a>
          </li>
        </ul>
      </Card>
    </section>
  );
}
