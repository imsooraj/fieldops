
import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { z } from "zod";
import { AppError } from "../errors/app-error.js";
import { respondIdempotent } from "../utils/idempotent-response.js";

import {
  createInventoryItem,
  updateInventoryItem,
  getInventoryItems,
  getInventoryItemById,
  receiveStock,
  adjustStock,
  consumeStock,
  returnStock,
  getLowStockInventoryItems,
  getInventoryTransactions,
} from "../services/inventory.service.js";

import {
  createInventoryItemSchema,
  updateInventoryItemSchema,
  getInventoryQuerySchema,
  receiveStockSchema,
  adjustStockSchema,
  consumeStockSchema,
  returnStockSchema,
  inventoryTransactionQuerySchema,
} from "../validators/inventory.validator.js";

// ======================================================
// HELPERS
// ======================================================

function getAuth(res: Response) {
  const auth = res.locals.auth;

  if (!auth) {
    throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
  }

  return auth as {
    userId: string;
    organizationId: string;
    role: string;
  };
}

function getUuidParam(req: Request, paramName: string): string {
  const result = z.string().uuid().safeParse(req.params[paramName]);

  if (!result.success) {
    throw new AppError(
      `Invalid ${paramName}`,
      400,
      "INVALID_PARAMETER"
    );
  }

  return result.data;
}

// ======================================================
// CREATE INVENTORY ITEM
// ======================================================

export async function createInventoryItemController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const input = createInventoryItemSchema.parse(req.body);

    const item = await createInventoryItem({
      organizationId: auth.organizationId,
      actorId: auth.userId,
      data: input,
    });

    res.status(201).json({
      success: true,
      message: "Inventory item created successfully",
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// UPDATE INVENTORY ITEM
// ======================================================

export async function updateInventoryItemController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const input = updateInventoryItemSchema.parse(req.body);

    const item = await updateInventoryItem({
      inventoryItemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      data: input,
    });

    res.status(200).json({
      success: true,
      message: "Inventory item updated successfully",
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// LIST INVENTORY ITEMS
// ======================================================

export async function getInventoryItemsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const query = getInventoryQuerySchema.parse(req.query);

    const result = await getInventoryItems(
      auth.organizationId,
      query
    );

    res.status(200).json({
      success: true,
      message: "Inventory items fetched successfully",
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// GET INVENTORY ITEM DETAILS
// ======================================================

export async function getInventoryItemByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");

    const item = await getInventoryItemById(
      inventoryItemId,
      auth.organizationId
    );

    res.status(200).json({
      success: true,
      message: "Inventory item fetched successfully",
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// RECEIVE STOCK
// ======================================================

export async function receiveStockController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const input = receiveStockSchema.parse(req.body);

    await respondIdempotent(req, res, {
      payload: { inventoryItemId, ...input },
      status: 201,
      message: "Stock received successfully",
      operation: (tx) => receiveStock({
      inventoryItemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      data: input,
    }, tx),
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// ADJUST STOCK
// ======================================================

export async function adjustStockController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const input = adjustStockSchema.parse(req.body);

    await respondIdempotent(req, res, {
      payload: { inventoryItemId, ...input },
      status: 201,
      message: "Stock adjusted successfully",
      operation: (tx) => adjustStock({
      inventoryItemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      data: input,
    }, tx),
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// CONSUME STOCK FOR WORK ORDER
// ======================================================

export async function consumeStockController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const input = consumeStockSchema.parse(req.body);

    await respondIdempotent(req, res, {
      payload: { inventoryItemId, ...input },
      status: 201,
      message: "Stock consumed successfully",
      isolationLevel: "Serializable",
      operation: (tx) => consumeStock({
      inventoryItemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      role: auth.role,
      data: input,
    }, tx),
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// RETURN UNUSED STOCK
// ======================================================

export async function returnStockController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const input = returnStockSchema.parse(req.body);

    await respondIdempotent(req, res, {
      payload: { inventoryItemId, ...input },
      status: 201,
      message: "Stock returned successfully",
      isolationLevel: "Serializable",
      operation: (tx) => returnStock({
      inventoryItemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      role: auth.role,
      data: input,
    }, tx),
    });
  } catch (error) {
    next(error);
  }
}


export async function getInventoryTransactionsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const inventoryItemId = getUuidParam(req, "inventoryItemId");
    const query = inventoryTransactionQuerySchema.parse(req.query);

    const result = await getInventoryTransactions({
      inventoryItemId,
      organizationId: auth.organizationId,
      query,
    });

    res.status(200).json({
      success: true,
      message: "Inventory transaction history fetched successfully",
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getLowStockInventoryItemsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const query = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);

    const result = await getLowStockInventoryItems({
      organizationId: auth.organizationId,
      ...query,
    });

    res.status(200).json({
      success: true,
      message: "Low-stock inventory fetched successfully",
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

