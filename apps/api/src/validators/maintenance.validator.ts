import { z } from "zod";
import { WorkOrderPriority } from "../generated/prisma/client.js";

export const createPlanSchema = z.object({
  assetId: z.string().uuid(),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(WorkOrderPriority).default("MEDIUM"),
  intervalDays: z.number().int().min(1).max(1825),
  leadDays: z.number().int().min(0).max(90).default(7),
  nextDueAt: z.coerce.date(),
});

export const updatePlanSchema = createPlanSchema
  .omit({ assetId: true })
  .partial()
  .extend({ isActive: z.boolean().optional() });
