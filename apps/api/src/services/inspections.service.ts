
import { prisma } from "../config/database.js";

import {
    AssignmentStatus,
    ChecklistResponseType,
    ChecklistTemplateStatus,
    InspectionStatus,
    Prisma,
    WorkOrderStatus,
} from "../generated/prisma/client.js";

import { AppError } from "../errors/app-error.js";
import { createAuditLog } from "./audit-logs.service.js";

import { assertWorkOrderAccess } from "../utils/scope.js";
import { inTransaction } from "../utils/transaction.js";
import type { AuthContext } from "../types/auth.types.js";
import { findUserIdsByRole, notifyUsers } from "./notify.service.js";
import type {
    StartInspectionInput,
    SaveInspectionResultInput,
} from "../validators/inspections.validator.js";

interface InspectionActor {
    workOrderId: string;
    organizationId: string;
    technicianId: string;
}

interface StartInspectionServiceInput extends InspectionActor {
    input: StartInspectionInput;
}

interface SaveInspectionResultServiceInput extends InspectionActor {
    inspectionId: string;
    itemId: string;
    input: SaveInspectionResultInput;
}

interface SubmitInspectionServiceInput extends InspectionActor {
    inspectionId: string;
    escalationNote?: string;
}

// ======================================================
// SHARED ACCESS VALIDATION
// ======================================================

async function getAssignedWorkOrder(
    tx: Prisma.TransactionClient,
    input: InspectionActor
) {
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
            title: true,
            status: true,
        },
    });

    if (!workOrder) {
        throw new AppError(
            "Work order not found",
            404,
            "WORK_ORDER_NOT_FOUND"
        );
    }

    const assignment = await tx.assignment.findFirst({
        where: {
            workOrderId: workOrder.id,
            technicianId: input.technicianId,
            unassignedAt: null,
            status: {
                in: [
                    AssignmentStatus.ACCEPTED,
                    AssignmentStatus.IN_PROGRESS,
                ],
            },
        },
        select: {
            id: true,
            status: true,
        },
    });

    if (!assignment) {
        throw new AppError(
            "You are not actively assigned to this work order",
            403,
            "WORK_ORDER_ASSIGNMENT_REQUIRED"
        );
    }

    if (workOrder.status !== WorkOrderStatus.IN_PROGRESS) {
        throw new AppError(
            "The work order must be in progress before performing an inspection",
            409,
            "WORK_ORDER_NOT_IN_PROGRESS"
        );
    }

    return { workOrder, assignment };
}

async function getOwnedInspection(
    tx: Prisma.TransactionClient,
    input: InspectionActor & { inspectionId: string }
) {
    const inspection = await tx.inspection.findFirst({
        where: {
            id: input.inspectionId,
            workOrderId: input.workOrderId,
            technicianId: input.technicianId,
            workOrder: {
                site: {
                    customer: {
                        organizationId: input.organizationId,
                    },
                },
            },
        },
        include: {
            template: {
                include: {
                    items: {
                        orderBy: [
                            { sortOrder: "asc" },
                            { id: "asc" },
                        ],
                    },
                },
            },
            results: true,
        },
    });

    if (!inspection) {
        throw new AppError(
            "Inspection not found",
            404,
            "INSPECTION_NOT_FOUND"
        );
    }

    return inspection;
}

// ======================================================
// RESPONSE VALIDATION
// ======================================================

