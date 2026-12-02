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
`EXPOSE_ONE_TIME_LINKS=true`. Configure email so people receive them.

## Integrations

The API and the worker need the same variables.

**Email.** Any SMTP provider: set `SMTP_URL`, or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and
`SMTP_PASSWORD`, plus `EMAIL_FROM` on a domain you have verified with the provider (SPF and DKIM).
`WEB_ORIGIN` builds the links in the messages. Delivery is attempted once; administrators see a
failure and can send again.

**Web Push.** Generate one VAPID key pair per environment with
`npm run vapid:generate -w @simplifield/api` and keep the private key secret. Changing keys means
every device must turn push on again. Requires HTTPS (localhost is exempt). The worker needs
outbound HTTPS to the browser vendors' push services. iOS only supports push for sites added to
the Home Screen.

**Road routing.** Point `ROUTING_URL` at an OSRM-compatible server. Do not rely on the public OSRM
demo server in production. To host your own, download a region extract (`.osm.pbf`) from
Geofabrik into `./osrm-data/region.osm.pbf`, then:

```bash
for step in "osrm-extract -p /opt/car.lua /data/region.osm.pbf"             "osrm-partition /data/region.osrm" "osrm-customize /data/region.osrm"; do
  docker run --rm -v "$PWD/osrm-data:/data" ghcr.io/project-osrm/osrm-backend $step
done
docker compose --profile routing up -d osrm
```

Set `ROUTING_URL=http://localhost:5001` (`http://osrm:5000` for the containerised API). Routes
over 25 stops, and any server error, fall back to straight-line estimates. Live traffic is not
considered.

**Google Maps.** Create a key with billing enabled and turn on the **Maps JavaScript API** (the
route plan) and the **Maps Embed API** ("View map"). Restrict it to your web origin (HTTP referrer)
and to those two APIs; anyone using the app can see it. Set `VITE_GOOGLE_MAPS_API_KEY` when the web
app is built. Without a key the app uses Google's keyless embed address, which Google does not
document or guarantee: the route plan then shows Google's own directions or one stop at a time,
without numbered markers.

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
