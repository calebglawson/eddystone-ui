import { lazy, Suspense, type ButtonHTMLAttributes, type ReactNode } from "react";

// react-markdown is a large share of the bundle, so it loads on first use; until then the raw text shows.
const ReactMarkdown = lazy(() => import("react-markdown"));

export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose-eddy leading-relaxed">
      <Suspense fallback={<p className="whitespace-pre-wrap">{children}</p>}>
        <ReactMarkdown>{children}</ReactMarkdown>
      </Suspense>
    </div>
  );
}

export function Card({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <div id={id} className={`scroll-mt-24 rounded-xl border border-line bg-card p-4 ${className}`}>
      {children}
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" }) {
  const styles =
    variant === "primary"
      ? "bg-water text-on-water hover:opacity-90"
      : "border border-line text-ink hover:bg-water-soft";
  return (
    <button
      {...props}
      className={`inline-flex min-h-10 items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
    />
  );
}

/** A file picker that looks like a button, with the chosen file names beside it. */
export function FileButton({ label, files, onFiles, multiple, accept }: { label: string; files: File[]; onFiles: (list: FileList | null) => void; multiple?: boolean; accept?: string }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-water px-3 py-1.5 text-sm font-medium text-water hover:bg-water-soft focus-within:ring-2 focus-within:ring-water">
        {label}
        <input type="file" className="sr-only" multiple={multiple} accept={accept} onChange={(e) => onFiles(e.target.files)} />
      </label>
      <span className="min-w-0 truncate text-sm text-muted" title={files.map((f) => f.name).join(", ")}>
        {files.length === 0 ? "No file chosen" : files.length === 1 ? files[0].name : `${files.length} files`}
      </span>
    </div>
  );
}

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-4 text-2xl font-semibold tracking-tight">{children}</h1>;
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
