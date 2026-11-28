import { execSync } from "node:child_process";
import path from "node:path";
import pg from "pg";

import { testDatabaseUrl } from "./env.js";

// Recreates the test database from the committed migrations.
export default async function setup(): Promise<void> {
  const url = new URL(testDatabaseUrl());
  const name = url.pathname.slice(1);

  if (!/^[a-z0-9_]+_test$/i.test(name)) {
    throw new Error(`Refusing to reset a database that is not a test database: ${name}`);
  }

  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";

  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${name}"`);
  await client.end();

  execSync("npx prisma migrate deploy --config prisma7.config.ts", {
    cwd: path.resolve(process.cwd(), "../.."),
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: "pipe",
  });
}