function validateChecklistResponse(
    responseType: ChecklistResponseType,
    response: unknown,
    minValue: number | null,
    maxValue: number | null
): void {
    switch (responseType) {
        case ChecklistResponseType.YES_NO: {
            if (typeof response !== "boolean") {
                throw new AppError(
                    "Response must be true or false",
                    400,
                    "INVALID_CHECKLIST_RESPONSE"
                );
            }

            return;
        }

        case ChecklistResponseType.PASS_FAIL: {
            if (response !== "PASS" && response !== "FAIL") {
                throw new AppError(
                    'Response must be either "PASS" or "FAIL"',
                    400,
                    "INVALID_CHECKLIST_RESPONSE"
                );
            }

            return;
        }

        case ChecklistResponseType.TEXT: {
            if (
                typeof response !== "string" ||
                response.trim().length === 0
            ) {
                throw new AppError(
                    "Response must be a non-empty text value",
                    400,
                    "INVALID_CHECKLIST_RESPONSE"
                );
            }

            if (response.length > 5000) {
                throw new AppError(
                    "Text response cannot exceed 5000 characters",
                    400,
                    "INVALID_CHECKLIST_RESPONSE"
                );
            }

            return;
        }

        case ChecklistResponseType.NUMBER: {
            if (
                typeof response !== "number" ||
                !Number.isFinite(response)
            ) {
                throw new AppError(
                    "Response must be a valid number",
                    400,
                    "INVALID_CHECKLIST_RESPONSE"
                );
            }

            if (minValue !== null && response < minValue) {
                throw new AppError(
                    `Value must be at least ${minValue}`,
                    400,
                    "CHECKLIST_VALUE_BELOW_MINIMUM"
                );
            }

            if (maxValue !== null && response > maxValue) {
                throw new AppError(
                    `Value must not exceed ${maxValue}`,
                    400,
                    "CHECKLIST_VALUE_ABOVE_MAXIMUM"
                );
            }

            return;
        }

        case ChecklistResponseType.PHOTO: {
            if (
                typeof response !== "object" ||
                response === null ||
                Array.isArray(response) ||
                typeof (response as Record<string, unknown>).attachmentId !== "string"
            ) {
                throw new AppError(
                    "Photo response must contain an attachmentId",
                    400,
                    "INVALID_PHOTO_RESPONSE"
                );
            }
            return;
        }

        default: {
            throw new AppError(
                "Unsupported checklist response type",
                400,
                "UNSUPPORTED_CHECKLIST_RESPONSE"
            );
        }
    }
}

// ======================================================
// START INSPECTION
// ======================================================

export async function startInspection({
    workOrderId,
    organizationId,
    technicianId,
    input,
}: StartInspectionServiceInput) {
    try {
        return await prisma.$transaction(
            async (tx) => {
                const { workOrder } = await getAssignedWorkOrder(tx, {
                    workOrderId,
                    organizationId,
                    technicianId,
                });

                const template = await tx.checklistTemplate.findFirst({
                    where: {
                        id: input.templateId,
                        organizationId,
                        status: ChecklistTemplateStatus.PUBLISHED,
                    },
                    include: {
                        items: {
                            orderBy: [
                                { sortOrder: "asc" },
                                { id: "asc" },
                            ],
                        },
                    },
                });

                if (!template) {
                    throw new AppError(
                        "Published checklist template not found",
                        404,
                        "PUBLISHED_TEMPLATE_NOT_FOUND"
                    );
                }

                if (template.items.length === 0) {
                    throw new AppError(
                        "Checklist template has no items",
                        400,
                        "CHECKLIST_TEMPLATE_EMPTY"
                    );
                }

                const existingDraft = await tx.inspection.findFirst({
                    where: {
                        workOrderId,
                        technicianId,
                        templateId: template.id,
                        status: InspectionStatus.DRAFT,
                    },
                    select: { id: true },
                });

                if (existingDraft) {
                    throw new AppError(
                        "An unfinished inspection already exists for this template",
                        409,
                        "DRAFT_INSPECTION_EXISTS"
                    );
                }

                const inspection = await tx.inspection.create({
                    data: {
                        workOrderId,
                        templateId: template.id,
                        technicianId,
                        templateVersion: template.version,
                        status: InspectionStatus.DRAFT,
                    },
                    include: {
                        template: {
                            include: {
                                items: {
                                    orderBy: [
                                        { sortOrder: "asc" },
                                        { id: "asc" },
                                    ],
                                },
                            },
                        },
                        results: true,
                    },
                });

                await createAuditLog(tx, {
                    organizationId,
                    actorId: technicianId,
                    workOrderId: workOrder.id,
                    action: "INSPECTION_STARTED",
                    entityType: "INSPECTION",
                    entityId: inspection.id,
                    metadata: {
                        templateId: template.id,
                        templateCode: template.templateCode,
                        templateVersion: template.version,
                        itemCount: template.items.length,
                    },
                });

                return inspection;
            },
            {
                isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            }
        );
    } catch (error) {
        console.error("Failed to start inspection:", error);
        throw error;
    }
}

