import { defineConfig, devices } from "@playwright/test";
import { config } from "dotenv";

import { E2E_PASSWORD, e2eDatabaseUrl } from "./tests/e2e/environment";

config({ quiet: true });

// Separate ports and database, so a running development stack is untouched.
const API_PORT = 5055;
const WEB_PORT = 5175;

const apiEnv = {
  DATABASE_URL: e2eDatabaseUrl(),
  PORT: String(API_PORT),
  WEB_ORIGIN: `http://localhost:${WEB_PORT}`,
  FIELDOPS_TEST_PASSWORD: E2E_PASSWORD,
  UPLOAD_DIR: "node_modules/.tmp/e2e-uploads",
  STORAGE_DRIVER: "local",
  DISABLE_RATE_LIMIT: "true",
  // Never use real email, push or routing services from tests.
  SMTP_URL: "",
  SMTP_HOST: "",
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
  ROUTING_URL: "",
};

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    video: process.env.DEMO_VIDEO ? "on" : "off",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Recreate and seed the database before the API starts.
      command: "npx tsx tests/e2e/prepare-database.ts && npm run start:e2e -w @simplifield/api",
      url: `http://localhost:${API_PORT}/health/ready`,
      env: apiEnv,
      timeout: 180_000,
    },
    {
      command: `npm run dev -w web -- --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      // Tests never use a real Maps key.
      env: { VITE_API_BASE_URL: `http://localhost:${API_PORT}`, VITE_GOOGLE_MAPS_API_KEY: "" },
      timeout: 120_000,
    },
  ],
});
