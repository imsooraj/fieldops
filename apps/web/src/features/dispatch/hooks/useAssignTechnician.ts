import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  assignTechnician,
  type AssignWorkOrderDTO,
} from "../api/dispatch-api";
import { showToast } from "../../../components/ui/toast";

type AssignTechnicianVariables = {
  workOrderId: string;
  payload: AssignWorkOrderDTO;
};

export function useAssignTechnician() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      workOrderId,
      payload,
    }: AssignTechnicianVariables) =>
      assignTechnician(workOrderId, payload),

    onSuccess: async (result) => {
      // Skill and availability mismatches are advisory.
      result.data.warnings?.forEach((warning) => showToast(warning, "info"));

      try {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: ["dispatch"],
          }),
          queryClient.invalidateQueries({
            queryKey: ["work-orders"],
          }),
          queryClient.invalidateQueries({
            queryKey: ["dashboard-summary"],
          }),
        ]);
      } catch (error) {
        console.error("Failed to refresh dispatch data:", error);
      }
    },
  });
}