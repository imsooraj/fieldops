import { useNavigate } from "react-router-dom";

import { PageHeader, Panel } from "../../../components/ui/Page";
import { useApiMutation } from "../../../lib/useApiMutation";
import WorkOrderForm from "../components/WorkOrderForm";
import { createWorkOrder } from "../api/work-orders-api";

function NewWorkOrderPage() {
  const navigate = useNavigate();
  const create = useApiMutation({
    mutationFn: createWorkOrder,
    invalidate: ["work-orders", "dashboard-summary", "dispatch"],
    success: "Work order created",
    onSuccess: (workOrder) => navigate(`/app/work-orders/${workOrder.id}`),
  });

  return (
    <div className="ui-stack">
      <PageHeader eyebrow="Work orders" title="New work order" />
      <Panel>
        <WorkOrderForm pending={create.isPending} onSubmit={(payload) => create.mutate(payload)} />
      </Panel>
    </div>
  );
}

export default NewWorkOrderPage;
