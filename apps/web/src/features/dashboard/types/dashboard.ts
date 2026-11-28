import type { WorkOrderStatus } from "../../work-orders/types/work-order";

export type DashboardWorkOrder = {
  id: string;
  title: string;
  status: WorkOrderStatus;
  priority: string;
  createdAt: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  site: { name: string; customer: { name: string } };
};

export interface DashboardSummary {
  role: string;
  totalWorkOrders: number;
  overdueCount: number;
  upcomingCount: number;
  inProgressCount: number;
  pendingReviewCount: number;
  statusCounts: Partial<Record<WorkOrderStatus, number>>;
  overdueWorkOrders: DashboardWorkOrder[];
  upcomingWorkOrders: DashboardWorkOrder[];
  recentWorkOrders: DashboardWorkOrder[];
  recentActivity: {
    id: string;
    action: string;
    createdAt: string;
    actor: { name: string } | null;
    workOrder: { id: string; title: string } | null;
  }[];
}

export interface DashboardSummaryResponse {
  success: boolean;
  message: string;
  data: DashboardSummary;
}
