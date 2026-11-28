
import { z } from "zod";

// ======================================================
// INVENTORY ITEM
// ======================================================

export const createInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "SKU is required")
    .max(64)
    .transform((value) => value.toUpperCase()),

  name: z.string().trim().min(2).max(150),

  description: z.string().trim().max(1000).optional(),

  unit: z.string().trim().min(1).max(30),

  lowStockAt: z.number().finite().min(0).default(0),
});

export const updateInventoryItemSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .transform((value) => value.toUpperCase())
      .optional(),

    name: z.string().trim().min(2).max(150).optional(),

    description: z.string().trim().max(1000).nullable().optional(),

    unit: z.string().trim().min(1).max(30).optional(),

    lowStockAt: z.number().finite().min(0).optional(),

    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

// ======================================================
// STOCK OPERATIONS
// ======================================================

export const receiveStockSchema = z.object({
  quantity: z.number().finite().positive(),

  unitCost: z.number().finite().min(0).optional(),

  notes: z.string().trim().max(1000).optional(),
});

export const adjustStockSchema = z.object({
  direction: z.enum(["INCREASE", "DECREASE"]),

  quantity: z.number().finite().positive(),

  notes: z.string().trim().min(3).max(1000),
});

export const consumeStockSchema = z.object({
  workOrderId: z.string().uuid(),

  quantity: z.number().finite().positive(),

  notes: z.string().trim().max(1000).optional(),
});

export const returnStockSchema = z.object({
  workOrderId: z.string().uuid(),

  quantity: z.number().finite().positive(),

  notes: z.string().trim().max(1000).optional(),
});

// ======================================================
// INVENTORY LIST FILTERS
// ======================================================

export const getInventoryQuerySchema = z.object({
  search: z.string().trim().optional(),

  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),

  lowStockOnly: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),

  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});

// ======================================================
// TYPES
// ======================================================

export type CreateInventoryItemInput = z.infer<
  typeof createInventoryItemSchema
>;

export type UpdateInventoryItemInput = z.infer<
  typeof updateInventoryItemSchema
>;

export type ReceiveStockInput = z.infer<typeof receiveStockSchema>;

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;

export type ConsumeStockInput = z.infer<typeof consumeStockSchema>;

export type ReturnStockInput = z.infer<typeof returnStockSchema>;

export type GetInventoryQuery = z.infer<typeof getInventoryQuerySchema>;


export const inventoryTransactionQuerySchema = z.object({
  type: z
    .enum(["RECEIVED", "CONSUMED", "RETURNED", "ADJUSTMENT"])
    .optional(),

  workOrderId: z.string().uuid().optional(),

  startDate: z.coerce.date().optional(),

  endDate: z.coerce.date().optional(),

  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  sortOrder: z.enum(["asc", "desc"]).default("desc"),
}).refine(
  (data) =>
    !data.startDate ||
    !data.endDate ||
    data.startDate <= data.endDate,
  {
    message: "Start date must be before or equal to end date",
    path: ["startDate"],
  }
);

export type InventoryTransactionQuery = z.infer<
  typeof inventoryTransactionQuerySchema
>;
