import { formatDateTime, formatLabel } from "../../../lib/format";
import type { WorkOrderDTO } from "../../work-orders/types/work-order";
import type { DirectoryTechnician } from "../api/technician-directory-api";
import { AvailabilityBadge, Avatar } from "./technician-display";
import { lacking } from "./technician-labels";

const NEARBY_MS = 24 * 60 * 60 * 1000;

type Props = {
  workOrder?: WorkOrderDTO;
  start: string;
  end: string;
  windowIso: { start: string; end: string };
  onScheduleChange: (field: "start" | "end", value: string) => void;
  technician?: DirectoryTechnician;
  checking: boolean;
  onClearTechnician: () => void;
  canAssign: boolean;
  assigning: boolean;
  onAssign: () => void;
};

// Jobs within a day of the requested window, so tight turnarounds are visible.
function nearby(technician: DirectoryTechnician, window: { start: string; end: string }) {
  const from = new Date(window.start).getTime() - NEARBY_MS;
  const to = new Date(window.end).getTime() + NEARBY_MS;

  return technician.assignments.filter(
    (job) =>
      job.scheduledStart &&
      job.scheduledEnd &&
      new Date(job.scheduledStart).getTime() < to &&
      new Date(job.scheduledEnd).getTime() > from
  );
}

export default function AssignmentPanel(props: Props) {
  const { workOrder, technician, start, end, windowIso } = props;
  const valid = Boolean(windowIso.start && windowIso.end);
  const conflicts = new Set(technician?.conflicts.map((c) => c.assignmentId));
  const jobs = technician && valid ? nearby(technician, windowIso) : [];
  const missing = technician ? lacking(workOrder?.requiredSkills ?? [], technician.skills) : [];

  return (
    <section className="assign-panel" aria-label="Assign technician">
      <div className="assign-row">
        <div className="assign-job-summary">
          <span>Selected work order</span>
          {workOrder ? (
            <>
              <strong title={workOrder.title}>{workOrder.title}</strong>
              <small>
                #{workOrder.id.slice(0, 8)} · {formatLabel(workOrder.status)}
                {workOrder.requiredSkills?.length
                  ? ` · Needs ${workOrder.requiredSkills.join(", ")}`
                  : ""}
              </small>
            </>
          ) : (
            <small>Choose one from the unassigned list.</small>
          )}
        </div>

        <div className="dispatch-field">
          <label htmlFor="dispatch-start">Scheduled start</label>
          <input
            id="dispatch-start"
            type="datetime-local"
            value={start}
            onChange={(event) => props.onScheduleChange("start", event.target.value)}
          />
        </div>
        <div className="dispatch-field">
          <label htmlFor="dispatch-end">Scheduled end</label>
          <input
            id="dispatch-end"
            type="datetime-local"
            value={end}
            min={start || undefined}
            onChange={(event) => props.onScheduleChange("end", event.target.value)}
          />
        </div>

        <div className="assign-confirm">
          <div className="assign-choice" aria-live="polite">
            {technician ? (
              <>
                <Avatar name={technician.name} />
                <span>
                  <strong>{technician.name}</strong>
                  <AvailabilityBadge status={technician.availability} />
                </span>
                <button type="button" className="tech-link" onClick={props.onClearTechnician}>
                  Clear
                </button>
              </>
            ) : (
              <small>{props.checking ? "Checking…" : "No technician selected"}</small>
            )}
          </div>
          <button
            type="button"
            className="dispatch-assign-button"
            disabled={!props.canAssign || props.assigning}
            onClick={props.onAssign}
          >
            {props.assigning ? "Assigning..." : "Assign work order"}
          </button>
        </div>
      </div>

      {start && end && !valid && (
        <p className="dispatch-validation-message" role="alert">
          End time must be later than start time.
        </p>
      )}
      {technician && !workOrder && (
        <p className="dispatch-validation-message">Select a work order to assign.</p>
      )}

      {technician && (
        <div className="assign-context">
          <p>
            <strong>Skills:</strong> {technician.skills.join(", ") || "None recorded"}
            {missing.length > 0 && <em> · Missing {missing.join(", ")} (you can still assign)</em>}
          </p>
          {technician.availability !== "AVAILABLE" && (
            <p className="dispatch-validation-message" role="alert">
              {technician.name} is no longer available for this time. Choose someone else.
            </p>
          )}
          <div>
            <strong>Nearby jobs:</strong>
            {jobs.length === 0 ? (
              <span> none within a day of this visit.</span>
            ) : (
              <ul>
                {jobs.map((job) => (
                  <li
                    key={job.assignmentId}
                    className={conflicts.has(job.assignmentId) ? "is-conflict" : undefined}
                  >
                    {conflicts.has(job.assignmentId) && "Conflict: "}
                    {job.workOrderTitle} · {formatDateTime(job.scheduledStart)} –{" "}
                    {formatDateTime(job.scheduledEnd)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {!technician && (
        <p className="dispatch-form-note">The server checks the schedule again when you assign.</p>
      )}
    </section>
  );
}
