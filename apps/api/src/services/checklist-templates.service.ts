
import { prisma } from "../config/database.js";

import {
  ChecklistTemplateStatus,
  Prisma,
} from "../generated/prisma/client.js";

import { AppError } from "../errors/app-error.js";
import { createAuditLog } from "./audit-logs.service.js";

import type {
  CreateChecklistTemplateInput,
  AddChecklistItemInput,
  UpdateChecklistItemInput,
  ReorderChecklistItemsInput,
  ListChecklistTemplatesQuery,
} from "../validators/checklist-templates.validator.js";
import { LIMITS_NUMBER_ONLY } from "../validators/checklist-templates.validator.js";

// ======================================================
// CREATE TEMPLATE
// ======================================================

interface CreateChecklistTemplateServiceInput {
  input: CreateChecklistTemplateInput;
  organizationId: string;
  actorId: string;
}

export async function createChecklistTemplate({
  input,
  organizationId,
  actorId,
}: CreateChecklistTemplateServiceInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existingTemplate = await tx.checklistTemplate.findFirst({
        where: {
          organizationId,
          templateCode: input.templateCode,
        },
        select: { id: true },
      });

      if (existingTemplate) {
        throw new AppError(
          "A checklist template with this code already exists",
          409,
          "CHECKLIST_TEMPLATE_CODE_EXISTS"
        );
      }

      const template = await tx.checklistTemplate.create({
        data: {
          organizationId,
          createdById: actorId,
          templateCode: input.templateCode,
          name: input.name,
          description: input.description ?? null,
          version: 1,
          status: ChecklistTemplateStatus.DRAFT,
        },
        include: {
          items: true,
        },
      });

      await createAuditLog(tx, {
        organizationId,
        actorId,
        action: "CHECKLIST_TEMPLATE_CREATED",
        entityType: "CHECKLIST_TEMPLATE",
        entityId: template.id,
        metadata: {
          templateCode: template.templateCode,
          name: template.name,
          version: template.version,
        },
      });

      return template;
    });
  } catch (error) {
    console.error("Failed to create checklist template:", error);

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "A checklist template with this code already exists",
        409,
        "CHECKLIST_TEMPLATE_CODE_EXISTS"
      );
    }

    throw error;
  }
}

// ======================================================
// LIST TEMPLATES
// ======================================================

export async function getChecklistTemplates(
  organizationId: string,
  query: ListChecklistTemplatesQuery
) {
  try {
    const { page, limit, search, status } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ChecklistTemplateWhereInput = {
      organizationId,

      ...(status && { status }),

      ...(search && {
        OR: [
          {
            name: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            templateCode: {
              contains: search,
              mode: "insensitive",
            },
          },
        ],
      }),
    };

    const [templates, totalRecords] = await prisma.$transaction([
      prisma.checklistTemplate.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { updatedAt: "desc" },
          { id: "desc" },
        ],
        include: {
          _count: {
            select: {
              items: true,
              inspections: true,
            },
          },
        },
      }),

      prisma.checklistTemplate.count({ where }),
    ]);

    const totalPages = Math.ceil(totalRecords / limit);

    return {
      data: templates,
      pagination: {
        totalRecords,
        currentPage: page,
        pageSize: limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  } catch (error) {
    console.error("Failed to fetch checklist templates:", error);
    throw error;
  }
}

// ======================================================
// GET TEMPLATE BY ID
// ======================================================

