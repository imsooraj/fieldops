import { useState } from "react";

export type Point = { label: string; value: number; detail?: string };

const W = 520;
const H = 190;
const LEFT = 34;
const RIGHT = 8;
const TOP = 12;
const BOTTOM = 26;

/*
 * Percent per week as columns. Hover or tab to a column to read it; a table
 * view is one click away.
 */
export default function TrendChart({
  title,
  valueHeader,
  points,
}: {
  title: string;
  valueHeader: string;
  points: Point[];
}) {
  const [asTable, setAsTable] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);

  if (points.length === 0) return <p className="ui-state">No data for this period.</p>;

  const innerW = W - LEFT - RIGHT;
  const innerH = H - TOP - BOTTOM;
  const slot = innerW / points.length;
  const barW = Math.min(34, slot * 0.62);
  const y = (value: number) => TOP + innerH - (Math.max(0, Math.min(100, value)) / 100) * innerH;
  const picked = selected == null ? null : points[selected];
  const labelEvery = Math.ceil(points.length / 8);

  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="ui-sr-only">{title}</figcaption>
      {asTable ? (
        <table className="ui-table">
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col">{valueHeader}</th>
              <th scope="col">Detail</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr key={point.label}>
                <td data-label="Week">{point.label}</td>
                <td data-label={valueHeader}>{point.value}%</td>
                <td data-label="Detail">{point.detail ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <p className="trend-readout" aria-live="polite">
            {picked
              ? `${picked.label}: ${picked.value}%${picked.detail ? ` (${picked.detail})` : ""}`
              : "Hover or focus a week for details."}
          </p>
          <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={title} className="trend-svg">
            {[0, 50, 100].map((tick) => (
              <g key={tick}>
                <line x1={LEFT} x2={W - RIGHT} y1={y(tick)} y2={y(tick)} className="trend-grid" />
                <text x={LEFT - 6} y={y(tick) + 4} textAnchor="end" className="trend-axis">
                  {tick}%
                </text>
              </g>
            ))}
            {points.map((point, index) => {
              const x = LEFT + slot * index + (slot - barW) / 2;
              const top = y(point.value);
              return (
                <g
                  key={point.label}
                  tabIndex={0}
                  role="img"
                  aria-label={`${point.label}: ${point.value}%${point.detail ? `, ${point.detail}` : ""}`}
                  className={selected === index ? "trend-col is-active" : "trend-col"}
                  onMouseEnter={() => setSelected(index)}
                  onMouseLeave={() => setSelected(null)}
                  onFocus={() => setSelected(index)}
                  onBlur={() => setSelected(null)}
                >
                  <rect x={LEFT + slot * index} y={TOP} width={slot} height={innerH} fill="transparent" />
                  <rect
                    x={x}
                    y={top}
                    width={barW}
                    height={Math.max(H - BOTTOM - top, 2)}
                    rx={3}
                    className="trend-bar"
                  />
                  {index % labelEvery === 0 && (
                    <text x={x + barW / 2} y={H - 8} textAnchor="middle" className="trend-axis">
                      {point.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </>
      )}
      <button type="button" className="ui-link" onClick={() => setAsTable((value) => !value)}>
        {asTable ? "Show chart" : "Show table"}
      </button>
    </figure>
  );
}
