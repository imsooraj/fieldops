import { Link } from "react-router-dom";

import { Badge, DataTable } from "../../../components/ui/Page";
import { formatDateTime } from "../../../lib/format";
import type { WorkOrderDTO } from "../types/work-order";

type WorkOrdersTableProps = {
  workOrders: WorkOrderDTO[];
  empty?: string;
};

function WorkOrdersTable({ workOrders, empty = "No work orders found." }: WorkOrdersTableProps) {
  return (
    <DataTable
      caption="Work orders"
      rows={workOrders}
      empty={empty}
      columns={[
        {
          header: "Work order",
          cell: (w) => (
            <span>
              <Link className="ui-link" to={`/app/work-orders/${w.id}`}>
                {w.title}
              </Link>
              <small>#{w.id.slice(0, 8)}</small>
            </span>
          ),
        },
        {
          header: "Site / Customer",
          cell: (w) => (
            <span>
              {w.site?.name ?? "—"}
              <small>{w.site?.customer?.name}</small>
            </span>
          ),
        },
        {
          header: "Technician",
          cell: (w) =>
            w.assignments?.find((a) => !a.unassignedAt)?.technician?.name ?? "Unassigned",
        },
        { header: "Status", cell: (w) => <Badge value={w.status} /> },
        { header: "Priority", cell: (w) => <Badge value={w.priority} /> },
        { header: "Scheduled", cell: (w) => formatDateTime(w.scheduledStart) },
      ]}
    />
  );
}

export default WorkOrdersTable;
