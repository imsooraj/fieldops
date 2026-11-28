import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { showToast } from "../../../components/ui/toast";
import { api } from "../../../lib/api-client";
import { sendOrQueue } from "../../../lib/offline/queue";
import { useApiMutation } from "../../../lib/useApiMutation";
import type { WorkOrderDetailDTO } from "../types/work-order";

const ACTIONS: Record<string, { label: string; needsReason?: boolean; danger?: boolean }> = {
  publish: { label: "Publish request" },
  accept: { label: "Accept job" },
  start: { label: "Start work" },
  resume: { label: "Resume work" },
  pause: { label: "Put on hold", needsReason: true },
  complete: { label: "Complete job" },
  close: { label: "Close work order" },
  reopen: { label: "Reopen", needsReason: true },
  cancel: { label: "Cancel job", needsReason: true, danger: true },
};

// Field actions a technician may take without coverage.
const OFFLINE_CAPABLE = new Set(["accept", "start", "resume", "pause", "complete"]);

// Shows only the actions the server says are allowed.
function StatusActions({ workOrder }: { workOrder: WorkOrderDetailDTO }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<string | null>(null);

  const run = useApiMutation({
    mutationFn: async ({ action, reason }: { action: string; reason?: string }) => {
      const path = `/work-orders/${workOrder.id}/${action}`;
      const body = reason ? { reason } : {};

      if (!OFFLINE_CAPABLE.has(action)) {
        await api.post(path, body);
        return { queued: false };
      }

      return sendOrQueue({
        method: "POST",
        path,
        body,
        label: `${ACTIONS[action]?.label}: ${workOrder.title}`,
      });
    },
    onSuccess: ({ queued }) => {
      setAsking(null);

      if (queued) {
        showToast("Saved on this device. It will sync when you are online.", "info");
        return;
      }

      showToast("Work order updated");
      for (const key of ["work-orders", "dashboard-summary", "audit", "dispatch"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  const available = Object.keys(ACTIONS).filter((action) =>
    workOrder.availableActions.includes(action)
  );

  return (
    <>
      {available.map((action) => (
        <Button
          key={action}
          variant={ACTIONS[action]!.danger ? "danger" : "primary"}
          disabled={run.isPending}
          onClick={() =>
            ACTIONS[action]!.needsReason ? setAsking(action) : run.mutate({ action })
          }
        >
          {ACTIONS[action]!.label}
        </Button>
      ))}

      {asking && (
        <FormDialog
          title={ACTIONS[asking]!.label}
          fields={[{ name: "reason", label: "Reason", type: "textarea" }]}
          schema={z.object({ reason: z.string().trim().min(3, "Give a short reason") })}
          submitLabel="Confirm"
          pending={run.isPending}
          onClose={() => setAsking(null)}
          onSubmit={({ reason }: { reason: string }) => run.mutate({ action: asking, reason })}
        />
      )}
    </>
  );
}

export default StatusActions;
