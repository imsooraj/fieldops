import { useState } from "react";

export type Bar = { label: string; value: number; detail?: string };

/*
 * Single-series horizontal bars: one hue, direct value labels, a hover
 * description per row and a table view.
 */
export default function BarChart(props: {
  title: string;
  valueHeader: string;
  data: Bar[];
  max?: number;
  suffix?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const { data, suffix = "" } = props;
  const max = props.max ?? Math.max(1, ...data.map((bar) => bar.value));

  if (data.length === 0) {
    return <p className="ui-state">No data for this period.</p>;
  }

  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="ui-sr-only">{props.title}</figcaption>
      {asTable ? (
        <table className="ui-table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">{props.valueHeader}</th>
            </tr>
          </thead>
          <tbody>
            {data.map((bar) => (
              <tr key={bar.label}>
                <td data-label="Item">{bar.label}</td>
                <td data-label={props.valueHeader}>
                  {bar.value}
                  {suffix}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="chart-bars">
          {data.map((bar) => (
            <li
              key={bar.label}
              title={`${bar.label}: ${bar.value}${suffix}${bar.detail ? ` (${bar.detail})` : ""}`}
            >
              <span>{bar.label}</span>
              <span className="chart-track" aria-hidden="true">
                {bar.value > 0 && (
                  <span
                    className="chart-fill"
                    style={{ display: "block", width: `${(bar.value / max) * 100}%` }}
                  />
                )}
              </span>
              <span className="chart-value">
                {bar.value}
                {suffix}
              </span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="ui-link" onClick={() => setAsTable((v) => !v)}>
        {asTable ? "Show chart" : "Show table"}
      </button>
    </figure>
  );
}
