
import {
  InventoryTransactionType,
  Prisma,
} from "../generated/prisma/client.js";

import type {
  InventoryTransactionQuery,
  CreateInventoryItemInput,
  UpdateInventoryItemInput,
  ReceiveStockInput,
  AdjustStockInput,
  ConsumeStockInput,
  ReturnStockInput,
  GetInventoryQuery,
} from "../validators/inventory.validator.js";

import { prisma } from "../config/database.js";
import { AppError } from "../errors/app-error.js";
import { ROLES } from "../constants/roles.js";
import { createAuditLog } from "./audit-logs.service.js";
import { createOutboxEvent } from "./outbox.service.js";
import { inTransaction } from "../utils/transaction.js";

// ======================================================
// SHARED HELPERS
// ======================================================

async function getInventoryItem(
  tx: Prisma.TransactionClient,
  inventoryItemId: string,
  organizationId: string
) {
  try {
    const item = await tx.inventoryItem.findFirst({
      where: {
        id: inventoryItemId,
        organizationId,
      },
    });

    if (!item) {
      throw new AppError(
        "Inventory item not found",
        404,
        "INVENTORY_ITEM_NOT_FOUND"
      );
    }

    if (!item.isActive) {
      throw new AppError(
        "Inventory item is inactive",
        409,
        "INVENTORY_ITEM_INACTIVE"
      );
    }

    return item;
  } catch (error) {
    console.error("Failed to fetch inventory item:", error);
    throw error;
  }
}

async function updateStock(
  tx: Prisma.TransactionClient,
  input: {
    inventoryItemId: string;
    organizationId: string;
    quantity: Prisma.Decimal;
    direction: "INCREASE" | "DECREASE";
  }
) {
  try {
    const item = await tx.inventoryItem.findFirst({
      where: {
        id: input.inventoryItemId,
        organizationId: input.organizationId,
        isActive: true,
      },
    });

    if (!item) {
      throw new AppError(
        "Inventory item not found or inactive",
        404,
        "INVENTORY_ITEM_NOT_FOUND"
      );
    }

    const previousStock = item.currentStock;

    if (
      input.direction === "DECREASE" &&
      previousStock.lt(input.quantity)
    ) {
      throw new AppError(
        "Insufficient stock available",
        409,
        "INSUFFICIENT_STOCK"
      );
    }

    const result = await tx.inventoryItem.updateMany({
      where: {
        id: input.inventoryItemId,
        organizationId: input.organizationId,
        isActive: true,
        currentStock: previousStock,
      },
      data: {
        currentStock:
          input.direction === "INCREASE"
            ? { increment: input.quantity }
            : { decrement: input.quantity },
      },
    });

    if (result.count !== 1) {
      throw new AppError(
        "Inventory stock changed concurrently. Please retry.",
        409,
        "STOCK_UPDATE_CONFLICT"
      );
    }

    const currentStock =
      input.direction === "INCREASE"
        ? previousStock.plus(input.quantity)
        : previousStock.minus(input.quantity);

    return {
      item,
      previousStock,
      currentStock,
    };
  } catch (error) {
    console.error("Failed to update inventory stock:", error);
    throw error;
  }
}

async function createInventoryStockNotification(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    inventoryItemId: string;
    sku: string;
    name: string;
    unit: string;
    currentStock: Prisma.Decimal;
    lowStockAt: Prisma.Decimal;
    previousStock: Prisma.Decimal;
  }
): Promise<void> {
  try {
    // A threshold of zero disables low-stock notifications.
    if (input.lowStockAt.lte(0)) {
      return;
    }

    const wasLow = input.previousStock.lte(input.lowStockAt);
    const isLow = input.currentStock.lte(input.lowStockAt);

    let eventType:
      | "INVENTORY_LOW_STOCK"
      | "INVENTORY_STOCK_RESTORED"
      | null = null;

    if (!wasLow && isLow) {
      eventType = "INVENTORY_LOW_STOCK";
    } else if (wasLow && !isLow) {
      eventType = "INVENTORY_STOCK_RESTORED";
    }

    if (!eventType) {
      return;
    }

    const recipients = await tx.membership.findMany({
      where: {
        organizationId: input.organizationId,
        role: {
          in: [ROLES.ADMIN, ROLES.MANAGER],
        },
        user: {
          status: "ACTIVE",
        },
      },
      select: {
        userId: true,
      },
    });

    const notificationPayload: Prisma.InputJsonObject = {
      message:
        eventType === "INVENTORY_LOW_STOCK"
          ? `Low stock: ${input.name} (${input.currentStock} ${input.unit} left)`
          : `Stock restored: ${input.name} (${input.currentStock} ${input.unit})`,
      inventoryItemId: input.inventoryItemId,
      sku: input.sku,
      name: input.name,
      unit: input.unit,
      currentStock: input.currentStock.toString(),
      lowStockAt: input.lowStockAt.toString(),
    };

    for (const recipient of recipients) {
      await createOutboxEvent(tx, {
        eventType,
        payload: {
          userId: recipient.userId,
          notificationType: eventType,
          notificationPayload,
        },
      });
    }
  } catch (error) {
    console.error(
      "Failed to create inventory stock notification:",
      error
    );
    throw error;
  }
}

