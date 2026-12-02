import type { TechnicianAvailabilityStatus } from "../api/dispatch-api";

export const AVAILABILITY_LABELS: Record<TechnicianAvailabilityStatus, string> = {
  AVAILABLE: "Available",
  BUSY: "Busy",
  ON_JOB: "On job",
  UNSCHEDULED: "Unscheduled",
};

// Required skills this person does not hold.
export const lacking = (required: string[], held: string[]) => {
  const have = new Set(held.map((skill) => skill.toLowerCase()));
  return required.filter((skill) => !have.has(skill.toLowerCase()));
};
