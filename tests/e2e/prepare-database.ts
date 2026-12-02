import { execSync } from "node:child_process";
import pg from "pg";

import { e2eDatabaseUrl } from "./environment";

async function main(): Promise<void> {
  const url = new URL(e2eDatabaseUrl());
  const name = url.pathname.slice(1);

  if (!/^[a-z0-9_]+_e2e$/i.test(name)) {
    throw new Error(`Refusing to reset a database that is not an e2e database: ${name}`);
  }

  const maintenance = new URL(url);
  maintenance.pathname = "/postgres";
  const client = new pg.Client({ connectionString: maintenance.toString() });

  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${name}"`);
  await client.end();

  const env = { ...process.env, DATABASE_URL: url.toString() };

  execSync("npx prisma migrate deploy --config prisma7.config.ts", { env, stdio: "inherit" });
  execSync("npm run seed -w @simplifield/api", { env, stdio: "ignore" });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
