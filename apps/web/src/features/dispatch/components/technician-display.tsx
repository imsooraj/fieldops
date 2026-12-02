import type { TechnicianAvailabilityStatus } from "../api/dispatch-api";
import { AVAILABILITY_LABELS } from "./technician-labels";

export function AvailabilityBadge({ status }: { status: TechnicianAvailabilityStatus }) {
  return (
    <span className={`dispatch-availability-badge status-${status.toLowerCase()}`}>
      <span className="dispatch-status-dot" />
      {AVAILABILITY_LABELS[status]}
    </span>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

  return (
    <span className="dispatch-technician-avatar" aria-hidden="true">
      {initials}
    </span>
  );
}