// ======================================================
// CREATE INVENTORY ITEM
// ======================================================

export async function createInventoryItem(input: {
  organizationId: string;
  actorId: string;
  data: CreateInventoryItemInput;
}) {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.inventoryItem.findUnique({
        where: {
          organizationId_sku: {
            organizationId: input.organizationId,
            sku: input.data.sku,
          },
        },
      });

      if (existing) {
        throw new AppError(
          "An inventory item with this SKU already exists",
          409,
          "DUPLICATE_INVENTORY_SKU"
        );
      }

      const item = await tx.inventoryItem.create({
        data: {
          organizationId: input.organizationId,
          sku: input.data.sku,
          name: input.data.name,
          description: input.data.description,
          unit: input.data.unit,
          lowStockAt: new Prisma.Decimal(input.data.lowStockAt),
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "INVENTORY_ITEM_CREATED",
        entityType: "INVENTORY_ITEM",
        entityId: item.id,
        metadata: {
          sku: item.sku,
          name: item.name,
        },
      });

      return item;
    });
  } catch (error) {
    console.error("Failed to create inventory item:", error);
    throw error;
  }
}

// ======================================================
// UPDATE INVENTORY ITEM
// ======================================================

export async function updateInventoryItem(input: {
  inventoryItemId: string;
  organizationId: string;
  actorId: string;
  data: UpdateInventoryItemInput;
}) {
  try {
    return await prisma.$transaction(async (tx) => {
      // Find by organization without requiring the item to be active.
      const item = await tx.inventoryItem.findFirst({
        where: {
          id: input.inventoryItemId,
          organizationId: input.organizationId,
        },
      });

      if (!item) {
        throw new AppError(
          "Inventory item not found",
          404,
          "INVENTORY_ITEM_NOT_FOUND"
        );
      }

      if (input.data.sku && input.data.sku !== item.sku) {
        const duplicate = await tx.inventoryItem.findUnique({
          where: {
            organizationId_sku: {
              organizationId: input.organizationId,
              sku: input.data.sku,
            },
          },
        });

        if (duplicate) {
          throw new AppError(
            "An inventory item with this SKU already exists",
            409,
            "DUPLICATE_INVENTORY_SKU"
          );
        }
      }

      const updated = await tx.inventoryItem.update({
        where: {
          id: item.id,
        },
        data: {
          ...input.data,
          ...(input.data.lowStockAt !== undefined && {
            lowStockAt: new Prisma.Decimal(input.data.lowStockAt),
          }),
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "INVENTORY_ITEM_UPDATED",
        entityType: "INVENTORY_ITEM",
        entityId: item.id,
        metadata: {
          updatedFields: Object.keys(input.data),
        },
      });

      return updated;
    });
  } catch (error) {
    console.error("Failed to update inventory item:", error);
    throw error;
  }
}

// ======================================================
// LIST INVENTORY ITEMS
// ======================================================

export async function getInventoryItems(
  organizationId: string,
  query: GetInventoryQuery
) {
  try {
    const {
      search,
      isActive,
      lowStockOnly,
      page,
      limit,
      sortOrder,
    } = query;

    const where: Prisma.InventoryItemWhereInput = {
      organizationId,
      ...(isActive !== undefined && { isActive }),
      ...(search && {
        OR: [
          {
            name: {
              contains: search,
              mode: "insensitive",
            },
          },
          {
            sku: {
              contains: search,
              mode: "insensitive",
            },
          },
        ],
      }),
    };

    if (!lowStockOnly) {
      const [items, totalRecords] = await prisma.$transaction([
        prisma.inventoryItem.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: {
            name: sortOrder,
          },
        }),
        prisma.inventoryItem.count({
          where,
        }),
      ]);

      return {
        data: items,
        pagination: {
          totalRecords,
          currentPage: page,
          pageSize: limit,
          totalPages: Math.ceil(totalRecords / limit),
        },
      };
    }

    // Field-to-field stock comparison is performed in PostgreSQL.
    // Pagination and count therefore use the same low-stock filter.
    const searchPattern = search
      ? `%${search.replace(/[\\%_]/g, "\\$&")}%`
      : null;

    const activeFilter =
      isActive !== undefined ? isActive : true;

    const [items, countResult] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          id: string;
          organizationId: string;
          sku: string;
          name: string;
          description: string | null;
          unit: string;
          currentStock: Prisma.Decimal;
          lowStockAt: Prisma.Decimal;
          isActive: boolean;
          createdAt: Date;
          updatedAt: Date;
        }>
      >`
        SELECT *
        FROM "InventoryItem"
        WHERE
          "organizationId" = ${organizationId}
          AND "isActive" = ${activeFilter}
          AND "lowStockAt" > 0
          AND "currentStock" <= "lowStockAt"
          AND (
            ${searchPattern}::text IS NULL
            OR "name" ILIKE ${searchPattern} ESCAPE '\\'
            OR "sku" ILIKE ${searchPattern} ESCAPE '\\'
          )
        ORDER BY
          "name" ${Prisma.raw(
            sortOrder === "desc" ? "DESC" : "ASC"
          )}
        LIMIT ${limit}
        OFFSET ${(page - 1) * limit}
      `,
      prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) AS count
        FROM "InventoryItem"
        WHERE
          "organizationId" = ${organizationId}
          AND "isActive" = ${activeFilter}
          AND "lowStockAt" > 0
          AND "currentStock" <= "lowStockAt"
          AND (
            ${searchPattern}::text IS NULL
            OR "name" ILIKE ${searchPattern} ESCAPE '\\'
            OR "sku" ILIKE ${searchPattern} ESCAPE '\\'
          )
      `,
    ]);

    const totalRecords = Number(countResult[0]?.count ?? 0);

    return {
      data: items,
      pagination: {
        totalRecords,
        currentPage: page,
        pageSize: limit,
        totalPages: Math.ceil(totalRecords / limit),
      },
    };
  } catch (error) {
    console.error("Failed to fetch inventory items:", error);
    throw error;
  }
}

// ======================================================
// GET INVENTORY ITEM
// ======================================================

export async function getInventoryItemById(
  inventoryItemId: string,
  organizationId: string
) {
  try {
    const item = await prisma.inventoryItem.findFirst({
      where: {
        id: inventoryItemId,
        organizationId,
      },
      include: {
        transactions: {
          orderBy: {
            createdAt: "desc",
          },
          take: 50,
        },
      },
    });

    if (!item) {
      throw new AppError(
        "Inventory item not found",
        404,
        "INVENTORY_ITEM_NOT_FOUND"
      );
    }

    return item;
  } catch (error) {
    console.error("Failed to fetch inventory item:", error);
    throw error;
  }
}

// ======================================================
// RECEIVE STOCK
// ======================================================

export async function receiveStock(input: {
  inventoryItemId: string;
  organizationId: string;
  actorId: string;
  data: ReceiveStockInput;
}, outerTx?: Prisma.TransactionClient) {
  try {
    return await inTransaction(outerTx, async (tx) => {
      await getInventoryItem(
        tx,
        input.inventoryItemId,
        input.organizationId
      );

      const quantity = new Prisma.Decimal(input.data.quantity);

      const stockChange = await updateStock(tx, {
        inventoryItemId: input.inventoryItemId,
        organizationId: input.organizationId,
        quantity,
        direction: "INCREASE",
      });

      const transaction = await tx.inventoryTransaction.create({
        data: {
          organizationId: input.organizationId,
          inventoryItemId: input.inventoryItemId,
          actorId: input.actorId,
          type: InventoryTransactionType.RECEIVED,
          quantity,
          unitCost:
            input.data.unitCost !== undefined
              ? new Prisma.Decimal(input.data.unitCost)
              : undefined,
          notes: input.data.notes,
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "INVENTORY_STOCK_RECEIVED",
        entityType: "INVENTORY_TRANSACTION",
        entityId: transaction.id,
        metadata: {
          inventoryItemId: input.inventoryItemId,
          quantity: input.data.quantity,
        },
      });

      await createInventoryStockNotification(tx, {
        organizationId: input.organizationId,
        inventoryItemId: stockChange.item.id,
        sku: stockChange.item.sku,
        name: stockChange.item.name,
        unit: stockChange.item.unit,
        currentStock: stockChange.currentStock,
        previousStock: stockChange.previousStock,
        lowStockAt: stockChange.item.lowStockAt,
      });

      return transaction;
    });
  } catch (error) {
    console.error("Failed to receive inventory stock:", error);
    throw error;
  }
}

// ======================================================
// ADJUST STOCK
// ======================================================

export async function adjustStock(input: {
  inventoryItemId: string;
  organizationId: string;
  actorId: string;
  data: AdjustStockInput;
}, outerTx?: Prisma.TransactionClient) {
  try {
    return await inTransaction(outerTx, async (tx) => {
      await getInventoryItem(
        tx,
        input.inventoryItemId,
        input.organizationId
      );

      const quantity = new Prisma.Decimal(input.data.quantity);

      const stockChange = await updateStock(tx, {
        inventoryItemId: input.inventoryItemId,
        organizationId: input.organizationId,
        quantity,
        direction: input.data.direction,
      });

      const transaction = await tx.inventoryTransaction.create({
        data: {
          organizationId: input.organizationId,
          inventoryItemId: input.inventoryItemId,
          actorId: input.actorId,
          type: InventoryTransactionType.ADJUSTMENT,
          quantity:
            input.data.direction === "DECREASE"
              ? quantity.negated()
              : quantity,
          notes: input.data.notes,
        },
      });

      await createAuditLog(tx, {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "INVENTORY_STOCK_ADJUSTED",
        entityType: "INVENTORY_TRANSACTION",
        entityId: transaction.id,
        metadata: {
          inventoryItemId: input.inventoryItemId,
          direction: input.data.direction,
          quantity: input.data.quantity,
          reason: input.data.notes,
        },
      });

      await createInventoryStockNotification(tx, {
        organizationId: input.organizationId,
        inventoryItemId: stockChange.item.id,
        sku: stockChange.item.sku,
        name: stockChange.item.name,
        unit: stockChange.item.unit,
        currentStock: stockChange.currentStock,
        previousStock: stockChange.previousStock,
        lowStockAt: stockChange.item.lowStockAt,
      });

      return transaction;
    });
  } catch (error) {
    console.error("Failed to adjust inventory stock:", error);
    throw error;
  }
}

// ======================================================
// WORK ORDER ACCESS
// ======================================================

async function getAuthorizedWorkOrder(
  tx: Prisma.TransactionClient,
  input: {
    workOrderId: string;
    organizationId: string;
    actorId: string;
    role: string;
  }
) {
  try {
    const workOrder = await tx.workOrder.findFirst({
      where: {
        id: input.workOrderId,
        site: {
          customer: {
            organizationId: input.organizationId,
          },
        },
      },
    });

    if (!workOrder) {
      throw new AppError(
        "Work order not found",
        404,
        "WORK_ORDER_NOT_FOUND"
      );
    }

    if (workOrder.status !== "IN_PROGRESS") {
      throw new AppError(
        "Materials can only be consumed while the work order is in progress",
        409,
        "WORK_ORDER_NOT_IN_PROGRESS"
      );
    }

    if (input.role === ROLES.TECHNICIAN) {
      const assignment = await tx.assignment.findFirst({
        where: {
          workOrderId: workOrder.id,
          technicianId: input.actorId,
          unassignedAt: null,
          status: {
            in: ["ACCEPTED", "IN_PROGRESS"],
          },
        },
      });

      if (!assignment) {
        throw new AppError(
          "You are not assigned to this work order",
          403,
          "WORK_ORDER_ASSIGNMENT_REQUIRED"
        );
      }
    }

    return workOrder;
  } catch (error) {
    console.error("Failed to authorize inventory work order:", error);
    throw error;
  }
}

// ======================================================
// CONSUME STOCK AGAINST WORK ORDER
// ======================================================

export async function consumeStock(input: {
  inventoryItemId: string;
  organizationId: string;
  actorId: string;
  role: string;
  data: ConsumeStockInput;
}, outerTx?: Prisma.TransactionClient) {
  try {
    return await inTransaction(outerTx, 
      async (tx) => {
        await getAuthorizedWorkOrder(tx, {
          workOrderId: input.data.workOrderId,
          organizationId: input.organizationId,
          actorId: input.actorId,
          role: input.role,
        });

        await getInventoryItem(
          tx,
          input.inventoryItemId,
          input.organizationId
        );

        const quantity = new Prisma.Decimal(input.data.quantity);

        const stockChange = await updateStock(tx, {
          inventoryItemId: input.inventoryItemId,
          organizationId: input.organizationId,
          quantity,
          direction: "DECREASE",
        });

        const transaction = await tx.inventoryTransaction.create({
          data: {
            organizationId: input.organizationId,
            inventoryItemId: input.inventoryItemId,
            workOrderId: input.data.workOrderId,
            actorId: input.actorId,
            type: InventoryTransactionType.CONSUMED,
            quantity,
            notes: input.data.notes,
          },
        });

        await createAuditLog(tx, {
          organizationId: input.organizationId,
          actorId: input.actorId,
          workOrderId: input.data.workOrderId,
          action: "INVENTORY_STOCK_CONSUMED",
          entityType: "INVENTORY_TRANSACTION",
          entityId: transaction.id,
          metadata: {
            inventoryItemId: input.inventoryItemId,
            quantity: input.data.quantity,
          },
        });

        await createInventoryStockNotification(tx, {
          organizationId: input.organizationId,
          inventoryItemId: stockChange.item.id,
          sku: stockChange.item.sku,
          name: stockChange.item.name,
          unit: stockChange.item.unit,
          currentStock: stockChange.currentStock,
          previousStock: stockChange.previousStock,
          lowStockAt: stockChange.item.lowStockAt,
        });

        return transaction;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    console.error("Failed to consume inventory stock:", error);
    throw error;
  }
}

// ======================================================
// RETURN UNUSED STOCK
// ======================================================

export async function returnStock(input: {
  inventoryItemId: string;
  organizationId: string;
  actorId: string;
  role: string;
  data: ReturnStockInput;
}, outerTx?: Prisma.TransactionClient) {
  try {
    return await inTransaction(outerTx, 
      async (tx) => {
        await getAuthorizedWorkOrder(tx, {
          workOrderId: input.data.workOrderId,
          organizationId: input.organizationId,
          actorId: input.actorId,
          role: input.role,
        });

        await getInventoryItem(
          tx,
          input.inventoryItemId,
          input.organizationId
        );

        const [consumed, returned] = await Promise.all([
          tx.inventoryTransaction.aggregate({
            where: {
              organizationId: input.organizationId,
              inventoryItemId: input.inventoryItemId,
              workOrderId: input.data.workOrderId,
              type: InventoryTransactionType.CONSUMED,
            },
            _sum: {
              quantity: true,
            },
          }),
          tx.inventoryTransaction.aggregate({
            where: {
              organizationId: input.organizationId,
              inventoryItemId: input.inventoryItemId,
              workOrderId: input.data.workOrderId,
              type: InventoryTransactionType.RETURNED,
            },
            _sum: {
              quantity: true,
            },
          }),
        ]);

        const totalConsumed =
          consumed._sum.quantity ?? new Prisma.Decimal(0);

        const totalReturned =
          returned._sum.quantity ?? new Prisma.Decimal(0);

        const availableToReturn = totalConsumed.minus(totalReturned);
        const quantity = new Prisma.Decimal(input.data.quantity);

        if (quantity.gt(availableToReturn)) {
          throw new AppError(
            "Return quantity exceeds the unreturned consumed quantity",
            409,
            "RETURN_QUANTITY_EXCEEDED"
          );
        }

        const stockChange = await updateStock(tx, {
          inventoryItemId: input.inventoryItemId,
          organizationId: input.organizationId,
          quantity,
          direction: "INCREASE",
        });

        const transaction = await tx.inventoryTransaction.create({
          data: {
            organizationId: input.organizationId,
            inventoryItemId: input.inventoryItemId,
            workOrderId: input.data.workOrderId,
            actorId: input.actorId,
            type: InventoryTransactionType.RETURNED,
            quantity,
            notes: input.data.notes,
          },
        });

        await createAuditLog(tx, {
          organizationId: input.organizationId,
          actorId: input.actorId,
          workOrderId: input.data.workOrderId,
          action: "INVENTORY_STOCK_RETURNED",
          entityType: "INVENTORY_TRANSACTION",
          entityId: transaction.id,
          metadata: {
            inventoryItemId: input.inventoryItemId,
            quantity: input.data.quantity,
          },
        });

        await createInventoryStockNotification(tx, {
          organizationId: input.organizationId,
          inventoryItemId: stockChange.item.id,
          sku: stockChange.item.sku,
          name: stockChange.item.name,
          unit: stockChange.item.unit,
          currentStock: stockChange.currentStock,
          previousStock: stockChange.previousStock,
          lowStockAt: stockChange.item.lowStockAt,
        });

        return transaction;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );
  } catch (error) {
    console.error("Failed to return inventory stock:", error);
    throw error;
  }
}

// ======================================================
// INVENTORY TRANSACTION HISTORY
// ======================================================

export async function getInventoryTransactions(input: {
  inventoryItemId: string;
  organizationId: string;
  query: InventoryTransactionQuery;
}) {
  try {
    const item = await prisma.inventoryItem.findFirst({
      where: {
        id: input.inventoryItemId,
        organizationId: input.organizationId,
      },
      select: {
        id: true,
      },
    });

    if (!item) {
      throw new AppError(
        "Inventory item not found",
        404,
        "INVENTORY_ITEM_NOT_FOUND"
      );
    }

    const { query } = input;

    const where: Prisma.InventoryTransactionWhereInput = {
      inventoryItemId: item.id,
      organizationId: input.organizationId,
      ...(query.type && {
        type: query.type,
      }),
      ...(query.workOrderId && {
        workOrderId: query.workOrderId,
      }),
      ...(query.startDate || query.endDate
        ? {
            createdAt: {
              ...(query.startDate && {
                gte: query.startDate,
              }),
              ...(query.endDate && {
                lte: query.endDate,
              }),
            },
          }
        : {}),
    };

    const [transactions, totalRecords] = await prisma.$transaction([
      prisma.inventoryTransaction.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: {
          createdAt: query.sortOrder,
        },
        include: {
          actor: {
            select: {
              id: true,
              name: true,
              email: true,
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
      }),
      prisma.inventoryTransaction.count({
        where,
      }),
    ]);

    return {
      data: transactions,
      pagination: {
        totalRecords,
        currentPage: query.page,
        pageSize: query.limit,
        totalPages: Math.ceil(totalRecords / query.limit),
      },
    };
  } catch (error) {
    console.error("Failed to fetch inventory transactions:", error);
    throw error;
  }
}

// ======================================================
// LOW-STOCK INVENTORY ITEMS
// ======================================================

export async function getLowStockInventoryItems(input: {
  organizationId: string;
  page: number;
  limit: number;
}) {
  try {
    const offset = (input.page - 1) * input.limit;

    const [items, countResult] = await Promise.all([
      prisma.$queryRaw<
        Array<{
          id: string;
          sku: string;
          name: string;
          unit: string;
          currentStock: Prisma.Decimal;
          lowStockAt: Prisma.Decimal;
          updatedAt: Date;
        }>
      >`
        SELECT
          "id",
          "sku",
          "name",
          "unit",
          "currentStock",
          "lowStockAt",
          "updatedAt"
        FROM "InventoryItem"
        WHERE
          "organizationId" = ${input.organizationId}
          AND "isActive" = true
          AND "lowStockAt" > 0
          AND "currentStock" <= "lowStockAt"
        ORDER BY
          "currentStock" ASC,
          "name" ASC
        LIMIT ${input.limit}
        OFFSET ${offset}
      `,
      prisma.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*) AS count
        FROM "InventoryItem"
        WHERE
          "organizationId" = ${input.organizationId}
          AND "isActive" = true
          AND "lowStockAt" > 0
          AND "currentStock" <= "lowStockAt"
      `,
    ]);

    const totalRecords = Number(countResult[0]?.count ?? 0);

    return {
      data: items,
      pagination: {
        totalRecords,
        currentPage: input.page,
        pageSize: input.limit,
        totalPages: Math.ceil(totalRecords / input.limit),
      },
    };
  } catch (error) {
    console.error("Failed to fetch low-stock inventory:", error);
    throw error;
  }
}
