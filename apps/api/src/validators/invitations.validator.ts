import { z } from "zod";
import { ALL_ROLES, type Role } from "../constants/roles.js";

export const createInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email("Please provide a valid email address")
      .transform((email) => email.toLowerCase()),
    role: z.enum(ALL_ROLES as [Role, ...Role[]]),
    customerId: z.string().uuid().optional(),
  })
  .refine((data) => data.role !== "CUSTOMER" || Boolean(data.customerId), {
    message: "Choose the customer this portal user belongs to",
    path: ["customerId"],
  });

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