// ======================================================
// GET INSPECTION
// ======================================================

export async function getInspectionById(
    input: InspectionActor & { inspectionId: string }
) {
    try {
        const inspection = await prisma.inspection.findFirst({
            where: {
                id: input.inspectionId,
                workOrderId: input.workOrderId,
                technicianId: input.technicianId,
                workOrder: {
                    site: {
                        customer: {
                            organizationId: input.organizationId,
                        },
                    },
                },
            },
            include: {
                template: {
                    include: {
                        items: {
                            orderBy: [
                                { sortOrder: "asc" },
                                { id: "asc" },
                            ],
                        },
                    },
                },
                results: true,
            },
        });

        if (!inspection) {
            throw new AppError(
                "Inspection not found",
                404,
                "INSPECTION_NOT_FOUND"
            );
        }

        return inspection;
    } catch (error) {
        console.error("Failed to fetch inspection:", error);
        throw error;
    }
}

// ======================================================
// SAVE / UPDATE INSPECTION RESULT
// ======================================================

export async function saveInspectionResult({
    workOrderId,
    inspectionId,
    itemId,
    organizationId,
    technicianId,
    input,
}: SaveInspectionResultServiceInput, outerTx?: Prisma.TransactionClient) {
    try {
        return await inTransaction(outerTx, async (tx) => {
            await getAssignedWorkOrder(tx, { workOrderId, organizationId, technicianId });
            const inspection = await getOwnedInspection(tx, {
                workOrderId,
                inspectionId,
                organizationId,
                technicianId,
            });
            if (inspection.status !== InspectionStatus.DRAFT) {
                throw new AppError(
                    "Submitted inspections cannot be modified",
                    409,
                    "INSPECTION_NOT_EDITABLE"
                );
            }

            const checklistItem = inspection.template.items.find(
                (item) => item.id === itemId
            );

            if (!checklistItem) {
                throw new AppError(
                    "Checklist item does not belong to this inspection template",
                    404,
                    "CHECKLIST_ITEM_NOT_FOUND"
                );
            }

            if (input.response !== undefined) {
                validateChecklistResponse(
                    checklistItem.responseType,
                    input.response,
                    checklistItem.minValue,
                    checklistItem.maxValue
                );
            }

            if (checklistItem.responseType === ChecklistResponseType.PHOTO && input.response !== undefined) {
                const { attachmentId } = input.response as { attachmentId: string };
                const attachment = await tx.attachment.findFirst({
                    where: { id: attachmentId, workOrderId, mimeType: { startsWith: "image/" } },
                    select: { id: true },
                });
                if (!attachment) {
                    throw new AppError(
                        "Photo not found on this work order",
                        400,
                        "INVALID_PHOTO_RESPONSE"
                    );
                }
            }
            const result = await tx.inspectionResult.upsert({
                where: {
                    inspectionId_checklistItemId: {
                        inspectionId,
                        checklistItemId: itemId,
                    },
                },
                create: {
                    inspectionId,
                    checklistItemId: itemId,
                    ...(input.response !== undefined && {
                        response: input.response as Prisma.InputJsonValue,
                    }),
                    ...(input.notes !== undefined && {
                        notes: input.notes,
                    }),
                },
                update: {
                    ...(input.response !== undefined && {
                        response: input.response as Prisma.InputJsonValue,
                    }),
                    ...(input.notes !== undefined && {
                        notes: input.notes,
                    }),
                },
            });

            await createAuditLog(tx, {
                organizationId,
                actorId: technicianId,
                workOrderId,
                action: "INSPECTION_RESULT_SAVED",
                entityType: "INSPECTION_RESULT",
                entityId: result.id,
                metadata: {
                    inspectionId,
                    checklistItemId: itemId,
                    responseType: checklistItem.responseType,
                },
            });

            return result;
        });
    } catch (error) {
        console.error("Failed to save inspection result:", error);
        throw error;
    }
}

// ======================================================
// SUBMIT INSPECTION
// ======================================================

