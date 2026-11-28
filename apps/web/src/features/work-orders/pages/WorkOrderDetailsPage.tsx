import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import Button from "../../../components/ui/Button";
import { Badge, Modal, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { formatDate, formatDateTime, formatLabel } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import { updateWorkOrder } from "../api/work-orders-api";
import InspectionPanel from "../components/InspectionPanel";
import { AuditPanel, EvidencePanel, MaterialsPanel } from "../components/JobRecords";
import ReportPanel from "../components/ReportPanel";
import StatusActions from "../components/StatusActions";
import WorkOrderForm from "../components/WorkOrderForm";
import { useWorkOrderDetails } from "../hooks/useWorkOrderDetails";
import type { WorkOrderDetailDTO } from "../types/work-order";

function Details({ workOrder }: { workOrder: WorkOrderDetailDTO }) {
  const { site, asset } = workOrder;
  const entries: [string, string][] = [
    ["Customer", site?.customer?.name ?? "—"],
    ["Site", site?.name ?? "—"],
    ["Address", [site?.address, site?.city].filter(Boolean).join(", ") || "—"],
    ["Access instructions", site?.accessInstructions ?? "—"],
    [
      "Site contact",
      site?.customer?.contacts?.map((c) => `${c.name} ${c.phone ?? c.email ?? ""}`).join("; ") ||
        "—",
    ],
    ["Asset", asset ? `${asset.name} (${asset.serialNumber ?? "no serial"})` : "Not linked"],
    ["Warranty until", formatDate(asset?.warrantyExpiresAt)],
    ["Required skills", workOrder.requiredSkills?.join(", ") || "—"],
    ["Scheduled start", formatDateTime(workOrder.scheduledStart)],
    ["Scheduled end", formatDateTime(workOrder.scheduledEnd)],
    ["Respond by (SLA)", formatDateTime(workOrder.responseDueAt)],
    ["Resolve by (SLA)", formatDateTime(workOrder.resolutionDueAt)],
    ["Completed", formatDateTime(workOrder.completedAt)],
    ["Requested by", workOrder.requestedBy?.name ?? "—"],
  ];

  return (
    <Panel title="Job information">
      <dl className="ui-details">
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {site?.latitude != null && site.longitude != null && (
        <p>
          <a
            className="ui-link"
            href={`https://www.openstreetmap.org/?mlat=${site.latitude}&mlon=${site.longitude}#map=17/${site.latitude}/${site.longitude}`}
            target="_blank"
            rel="noreferrer"
          >
            Open map
          </a>
        </p>
      )}
    </Panel>
  );
}

function WorkOrderDetailsPage() {
  const { workOrderId = "" } = useParams();
  const query = useWorkOrderDetails(workOrderId);
  const { data: user } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const save = useApiMutation({
    mutationFn: (payload: Parameters<typeof updateWorkOrder>[1]) =>
      updateWorkOrder(workOrderId, payload),
    invalidate: ["work-orders", "audit", "dispatch"],
    success: "Work order saved",
    onSuccess: () => setEditing(false),
  });

  const workOrder = query.data;
  const can = (action: string) => Boolean(workOrder?.availableActions.includes(action));
  const isStaff = user && user.role !== "CUSTOMER";
  const isOffice = isStaff && user.role !== "TECHNICIAN";

  return (
    <div className="ui-stack">
      <Link className="ui-link" to="/app/work-orders">
        ← Back to work orders
      </Link>

      <QueryState query={query}>
        {workOrder && (
          <>
            <PageHeader
              eyebrow={`Work order #${workOrder.id.slice(0, 8)}`}
              title={workOrder.title}
              description={workOrder.description || "No description provided."}
              actions={
                <>
                  <Badge value={workOrder.status} />
                  <Badge value={workOrder.priority} />
                  <StatusActions workOrder={workOrder} />
                  {can("edit") && (
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  )}
                  {can("assign") && (
                    <Link className="ui-button" to="/app/dispatch">
                      Assign technician
                    </Link>
                  )}
                </>
              }
            />

            {workOrder.holdReason && <p className="ui-notice">On hold: {workOrder.holdReason}</p>}
            {workOrder.cancelReason && workOrder.status === "CANCELLED" && (
              <p className="ui-notice">Cancelled: {workOrder.cancelReason}</p>
            )}

            <Details workOrder={workOrder} />

            {isStaff && (
              <>
                <Panel title="Assignment history">
                  {workOrder.assignments?.length ? (
                    <ul className="ui-list">
                      {workOrder.assignments.map((assignment) => (
                        <li key={assignment.id}>
                          <span>
                            {assignment.technician?.name ?? "Technician"}
                            <small className="ui-sub">
                              Assigned {formatDateTime(assignment.assignedAt)}
                            </small>
                          </span>
                          <span>
                            {assignment.unassignedAt
                              ? `Released ${formatDateTime(assignment.unassignedAt)}`
                              : formatLabel(assignment.status)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ui-state">No technician assigned yet.</p>
                  )}
                </Panel>

                <InspectionPanel workOrderId={workOrder.id} canInspect={can("inspect")} />

                <div className="ui-grid">
                  <EvidencePanel workOrderId={workOrder.id} canUpload={can("upload")} />
                  <MaterialsPanel
                    workOrderId={workOrder.id}
                    canRecord={can("recordMaterials") && user.role !== "DISPATCHER"}
                  />
                </div>

                <ReportPanel workOrder={workOrder} />
              </>
            )}

            {isOffice && <AuditPanel workOrderId={workOrder.id} />}

            {editing && (
              <Modal title="Edit work order" onClose={() => setEditing(false)}>
                <WorkOrderForm
                  initial={workOrder}
                  pending={save.isPending}
                  onSubmit={({ siteId: _site, ...payload }) =>
                    save.mutate({ ...payload, version: workOrder.version ?? 0 })
                  }
                />
              </Modal>
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export default WorkOrderDetailsPage;
