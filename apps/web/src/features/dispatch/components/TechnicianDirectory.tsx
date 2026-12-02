import { useQuery } from "@tanstack/react-query";
import { Fragment, useState, useSyncExternalStore } from "react";

import { api } from "../../../lib/api-client";
import { formatDateTime, formatLabel } from "../../../lib/format";
import type { TechnicianAvailabilityStatus } from "../api/dispatch-api";
import type {
  DirectoryFilters,
  DirectorySort,
  DirectoryTechnician,
} from "../api/technician-directory-api";
import { useDebounced, useTechnicianDirectory } from "../hooks/useTechnicianDirectory";
import { AvailabilityBadge, Avatar } from "./technician-display";
import { AVAILABILITY_LABELS, lacking } from "./technician-labels";
import "./TechnicianDirectory.css";

const NO_FILTERS: DirectoryFilters = {
  search: "",
  status: "",
  skills: [],
  teamId: "",
  noConflicts: false,
};

const STATUSES = Object.keys(AVAILABILITY_LABELS) as TechnicianAvailabilityStatus[];

const SORTS: [DirectorySort, string][] = [
  ["best", "Best availability"],
  ["workload", "Lowest active workload"],
  ["conflicts", "Fewest conflicts"],
  ["name", "Name A–Z"],
  ["skills", "Best skill match"],
];

const SKILLS_SHOWN = 2;

// Must match the columns the stylesheet hides, or the details row adds phantom columns.
const BREAKPOINTS = ["(max-width: 1200px)", "(max-width: 900px)"];

const visibleColumns = () => {
  if (typeof window.matchMedia !== "function") return 8;
  const [compact, narrow] = BREAKPOINTS.map((query) => window.matchMedia(query).matches);
  return narrow ? 5 : compact ? 6 : 8;
};

function subscribeToWidth(changed: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const lists = BREAKPOINTS.map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener("change", changed));
  return () => lists.forEach((list) => list.removeEventListener("change", changed));
}

