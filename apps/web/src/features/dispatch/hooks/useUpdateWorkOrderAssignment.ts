
import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  updateWorkOrderAssignment,
  type UpdateWorkOrderAssignmentDTO,
} from "../api/dispatch-api";

type UpdateAssignmentVariables = {
  workOrderId: string;
  assignmentId: string;
  payload: UpdateWorkOrderAssignmentDTO;
};

export function useUpdateWorkOrderAssignment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      workOrderId,
      assignmentId,
      payload,
    }: UpdateAssignmentVariables) =>
      updateWorkOrderAssignment(
        workOrderId,
        assignmentId,
        payload
      ),

    onSuccess: async () => {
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
        console.error("Failed to refresh dispatch queries:", error);
      }
    },
  });
}
