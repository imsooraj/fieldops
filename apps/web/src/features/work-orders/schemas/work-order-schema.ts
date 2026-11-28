import { z } from "zod";

export const workOrderSchema = z
  .object({
    siteId: z.string().min(1, "Choose a site"),
    assetId: z.string(),
    title: z
      .string()
      .trim()
      .min(3, "Title must contain at least 3 characters")
      .max(150, "Title cannot exceed 150 characters"),
    description: z.string().trim().max(2000, "Description is too long"),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
    scheduledStart: z.string(),
    scheduledEnd: z.string(),
    requiredSkills: z.string(),
  })
  .refine(
    (data) =>
      !data.scheduledStart || !data.scheduledEnd || data.scheduledEnd > data.scheduledStart,
    { message: "End must be after start", path: ["scheduledEnd"] }
  );

export type WorkOrderFormValues = z.infer<typeof workOrderSchema>;
