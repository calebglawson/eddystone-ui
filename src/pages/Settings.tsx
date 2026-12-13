import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../api/queries";
import { VoiceControls } from "../components/VoiceControls";
import { Glossary } from "../components/Glossary";
import { SignInSettings } from "../components/SignIn";
import { Button, Card, SectionHead, Segmented, Status, SwitchRow } from "../components/ui";
import { deviceTimeZone, usePrefs, useSettings, useUpdateSettings } from "../lib/settings";
import { buttonClass, inputClass } from "../format";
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
      <WebLookups />
      <Reminders />
      <SignInSettings />
      <YourData />
      <About />
    </div>
  );
}

// Every IANA zone the browser knows, for the picker.
const ZONES: string[] = Intl.supportedValuesOf?.("timeZone") ?? [];

/** Saved from the browser the first time (see SettingsSync); changed only here after that. */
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

/** Everything Eddystone holds, to keep or to take elsewhere. */
function YourData() {
  return (
    <section className="space-y-2">
      <SectionHead title="Your data" />
      <Card className="space-y-3">
        <p className="text-sm text-muted">
          A zip of everything Eddystone holds about you, as JSON for keeping and Markdown for reading. Book PDFs are listed by title only.
        </p>
        <a href="/api/export" download className={buttonClass()}>
          Export all your data
        </a>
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
