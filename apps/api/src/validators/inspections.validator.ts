
import { z } from "zod";

export const startInspectionSchema = z.object({
  templateId: z.string().uuid(),
});

export const saveInspectionResultSchema = z
  .object({
    response: z.unknown().optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
  })
  .refine(
    (data) =>
      Object.prototype.hasOwnProperty.call(data, "response") ||
      Object.prototype.hasOwnProperty.call(data, "notes"),
    { message: "Provide a response or notes to save" }
  );

export const saveInspectionResultsSchema = z.object({
  inspectionId: z.string().uuid(),
  results: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        response: z.unknown().optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
      })
    )
    .min(1)
    .max(100),
});

// Required to submit when a safety-critical item failed.
export const submitInspectionSchema = z.object({
  escalationNote: z.string().trim().min(10).max(2000).optional(),
});

export const inspectionRouteParamsSchema = z.object({
  workOrderId: z.string().uuid(),
  inspectionId: z.string().uuid(),
});

export const inspectionResultRouteParamsSchema = z.object({
  workOrderId: z.string().uuid(),
  inspectionId: z.string().uuid(),
  itemId: z.string().uuid(),
});

export type StartInspectionInput = z.infer<
  typeof startInspectionSchema
>;

export type SaveInspectionResultInput = z.infer<
  typeof saveInspectionResultSchema
>;
