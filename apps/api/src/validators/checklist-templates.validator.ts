
import { z } from "zod";

const responseTypes = [
  "YES_NO",
  "PASS_FAIL",
  "TEXT",
  "NUMBER",
  "PHOTO",
] as const;

export const LIMITS_NUMBER_ONLY = "Minimum and maximum apply only to Number questions";

type Limits = { responseType?: string; minValue?: number | null; maxValue?: number | null };

// Null or absent is accepted for every type; an actual limit only for NUMBER.
function limitsMatchType(data: Limits, context: z.RefinementCtx) {
  if (!data.responseType || data.responseType === "NUMBER") return;

  for (const field of ["minValue", "maxValue"] as const) {
    if (data[field] != null) {
      context.addIssue({ code: "custom", path: [field], message: LIMITS_NUMBER_ONLY });
    }
  }
}

export const createChecklistTemplateSchema = z.object({
  templateCode: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(
      /^[A-Z0-9_-]+$/,
      "Use uppercase letters, numbers, underscores or hyphens"
    ),

  name: z.string().trim().min(3).max(150),

  description: z.string().trim().max(1000).nullable().optional(),
});

export const addChecklistItemSchema = z
  .object({
    question: z.string().trim().min(3).max(500),

    description: z.string().trim().max(1000).nullable().optional(),

    responseType: z.enum(responseTypes),

    isRequired: z.boolean().default(true),

    isSafetyCritical: z.boolean().default(false),

    sortOrder: z.number().int().min(0).optional(),

    minValue: z.number().nullable().optional(),

    maxValue: z.number().nullable().optional(),

    options: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .refine(
    (data) =>
      data.minValue == null ||
      data.maxValue == null ||
      data.maxValue >= data.minValue,
    {
      message: "Maximum value must be greater than or equal to minimum value",
      path: ["maxValue"],
    }
  )
  .superRefine(limitsMatchType);

export const updateChecklistItemSchema = z
  .object({
    question: z.string().trim().min(3).max(500).optional(),

    description: z.string().trim().max(1000).nullable().optional(),

    responseType: z.enum(responseTypes).optional(),

    isRequired: z.boolean().optional(),

    isSafetyCritical: z.boolean().optional(),

    minValue: z.number().nullable().optional(),

    maxValue: z.number().nullable().optional(),

    options: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  })
  .refine(
    (data) =>
      data.minValue == null ||
      data.maxValue == null ||
      data.maxValue >= data.minValue,
    {
      message: "Maximum value must be greater than or equal to minimum value",
      path: ["maxValue"],
    }
  )
  .superRefine(limitsMatchType);

export const reorderChecklistItemsSchema = z
  .object({
    itemIds: z.array(z.string().uuid()).min(1),
  })
  .refine(
    (data) => new Set(data.itemIds).size === data.itemIds.length,
    {
      message: "Duplicate checklist item IDs are not allowed",
      path: ["itemIds"],
    }
  );

export const checklistTemplateIdSchema = z.object({
  templateId: z.string().uuid(),
});

export const checklistItemParamsSchema = z.object({
  templateId: z.string().uuid(),
  itemId: z.string().uuid(),
});

export const listChecklistTemplatesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  search: z.string().trim().optional(),

  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
});

export type CreateChecklistTemplateInput = z.infer<
  typeof createChecklistTemplateSchema
>;

export type AddChecklistItemInput = z.infer<
  typeof addChecklistItemSchema
>;

export type UpdateChecklistItemInput = z.infer<
  typeof updateChecklistItemSchema
>;

export type ReorderChecklistItemsInput = z.infer<
  typeof reorderChecklistItemsSchema
>;

export type ListChecklistTemplatesQuery = z.infer<
  typeof listChecklistTemplatesQuerySchema
>;