export async function submitInspection({
    workOrderId,
    inspectionId,
    organizationId,
    technicianId,
    escalationNote,
}: SubmitInspectionServiceInput) {
    try {
        return await prisma.$transaction(async (tx) => {
            await getAssignedWorkOrder(tx, {
                workOrderId,
                organizationId,
                technicianId,
            });

            const inspection = await getOwnedInspection(tx, {
                workOrderId,
                inspectionId,
                organizationId,
                technicianId,
            });

            if (inspection.status !== InspectionStatus.DRAFT) {
                throw new AppError(
                    "This inspection has already been submitted",
                    409,
                    "INSPECTION_ALREADY_SUBMITTED"
                );
            }

            const resultByItemId = new Map(
                inspection.results.map((result) => [
                    result.checklistItemId,
                    result,
                ])
            );

            const missingRequiredItems: string[] = [];
            const safetyFailures: string[] = [];

            for (const item of inspection.template.items) {
                const result = resultByItemId.get(item.id);

                const hasResponse =
                    result?.response !== null &&
                    result?.response !== undefined;

                if (!hasResponse) {
                    if (item.isRequired) {
                        missingRequiredItems.push(item.question);
                    }

                    continue;
                }

                // Revalidate persisted responses before submission.
                // This protects against invalid or outdated stored data.
                validateChecklistResponse(
                    item.responseType,
                    result.response,
                    item.minValue,
                    item.maxValue
                );

                if (!item.isSafetyCritical) {
                    continue;
                }

                const isSafetyFailure =
                    (item.responseType === ChecklistResponseType.PASS_FAIL &&
                        result.response === "FAIL") ||
                    (item.responseType === ChecklistResponseType.YES_NO &&
                        result.response === false);

                if (isSafetyFailure) {
                    safetyFailures.push(item.question);
                }
            }

            if (missingRequiredItems.length > 0) {
                throw new AppError(
                    "Complete all required checklist items before submission",
                    400,
                    "REQUIRED_CHECKLIST_ITEMS_MISSING"
                );
            }

            if (safetyFailures.length > 0 && !escalationNote) {
                throw new AppError(
                    `Safety-critical checks failed (${safetyFailures.join("; ")}). Resolve them or submit with an escalation note.`,
                    409,
                    "SAFETY_CRITICAL_FAILURE"
                );
            }

            const updateResult = await tx.inspection.updateMany({
                where: {
                    id: inspectionId,
                    workOrderId,
                    technicianId,
                    status: InspectionStatus.DRAFT,
                },
                data: {
                    status: InspectionStatus.SUBMITTED,
                    submittedAt: new Date(),
                    hasSafetyFailure: safetyFailures.length > 0,
                    escalationNote: safetyFailures.length > 0 ? escalationNote : null,
                },
            });

            if (updateResult.count === 0) {
                throw new AppError(
                    "Inspection was updated by another request",
                    409,
                    "INSPECTION_SUBMISSION_CONFLICT"
                );
            }

            if (safetyFailures.length > 0) {
                await notifyUsers(tx, {
                    userIds: await findUserIdsByRole(tx, organizationId, ["ADMIN", "MANAGER"]),
                    type: "SAFETY_ESCALATION",
                    message: `Safety-critical failure escalated: ${escalationNote}`,
                    data: { workOrderId, inspectionId },
                });
            }
            await createAuditLog(tx, {
                organizationId,
                actorId: technicianId,
                workOrderId,
                action: "INSPECTION_SUBMITTED",
                entityType: "INSPECTION",
                entityId: inspectionId,
                metadata: {
                    templateId: inspection.templateId,
                    templateVersion: inspection.templateVersion,
                    resultCount: inspection.results.length,
                },
            });

            return tx.inspection.findUnique({
                where: { id: inspectionId },
                include: {
                    template: {
                        include: {
                            items: {
                                orderBy: [
                                    { sortOrder: "asc" },
                                    { id: "asc" },
                                ],
                            },
                        },
                    },
                    results: true,
                },
            });
        });
    } catch (error) {
        console.error("Failed to submit inspection:", error);
        throw error;
    }
}

// All inspections for a job, visible to anyone who may see the job.
export async function listInspections(auth: AuthContext, workOrderId: string) {
    await assertWorkOrderAccess(auth, workOrderId);

    return prisma.inspection.findMany({
        where: { workOrderId },
        orderBy: { createdAt: "desc" },
        include: {
            template: {
                include: { items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
            },
            results: true,
            technician: { select: { id: true, name: true } },
        },
    });
}
