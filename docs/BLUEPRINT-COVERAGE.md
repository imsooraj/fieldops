# Blueprint coverage

## Feature modules

| Blueprint | Where |
| --- | --- |
| 3.1 Role-specific dashboard, KPIs, activity | `dashboard.service.ts`, `features/dashboard` |
| 3.2 Create, search, filter, lifecycle actions | `work-orders.service.ts`, `features/work-orders` |
| 3.3 Dispatch board, calendar, availability, skills, workload, conflicts | `features/dispatch`, `features/scheduling`, assignment and availability services |
| 3.4 Customers, contacts, sites, access notes, assets, warranty, history | `customers.service.ts`, `features/directory` |
| 3.5 Versioned checklists, five response types, required and safety-critical | checklist and inspection services, `features/inspections` |
| 3.6 Diagnosis, summary, action, parts, photos, signature, timestamps | `service-reports.service.ts`, `attachments.service.ts`, report panel |
| 3.7 PWA, drafts, queued operations, sync status, conflicts | `public/sw.js`, `lib/offline`, `features/offline` |
| 3.8 Catalogue, usage, returns, ledger, low-stock alerts | `inventory.service.ts`, `features/inventory` |
| 3.9 Notifications, realtime, overdue and SLA alerts, analytics | outbox worker, `jobs/monitoring.job.ts`, `features/analytics` |
| 3.10 Users, roles, settings, access control, history | `admin.service.ts`, `features/users`, `features/settings` |
| Advanced: recurring maintenance | `maintenance.service.ts`, `features/maintenance` |
| Advanced: route planning | `utils/route-planner.ts`, Schedule page |
| Advanced: customer self-service | `portal.service.ts`, `features/portal` |
| Advanced: PDF reports | `report-pdf.service.ts` |
| Advanced: warranty tracking | asset fields, Assets page filter, warranty alert job |

## Engineering requirements

| Requirement | Status |
| --- | --- |
| Backend-enforced authorization, tenant isolation | Done, tested |
| Sessions with refresh and revocation, argon2, HttpOnly cookies, CSRF origin check, headers, rate limits | Done |
| Zod validation, safe error format | Done |
| Transactions, audit records, optimistic concurrency, idempotency | Done, tested |
| Signed download URLs | S3 driver only; local storage streams after a permission check |
| Unit, API, component, workflow, security, offline and browser tests | Done |
| Docker, CI, health checks, structured logs, rollback notes | Done (CI not yet run on GitHub) |
| README, diagrams, API docs, screenshots, demo recordings, env example | Done |
| Lint and formatting | oxlint; Prettier config provided, existing files not reformatted |

## Offline scope

| Works offline | Needs a connection |
| --- | --- |
| Opening the installed app shell (production build) | Signing in |
| Jobs, work-order list, inspections and schedule previously viewed on this device | Anything not viewed before |
| Accept, start, pause, resume, complete (queued) | Starting or submitting an inspection |
| Checklist answers (queued) | Uploading photos |
| Service report text (saved as a local draft) | Submitting a report, signature, parts |

Queued actions show as *pending sync*, then *synced* or *failed*. A refused action (for example
the job changed meanwhile) stays in the list to retry or discard; nothing is overwritten.
Browser support for installation and storage varies; only Chromium has been tested.

## Known limitations

- No email provider: invitation and password-reset links are handed to the administrator, and
  "forgot password" means asking an administrator.
- Browser notifications appear only while the app is open (no Web Push).
- Route planning uses straight-line distance, not roads.
- The S3 storage driver and the MinIO compose profile have not been exercised against a server.
- Realtime uses Server-Sent Events rather than Socket.IO.
- Web and API types are declared separately; there is no shared `packages/contracts`.
- Demo data is `apps/api/src/scripts/seed-demo.ts` rather than `prisma/seed.ts`.
- No staging or production environment exists yet.
- Component and browser tests cover the core journey, not every screen's every action.

## Roadmap

Email delivery, Web Push, offline photo upload, road-based routing, shared contract types,
and a deployment pipeline for the chosen host.

## Resume claims

The blueprint's resume template should only be used for what you have run and understand
yourself. In particular, do not claim a deployment or performance figures.
