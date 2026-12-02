import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), quiet: true });

// Tests always run against "<database>_test", never the development database.
export function testDatabaseUrl(): string {
  const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL!);

  if (!url.pathname.endsWith("_test")) url.pathname = `${url.pathname}_test`;

  return url.toString();
}

process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = "test";
process.env.UPLOAD_DIR = path.resolve(process.cwd(), "node_modules/.tmp/uploads");
process.env.STORAGE_DRIVER = "local";

// Tests never use real email, push or routing services, whatever .env says.
for (const name of ["SMTP_URL", "SMTP_HOST", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "ROUTING_URL"]) {
  process.env[name] = "";
}
