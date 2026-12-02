# SimpliField

**Field Operations, Made Simple.**

A field service management platform for companies that maintain equipment at customer sites.
It covers the whole job: request, dispatch, execution, inspection, evidence, service report,
supervisor review and closure, with stock, SLAs and an audit trail.

![Dashboard](docs/screenshots/dashboard.png)

## The problem

| Who | Needs |
| --- | --- |
| Technician | Assigned work, site details and required checks, usable on a phone and in poor coverage |
| Dispatcher | Assign and reschedule with workload, skills and conflicts visible |
| Manager | Consistent reports and evidence, approval and rework tracking |
| Administrator | Users, teams, sites, assets, checklists and settings |
| Customer | Request service, follow progress, download approved reports |

## Stack

React, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Zod · Node.js, Express ·
PostgreSQL, Prisma · Server-Sent Events · service worker and IndexedDB · Vitest, Supertest,
Testing Library, Playwright · Docker, GitHub Actions.

## Local setup

Requires Node.js 24 and Docker.

```bash
cp .env.example .env          # replace the placeholders
npm install
docker compose up -d          # PostgreSQL
npm run db:generate
npm run db:migrate
npm run db:seed               # demo data, safe to run repeatedly
```

Create `apps/web/.env.local` containing `VITE_API_BASE_URL=http://localhost:5000`, then run
each of these in its own terminal:

```bash
npm run dev:api      # http://localhost:5000
npm run dev:worker   # notifications, SLA alerts, preventive maintenance, cleanup
npm run dev:web      # http://localhost:5173
```

**The worker is required** for notifications, overdue and SLA alerts and recurring maintenance.

### Optional integrations

Each one stays off until configured in `.env` (see `.env.example`). Restart the API and worker
after changing it.

| Feature | Settings | Without it |
| --- | --- | --- |
| Invitation and password-reset email | `SMTP_URL` or `SMTP_HOST`, `EMAIL_FROM` | Administrators copy one-time links |
| Web Push notifications | `VAPID_*` (`npm run vapid:generate -w @simplifield/api`) | In-app notifications only |
| Road-based route planning | `ROUTING_URL` (OSRM-compatible) | Straight-line estimate |

Maps are Google Maps. Without a key, the route plan and "View map" use Google's embedded view.
For the interactive route map (numbered stops, highlighting), put a key with the **Maps JavaScript
API** and **Maps Embed API** enabled in `apps/web/.env.local` as `VITE_GOOGLE_MAPS_API_KEY`, then
restart the web server.

### Demo accounts

`npm run db:seed` creates these accounts with the password in `FIELDOPS_TEST_PASSWORD`.
Accounts that already exist keep their current password.

| Role | Email |
| --- | --- |
| Administrator | admin@fieldops.local |
| Dispatcher | dispatcher@fieldops.local |
| Manager | manager@fieldops.local |
| Technician | technician@fieldops.local, priya.nair@fieldops.local, arjun.menon@fieldops.local, fatima.ali@fieldops.local |
| Customer portal | customer@fieldops.local |

To start empty instead, run `npm run bootstrap-admin -w @simplifield/api`.

## Checks

```bash
npm run lint
npm run typecheck
npm test              # unit, API integration and component tests
npx playwright install chromium
npm run test:e2e      # browser journeys on a disposable database
npm run build
```

API tests use `<database>_test` and browser tests use `<database>_e2e`. Both are dropped and
recreated on each run; the development database is not touched.

## Run everything in containers

```bash
docker compose --profile app up --build     # http://localhost:8080
node scripts/smoke.mjs http://localhost:8080
```

## Documentation

- [Architecture, folder structure and data model](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Deployment, monitoring and rollback](docs/DEPLOYMENT.md)
- [Data retention](docs/DATA-RETENTION.md)
- [Blueprint coverage, offline scope, known limitations and roadmap](docs/BLUEPRINT-COVERAGE.md)
- Screenshots in [docs/screenshots](docs/screenshots), demo recordings in [docs/demo](docs/demo)
