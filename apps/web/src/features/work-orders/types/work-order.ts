export const WORK_ORDER_STATUSES = [
  "DRAFT",
  "CREATED",
  "ASSIGNED",
  "ACCEPTED",
  "IN_PROGRESS",
  "ON_HOLD",
  "COMPLETED",
  "SUBMITTED",
  "APPROVED",
  "REWORK",
  "CLOSED",
  "CANCELLED",
  "REOPENED",
] as const;

export const WORK_ORDER_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];
export type WorkOrderPriority = (typeof WORK_ORDER_PRIORITIES)[number];

export type WorkOrderAssignmentDTO = {
  id: string;
  status: string;
  assignedAt: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  unassignedAt: string | null;
  technicianId: string;
  technician?: { id: string; name: string; email: string };
};

export type WorkOrderSiteDTO = {
  id: string;
  name: string;
  address?: string | null;
  city?: string | null;
  accessInstructions?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  customer?: {
    id: string;
    name: string;
    phone?: string | null;
    contacts?: { id: string; name: string; phone: string | null; email: string | null }[];
  } | null;
};

export type WorkOrderAssetDTO = {
  id: string;
  name: string;
  type?: string;
  serialNumber?: string | null;
  warrantyExpiresAt?: string | null;
} | null;

export type WorkOrderDTO = {
  id: string;
  title: string;
  description?: string | null;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  siteId?: string;
  assetId?: string | null;
  site?: WorkOrderSiteDTO;
  asset?: WorkOrderAssetDTO;
  assignments?: WorkOrderAssignmentDTO[];
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  createdAt?: string;
  updatedAt?: string;
  version?: number;
  requiredSkills?: string[];
  holdReason?: string | null;
  cancelReason?: string | null;
  responseDueAt?: string | null;
  resolutionDueAt?: string | null;
  completedAt?: string | null;
  requestedBy?: { name: string } | null;
};

export type WorkOrderDetailDTO = WorkOrderDTO & { availableActions: string[] };

export type CreateWorkOrderDTO = {
  siteId: string;
  assetId?: string | null;
  title: string;
  description?: string;
  priority: WorkOrderPriority;
  scheduledStart?: string | null;
  scheduledEnd?: string | null;
  requiredSkills?: string[];
};

export type WorkOrderFilters = {
  page: number;
  limit: number;
  search: string;
  status: WorkOrderStatus | "";
  priority: WorkOrderPriority | "";
  overdue?: boolean;
};

export type WorkOrderPaginationDTO = {
  totalRecords: number;
  currentPage: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
};

export type WorkOrdersResponse = {
  success: boolean;
  message: string;
  data: WorkOrderDTO[];
  pagination: WorkOrderPaginationDTO;
};
