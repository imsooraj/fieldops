# Deployment

## Components

| Component | Artifact |
| --- | --- |
| Web | `apps/web/Dockerfile` (static files behind nginx, proxies `/api`) |
| API | `apps/api/Dockerfile`, `node dist/server.js` |
| Worker | Same API image, `node dist/worker.js` (run one or more) |
| Database | Managed PostgreSQL 16 |
| Files | S3-compatible bucket (`STORAGE_DRIVER=s3`) |

Serve web and API from the same site so the SameSite cookie works. Keep development, staging
and production settings separate and load secrets from the platform's secret manager.

## Production settings

- `NODE_ENV=production`, `DATABASE_URL`, `WEB_ORIGIN` (exact public origin)
- `COOKIE_SECURE=true` (the compose default of `false` is for plain-HTTP localhost only)
- `TRUST_PROXY=1` behind a reverse proxy, so rate limits see client addresses
- `STORAGE_DRIVER=s3` and the `S3_*` / AWS credential variables
- HTTPS and HSTS at the load balancer

One-time invitation and reset links are **not** returned in production unless
`EXPOSE_ONE_TIME_LINKS=true`. No email provider is integrated yet, so either set it or add one.

## Release steps

1. Open a pull request. CI runs lint, typecheck, tests, browser tests and image builds.
2. Back up the database.
3. Deploy to staging; run `node scripts/smoke.mjs https://staging.example`.
4. Review new migration SQL, then apply with `npm run db:migrate`.
5. Deploy production (API, worker, web) and run the smoke test again.
6. Watch error rate, latency and `failedJobs`.

CI builds and verifies images but does not push or deploy them; that depends on the hosting
platform chosen.

## Monitoring

- `GET /health` for liveness, `GET /health/ready` for database readiness and `failedJobs`.
- Logs are one JSON line per request with `requestId`, status and duration.
- Alert on 5xx rate, slow requests, `failedJobs > 0`, a stopped worker and database health.

## Rollback and recovery

- **Application:** redeploy the previous image. Migrations so far only add things, so earlier
  code runs against the newer schema.
- **Failed migration:** inspect with `prisma migrate status`, fix the cause, then
  `prisma migrate resolve --rolled-back <name>` and apply again. Restore from backup if data
  was damaged.
- **Backups:** daily automated snapshots with point-in-time recovery. Test a restore regularly.
  Back up the file bucket with versioning.

## Scaling notes

The API can run several instances: live events travel through PostgreSQL `LISTEN/NOTIFY`.
Rate-limit counters are per instance; use a shared store if strict global limits matter.
