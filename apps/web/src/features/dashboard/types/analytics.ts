export type Analytics = {
  periodDays: number;
  overdueCount: number;
  statusDistribution: { label: string; count: number }[];
  priorityDistribution: { label: string; count: number }[];
  sla: {
    resolutionCompliancePercent: number | null;
    responseCompliancePercent: number | null;
    breached: number;
    trend: { week: string; total: number; breached: number; compliancePercent: number }[];
  };
  technicians: {
    technicianId: string;
    name: string;
    active: number;
    completed: number;
    rework: number;
    averageResolutionHours: number | null;
  }[];
};

export const PERIODS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
] as const;
