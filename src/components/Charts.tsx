import { useState } from "react";
import { ShowMore } from "./ui";
import { formatDay } from "../format";

/** Categorical slots in fixed order (validated on the card surface); identity also carried by legend and table. */
const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"];
const GRID = "var(--color-line)";

/** note: extra context for the value, e.g. "about Priya". estimate: inferred rather than given by the user. */
type Point = { date: string; value: number; note?: string; estimate?: boolean };
type Band = { min: number; max: number; label: string };

/**
 * A small one-series trend for a card: neutral band shading, a 2px line, the latest point marked.
 * Each point has a hover title with its date and value.
 */
export function Sparkline({ points, min, max, bands = [], label }: { points: Point[]; min: number; max: number; bands?: Band[]; label: string }) {
  // Wide enough that the viewBox scales close to 1:1 in a card, so markers stay round.
  const W = 300;
  const H = 40;
  const pad = 5;
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const x = (d: string) => (t1 === t0 ? W / 2 : pad + ((Date.parse(d) - t0) / (t1 - t0)) * (W - 2 * pad));
  const y = (v: number) => pad + (1 - (v - min) / (max - min || 1)) * (H - 2 * pad);
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${label} over time`}>
      {bands.map((b, i) => {
        const top = i < bands.length - 1 ? bands[i + 1].min : max;
        return <rect key={b.label} x={0} width={W} y={y(top)} height={y(b.min) - y(top)} fill={i % 2 ? "var(--color-band-a)" : "var(--color-band-b)"} />;
      })}
      {points.length > 1 && (
        <polyline
          fill="none"
          stroke="var(--color-data)"
          strokeWidth={2}
          strokeLinejoin="round"
          points={points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ")}
        />
      )}
      {points.map((p) => (
        <circle
          key={p.date}
          cx={x(p.date)}
          cy={y(p.value)}
          r={p === last ? 3.5 : 6}
          fill={p === last ? "var(--color-data)" : "transparent"}
          stroke={p === last ? "var(--color-card)" : "none"}
          strokeWidth={1.5}
        >
          <title>{`${formatDay(p.date)}: ${p.value}`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** Monthly counts as thin columns, oldest to newest; each column's title gives month and count. */
export type Series = { name: string; points: Point[] };

/**
 * Several series on one shared 0..max scale over time, with a legend, crosshair tooltip and a table view.
 * Estimated points are hollow and joined by a faint dashed line; the solid line joins only the given values.
 * Tapping a legend name shows only that series; tapping it again shows them all.
 */
export function MultiLineChart({ series: all, max, unit = "" }: { series: Series[]; max: number; unit?: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  // Colors follow a series' place in the full list, so a line keeps its color when focused.
  const color = (s: Series) => SERIES[all.indexOf(s)];
  const series = all.filter((s) => focus === null || s.name === focus);
  const W = 600;
  const H = 200;
  const PAD = { top: 12, right: 12, bottom: 24, left: 28 };
  // The time axis spans every series, so focusing one doesn't rescale the chart.
  const dates = [...new Set(all.flatMap((s) => s.points.map((p) => p.date)))].sort();
  if (dates.length === 0) return null;
  const t0 = Date.parse(dates[0]);
  const t1 = Date.parse(dates[dates.length - 1]);
  const x = (d: string) => (t1 === t0 ? (PAD.left + W - PAD.right) / 2 : PAD.left + ((Date.parse(d) - t0) / (t1 - t0)) * (W - PAD.left - PAD.right));
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const ticks = [0, max / 2, max];

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    setHover(dates.reduce((best, d) => (Math.abs(x(d) - px) < Math.abs(x(best) - px) ? d : best), dates[0]));
  }
  const at = (s: Series, d: string) => {
    const p = s.points.find((p) => p.date === d);
    return p && (p.estimate ? `~${p.value}` : p.value);
  };
  const anyEstimate = series.some((s) => s.points.some((p) => p.estimate));
  const line = (pts: Point[]) => pts.map((p) => `${x(p.date)},${y(p.value)}`).join(" ");
  const noteAt = (s: Series, d: string) => s.points.find((p) => p.date === d)?.note;

  return (
    <div>
      <ul className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        {all.map((s) => (
          <li key={s.name}>
            <button
              type="button"
              aria-pressed={focus === s.name}
              title={focus === s.name ? "Show all" : `Show only ${s.name}`}
              onClick={() => setFocus(focus === s.name ? null : s.name)}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 ${focus === s.name ? "border-ink" : "border-line hover:bg-water-soft"} ${focus && focus !== s.name ? "text-muted opacity-60" : ""}`}
            >
              <span className="inline-block h-2 w-3 rounded-sm" style={{ background: color(s) }} />
              {s.name}
            </button>
          </li>
        ))}
        {anyEstimate && (
          <li className="flex items-center gap-1.5 px-1 text-muted">
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden>
              <circle cx={5} cy={5} r={3.5} fill="none" stroke="currentColor" strokeWidth={1.5} />
            </svg>
            ~ estimated
          </li>
        )}
      </ul>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-muted">
                <th className="py-1 pr-3 font-normal">Session</th>
                {series.map((s) => (
                  <th key={s.name} className="py-1 pr-3 font-normal">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...dates].reverse().map((d) => (
                <tr key={d} className="border-t border-line">
                  <td className="py-1 pr-3 text-muted">{formatDay(d)}</td>
                  {series.map((s) => (
                    <td key={s.name} className="py-1 pr-3">
                      {at(s, d) ?? ""}
                      {noteAt(s, d) && <span className="text-muted"> · {noteAt(s, d)}</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full"
            role="img"
            aria-label="Feelings over time"
            onPointerMove={move}
            onPointerDown={move}
            // A tap leaves its tooltip up; only a mouse leaving clears it.
            onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
                <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" className="fill-muted text-[10px]">
                  {v}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={H - 6} className="fill-muted text-[10px]">
              {formatDay(dates[0])}
            </text>
            <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-muted text-[10px]">
              {formatDay(dates[dates.length - 1])}
            </text>
            {hover && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-muted)" strokeWidth={1} strokeDasharray="3 3" />}
            {series.map((s) => (
              <g key={s.name}>
                {s.points.length > 1 && s.points.some((p) => p.estimate) && (
                  <polyline
                    fill="none"
                    stroke={color(s)}
                    strokeOpacity={0.45}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    strokeLinejoin="round"
                    points={line(s.points)}
                  />
                )}
                {s.points.filter((p) => !p.estimate).length > 1 && (
                  <polyline fill="none" stroke={color(s)} strokeWidth={2} strokeLinejoin="round" points={line(s.points.filter((p) => !p.estimate))} />
                )}
                {s.points.map((p) =>
                  p.estimate ? (
                    <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={4} fill="var(--color-card)" stroke={color(s)} strokeWidth={2} />
                  ) : (
                    <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={4} fill={color(s)} stroke="var(--color-card)" strokeWidth={2} />
                  ),
                )}
              </g>
            ))}
          </svg>
          {hover && (
            <div
              className="pointer-events-none absolute top-0 rounded-lg border border-line bg-card px-2 py-1 text-xs shadow"
              style={{ left: `${(x(hover) / W) * 100}%`, transform: x(hover) > W / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)" }}
            >
              <div className="text-muted">{formatDay(hover)}</div>
              {series.map((s) =>
                at(s, hover) === undefined ? null : (
                  <div key={s.name} className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: color(s) }} />
                    {s.name} {at(s, hover)}
                    {unit}
                    {noteAt(s, hover) && <span className="text-muted"> · {noteAt(s, hover)}</span>}
                  </div>
                ),
              )}
            </div>
          )}
        </div>
      )}
      <ShowMore open={table} onToggle={() => setTable(!table)} className="mt-1">
        {table ? "Show chart" : "Show as table"}
      </ShowMore>
    </div>
  );
}
