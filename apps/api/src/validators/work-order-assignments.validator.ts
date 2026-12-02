
import { z } from "zod";

const scheduleFields = {
  scheduledStart: z.coerce.date().optional(),
  scheduledEnd: z.coerce.date().optional(),
};

export const assignWorkOrderSchema = z
  .object({
    technicianId: z
      .string()
      .trim()
      .min(1, "Technician ID is required"),

    ...scheduleFields,
  })
  .refine(
    (data) =>
      (data.scheduledStart === undefined &&
        data.scheduledEnd === undefined) ||
      (data.scheduledStart !== undefined &&
        data.scheduledEnd !== undefined),
    {
      message: "Both scheduled start and end are required",
      path: ["scheduledEnd"],
    }
  )
  .refine(
    (data) => {
      if (!data.scheduledStart || !data.scheduledEnd) {
        return true;
      }

      return data.scheduledEnd > data.scheduledStart;
    },
    {
      message: "Scheduled end must be after scheduled start",
      path: ["scheduledEnd"],
    }
  );

export type AssignWorkOrderInput = z.infer<
  typeof assignWorkOrderSchema
>;

export const updateWorkOrderAssignmentSchema = z
  .object({
    technicianId: z
      .string()
      .trim()
      .min(1, "Technician ID is required")
      .optional(),

    ...scheduleFields,
    // Refuse the change if the job has left this status in the meantime.
    expectedStatus: z.literal("ASSIGNED").optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.technicianId !== undefined ||
      data.scheduledStart !== undefined ||
      data.scheduledEnd !== undefined,
    {
      message: "Provide a technician or schedule change",
    }
  )
  .refine(
    (data) => {
      if (!data.scheduledStart || !data.scheduledEnd) {
        return true;
      }

      return data.scheduledEnd > data.scheduledStart;
    },
    {
      message: "Scheduled end must be after scheduled start",
      path: ["scheduledEnd"],
    }
  );

export type UpdateWorkOrderAssignmentInput = z.infer<
  typeof updateWorkOrderAssignmentSchema
>;
