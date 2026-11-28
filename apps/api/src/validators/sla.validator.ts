
import { z } from "zod";
import { WorkOrderPriority } from "../generated/prisma/client.js";

export const upsertSLAPolicySchema = z.object({
  priority: z.nativeEnum(WorkOrderPriority),
  responseTargetMinutes: z.number().int().min(1).max(525600),
  resolutionTargetMinutes: z.number().int().min(1).max(525600),
});

export const updateSLAPolicyStatusSchema = z.object({
  isActive: z.boolean(),
});

export type UpsertSLAPolicyInput = z.infer<
  typeof upsertSLAPolicySchema
>;

export type UpdateSLAPolicyStatusInput = z.infer<
  typeof updateSLAPolicyStatusSchema
>;
