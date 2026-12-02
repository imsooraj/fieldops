import { z } from "zod";

export const technicianAvailabilityQuerySchema = z
  .object({
    start: z.coerce.date({
      error: "A valid start date is required",
    }),

    end: z.coerce.date({
      error: "A valid end date is required",
    }),

    // When rescheduling, the job being moved must not count against anyone.
    excludeWorkOrderId: z.string().uuid().optional(),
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


export const technicianDirectoryQuerySchema = z
  .object({
    start: z.coerce.date({ error: "A valid start date is required" }),
    end: z.coerce.date({ error: "A valid end date is required" }),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .refine((size) => [20, 50, 100].includes(size), "Page size must be 20, 50 or 100")
      .default(20),
    search: z.string().trim().max(100).optional(),
    status: z.enum(["AVAILABLE", "BUSY", "ON_JOB", "UNSCHEDULED"]).optional(),
    // Comma separated. A technician must hold every one of them.
    skills: z.string().max(500).optional(),
    // Skills the selected job needs, used for ranking and matching.
    requiredSkills: z.string().max(500).optional(),
    teamId: z.string().uuid().optional(),
    noConflicts: z.enum(["true", "false"]).optional(),
    sort: z.enum(["best", "workload", "conflicts", "name", "skills"]).default("best"),
    // Returns just this person, to re-check a selection for the current window.
    technicianId: z.string().uuid().optional(),
  })
  .refine((data) => data.end > data.start, {
    message: "End date must be after start date",
    path: ["end"],
  });

export type TechnicianDirectoryQuery = z.infer<typeof technicianDirectoryQuerySchema>;
