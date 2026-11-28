export const ALLOWED_UPLOADS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const;

export type AllowedMimeType = keyof typeof ALLOWED_UPLOADS;

// Trust the file's leading bytes, never the client-declared content type.
export function detectMimeType(buffer: Buffer): AllowedMimeType | null {
  const startsWith = (bytes: number[], offset = 0) =>
    bytes.every((byte, index) => buffer[offset + index] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  if (startsWith([0x25, 0x50, 0x44, 0x46])) return "application/pdf";

  return null;
}
