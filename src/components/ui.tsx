import { lazy, Suspense, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "./icons";
import { buttonClass, linkClass, type Variant } from "../format";

// react-markdown is a large share of the bundle, so it loads on first use; until then the raw text shows.
const MarkdownBody = lazy(() => import("./MarkdownBody"));

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-eddystone leading-relaxed">
      <Suspense fallback={<p className="whitespace-pre-wrap">{children}</p>}>
        <MarkdownBody>{children}</MarkdownBody>
      </Suspense>
    </div>
  );
}

/** Long content shows its first ~14rem with a fade and a "Show all" toggle; short content shows whole. */
export function Clamped({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    // 224px is max-h-56; a little slack so a line or two over doesn't get a toggle.
    const ro = new ResizeObserver(() => setOverflows(el.scrollHeight > 224 + 32));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const clamped = overflows && !open;
  return (
    <div>
      <div className={`relative ${clamped ? "max-h-56 overflow-hidden" : ""}`}>
        <div ref={inner}>{children}</div>
        {clamped && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-card to-transparent" />}
      </div>
      {overflows && (
        <ShowMore open={open} onToggle={() => setOpen(!open)} className="mt-1">
          {open ? "Show less" : "Show all"}
        </ShowMore>
      )}
    </div>
  );
}

/** The one style for showing and hiding more of something: finished items, a table, a long list. */
export function ShowMore({ open, onToggle, className = "", children }: { open: boolean; onToggle: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:underline ${className}`}
      aria-expanded={open}
      onClick={onToggle}
    >
      {/* The Library groups' chevron, so every disclosure reads as one on a phone, where there's no hover. */}
      <span aria-hidden className={`transition ${open ? "rotate-90" : ""}`}>
        ›
      </span>
      {children}
    </button>
  );
}

/** waiting marks something that needs a decision or an answer (a suggestion, an offer). */
export function Card({ children, className = "", id, waiting }: { children: ReactNode; className?: string; id?: string; waiting?: boolean }) {
  return (
    <div id={id} className={`scroll-mt-24 rounded-xl border p-4 ${waiting ? "border-water bg-water-soft/40" : "border-line bg-card"} ${className}`}>
      {children}
    </div>
  );
}

export function Button({ variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" {...props} className={buttonClass(variant, className)} />;
}

/** A card's question or purpose, the line to read first ("Add to the glossary?"). */
export function CardTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mb-1 text-sm font-medium text-ink ${className}`}>{children}</div>;
}

/**
 * A secondary action as an icon (edit, delete, dismiss, listen); label names what it acts on ("Edit Sam").
 * boxed gives it a ghost button's outline, for rows that also hold text buttons; small is for message footers.
 */
export function IconAction({
  icon,
  label,
  onClick,
  disabled,
  boxed,
  small,
  className = "",
  ...aria
}: {
  icon: Extract<IconName, "pencil" | "trash" | "close" | "speaker" | "stop" | "more">;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  boxed?: boolean;
  small?: boolean;
  className?: string;
  "aria-expanded"?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      {...aria}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg text-muted hover:bg-water-soft hover:text-ink disabled:opacity-40 h-11 w-11 ${boxed ? "border border-line" : ""} ${className}`}
    >
      <Icon name={icon} className={small ? "h-4 w-4" : "h-5 w-5"} />
    </button>
  );
}

/** A file picker that looks like a button, with the chosen file names beside it. */
export function FileButton({
  label,
  files,
  onFiles,
  multiple,
  accept,
}: {
  label: string;
  files: File[];
  onFiles: (list: FileList | null) => void;
  multiple?: boolean;
  accept?: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-water px-3 py-1.5 text-sm font-medium text-water hover:bg-water-soft focus-within:ring-2 focus-within:ring-water">
        {label}
        <input type="file" className="sr-only" multiple={multiple} accept={accept} onChange={(e) => onFiles(e.target.files)} />
      </label>
      <span className="min-w-0 truncate text-sm text-muted" title={files.map((f) => f.name).join(", ")}>
        {files.length === 0 ? "No file chosen" : files.length === 1 ? files[0].name : `${files.length} files`}
      </span>
    </div>
  );
}

export function PageTitle({ children, subtitle }: { children: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="mb-4">
      <h1 className="text-2xl font-semibold tracking-tight">{children}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}

/** A section's h2, with an optional link to see more on the right. */
export function SectionHead({ title, to, more, className = "" }: { title: ReactNode; to?: string; more?: string | null; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 ${className}`}>
      <h2 className="font-semibold">{title}</h2>
      {to && more && (
        <Link to={to} className={`${linkClass} text-sm`}>
          {more} →
        </Link>
      )}
    </div>
  );
}

/** A heading inside a section or card. */
export function SubHead({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h3 className={`text-sm font-semibold ${className}`}>{children}</h3>;
}

export function BackLink({ to, state, children }: { to: string; state?: unknown; children: ReactNode }) {
  return (
    <Link to={to} state={state} className="inline-flex min-h-11 items-center text-sm text-muted hover:text-ink">
      ← {children}
    </Link>
  );
}

/** A filter pill; pressed when it's the current filter. */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs ${active ? "border-water bg-water text-on-water" : "border-line hover:bg-water-soft"}`}
    >
      {children}
    </button>
  );
}

/** Pick one of a few options, shown side by side (a radio group). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string;
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
  /** Square options sized for an icon. */
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-11 rounded-lg border border-line bg-card p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`h-full rounded-md text-sm ${compact ? "inline-flex min-w-11 items-center justify-center px-2" : "px-3"} ${value === v ? "bg-water text-on-water" : "text-muted hover:bg-water-soft"}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A Switch with its label and an optional description; clicking the text flips it too. For confirming something you did, use Checkbox. */
export function SwitchRow({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  label: string;
  description?: ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-start gap-3 text-sm">
      <Switch checked={checked} onChange={onChange} label={label} />
      <span className="cursor-pointer pt-0.5" onClick={() => onChange(!checked)}>
        {label}
        {description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}
      </span>
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  children,
  className = "",
  ...rest
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
  className?: string;
  "aria-label"?: string;
  disabled?: boolean;
}) {
  const box = (
    <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-water" checked={checked} onChange={(e) => onChange(e.target.checked)} {...rest} />
  );
  if (!children) return box;
  return (
    <label className={`flex items-start gap-3 text-sm ${className}`}>
      {box}
      <span>{children}</span>
    </label>
  );
}

export function Status({ loading, error }: { loading?: boolean; error?: Error | null }) {
  if (error) return <p className="text-sm text-danger">{error.message}</p>;
  if (loading)
    return (
      <div role="status" aria-label="Loading" className="animate-pulse space-y-2">
        <div className="h-4 w-2/3 rounded bg-line" />
        <div className="h-4 w-1/2 rounded bg-line" />
        <div className="h-4 w-3/5 rounded bg-line" />
      </div>
    );
  return null;
}

/** An on/off switch (role="switch") for a setting that applies as soon as it's flipped. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group -m-2.5 inline-flex shrink-0 p-2.5 disabled:opacity-50"
    >
      {/* The padding gives a 44px tap area around the 24px track. */}
      <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? "bg-water" : "bg-line"}`}>
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}
