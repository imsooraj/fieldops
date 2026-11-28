import { z } from "zod";

export const technicianAvailabilityQuerySchema = z
  .object({
    start: z.coerce.date({
      error: "A valid start date is required",
    }),

    end: z.coerce.date({
      error: "A valid end date is required",
    }),
  })
  .refine(
    (data) => data.end > data.start,
    {
      message: "End date must be after start date",
      path: ["end"],
    }
  );

export type TechnicianAvailabilityQuery = z.infer<
  typeof technicianAvailabilityQuerySchema
>;