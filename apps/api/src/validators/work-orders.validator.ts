import { z } from "zod";
import { WorkOrderPriority, WorkOrderStatus } from "../generated/prisma/client.js";

const priority = z.enum(WorkOrderPriority);
const skills = z.array(z.string().trim().min(1).max(50)).max(20);
const scheduleOrder = {
  message: "Scheduled end must be after scheduled start",
  path: ["scheduledEnd"],
};
const isOrdered = (data: { scheduledStart?: Date | null; scheduledEnd?: Date | null }) =>
  !data.scheduledStart || !data.scheduledEnd || data.scheduledEnd > data.scheduledStart;

export const getWorkOrdersQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  status: z.enum(WorkOrderStatus).optional(),
  priority: priority.optional(),
  siteId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  assetId: z.string().uuid().optional(),
  technicianId: z.string().uuid().optional(),
  overdue: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  scheduledFrom: z.coerce.date().optional(),
  scheduledTo: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  sortBy: z
    .enum(["createdAt", "updatedAt", "scheduledStart", "scheduledEnd", "title", "priority"])
    .default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const updateWorkOrderStatusSchema = z.object({
  nextStatus: z.enum(WorkOrderStatus),
  reason: z.string().trim().min(3).max(1000).optional(),
});

export const workOrderActionSchema = z.object({
  reason: z.string().trim().min(3).max(1000).optional(),
});

export const createWorkOrderSchema = z
  .object({
    siteId: z.string().uuid("A valid site ID is required"),
    assetId: z.string().uuid("A valid asset ID is required").optional().nullable(),
    title: z
      .string()
      .trim()
      .min(3, "Title must contain at least 3 characters")
      .max(150, "Title cannot exceed 150 characters"),
    description: z
      .string()
      .trim()
      .max(2000, "Description cannot exceed 2000 characters")
      .optional()
      .nullable(),
    priority: priority.default("MEDIUM"),
    scheduledStart: z.coerce.date().optional().nullable(),
    scheduledEnd: z.coerce.date().optional().nullable(),
    requiredSkills: skills.default([]),
    asDraft: z.boolean().default(false),
  })
  .refine(isOrdered, scheduleOrder);

export const updateWorkOrderSchema = z
  .object({
    // The version the client last read; stale edits are rejected.
    version: z.number().int().min(0),
    title: z.string().trim().min(3).max(150).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    priority: priority.optional(),
    assetId: z.string().uuid().nullable().optional(),
    scheduledStart: z.coerce.date().nullable().optional(),
    scheduledEnd: z.coerce.date().nullable().optional(),
    requiredSkills: skills.optional(),
  })
  .refine(isOrdered, scheduleOrder);

export type GetWorkOrdersQuery = z.infer<typeof getWorkOrdersQuerySchema>;
export type CreateWorkOrderInput = z.infer<typeof createWorkOrderSchema>;
export type UpdateWorkOrderInput = z.infer<typeof updateWorkOrderSchema>;
