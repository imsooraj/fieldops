import type { TechnicianDirectoryQuery } from "../validators/technician-availability.validator.js";
import { loadTechnicianAvailability } from "./technician-availability.service.js";

/*
 * Search, filter, sort and page the availability list on the server, so the
 * browser only ever receives one page.
 *
 * Availability depends on the requested time window, so every active technician
 * is classified (by the same code as /technicians/availability) before paging.
 * That is comfortable for a few thousand people; far beyond that, the
 * classification would need to move into SQL.
 */
type Technician = Awaited<ReturnType<typeof loadTechnicianAvailability>>[number];

const AVAILABILITY_RANK = { AVAILABLE: 0, BUSY: 1, ON_JOB: 2, UNSCHEDULED: 3 } as const;

const list = (value?: string) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

export async function getTechnicianDirectory(
  organizationId: string,
  query: TechnicianDirectoryQuery
) {
  const everyone = await loadTechnicianAvailability(organizationId, {
    start: query.start,
    end: query.end,
    technicianId: query.technicianId,
  });

  const wanted = list(query.skills);
  const required = list(query.requiredSkills);
  const search = query.search?.toLowerCase();
  const holds = (t: Technician) => new Set(t.skills.map((skill) => skill.toLowerCase()));
  const missing = (t: Technician) => {
    const held = holds(t);
    return required.filter((skill) => !held.has(skill)).length;
  };

  // Everything except the availability filter, so the summary can still offer it.
  const matching = everyone.filter((t) => {
    if (
      search &&
      ![t.name, t.email, ...t.skills].some((value) => value.toLowerCase().includes(search))
    ) {
      return false;
    }
    if (query.teamId && t.team?.id !== query.teamId) return false;
    if (query.noConflicts === "true" && t.conflicts.length > 0) return false;

    const held = holds(t);
    return wanted.every((skill) => held.has(skill));
  });

  const summary = { AVAILABLE: 0, BUSY: 0, ON_JOB: 0, UNSCHEDULED: 0 };
  for (const technician of matching) summary[technician.availability] += 1;

  const filtered = query.status
    ? matching.filter((t) => t.availability === query.status)
    : matching;

  const rank = (t: Technician) => AVAILABILITY_RANK[t.availability];
  const load = (t: Technician) => t.workload.activeAssignments;
  const byName = (a: Technician, b: Technician) =>
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  const comparators: Record<TechnicianDirectoryQuery["sort"], (a: Technician, b: Technician) => number> = {
    best: (a, b) => rank(a) - rank(b) || missing(a) - missing(b) || load(a) - load(b),
    workload: (a, b) => load(a) - load(b) || rank(a) - rank(b),
    conflicts: (a, b) => a.conflicts.length - b.conflicts.length || rank(a) - rank(b),
    name: () => 0,
    skills: (a, b) => missing(a) - missing(b) || rank(a) - rank(b) || load(a) - load(b),
  };
  const sorted = [...filtered].sort((a, b) => comparators[query.sort](a, b) || byName(a, b));

  const totalPages = Math.max(1, Math.ceil(sorted.length / query.pageSize));
  const page = Math.min(query.page, totalPages);

  return {
    data: sorted.slice((page - 1) * query.pageSize, page * query.pageSize),
    pagination: { page, pageSize: query.pageSize, total: sorted.length, totalPages },
    summary,
    totalTechnicians: everyone.length,
    skills: [...new Set(everyone.flatMap((t) => t.skills))].sort((a, b) => a.localeCompare(b)),
  };
}
