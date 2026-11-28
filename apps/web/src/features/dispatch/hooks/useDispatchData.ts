
import { useQuery } from "@tanstack/react-query";

import {
  getTechnicians,
  getTechnicianAvailability,
  getUnassignedWorkOrders,
  getScheduledWorkOrders,
} from "../api/dispatch-api";

export function useDispatchTechnicians() {
  return useQuery({
    queryKey: ["dispatch", "technicians"],
    queryFn: getTechnicians,
  });
}

export function useTechnicianAvailability(
  start: string,
  end: string,
  enabled: boolean
) {
  return useQuery({
    queryKey: [
      "dispatch",
      "technician-availability",
      start,
      end,
    ],
    queryFn: () => getTechnicianAvailability(start, end),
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
