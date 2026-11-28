// Post-deployment smoke test: node scripts/smoke.mjs https://your-host
const base = (process.argv[2] || "http://localhost:8080").replace(/\/$/, "");

const checks = [
  ["API is alive", "/health", 200],
  ["Database is reachable", "/health/ready", 200],
  ["Protected routes require sign-in", "/api/v1/work-orders", 401],
];

let failed = false;

for (const [name, path, expected] of checks) {
  const status = await fetch(`${base}${path}`).then((r) => r.status, (e) => e.message);
  const passed = status === expected;
  failed ||= !passed;
  console.log(`${passed ? "PASS" : "FAIL"}  ${name} (${path} -> ${status})`);
}

process.exitCode = failed ? 1 : 0;