function Jobs({ title, jobs }: { title: string; jobs: DirectoryTechnician["assignments"] }) {
  return (
    <div>
      <h4>{title}</h4>
      {jobs.length === 0 ? (
        <p>None</p>
      ) : (
        <ul>
          {jobs.map((job) => (
            <li key={job.assignmentId}>
              <strong>{job.workOrderTitle}</strong>
              <span>
                {job.scheduledStart && job.scheduledEnd
                  ? `${formatDateTime(job.scheduledStart)} – ${formatDateTime(job.scheduledEnd)}`
                  : "No scheduled dates"}
                {" · "}
                {formatLabel(job.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Details({ technician }: { technician: DirectoryTechnician }) {
  return (
    <div className="tech-details">
      <div>
        <h4>Profile</h4>
        <p>{technician.email}</p>
        <p>{technician.skills.join(", ") || "No skills recorded"}</p>
        <p>{technician.team ? `Team: ${technician.team.name}` : "No team"}</p>
        {technician.currentJob && <p>Currently working: {technician.currentJob.title}</p>}
      </div>
      <Jobs title="Conflicts with this visit" jobs={technician.conflicts} />
      <Jobs title="Without scheduled dates" jobs={technician.unscheduledAssignments} />
      <Jobs title="All active assignments" jobs={technician.assignments} />
    </div>
  );
}

type Props = {
  // ISO times; empty until a valid visit window is chosen.
  start: string;
  end: string;
  requiredSkills: string[];
  selectedId: string;
  onSelect: (technicianId: string) => void;
};

export default function TechnicianDirectory(props: Props) {
  const { start, end, requiredSkills, selectedId, onSelect } = props;
  const [filters, setFilters] = useState<DirectoryFilters>(NO_FILTERS);
  const [sort, setSort] = useState<DirectorySort>("best");
  const [pageSize, setPageSize] = useState(20);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState("");
  const search = useDebounced(filters.search.trim());
  const columns = useSyncExternalStore(subscribeToWidth, visibleColumns);
  const ready = Boolean(start && end);

  const query = useTechnicianDirectory(
    { ...filters, search, start, end, page, pageSize, sort, requiredSkills },
    ready
  );
  const teams = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<{ id: string; name: string }[]>("/organization/teams"),
  });
  const result = query.data;
  // Rows from the previous request must not be selectable as if they were current.
  const stale = query.isPlaceholderData;

  // Any change of what is being asked for returns to the first page.
  const change = (patch: Partial<DirectoryFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
    setPage(1);
  };
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);
  const current = result?.pagination.page ?? 1;
  const total = result?.pagination.total ?? 0;
  const first = total ? (current - 1) * pageSize + 1 : 0;

  return (
    <section className="tech-directory" aria-labelledby="tech-directory-title">
      <div className="tech-heading">
        <div>
          <h2 id="tech-directory-title">Technician availability</h2>
          <p>
            {ready
              ? `For ${formatDateTime(start)} – ${formatDateTime(end)}`
              : "Availability is calculated for the visit time you choose."}
          </p>
        </div>
        {ready && query.isFetching && (
          <span className="dispatch-loading-label" role="status">
            Updating…
          </span>
        )}
      </div>

      {!ready ? (
        <div className="dispatch-availability-placeholder">
          Select a work order, or set a scheduled start and end above, to find technicians.
        </div>
      ) : (
        <>
          <div className="tech-summary" role="group" aria-label="Filter by availability">
            {STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                className={`status-${status.toLowerCase()}`}
                aria-pressed={filters.status === status}
                onClick={() => change({ status: filters.status === status ? "" : status })}
              >
                <strong>{result?.summary[status] ?? "–"}</strong>
                <span>{AVAILABILITY_LABELS[status]}</span>
              </button>
            ))}
          </div>

          <div className="tech-toolbar" role="search">
            <input
              type="search"
              className="tech-search"
              aria-label="Search technicians by name, email or skill"
              placeholder="Search name, email or skill"
              value={filters.search}
              onChange={(event) => change({ search: event.target.value })}
            />
            <select
              aria-label="Availability"
              value={filters.status}
              onChange={(event) =>
                change({ status: event.target.value as DirectoryFilters["status"] })
              }
            >
              <option value="">Any availability</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {AVAILABILITY_LABELS[status]}
                </option>
              ))}
            </select>
            <details className="tech-skill-filter">
              <summary>
                Skills{filters.skills.length > 0 && ` (${filters.skills.length})`}
              </summary>
              <div>
                {result?.skills.length === 0 && <p>No skills recorded.</p>}
                {result?.skills.map((skill) => (
                  <label key={skill}>
                    <input
                      type="checkbox"
                      checked={filters.skills.includes(skill)}
                      onChange={(event) =>
                        change({
                          skills: event.target.checked
                            ? [...filters.skills, skill]
                            : filters.skills.filter((s) => s !== skill),
                        })
                      }
                    />
                    {skill}
                  </label>
                ))}
              </div>
            </details>
            {Boolean(teams.data?.length) && (
              <select
                aria-label="Team"
                value={filters.teamId}
                onChange={(event) => change({ teamId: event.target.value })}
              >
                <option value="">All teams</option>
                {teams.data?.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Sort by"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as DirectorySort);
                setPage(1);
              }}
            >
              {SORTS.map(([value, label]) => (
                <option key={value} value={value}>
                  Sort: {label}
                </option>
              ))}
            </select>
            <label className="tech-check">
              <input
                type="checkbox"
                checked={filters.status === "AVAILABLE"}
                onChange={(event) => change({ status: event.target.checked ? "AVAILABLE" : "" })}
              />
              Available only
            </label>
            <label className="tech-check">
              <input
                type="checkbox"
                checked={filters.noConflicts}
                onChange={(event) => change({ noConflicts: event.target.checked })}
              />
              No conflicts
            </label>
            <button
              type="button"
              className="tech-clear"
              disabled={!filtered}
              onClick={() => {
                setFilters(NO_FILTERS);
                setPage(1);
              }}
            >
              Clear filters
            </button>
          </div>

          {query.isError && (
            <div className="dispatch-error" role="alert">
              <div>
                <strong>Unable to load technician availability</strong>
                <p>{query.error instanceof Error ? query.error.message : "Please try again."}</p>
              </div>
              <button type="button" onClick={() => query.refetch()}>
                Retry
              </button>
            </div>
          )}

          {query.isPending && (
            <div className="dispatch-availability-placeholder" role="status">
              Checking technician availability…
            </div>
          )}

          {result && result.data.length === 0 && (
            <div className="dispatch-availability-placeholder">
              {filtered
                ? "No technicians match these filters."
                : "There are no active technicians yet."}
            </div>
          )}

          {result && result.data.length > 0 && (
            <table className="tech-table" aria-busy={query.isFetching}>
              <thead>
                <tr>
                  <th scope="col">Technician</th>
                  <th scope="col" className="col-skills">Skills</th>
                  <th scope="col">Availability</th>
                  <th scope="col" className="col-number">Active jobs</th>
                  <th scope="col" className="col-number">Conflicts</th>
                  <th scope="col" className="col-number col-undated">Unscheduled</th>
                  <th scope="col" className="col-current">Current assignment</th>
                  <th scope="col">
                    <span className="tech-sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((technician) => {
                  const selected = technician.id === selectedId;
                  const open = technician.id === openId;
                  const free = technician.availability === "AVAILABLE";
                  const missing = lacking(requiredSkills, technician.skills);

                  return (
                    <Fragment key={technician.id}>
                      <tr className={selected ? "is-selected" : undefined}>
                        <td className="col-person">
                          <Avatar name={technician.name} />
                          <span>
                            <strong>{technician.name}</strong>
                            <small>{technician.email}</small>
                          </span>
                        </td>
                        <td className="col-skills">
                          <span className="tech-chips" title={technician.skills.join(", ")}>
                            {technician.skills.slice(0, SKILLS_SHOWN).map((skill) => (
                              <span key={skill}>{skill}</span>
                            ))}
                            {technician.skills.length > SKILLS_SHOWN && (
                              <span>+{technician.skills.length - SKILLS_SHOWN}</span>
                            )}
                            {technician.skills.length === 0 && <small>None recorded</small>}
                          </span>
                          {missing.length > 0 && (
                            <small className="tech-missing">Missing {missing.join(", ")}</small>
                          )}
                        </td>
                        <td className="col-status">
                          <AvailabilityBadge status={technician.availability} />
                        </td>
                        <td className="col-number" data-label="Active jobs">
                          {technician.workload.activeAssignments}
                        </td>
                        <td
                          className={`col-number ${technician.workload.conflictingAssignments ? "is-warning" : ""}`}
                          data-label="Conflicts"
                        >
                          {technician.workload.conflictingAssignments}
                        </td>
                        <td className="col-number col-undated" data-label="Unscheduled">
                          {technician.workload.unscheduledAssignments}
                        </td>
                        <td className="col-current" title={technician.currentJob?.title}>
                          {technician.currentJob?.title ?? "—"}
                        </td>
                        <td className="col-actions">
                          <button
                            type="button"
                            className="tech-link"
                            aria-expanded={open}
                            aria-label={`${open ? "Hide" : "View"} details for ${technician.name}`}
                            onClick={() => setOpenId(open ? "" : technician.id)}
                          >
                            {open ? "Hide" : "Details"}
                          </button>
                          <button
                            type="button"
                            className="tech-select"
                            aria-pressed={selected}
                            aria-label={`Select ${technician.name}`}
                            title={free ? undefined : "Not available for this time"}
                            disabled={!free || stale}
                            onClick={() => onSelect(selected ? "" : technician.id)}
                          >
                            {selected ? "Selected ✓" : "Select"}
                          </button>
                        </td>
                      </tr>
                      {open && (
                        <tr className="tech-details-row">
                          <td colSpan={columns}>
                            <Details technician={technician} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}

          {result && (
            <div className="tech-pager">
              <span role="status">
                {first}–{Math.min(current * pageSize, total)} of {total} technicians
                {total !== result.totalTechnicians && ` (${result.totalTechnicians} in total)`}
              </span>
              <label>
                Rows
                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  {[20, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <nav aria-label="Technician pages">
                <button type="button" disabled={current <= 1} onClick={() => setPage(current - 1)}>
                  Previous
                </button>
                <span>
                  Page {current} of {result.pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={current >= result.pagination.totalPages}
                  onClick={() => setPage(current + 1)}
                >
                  Next
                </button>
              </nav>
            </div>
          )}
        </>
      )}
    </section>
  );
}
