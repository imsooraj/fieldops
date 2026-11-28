import { z } from "zod";

export const serviceRequestSchema = z.object({
  siteId: z.string().uuid(),
  assetId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(10).max(2000),
});
