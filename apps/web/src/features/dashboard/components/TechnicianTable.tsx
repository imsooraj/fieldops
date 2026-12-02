import { useMemo, useState } from "react";

import type { Analytics } from "../types/analytics";

type Row = Analytics["technicians"][number];
type Key = "name" | "active" | "completed" | "rework" | "averageResolutionHours";

const COLUMNS: { key: Key; header: string }[] = [
  { key: "name", header: "Technician" },
  { key: "active", header: "Active" },
  { key: "completed", header: "Completed" },
  { key: "rework", header: "Rework requests" },
  { key: "averageResolutionHours", header: "Avg. hours to complete" },
];

/* Technician figures; click a heading to sort by it. */
export default function TechnicianTable({ rows }: { rows: Row[] }) {
  const [sort, setSort] = useState<{ key: Key; dir: "asc" | "desc" }>({ key: "active", dir: "desc" });

  const sorted = useMemo(() => {
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = a[sort.key];
      const right = b[sort.key];
      // Missing values (no completed jobs yet) always go last.
      if (left == null) return 1;
      if (right == null) return -1;
      if (typeof left === "string") return left.localeCompare(String(right)) * factor;
      return (Number(left) - Number(right)) * factor;
    });
  }, [rows, sort]);

  if (rows.length === 0) return <p className="ui-state">No assignments in this period.</p>;

  const toggle = (key: Key) =>
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );

  return (
    <div className="ui-table-wrap">
      <table className="ui-table">
        <caption className="ui-sr-only">Technician performance</caption>
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th
                key={column.key}
                scope="col"
                aria-sort={sort.key === column.key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
              >
                <button type="button" className="sort-button" onClick={() => toggle(column.key)}>
                  {column.header}
                  <span aria-hidden="true">{sort.key === column.key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.technicianId}>
              <td data-label="Technician">{row.name}</td>
              <td data-label="Active">{row.active}</td>
              <td data-label="Completed">{row.completed}</td>
              <td data-label="Rework requests">{row.rework}</td>
              <td data-label="Avg. hours to complete">{row.averageResolutionHours ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
