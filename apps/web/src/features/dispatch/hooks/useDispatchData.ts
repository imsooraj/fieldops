
import { useQuery } from "@tanstack/react-query";

import {
  getTechnicianAvailability,
  getUnassignedWorkOrders,
  getScheduledWorkOrders,
} from "../api/dispatch-api";

export function useTechnicianAvailability(
  start: string,
  end: string,
  enabled: boolean,
  excludeWorkOrderId?: string
) {
  return useQuery({
    queryKey: [
      "dispatch",
      "technician-availability",
      start,
      end,
      excludeWorkOrderId,
    ],
    queryFn: () => getTechnicianAvailability(start, end, excludeWorkOrderId),
    enabled,
    staleTime: 15_000,
  });
}

export function useUnassignedWorkOrders() {
  return useQuery({
    queryKey: ["dispatch", "unassigned-work-orders"],
    queryFn: getUnassignedWorkOrders,
  });
}

export function useScheduledWorkOrders() {
  return useQuery({
    queryKey: ["dispatch", "scheduled-work-orders"],
    queryFn: getScheduledWorkOrders,
    staleTime: 15_000,
  });
}
