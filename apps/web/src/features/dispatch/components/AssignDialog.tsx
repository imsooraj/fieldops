import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import Button from "../../../components/ui/Button";
import { Badge, Modal, QueryState } from "../../../components/ui/Page";
import { showToast } from "../../../components/ui/toast";
import { formatDateTime, toLocalInput } from "../../../lib/format";
import type { WorkOrderAssignmentDTO, WorkOrderDTO } from "../../work-orders/types/work-order";
import type { TechnicianAvailabilityDTO } from "../api/dispatch-api";
import { useAssignTechnician } from "../hooks/useAssignTechnician";
import { useTechnicianAvailability } from "../hooks/useDispatchData";
import { useUpdateWorkOrderAssignment } from "../hooks/useUpdateWorkOrderAssignment";

const HOUR_MS = 3_600_000;

const LABELS = {
  AVAILABLE: "Available",
  BUSY: "Busy",
  ON_JOB: "On job",
  UNSCHEDULED: "Has undated jobs",
} as const;

const shift = (local: string, ms: number) =>
  toLocalInput(new Date(new Date(local).getTime() + ms).toISOString());

function missingSkills(required: string[], held: string[]) {
  const have = new Set(held.map((skill) => skill.toLowerCase()));

  return required.filter((skill) => !have.has(skill.toLowerCase()));
}

function detail(technician: TechnicianAvailabilityDTO, missing: string[]) {
  const conflict = technician.conflicts[0];

  if (technician.availability !== "AVAILABLE") {
    if (conflict) return `Clashes with ${conflict.workOrderTitle}`;
    if (technician.currentJob) return `Working on ${technician.currentJob.title}`;
    return "Add dates to their other jobs first";
  }

  const jobs = technician.workload.activeAssignments;
  const load = `${jobs} active job${jobs === 1 ? "" : "s"}`;

  return missing.length ? `${load} · Missing skills: ${missing.join(", ")}` : load;
}

