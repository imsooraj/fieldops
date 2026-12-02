import { z } from "zod";
import { ALL_ROLES, type Role } from "../constants/roles.js";

const password = z
  .string()
  .min(12, "Password must contain at least 12 characters")
  .max(128);

const role = z.enum(ALL_ROLES as [Role, ...Role[]]);

export const acceptInvitationSchema = z.object({
  token: z.string().min(32).max(128),
  name: z.string().trim().min(2).max(120),
  password,
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(128),
  password,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const updateMemberSchema = z.object({
  role: role.optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  teamId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
});

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const technicianProfileSchema = z
  .object({
    phone: z.string().trim().max(30).nullable().optional(),
    skills: z.array(z.string().trim().min(1).max(50)).max(30),
    workDays: z.array(z.number().int().min(1).max(7)).max(7),
    dayStart: time,
    dayEnd: time,
    isAvailable: z.boolean(),
    baseLatitude: z.number().min(-90).max(90).nullable().optional(),
    baseLongitude: z.number().min(-180).max(180).nullable().optional(),
  })
  .refine((data) => data.dayEnd > data.dayStart, {
    message: "Working day must end after it starts",
    path: ["dayEnd"],
  });

export const organizationSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  settings: z
    .object({
      timezone: z.string().trim().max(60).optional(),
      supportEmail: z.string().trim().email().or(z.literal("")).optional(),
    })
    .optional(),
});

export const teamSchema = z.object({ name: z.string().trim().min(2).max(80) });
