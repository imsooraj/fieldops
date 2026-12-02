import { useState } from "react";
import { Link } from "react-router-dom";

export type Slice = { key: string; label: string; value: number; color: string; href?: string };

const SIZE = 160;
const STROKE = 26;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/*
 * Share of a whole. Hover or focus a slice (or its legend row) to read it in the
 * centre; the legend always shows every value, so nothing depends on colour alone.
 */
export default function DonutChart({ title, slices }: { title: string; slices: Slice[] }) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);

  if (total === 0) return <p className="ui-state">No data yet.</p>;

  const active = slices.find((slice) => slice.key === activeKey);
  // Where each slice starts along the ring.
  const shown = slices
    .filter((slice) => slice.value > 0)
    .map((slice, index, all) => ({
      ...slice,
      length: (slice.value / total) * CIRCUMFERENCE,
      start: all
        .slice(0, index)
        .reduce((sum, earlier) => sum + (earlier.value / total) * CIRCUMFERENCE, 0),
    }));

  return (
    <figure className="donut">
      <figcaption className="ui-sr-only">{title}</figcaption>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={title} className="donut-svg">
        <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
          {shown.map((slice) => {
            const dash = Math.max(slice.length - 2, 0.5);
            return (
              <g key={slice.key}>
                <circle
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={activeKey === slice.key ? STROKE + 4 : STROKE}
                  strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
                  strokeDashoffset={-slice.start}
                  opacity={activeKey && activeKey !== slice.key ? 0.35 : 1}
                  onMouseEnter={() => setActiveKey(slice.key)}
                  onMouseLeave={() => setActiveKey(null)}
                  style={{ transition: "opacity 150ms, stroke-width 150ms" }}
                />
              </g>
            );
          })}
        </g>
        <text x="50%" y="48%" textAnchor="middle" className="donut-value">
          {active ? active.value : total}
        </text>
        <text x="50%" y="62%" textAnchor="middle" className="donut-label">
          {active ? `${active.label} · ${Math.round((active.value / total) * 100)}%` : "Total"}
        </text>
      </svg>
      <ul className="donut-legend">
        {slices.map((slice) => (
          <li
            key={slice.key}
            className={activeKey === slice.key ? "is-active" : undefined}
            onMouseEnter={() => setActiveKey(slice.key)}
            onMouseLeave={() => setActiveKey(null)}
          >
            <i style={{ background: slice.color }} aria-hidden="true" />
            {slice.href ? (
              <Link
                to={slice.href}
                className="ui-link"
                onFocus={() => setActiveKey(slice.key)}
                onBlur={() => setActiveKey(null)}
              >
                {slice.label}
              </Link>
            ) : (
              <span>{slice.label}</span>
            )}
            <strong>{slice.value}</strong>
            <small>{Math.round((slice.value / total) * 100)}%</small>
          </li>
        ))}
      </ul>
    </figure>
  );
}
