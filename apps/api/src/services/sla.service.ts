
import { prisma } from "../config/database.js";
import { AppError } from "../errors/app-error.js";
import { createAuditLog } from "./audit-logs.service.js";

import type {
  UpsertSLAPolicyInput,
  UpdateSLAPolicyStatusInput,
} from "../validators/sla.validator.js";

export async function getSLAPolicies(organizationId: string) {
  try {
    return await prisma.sLAPolicy.findMany({
      where: { organizationId },
      orderBy: { priority: "asc" },
    });
  } catch (error) {
    console.error("Failed to fetch SLA policies:", error);
    throw error;
  }
}

export async function upsertSLAPolicy(input: {
  organizationId: string;
  actorId: string;
  data: UpsertSLAPolicyInput;
}) {
  try {
    if (
      input.data.responseTargetMinutes >
      input.data.resolutionTargetMinutes
    ) {
      throw new AppError(
        "Response target cannot exceed resolution target",
        400,
        "INVALID_SLA_TARGETS"
      );
    }

    return await prisma.$transaction(async (tx) => {
      const policy = await tx.sLAPolicy.upsert({
        where: {
          organizationId_priority: {
            organizationId: input.organizationId,
            priority: input.data.priority,
          },
        },
        create: {
          organizationId: input.organizationId,
          priority: input.data.priority,
          responseTargetMinutes: input.data.responseTargetMinutes,
          resolutionTargetMinutes:
            input.data.resolutionTargetMinutes,
        },
        update: {
          responseTargetMinutes: input.data.responseTargetMinutes,
          resolutionTargetMinutes:
            input.data.resolutionTargetMinutes,
          isActive: true,
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "SLA_POLICY_UPSERTED",
        entityType: "SLA_POLICY",
        entityId: policy.id,
        metadata: {
          priority: policy.priority,
          responseTargetMinutes: policy.responseTargetMinutes,
          resolutionTargetMinutes: policy.resolutionTargetMinutes,
          isActive: policy.isActive,
        },
      });

      return policy;
    });
  } catch (error) {
    console.error("Failed to save SLA policy:", error);
    throw error;
  }
}

export async function updateSLAPolicyStatus(input: {
  organizationId: string;
  actorId: string;
  policyId: string;
  data: UpdateSLAPolicyStatusInput;
}) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existingPolicy = await tx.sLAPolicy.findFirst({
        where: {
          id: input.policyId,
          organizationId: input.organizationId,
        },
      });

      if (!existingPolicy) {
        throw new AppError(
          "SLA policy not found",
          404,
          "SLA_POLICY_NOT_FOUND"
        );
      }

      const policy = await tx.sLAPolicy.update({
        where: { id: existingPolicy.id },
        data: {
          isActive: input.data.isActive,
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.data.isActive
          ? "SLA_POLICY_ACTIVATED"
          : "SLA_POLICY_DEACTIVATED",
        entityType: "SLA_POLICY",
        entityId: policy.id,
        metadata: {
          priority: policy.priority,
          isActive: policy.isActive,
        },
      });

      return policy;
    });
  } catch (error) {
    console.error("Failed to update SLA policy status:", error);
    throw error;
  }
}
