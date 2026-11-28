import { z } from "zod";
import { ALL_ROLES } from "../constants/roles.js";

export const getUsersQuerySchema = z.object({
  role: z.enum(ALL_ROLES as [string, ...string[]]).optional(),

  search: z.string().trim().max(100).optional(),

  includeInactive: z.enum(["true", "false"]).default("false"),

  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type GetUsersQuery = z.infer<
  typeof getUsersQuerySchema
>;