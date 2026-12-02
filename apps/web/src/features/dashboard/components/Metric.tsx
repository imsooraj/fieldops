import { Link } from "react-router-dom";
import type { ReactNode } from "react";

export type Tone = "neutral" | "good" | "warn" | "bad";

/*
 * One headline figure. A link when it leads to a filtered list; an optional
 * meter shows a percentage against 100.
 */
export default function Metric({
  label,
  value,
  to,
  hint,
  meter,
  tone = "neutral",
}: {
  label: string;
  value: ReactNode;
  to?: string;
  hint?: string;
  meter?: number | null;
  tone?: Tone;
}) {
  const body = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      {meter != null && (
        <span className="metric-meter" role="presentation">
          <span style={{ width: `${Math.max(0, Math.min(100, meter))}%` }} />
        </span>
      )}
      {hint && <small>{hint}</small>}
    </>
  );
  const className = `ui-stat metric metric-${tone}`;
  return to ? (
    <Link className={`${className} metric-link`} to={to}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
