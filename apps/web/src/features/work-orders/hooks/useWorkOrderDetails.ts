import { useQuery } from "@tanstack/react-query";
import { getWorkOrderById } from "../api/work-orders-api";

export function useWorkOrderDetails(workOrderId: string) {
  return useQuery({
    queryKey: ["work-orders", "details", workOrderId],
    queryFn: () => getWorkOrderById(workOrderId),
    enabled: Boolean(workOrderId),
  });
}
