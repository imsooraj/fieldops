import { z } from "zod";

// HTML inputs produce strings; these turn them into API values.
export const required = (label: string, min = 2) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`);

export const optional = z.string().trim().optional().default("");

export const optionalNumber = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? Number(value) : null))
  .refine((value) => value === null || Number.isFinite(value), "Enter a number");

export const positiveNumber = (label: string) =>
  z.coerce.number({ error: `${label} is required` }).positive(`${label} must be greater than zero`);

export const optionalDate = z
  .string()
  .optional()
  .transform((value) => (value ? new Date(value).toISOString() : null));

export const choose = (label: string) => z.string().min(1, `Choose a ${label}`);

// "a, b" -> ["a", "b"]
export const list = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );

// For text inputs: anything that is not a plain decimal number is reported,
// instead of being silently dropped as <input type="number"> does.
export const optionalDecimal = z
  .string()
  .trim()
  .optional()
  .refine(
    (value) => !value || (/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(value) && Number.isFinite(Number(value))),
    "Enter a valid number"
  )
  .transform((value) => (value ? Number(value) : null));
