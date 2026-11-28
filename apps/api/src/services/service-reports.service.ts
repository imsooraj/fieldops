
import {
  Prisma,
  WorkOrderStatus,
  AssignmentStatus,
} from "../generated/prisma/client.js";
import { prisma } from "../config/database.js";

import { AppError } from "../errors/app-error.js";
import type { CreateServiceReportInput } from "../validators/service-reports.validator.js";

import { canTransitionWorkOrderStatus } from "../utils/work-order-workflow.js";
import { canRolePerformWorkOrderTransition } from "../utils/work-order-authorization.js";
import { randomUUID } from "node:crypto";
import { createAuditLog } from "./audit-logs.service.js";
import { broadcastWorkOrderChange, findUserIdsByRole, notifyUsers } from "./notify.service.js";
import { storage } from "../storage/storage.js";
import { detectMimeType } from "../utils/file-type.js";

interface CreateServiceReportServiceInput {
  workOrderId: string;
  organizationId: string;
  technicianId: string;
  role: string;
  report: CreateServiceReportInput;
}

interface GetServiceReportsInput {
  workOrderId: string;
  organizationId: string;
  userId: string;
  role: string;
}


export async function createServiceReport(
  tx: Prisma.TransactionClient,
  input: CreateServiceReportServiceInput
) {
  try {
    // 1. Find the work order inside the authenticated organization.
    const workOrder = await tx.workOrder.findFirst({
      where: {
        id: input.workOrderId,
        site: {
          customer: {
            organizationId: input.organizationId,
          },
        },
      },
      select: {
        id: true,
        status: true,
        title: true,
      },
    });

    if (!workOrder) {
      throw new AppError(
        "Work order not found",
        404,
        "WORK_ORDER_NOT_FOUND"
      );
    }

    // 2. Verify that this technician has an active assignment.
    const assignment = await tx.assignment.findFirst({
      where: {
        workOrderId: workOrder.id,
        technicianId: input.technicianId,
        status: {
          in: [
            AssignmentStatus.ACCEPTED,
            AssignmentStatus.IN_PROGRESS,
            AssignmentStatus.COMPLETED,
          ],
        },
        unassignedAt: null,
        workOrder: {
          site: {
            customer: {
              organizationId: input.organizationId,
            },
          },
        },
      },
      select: {
        id: true,
      },
    });

    if (!assignment) {
  throw new AppError(
    "You are not assigned to this work order",
    403,
    "WORK_ORDER_ASSIGNMENT_REQUIRED"
  );
}

// ADD INSPECTION VALIDATION HERE
const submittedInspection = await tx.inspection.findFirst({
  where: {
    workOrderId: workOrder.id,
    technicianId: input.technicianId,
    status: "SUBMITTED",
    workOrder: {
      site: {
        customer: {
          organizationId: input.organizationId,
        },
      },
    },
  },
  select: {
    id: true,
  },
});

// Inspections are mandatory once the organization has a published checklist.
const publishedTemplates = await tx.checklistTemplate.count({
  where: { organizationId: input.organizationId, status: "PUBLISHED" },
});

if (!submittedInspection && publishedTemplates > 0) {
  throw new AppError(
    "Submit an inspection before submitting the service report",
    409,
    "INSPECTION_REQUIRED"
  );
}

// Continue with existing workflow validation
const nextStatus = WorkOrderStatus.SUBMITTED;

    const isValidTransition = canTransitionWorkOrderStatus(
      workOrder.status,
      nextStatus
    );

    if (!isValidTransition) {
      throw new AppError(
        "Work order must be completed before submitting a report",
        409,
        "INVALID_WORK_ORDER_TRANSITION"
      );
    }

    // 4. Validate the technician's permission.
    const isAuthorized = canRolePerformWorkOrderTransition(
      input.role,
      workOrder.status,
      nextStatus
    );

    if (!isAuthorized) {
      throw new AppError(
        "You are not authorized to submit this report",
        403,
        "WORK_ORDER_TRANSITION_FORBIDDEN"
      );
    }

    // 5. Calculate the next report version.
    const latestReport = await tx.serviceReport.aggregate({
      where: {
        workOrderId: workOrder.id,
      },
      _max: {
        version: true,
      },
    });

    const nextVersion = (latestReport._max.version ?? 0) + 1;

    // 6. Update status only if it is still COMPLETED.
    const updateResult = await tx.workOrder.updateMany({
      where: {
        id: workOrder.id,
        status: WorkOrderStatus.COMPLETED,
        site: {
          customer: {
            organizationId: input.organizationId,
          },
        },
      },
      data: {
        status: nextStatus,
      },
    });

    if (updateResult.count === 0) {
      throw new AppError(
        "Work order status changed. Please refresh and try again.",
        409,
        "WORK_ORDER_STATUS_CONFLICT"
      );
    }

    let serviceReport;

try {
  serviceReport = await tx.serviceReport.create({
    data: {
      workOrderId: workOrder.id,
      technicianId: input.technicianId,
      version: nextVersion,
      notes: input.report.notes,
      diagnosis: input.report.diagnosis || null,
      correctiveAction: input.report.correctiveAction || null,
    },
    include: {
      technician: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
} catch (error) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    throw new AppError(
      "A report version already exists. Please refresh and try again.",
      409,
      "SERVICE_REPORT_VERSION_CONFLICT"
    );
  }

  throw error;
}

    // 7a. Link the evidence collected so far to this report version.
    await tx.attachment.updateMany({
      where: { workOrderId: workOrder.id, serviceReportId: null },
      data: { serviceReportId: serviceReport.id },
    });

    // 7b. Persist the captured signature.
    if (input.report.signature) {
      const { signerName, signerRole, dataUrl } = input.report.signature;
      const image = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");

      if (detectMimeType(image) !== "image/png") {
        throw new AppError("Signature must be a PNG image", 400, "INVALID_SIGNATURE");
      }

      const storageKey = `${input.organizationId}/${workOrder.id}/signature-${randomUUID()}.png`;
      await storage().put(storageKey, image, "image/png");

      await tx.signature.create({
        data: {
          serviceReportId: serviceReport.id,
          capturedById: input.technicianId,
          signerName,
          signerRole,
          storageKey,
        },
      });
    }

    await notifyUsers(tx, {
      userIds: await findUserIdsByRole(tx, input.organizationId, ["MANAGER"]),
      type: "SERVICE_REPORT_SUBMITTED",
      message: `A report for "${workOrder.title}" is waiting for review`,
      data: { workOrderId: workOrder.id },
    });
    await broadcastWorkOrderChange(tx, input.organizationId, workOrder.id);

    // 8. Create an audit record for report submission.
    await createAuditLog(tx, {
      organizationId: input.organizationId,
      actorId: input.technicianId,
      workOrderId: workOrder.id,
      action: "SERVICE_REPORT_SUBMITTED",
      entityType: "SERVICE_REPORT",
      entityId: serviceReport.id,
      metadata: {
        workOrderId: workOrder.id,
        reportVersion: nextVersion,
        previousStatus: workOrder.status,
        newStatus: nextStatus,
      },
    });

    return {
      serviceReport,
      workOrderStatus: nextStatus,
    };
  } catch (error) {
    console.error("Failed to create service report:", error);
    throw error;
  }
}

async function validateReportAccess(
  input: GetServiceReportsInput
): Promise<void> {
  try {
    const workOrder = await prisma.workOrder.findFirst({
      where: {
        id: input.workOrderId,
        site: {
          customer: {
            organizationId: input.organizationId,
          },
        },
      },
      select: { id: true },
    });

    if (!workOrder) {
      throw new AppError(
        "Work order not found",
        404,
        "WORK_ORDER_NOT_FOUND"
      );
    }

    // Technicians can view reports only for work orders
    // assigned to them, including historical assignments.
    if (input.role === "TECHNICIAN") {
      const assignment = await prisma.assignment.findFirst({
        where: {
          workOrderId: input.workOrderId,
          technicianId: input.userId,
        },
        select: { id: true },
      });

      if (!assignment) {
        throw new AppError(
          "You are not authorized to view these reports",
          403,
          "REPORT_ACCESS_FORBIDDEN"
        );
      }
    }
  } catch (error) {
    console.error("Failed to validate report access:", error);
    throw error;
  }
}

export async function getServiceReports(
  input: GetServiceReportsInput
) {
  try {
    await validateReportAccess(input);

    const reports = await prisma.serviceReport.findMany({
      where: {
        workOrderId: input.workOrderId,
      },
      include: {
        reviews: { include: { reviewer: { select: { id: true, name: true } } } },
        signatures: {
          select: { id: true, signerName: true, signerRole: true, signedAt: true },
        },
        attachments: { select: { id: true, fileName: true, mimeType: true } },
        technician: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: {
        version: "desc",
      },
    });

    return reports;
  } catch (error) {
    console.error("Failed to fetch service reports:", error);
    throw error;
  }
}

export async function getServiceReportById(
  input: GetServiceReportsInput & {
    reportId: string;
  }
) {
  try {
    await validateReportAccess(input);

    const report = await prisma.serviceReport.findFirst({
      where: {
        id: input.reportId,
        workOrderId: input.workOrderId,
        workOrder: {
          site: {
            customer: {
              organizationId: input.organizationId,
            },
          },
        },
      },
      include: {
        reviews: { include: { reviewer: { select: { id: true, name: true } } } },
        signatures: {
          select: { id: true, signerName: true, signerRole: true, signedAt: true },
        },
        attachments: { select: { id: true, fileName: true, mimeType: true } },
        technician: {
          select: {
            id: true,
            name: true,
          },
        },
        workOrder: {
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
      },
    });

    if (!report) {
      throw new AppError(
        "Service report not found",
        404,
        "SERVICE_REPORT_NOT_FOUND"
      );
    }

    return report;
  } catch (error) {
    console.error("Failed to fetch service report:", error);
    throw error;
  }
}
