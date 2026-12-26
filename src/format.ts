export const inputClass = "w-full rounded-lg border border-line bg-card px-3 py-2 text-base focus:outline-2 focus:outline-water";
/** An inline text link: always underlined (touch has no hover) and tall enough to tap. */
export const linkClass = "inline-flex min-h-11 items-center text-water underline underline-offset-2";
/** A list of rows in one card, divided by lines; rows pad themselves (px-4 py-3). */
export const listCardClass = "divide-y divide-line rounded-xl border border-line bg-card";
/** A link inside a sentence, where the line around it gives the height. */
export const textLinkClass = "text-water underline underline-offset-2";

/** "9:40 PM", in the user's zone. */
export const formatTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", timeZone: savedZone() });

/** A timestamp with its time, e.g. "Dec 1, 2026 · 9:40 PM", in the user's zone. */
export const formatDateTime = (iso: string) => `${formatDay(iso)} · ${formatTime(iso)}`;

/** Where lib/settings caches the time zone saved in Settings, which the dates below go by. */
export const TIME_ZONE_KEY = "eddystone.timezone";

/**
 * The zone saved in Settings, like the server uses; undefined (the browser's) until one is saved.
 * Privacy browsers report UTC, which would make "today" tomorrow on a US evening.
 */
export function savedZone() {
  const timeZone = localStorage.getItem(TIME_ZONE_KEY) || undefined;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone });
    return timeZone;
  } catch {
    return undefined; // a zone name this browser doesn't know
  }
}

/** d's YYYY-MM-DD and HH:MM in the user's zone. */
function zoned(d: Date) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: savedZone(),
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** A moment's date as YYYY-MM-DD, in the user's zone. */
export const isoDay = (d: Date) => zoned(d).day;

/**
 * The YYYY-MM-DD of a timestamp in the user's zone; a YYYY-MM-DD date is returned as is. Slicing a
 * timestamp instead would give its UTC date, a day late on a US evening.
 */
export function dayOf(value: string) {
  return value.length <= 10 ? value : isoDay(new Date(value));
}

/** Formats a YYYY-MM-DD date, or a timestamp's local date, without timezone shifts. */
export function formatDay(day: string) {
  const [y, m, d] = dayOf(day).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** A YYYY-MM-DD date with an optional HH:MM time, e.g. "Dec 3, 2026 · 3:00 PM". */
export function formatDayTime(day: string, time?: string | null) {
  if (!time) return formatDay(day);
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  return `${formatDay(day)} · ${new Date(y, m - 1, d, h, min).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

/** "December 2026" for a YYYY-MM-DD date or a timestamp, for grouping lists by month. */
export function formatMonth(day: string) {
  const [y, m] = dayOf(day).split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** Today as YYYY-MM-DD in the user's zone, comparable with due dates. */
export const localToday = () => isoDay(new Date());

/** An active commitment past its due time, or, without one, past its due day. */
export function isOverdue(c: { status: string; due_on: string | null; due_time?: string | null }) {
  if (c.status !== "active" || !c.due_on) return false;
  if (!c.due_time) return c.due_on < localToday();
  const now = zoned(new Date());
  return `${c.due_on} ${c.due_time.slice(0, 5)}` < `${now.day} ${now.time}`;
}

/** How urgent an active commitment is: past due, due within the next two days (today included), or neither. */
export type DueState = "overdue" | "soon" | null;
export function dueState(c: { status: string; due_on: string | null; due_time?: string | null }): DueState {
  if (isOverdue(c)) return "overdue";
  if (c.status !== "active" || !c.due_on) return null;
  return c.due_on <= daysFromNow(2) ? "soon" : null;
}

/** Left edge that marks an overdue row or card (or a goal with one under it) at a glance; a shadow, so nothing shifts. */
export const OVERDUE_EDGE = "shadow-[inset_4px_0_0_var(--color-danger)]";
export const overdueEdge = (c: Parameters<typeof dueState>[0]) => (dueState(c) === "overdue" ? OVERDUE_EDGE : "");

type Due = { due_on: string | null; due_time?: string | null; created_at: string };
/** A day with no time sorts after the timed ones that day, as it's due by the end of it. */
const dueKey = (c: Due) => (c.due_on ? `${c.due_on} ${c.due_time ?? "99"}` : "9999");
/** Soonest due first; no date last; then newest first. */
export const byDue = (a: Due, b: Due) => dueKey(a).localeCompare(dueKey(b)) || b.created_at.localeCompare(a.created_at);

/** The first sentence of a Markdown summary, as plain text, for list rows. */
export function firstSentence(md: string) {
  const text = md
    .replace(/[#*_>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const m = text.match(/^.+?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
}

/**
 * What the session bar says about context use: nothing below 75% of the model's limit,
 * the percentage from there, and a nudge to start fresh from 95%.
 */
export function contextNotice(use: { tokens: number; window: number } | null | undefined) {
  if (!use || use.window <= 0) return null;
  const pct = Math.floor((use.tokens / use.window) * 100);
  if (pct < 75) return null;
  const k = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`);
  return {
    label: pct >= 95 ? `Context ${pct}% · start a new session` : `Context ${pct}%`,
    detail: `About ${k(use.tokens)} of ${k(use.window)} tokens. Eddy's notes carry into the next session.`,
  };
}

export type Variant = "primary" | "ghost" | "link" | "danger";
const variantStyles: Record<Variant, string> = {
  primary: "rounded-lg bg-water px-3 py-1.5 text-on-water hover:opacity-90",
  ghost: "rounded-lg border border-line px-3 py-1.5 text-ink hover:bg-water-soft",
  link: "px-1 text-muted underline hover:text-ink",
  /** Deletes or ends something for good. */
  danger: "rounded-lg bg-danger px-3 py-1.5 text-on-water hover:opacity-90",
};

/** Button styling for a link or anchor that acts as a button. */
export function buttonClass(variant: Variant = "primary", className = "") {
  return `inline-flex min-h-11 items-center justify-center text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${variantStyles[variant]} ${className}`;
}

/** Today plus n days, as YYYY-MM-DD; counted in calendar days, so a clock change can't shift it. */
export function daysFromNow(n: number) {
  const d = new Date(`${localToday()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Due within the next seven days (overdue included): what the API's this-week limit counts. */
export const dueThisWeek = (c: { status: string; due_on: string | null }) => c.status === "active" && c.due_on !== null && c.due_on < daysFromNow(7);
