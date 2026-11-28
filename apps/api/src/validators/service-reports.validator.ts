import { z } from "zod";

const optionalText = z.string().trim().max(5000).optional();

export const createServiceReportSchema = z.object({
  // The work summary.
  notes: z
    .string()
    .trim()
    .min(10, "Report notes must contain at least 10 characters")
    .max(5000, "Report notes cannot exceed 5000 characters"),
  diagnosis: optionalText,
  correctiveAction: optionalText,
  signature: z
    .object({
      signerName: z.string().trim().min(2).max(120),
      signerRole: z.string().trim().min(2).max(80).default("Customer representative"),
      // PNG data URL from the signature pad.
      dataUrl: z
        .string()
        .startsWith("data:image/png;base64,", "Signature must be a PNG image")
        .max(70_000, "Signature image is too large"),
    })
    .optional(),
});

export type CreateServiceReportInput = z.infer<typeof createServiceReportSchema>;
