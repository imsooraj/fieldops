
import { apiRequest } from "../../../lib/api-client";
import type { WorkOrderDTO } from "../../work-orders/types/work-order";

export type TechnicianDTO = {
  id: string;
  name: string;
  email: string;
  status: string;
};

type UsersResponse = {
  success: boolean;
  message: string;
  data: TechnicianDTO[];
  pagination: {
    totalRecords: number;
    currentPage: number;
    pageSize: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

type WorkOrdersResponse = {
  data: WorkOrderDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
};

export type TechnicianAvailabilityStatus =
  | "AVAILABLE"
  | "BUSY"
  | "ON_JOB"
  | "UNSCHEDULED";

export type TechnicianAssignmentDTO = {
  assignmentId: string;
  workOrderId: string;
  workOrderTitle: string;
  status: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
};

export type TechnicianAvailabilityDTO = {
  id: string;
  name: string;
  email: string;
  availability: TechnicianAvailabilityStatus;
  skills: string[];
  workload: {
    activeAssignments: number;
    conflictingAssignments: number;
    unscheduledAssignments: number;
  };
  currentJob: {
    workOrderId: string;
    title: string;
  } | null;
  conflicts: TechnicianAssignmentDTO[];
  unscheduledAssignments: TechnicianAssignmentDTO[];
};

type TechnicianAvailabilityResponse = {
  success: boolean;
  message: string;
  data: TechnicianAvailabilityDTO[];
  meta: {
    start: string;
    end: string;
    totalTechnicians: number;
  };
};

export type AssignWorkOrderDTO = {
  technicianId: string;
  scheduledStart: string;
  scheduledEnd: string;
};

export type AssignmentResponse = {
  success: boolean;
  message: string;
  data: {
    warnings?: string[];
    assignment: {
      id: string;
      technicianId: string;
    };
    workOrder: {
      id: string;
      title: string;
      previousStatus: string;
      status: string;
    };
  };
};

const SCHEDULED_STATUSES = [
  "ASSIGNED",
  "ACCEPTED",
  "IN_PROGRESS",
  "ON_HOLD",
  "REWORK",
] as const;

export async function getTechnicians(): Promise<TechnicianDTO[]> {
  try {
    const response = await apiRequest<UsersResponse>(
      "/api/v1/users?role=TECHNICIAN&page=1&limit=100"
    );

    return response.data;
  } catch (error) {
    console.error("Failed to fetch technicians:", error);
    throw error;
  }
}

export async function getTechnicianAvailability(
  start: string,
  end: string
): Promise<TechnicianAvailabilityDTO[]> {
  try {
    const params = new URLSearchParams({ start, end });

    const response =
      await apiRequest<TechnicianAvailabilityResponse>(
        `/api/v1/technicians/availability?${params.toString()}`
      );

    return response.data;
  } catch (error) {
    console.error("Failed to fetch technician availability:", error);
    throw error;
  }
}

export async function getUnassignedWorkOrders(): Promise<WorkOrderDTO[]> {
  try {
    const [createdResponse, reopenedResponse] = await Promise.all([
      apiRequest<WorkOrdersResponse>(
        "/api/v1/work-orders?status=CREATED&page=1&limit=100"
      ),
      apiRequest<WorkOrdersResponse>(
        "/api/v1/work-orders?status=REOPENED&page=1&limit=100"
      ),
    ]);

    return [
      ...createdResponse.data,
      ...reopenedResponse.data,
    ];
  } catch (error) {
    console.error("Failed to fetch unassigned work orders:", error);
    throw error;
  }
}

export async function getScheduledWorkOrders(): Promise<WorkOrderDTO[]> {
  try {
    const responses = await Promise.all(
      SCHEDULED_STATUSES.map((status) =>
        apiRequest<WorkOrdersResponse>(
          `/api/v1/work-orders?status=${status}&page=1&limit=100`
        )
      )
    );

    const workOrdersById = new Map<string, WorkOrderDTO>();

    for (const response of responses) {
      for (const workOrder of response.data) {
        workOrdersById.set(workOrder.id, workOrder);
      }
    }

    return Array.from(workOrdersById.values());
  } catch (error) {
    console.error("Failed to fetch scheduled work orders:", error);
    throw error;
  }
}

export async function assignTechnician(
  workOrderId: string,
  payload: AssignWorkOrderDTO
): Promise<AssignmentResponse> {
  try {
    return await apiRequest<AssignmentResponse>(
      `/api/v1/work-orders/${workOrderId}/assignments`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  } catch (error) {
    console.error("Failed to assign technician:", error);
    throw error;
  }
}


export type UpdateWorkOrderAssignmentDTO = {
  technicianId?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
};

export type UpdateAssignmentResponse = {
  success: boolean;
  message: string;
  data: {
    assignment: {
      id: string;
      technicianId: string;
    };
    workOrder: {
      id: string;
      title: string;
      status: string;
    };
    reassigned: boolean;
  };
};

export async function updateWorkOrderAssignment(
  workOrderId: string,
  assignmentId: string,
  payload: UpdateWorkOrderAssignmentDTO
): Promise<UpdateAssignmentResponse> {
  try {
    return await apiRequest<UpdateAssignmentResponse>(
      `/api/v1/work-orders/${workOrderId}/assignments/${assignmentId}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  } catch (error) {
    console.error("Failed to update work-order assignment:", error);
    throw error;
  }
}

