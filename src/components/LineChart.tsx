import { useState } from "react";
import { ShowMore } from "./ui";
import { formatDay } from "../format";
import { useNarrow } from "../lib/useMedia";

type Point = { date: string; value: number };
type Band = { min: number; max: number; label: string };

const W = 600;
const H = 200;
const PAD = { top: 12, right: 16, bottom: 26, left: 40 };
const LABEL_GUTTER = 120; // band labels sit outside the plot so the line never crosses them

/** One score over time. Bands are shaded in neutral grays (status colors are reserved), labeled in text. */
export function LineChart({ points, min, max, bands = [], title }: { points: Point[]; min: number; max: number; bands?: Band[]; title: string }) {
  // On a phone the gutter would squeeze the plot, so band labels move inside their bands.
  const narrow = useNarrow();
  const right = PAD.right + (bands.length && !narrow ? LABEL_GUTTER : 0);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const t0 = new Date(points[0].date).getTime();
  const t1 = new Date(points[points.length - 1].date).getTime();
  const x = (d: string) =>
    points.length === 1 || t1 === t0 ? (PAD.left + W - right) / 2 : PAD.left + ((new Date(d).getTime() - t0) / (t1 - t0)) * (W - PAD.left - right);
  const y = (v: number) => PAD.top + (1 - (v - min) / (max - min || 1)) * (H - PAD.top - PAD.bottom);
  const ticks = [...new Set([min, ...bands.map((b) => b.min).filter((v) => v > min), max])];
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i;
    });
    setHover(best);
  }

  const h = hover === null ? null : points[hover];
  const band = (v: number) => bands.find((b) => v >= b.min && v <= b.max)?.label;
  return (
    <div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="mt-1 w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1 font-normal">Date</th>
                <th className="font-normal">{title}</th>
                {bands.length > 0 && <th className="font-normal">Band</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1">{formatDay(p.date)}</td>
                  <td>{fmt(p.value)}</td>
                  {bands.length > 0 && <td>{band(p.value)}</td>}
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
            aria-label={`${title} over time`}
            onPointerMove={move}
            onPointerDown={move}
            // A tap leaves its tooltip up; only a mouse leaving clears it.
            onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
          >
            {bands.map((b, i) => {
              // Bands share edges (e.g. 5-9 then 10-14), so each runs up to the next band's start.
              const top = i < bands.length - 1 ? bands[i + 1].min : max;
              return (
                <g key={b.label}>
                  <rect
                    x={PAD.left}
                    width={W - PAD.left - right}
                    y={y(top)}
                    height={y(b.min) - y(top)}
                    fill={i % 2 ? "var(--color-band-a)" : "var(--color-band-b)"}
                  />
                  <text
                    x={narrow ? PAD.left + 4 : W - right + 8}
                    y={(y(top) + y(b.min)) / 2 + 3}
                    className={`fill-muted ${narrow ? "text-[14px]" : "text-[10px]"}`}
                  >
                    {b.label}
                  </text>
                </g>
              );
            })}
            {ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={W - right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
                <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" className="fill-muted text-[10px]">
                  {fmt(v)}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={H - 6} className="fill-muted text-[10px]">
              {formatDay(points[0].date)}
            </text>
            {points.length > 1 && (
              <text x={W - right} y={H - 6} textAnchor="end" className="fill-muted text-[10px]">
                {formatDay(points[points.length - 1].date)}
              </text>
            )}
            {points.length > 1 && (
              <polyline
                points={points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ")}
                fill="none"
                stroke="var(--color-data)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {h && <line x1={x(h.date)} x2={x(h.date)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--color-rule)" strokeWidth={1} />}
            {points.map((p, i) => (
              <circle key={i} cx={x(p.date)} cy={y(p.value)} r={hover === i ? 6 : 4.5} fill="var(--color-data)" stroke="var(--color-card)" strokeWidth={2} />
            ))}
            {points.length > 0 && (
              <text
                x={x(points[points.length - 1].date) - 8}
                y={y(points[points.length - 1].value) - 9}
                textAnchor="end"
                className="fill-ink text-[11px] font-semibold"
              >
                {fmt(points[points.length - 1].value)}
              </text>
            )}
          </svg>
          {h && (
            <div
              className="pointer-events-none absolute top-0 rounded-md border border-line bg-card px-2 py-1 text-xs shadow-sm"
              style={{ left: `${(x(h.date) / W) * 100}%`, transform: `translateX(${x(h.date) > W / 2 ? "-105%" : "5%"})` }}
            >
              <div className="font-medium">{fmt(h.value)}</div>
              <div className="text-muted">{formatDay(h.date)}</div>
              {band(h.value) && <div className="text-muted">{band(h.value)}</div>}
            </div>
          )}
        </div>
      )}
      <ShowMore open={table} onToggle={() => setTable(!table)}>
        {table ? "Show chart" : "Show as table"}
      </ShowMore>
    </div>
  );
}