export async function getChecklistTemplateById(
  templateId: string,
  organizationId: string
) {
  try {
    const template = await prisma.checklistTemplate.findFirst({
      where: {
        id: templateId,
        organizationId,
      },
      include: {
        items: {
          orderBy: [
            { sortOrder: "asc" },
            { id: "asc" },
          ],
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!template) {
      throw new AppError(
        "Checklist template not found",
        404,
        "CHECKLIST_TEMPLATE_NOT_FOUND"
      );
    }

    return template;
  } catch (error) {
    console.error("Failed to fetch checklist template:", error);
    throw error;
  }
}

// ======================================================
// ADD CHECKLIST ITEM
// ======================================================

interface AddChecklistItemServiceInput {
  templateId: string;
  organizationId: string;
  actorId: string;
  input: AddChecklistItemInput;
}

export async function addChecklistItem({
  templateId,
  organizationId,
  actorId,
  input,
}: AddChecklistItemServiceInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const template = await tx.checklistTemplate.findFirst({
        where: {
          id: templateId,
          organizationId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (!template) {
        throw new AppError(
          "Checklist template not found",
          404,
          "CHECKLIST_TEMPLATE_NOT_FOUND"
        );
      }

      if (template.status !== ChecklistTemplateStatus.DRAFT) {
        throw new AppError(
          "Only draft templates can be modified",
          409,
          "CHECKLIST_TEMPLATE_NOT_EDITABLE"
        );
      }

      const lastItem = await tx.checklistItem.findFirst({
        where: { templateId },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });

      const sortOrder =
        input.sortOrder ?? (lastItem ? lastItem.sortOrder + 1 : 0);

      const item = await tx.checklistItem.create({
        data: {
          templateId,
          question: input.question,
          description: input.description ?? null,
          responseType: input.responseType,
          isRequired: input.isRequired,
          isSafetyCritical: input.isSafetyCritical,
          sortOrder,
          minValue: input.minValue ?? null,
          maxValue: input.maxValue ?? null,
          ...(input.options !== undefined && {
            options:
              input.options === null
                ? Prisma.DbNull
                : (input.options as Prisma.InputJsonValue),
          }),
        },
      });

      await createAuditLog(tx, {
        organizationId,
        actorId,
        action: "CHECKLIST_ITEM_CREATED",
        entityType: "CHECKLIST_ITEM",
        entityId: item.id,
        metadata: {
          templateId,
          question: item.question,
          responseType: item.responseType,
          sortOrder: item.sortOrder,
        },
      });

      return item;
    });
  } catch (error) {
    console.error("Failed to add checklist item:", error);
    throw error;
  }
}

// ======================================================
// PUBLISH TEMPLATE
// ======================================================

interface PublishChecklistTemplateInput {
  templateId: string;
  organizationId: string;
  actorId: string;
}

export async function publishChecklistTemplate({
  templateId,
  organizationId,
  actorId,
}: PublishChecklistTemplateInput) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const template = await tx.checklistTemplate.findFirst({
          where: {
            id: templateId,
            organizationId,
          },
          select: {
            id: true,
            name: true,
            templateCode: true,
            version: true,
            status: true,
          },
        });

        if (!template) {
          throw new AppError(
            "Checklist template not found",
            404,
            "CHECKLIST_TEMPLATE_NOT_FOUND"
          );
        }

        if (template.status !== ChecklistTemplateStatus.DRAFT) {
          throw new AppError(
            "Only draft templates can be published",
            409,
            "CHECKLIST_TEMPLATE_NOT_DRAFT"
          );
        }

        const itemCount = await tx.checklistItem.count({
          where: { templateId },
        });

        if (itemCount === 0) {
          throw new AppError(
            "Add at least one checklist item before publishing",
            400,
            "CHECKLIST_TEMPLATE_EMPTY"
          );
        }

        const updateResult = await tx.checklistTemplate.updateMany({
          where: {
            id: templateId,
            organizationId,
            status: ChecklistTemplateStatus.DRAFT,
          },
          data: {
            status: ChecklistTemplateStatus.PUBLISHED,
          },
        });

        if (updateResult.count === 0) {
          throw new AppError(
            "Template was modified by another request",
            409,
            "CHECKLIST_TEMPLATE_CONFLICT"
          );
        }

        await createAuditLog(tx, {
          organizationId,
          actorId,
          action: "CHECKLIST_TEMPLATE_PUBLISHED",
          entityType: "CHECKLIST_TEMPLATE",
          entityId: templateId,
          metadata: {
            templateCode: template.templateCode,
            name: template.name,
            version: template.version,
            itemCount,
          },
        });

        return tx.checklistTemplate.findUnique({
          where: { id: templateId },
          include: {
            items: {
              orderBy: [
                { sortOrder: "asc" },
                { id: "asc" },
              ],
            },
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    console.error("Failed to publish checklist template:", error);
    throw error;
  }
}

// ======================================================
// CREATE NEW TEMPLATE VERSION
// ======================================================

interface CreateChecklistTemplateVersionInput {
  templateId: string;
  organizationId: string;
  actorId: string;
}

export async function createChecklistTemplateVersion({
  templateId,
  organizationId,
  actorId,
}: CreateChecklistTemplateVersionInput) {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const sourceTemplate = await tx.checklistTemplate.findFirst({
          where: {
            id: templateId,
            organizationId,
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

        if (!sourceTemplate) {
          throw new AppError(
            "Checklist template not found",
            404,
            "CHECKLIST_TEMPLATE_NOT_FOUND"
          );
        }

        if (sourceTemplate.status !== ChecklistTemplateStatus.PUBLISHED) {
          throw new AppError(
            "Only published templates can be versioned",
            409,
            "CHECKLIST_TEMPLATE_NOT_PUBLISHED"
          );
        }

        const latestVersion = await tx.checklistTemplate.aggregate({
          where: {
            organizationId,
            templateCode: sourceTemplate.templateCode,
          },
          _max: {
            version: true,
          },
        });

        const nextVersion = (latestVersion._max.version ?? 0) + 1;

        const newTemplate = await tx.checklistTemplate.create({
          data: {
            organizationId,
            createdById: actorId,
            templateCode: sourceTemplate.templateCode,
            name: sourceTemplate.name,
            description: sourceTemplate.description,
            version: nextVersion,
            status: ChecklistTemplateStatus.DRAFT,

            items: {
              create: sourceTemplate.items.map((item) => ({
                question: item.question,
                description: item.description,
                responseType: item.responseType,
                isRequired: item.isRequired,
                isSafetyCritical: item.isSafetyCritical,
                sortOrder: item.sortOrder,
                minValue: item.responseType === "NUMBER" ? item.minValue : null,
                maxValue: item.responseType === "NUMBER" ? item.maxValue : null,
                options:
                  item.options === null
                    ? Prisma.DbNull
                    : (item.options as Prisma.InputJsonValue),
              })),
            },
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

        await createAuditLog(tx, {
          organizationId,
          actorId,
          action: "CHECKLIST_TEMPLATE_VERSION_CREATED",
          entityType: "CHECKLIST_TEMPLATE",
          entityId: newTemplate.id,
          metadata: {
            sourceTemplateId: sourceTemplate.id,
            templateCode: newTemplate.templateCode,
            previousVersion: sourceTemplate.version,
            newVersion: newTemplate.version,
            clonedItemCount: newTemplate.items.length,
          },
        });

        return newTemplate;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    console.error("Failed to create checklist template version:", error);

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError(
        "A new template version was created concurrently. Please retry.",
        409,
        "CHECKLIST_TEMPLATE_VERSION_CONFLICT"
      );
    }

    throw error;
  }
}

// ======================================================
// UPDATE CHECKLIST ITEM
// ======================================================

interface UpdateChecklistItemServiceInput {
  templateId: string;
  itemId: string;
  organizationId: string;
  actorId: string;
  input: UpdateChecklistItemInput;
}

export async function updateChecklistItem({
  templateId,
  itemId,
  organizationId,
  actorId,
  input,
}: UpdateChecklistItemServiceInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const template = await tx.checklistTemplate.findFirst({
        where: {
          id: templateId,
          organizationId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (!template) {
        throw new AppError(
          "Checklist template not found",
          404,
          "CHECKLIST_TEMPLATE_NOT_FOUND"
        );
      }

      if (template.status !== ChecklistTemplateStatus.DRAFT) {
        throw new AppError(
          "Only draft templates can be modified",
          409,
          "CHECKLIST_TEMPLATE_NOT_EDITABLE"
        );
      }

      const existingItem = await tx.checklistItem.findFirst({
        where: {
          id: itemId,
          templateId,
        },
        select: { id: true, responseType: true, minValue: true, maxValue: true },
      });

      if (!existingItem) {
        throw new AppError(
          "Checklist item not found",
          404,
          "CHECKLIST_ITEM_NOT_FOUND"
        );
      }

      const responseType = input.responseType ?? existingItem.responseType;
      const numeric = responseType === "NUMBER";

      if (!numeric && (input.minValue != null || input.maxValue != null)) {
        throw new AppError(LIMITS_NUMBER_ONLY, 400, "INVALID_CHECKLIST_LIMITS");
      }

      // Limits stored under an earlier type are never brought back.
      const kept = existingItem.responseType === "NUMBER" ? existingItem : null;
      const minValue = numeric
        ? input.minValue !== undefined ? input.minValue : (kept?.minValue ?? null)
        : null;
      const maxValue = numeric
        ? input.maxValue !== undefined ? input.maxValue : (kept?.maxValue ?? null)
        : null;

      if (minValue !== null && maxValue !== null && minValue > maxValue) {
        throw new AppError(
          "Maximum value must be greater than or equal to minimum value",
          400,
          "INVALID_CHECKLIST_LIMITS"
        );
      }

      const updateData: Prisma.ChecklistItemUpdateInput = {
        ...(input.question !== undefined && {
          question: input.question,
        }),

        ...(input.description !== undefined && {
          description: input.description,
        }),

        ...(input.responseType !== undefined && {
          responseType: input.responseType,
        }),

        ...(input.isRequired !== undefined && {
          isRequired: input.isRequired,
        }),

        ...(input.isSafetyCritical !== undefined && {
          isSafetyCritical: input.isSafetyCritical,
        }),

        minValue,
        maxValue,
      };

      if (input.options !== undefined) {
        updateData.options =
          input.options === null
            ? Prisma.DbNull
            : (input.options as Prisma.InputJsonValue);
      }

      const updatedItem = await tx.checklistItem.update({
        where: { id: itemId },
        data: updateData,
      });

      await createAuditLog(tx, {
        organizationId,
        actorId,
        action: "CHECKLIST_ITEM_UPDATED",
        entityType: "CHECKLIST_ITEM",
        entityId: itemId,
        metadata: {
          templateId,
          changedFields: Object.keys(input),
        },
      });

      return updatedItem;
    });
  } catch (error) {
    console.error("Failed to update checklist item:", error);
    throw error;
  }
}

// ======================================================
// REORDER CHECKLIST ITEMS
// ======================================================

interface ReorderChecklistItemsServiceInput {
  templateId: string;
  organizationId: string;
  actorId: string;
  input: ReorderChecklistItemsInput;
}

export async function reorderChecklistItems({
  templateId,
  organizationId,
  actorId,
  input,
}: ReorderChecklistItemsServiceInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const template = await tx.checklistTemplate.findFirst({
        where: {
          id: templateId,
          organizationId,
        },
        select: {
          id: true,
          status: true,
        },
      });

      if (!template) {
        throw new AppError(
          "Checklist template not found",
          404,
          "CHECKLIST_TEMPLATE_NOT_FOUND"
        );
      }

      if (template.status !== ChecklistTemplateStatus.DRAFT) {
        throw new AppError(
          "Only draft templates can be reordered",
          409,
          "CHECKLIST_TEMPLATE_NOT_EDITABLE"
        );
      }

      const existingItems = await tx.checklistItem.findMany({
        where: { templateId },
        select: { id: true },
      });

      const existingIds = new Set(existingItems.map((item) => item.id));

      if (
        existingItems.length !== input.itemIds.length ||
        input.itemIds.some((id) => !existingIds.has(id))
      ) {
        throw new AppError(
          "Provide every checklist item ID exactly once",
          400,
          "INVALID_CHECKLIST_ITEM_ORDER"
        );
      }

      const offset = existingItems.length + 1000;

      // Move all items to temporary positions first.
      for (let index = 0; index < input.itemIds.length; index++) {
        await tx.checklistItem.update({
          where: { id: input.itemIds[index] },
          data: { sortOrder: offset + index },
        });
      }

      // Apply the requested final positions.
      for (let index = 0; index < input.itemIds.length; index++) {
        await tx.checklistItem.update({
          where: { id: input.itemIds[index] },
          data: { sortOrder: index },
        });
      }

      await createAuditLog(tx, {
        organizationId,
        actorId,
        action: "CHECKLIST_ITEMS_REORDERED",
        entityType: "CHECKLIST_TEMPLATE",
        entityId: templateId,
        metadata: {
          itemIds: input.itemIds,
        },
      });

      return tx.checklistItem.findMany({
        where: { templateId },
        orderBy: [
          { sortOrder: "asc" },
          { id: "asc" },
        ],
      });
    });
  } catch (error) {
    console.error("Failed to reorder checklist items:", error);
    throw error;
  }
}

export async function archiveChecklistTemplate(input: {
  templateId: string;
  organizationId: string;
  actorId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.checklistTemplate.updateMany({
      where: {
        id: input.templateId,
        organizationId: input.organizationId,
        status: { not: "ARCHIVED" },
      },
      data: { status: "ARCHIVED" },
    });

    if (updated.count !== 1) {
      throw new AppError("Checklist template not found", 404, "CHECKLIST_TEMPLATE_NOT_FOUND");
    }

    await createAuditLog(tx, {
      organizationId: input.organizationId,
      actorId: input.actorId,
      action: "CHECKLIST_TEMPLATE_ARCHIVED",
      entityType: "CHECKLIST_TEMPLATE",
      entityId: input.templateId,
    });

    return { id: input.templateId, status: "ARCHIVED" };
  });
}
