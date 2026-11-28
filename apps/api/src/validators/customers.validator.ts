import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));
const optionalEmail = z.string().trim().email("Please provide a valid email").optional().or(z.literal(""));

export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must contain at least 2 characters")
    .max(150, "Customer name cannot exceed 150 characters"),
  email: optionalEmail,
  phone: optionalText(20),
});

export const updateCustomerSchema = createCustomerSchema.partial();

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: optionalEmail,
  phone: optionalText(20),
  title: optionalText(80),
  isPrimary: z.boolean().default(false),
});

export const createSiteSchema = z.object({
  customerId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().min(3).max(250),
  city: z.string().trim().min(2).max(100),
  state: optionalText(100),
  postalCode: optionalText(20),
  country: z.string().trim().min(2).max(80),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  accessInstructions: optionalText(2000),
});

export const updateSiteSchema = createSiteSchema.omit({ customerId: true }).partial();

export const createAssetSchema = z.object({
  siteId: z.string().uuid(),
  name: z.string().trim().min(2).max(150),
  type: z.string().trim().min(2).max(80),
  serialNumber: optionalText(100),
  manufacturer: optionalText(100),
  model: optionalText(100),
  installedAt: z.coerce.date().nullable().optional(),
  warrantyProvider: optionalText(100),
  warrantyExpiresAt: z.coerce.date().nullable().optional(),
  notes: optionalText(2000),
});

export const updateAssetSchema = createAssetSchema
  .omit({ siteId: true })
  .partial()
  .extend({ isActive: z.boolean().optional() });

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
