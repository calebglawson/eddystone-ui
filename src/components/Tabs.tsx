import { NavLink } from "react-router-dom";

/** Sub-page tabs under a page title. */
export function Tabs({ items }: { items: { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav className="-mt-1 mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line [scrollbar-width:none]">
      {items.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) =>
            `-mb-px flex min-h-10 items-center whitespace-nowrap border-b-2 px-3 text-sm ${isActive ? "border-water font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
