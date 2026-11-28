import { api, apiRequest, withQuery } from "../../../lib/api-client";
import { withSnapshot } from "../../../lib/offline/db";

import type {
  CreateWorkOrderDTO,
  WorkOrderDetailDTO,
  WorkOrderDTO,
  WorkOrderFilters,
  WorkOrdersResponse,
} from "../types/work-order";

export function getWorkOrders(filters: WorkOrderFilters): Promise<WorkOrdersResponse> {
  const path = withQuery("/api/v1/work-orders", {
    page: filters.page,
    limit: filters.limit,
    search: filters.search.trim(),
    status: filters.status,
    priority: filters.priority,
    overdue: filters.overdue ? "true" : undefined,
  });

  // The last list seen stays readable offline.
  return withSnapshot(path, () => apiRequest<WorkOrdersResponse>(path));
}

export const getWorkOrderById = (workOrderId: string) =>
  withSnapshot(`work-order:${workOrderId}`, () =>
    api.get<WorkOrderDetailDTO>(`/work-orders/${encodeURIComponent(workOrderId)}`)
  );

export const createWorkOrder = (payload: CreateWorkOrderDTO) =>
  api.post<WorkOrderDTO>("/work-orders", payload);

export const updateWorkOrder = (
  workOrderId: string,
  payload: Partial<CreateWorkOrderDTO> & { version: number }
) => api.patch<WorkOrderDetailDTO>(`/work-orders/${workOrderId}`, payload);
