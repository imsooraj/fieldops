import { apiRequest, withQuery } from "../../../lib/api-client";
import type {
  TechnicianAssignmentDTO,
  TechnicianAvailabilityDTO,
  TechnicianAvailabilityStatus,
  TechnicianDTO,
} from "./dispatch-api";

export type DirectoryTechnician = TechnicianAvailabilityDTO & {
  team: { id: string; name: string } | null;
  assignments: TechnicianAssignmentDTO[];
};

export type DirectorySort = "best" | "workload" | "conflicts" | "name" | "skills";

export type DirectoryFilters = {
  search: string;
  status: TechnicianAvailabilityStatus | "";
  skills: string[];
  teamId: string;
  noConflicts: boolean;
};

export type DirectoryResponse = {
  data: DirectoryTechnician[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  summary: Record<TechnicianAvailabilityStatus, number>;
  totalTechnicians: number;
  skills: string[];
};

export type DirectoryQuery = {
  start: string;
  end: string;
  page?: number;
  pageSize?: number;
  sort?: DirectorySort;
  requiredSkills?: string[];
  technicianId?: string;
} & Partial<DirectoryFilters>;

export function getTechnicianDirectory(query: DirectoryQuery): Promise<DirectoryResponse> {
  return apiRequest<DirectoryResponse>(
    withQuery("/api/v1/technicians/directory", {
      start: query.start,
      end: query.end,
      page: query.page,
      pageSize: query.pageSize,
      sort: query.sort,
      search: query.search,
      status: query.status,
      skills: query.skills?.join(","),
      requiredSkills: query.requiredSkills?.join(","),
      teamId: query.teamId,
      noConflicts: query.noConflicts || undefined,
      technicianId: query.technicianId,
    })
  );
}

// One page of technicians for the timeline's rows.
export function getTechnicianPage(page: number, pageSize: number, search: string) {
  return apiRequest<{ data: TechnicianDTO[]; pagination: { totalRecords: number; totalPages: number } }>(
    withQuery("/api/v1/users", { role: "TECHNICIAN", page, limit: pageSize, search })
  );
}
