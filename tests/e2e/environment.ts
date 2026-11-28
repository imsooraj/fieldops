import { config } from "dotenv";

config({ quiet: true });

// A throwaway password for the disposable end-to-end database only.
export const E2E_PASSWORD = "e2e-only-password-123";

export function e2eDatabaseUrl(): string {
  const base = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;

  if (!base) throw new Error("DATABASE_URL is not configured");

  const url = new URL(base);

  if (!url.pathname.endsWith("_e2e")) url.pathname = `${url.pathname}_e2e`;

  return url.toString();
}