// Assigns the job being viewed, so the dispatcher never has to find it again.
// With `current`, it changes that assignment's technician or time instead.
export default function AssignDialog({
  workOrder,
  current,
  onClose,
}: {
  workOrder: WorkOrderDTO;
  current?: WorkOrderAssignmentDTO;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [initial] = useState(() => {
    const from = toLocalInput(current?.scheduledStart ?? workOrder.scheduledStart);
    const to = toLocalInput(current?.scheduledEnd ?? workOrder.scheduledEnd);

    return { start: from, end: to || (from ? shift(from, HOUR_MS) : "") };
  });
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [technicianId, setTechnicianId] = useState(current?.technicianId ?? "");
  const [openedAt] = useState(() => Date.now());
  const create = useAssignTechnician();
  const update = useUpdateWorkOrderAssignment();
  const assign = current ? update : create;

  const valid = Boolean(start && end) && new Date(end) > new Date(start);
  const window = valid
    ? { start: new Date(start).toISOString(), end: new Date(end).toISOString() }
    : { start: "", end: "" };
  const availability = useTechnicianAvailability(
    window.start,
    window.end,
    valid,
    current ? workOrder.id : undefined
  );

  const required = workOrder.requiredSkills ?? [];
  // Assignable people first, then the best skill match, then the lightest load.
  const technicians = [...(availability.data ?? [])].sort(
    (a, b) =>
      Number(b.availability === "AVAILABLE") - Number(a.availability === "AVAILABLE") ||
      missingSkills(required, a.skills).length - missingSkills(required, b.skills).length ||
      a.workload.activeAssignments - b.workload.activeAssignments
  );
  // A choice stops counting if a new time makes that person unavailable.
  const selected = technicians.find(
    (t) => t.id === technicianId && t.availability === "AVAILABLE"
  );

  const reassigning = Boolean(current && selected && selected.id !== current.technicianId);
  const changed = !current || reassigning || start !== initial.start || end !== initial.end;
  const action = !selected
    ? current
      ? "Save changes"
      : "Assign"
    : !current
      ? `Assign ${selected.name}`
      : reassigning
        ? `Reassign to ${selected.name}`
        : "Save new time";
  const title = current ? "Reassign / reschedule" : "Assign technician";

  // Moving the start keeps the visit the same length.
  const changeStart = (value: string) => {
    if (value) {
      const length = valid ? new Date(end).getTime() - new Date(start).getTime() : HOUR_MS;
      setEnd(shift(value, length));
    }
    setStart(value);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !valid || !changed) return;

    try {
      const payload = {
        technicianId: selected.id,
        scheduledStart: window.start,
        scheduledEnd: window.end,
      };

      if (current) {
        await update.mutateAsync({
          workOrderId: workOrder.id,
          assignmentId: current.id,
          payload: { ...payload, expectedStatus: "ASSIGNED" },
        });
      } else {
        await create.mutateAsync({ workOrderId: workOrder.id, payload });
      }
    } catch {
      // Shown in the dialog; someone else may have booked the technician meanwhile.
      void availability.refetch();
      return;
    }

    showToast(
      current && !reassigning ? "Visit time updated" : `Assigned to ${selected.name}`
    );
    for (const key of ["audit", "schedule", "route-plan"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
    onClose();
  };

  return (
    <Modal title={title} onClose={onClose}>
      <form className="ui-form" onSubmit={submit}>
        <p className="assign-job">
          <strong>{workOrder.title}</strong>
          <span className="ui-sub">
            {workOrder.site?.name}
            {required.length > 0 && ` · Needs ${required.join(", ")}`}
          </span>
        </p>

        <div className="assign-times">
          <div className="ui-field">
            <label htmlFor="assign-start">Visit starts</label>
            <input
              id="assign-start"
              type="datetime-local"
              required
              value={start}
              onChange={(event) => changeStart(event.target.value)}
            />
          </div>
          <div className="ui-field">
            <label htmlFor="assign-end">Visit ends</label>
            <input
              id="assign-end"
              type="datetime-local"
              required
              min={start || undefined}
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </div>
        </div>

        {start && end && !valid && (
          <p className="ui-field-error" role="alert">
            The end must be later than the start.
          </p>
        )}
        {valid && new Date(start).getTime() < openedAt && (
          <p className="ui-notice">
            This visit starts in the past ({formatDateTime(window.start)}). Check the time.
          </p>
        )}

        <fieldset className="assign-technicians">
          <legend>Technician</legend>
          {!valid ? (
            <p className="ui-state">Choose the visit time to see who is free.</p>
          ) : (
            <QueryState query={availability}>
              {technicians.length === 0 && <p className="ui-state">No active technicians.</p>}
              {technicians.map((technician) => {
                const free = technician.availability === "AVAILABLE";

                return (
                  <label key={technician.id} className={free ? undefined : "is-unavailable"}>
                    <input
                      type="radio"
                      name="technician"
                      value={technician.id}
                      disabled={!free}
                      checked={selected?.id === technician.id}
                      onChange={() => setTechnicianId(technician.id)}
                    />
                    <span>
                      <strong>{technician.name}</strong>
                      <small className="ui-sub">
                        {technician.id === current?.technicianId && "Currently assigned · "}
                        {detail(technician, missingSkills(required, technician.skills))}
                      </small>
                    </span>
                    <Badge value={LABELS[technician.availability]} tone={free ? "active" : "warning"} />
                  </label>
                );
              })}
            </QueryState>
          )}
        </fieldset>

        {assign.isError && (
          <p className="ui-field-error" role="alert">
            {assign.error instanceof Error ? assign.error.message : "Unable to assign this job."}
          </p>
        )}

        <div className="ui-form-actions assign-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!selected || !changed || assign.isPending || availability.isFetching}>
            {assign.isPending ? "Saving…" : action}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
