# Architecture

## System

```mermaid
flowchart TD
  B[Browser: React app, service worker, IndexedDB] -->|HTTPS, JSON, session cookie| A[Express API]
  A -->|Server-Sent Events| B
  A --> P[(PostgreSQL via Prisma)]
  A --> S[(File storage: local disk or S3-compatible)]
  W[Background worker] --> P
  P -->|LISTEN / NOTIFY| A
```

A request passes through: security headers, CORS and origin check, rate limit, route,
authentication, role check, Zod validation, controller, service (business rules in a database
transaction with an audit record), response.

## Folder structure

```
apps/api/src/
  app.ts, server.ts, worker.ts
  routes/  controllers/  services/  validators/  middleware/
  constants/        lifecycle and role rules
  jobs/             SLA, overdue, warranty and retention jobs
  workers/          outbox delivery
  storage/          local and S3 drivers
  utils/  config/  errors/  types/  scripts/
apps/api/tests/     unit and integration
apps/web/src/
  app/              router, navigation, providers
  components/       shared UI
  features/<name>/  api, components, hooks, pages, types
  layouts/
  lib/              API client, formatting, offline storage and queue
apps/web/public/    manifest and service worker
prisma/             schema and migrations
tests/e2e/          Playwright journeys
```

## Key decisions

| Decision | Reason |
| --- | --- |
| One scope function (`utils/scope.ts`) decides which jobs a user sees | Tenant, technician and customer isolation in one place. Out-of-scope records return 404. |
| Status changes with side effects have their own endpoints | `ASSIGNED`, `SUBMITTED`, `APPROVED`, `REWORK` and `CLOSED` cannot be set through the generic status route. |
| The API returns `availableActions` | The UI shows buttons from server rules instead of copying them. |
| Compare-and-set updates and a `version` column | Concurrent changes fail with 409 instead of overwriting. |
| Idempotency keys | Retried reports, stock movements and field actions apply once. |
| Transactional outbox | A notification exists only if the change committed. |
| Server-Sent Events instead of Socket.IO | Updates only flow server to client. The blueprint lists Socket.IO as optional. |
| Database sessions in HttpOnly SameSite cookies, rotated on refresh | Immediate revocation; no tokens readable by scripts. |
| Services use Prisma directly | A separate repository layer would not have improved clarity or testing here. |

## Work-order lifecycle

```mermaid
stateDiagram-v2
  [*] --> DRAFT: customer request
  [*] --> CREATED
  DRAFT --> CREATED
  CREATED --> ASSIGNED
  ASSIGNED --> ACCEPTED
  ACCEPTED --> IN_PROGRESS
  IN_PROGRESS --> ON_HOLD
  ON_HOLD --> IN_PROGRESS
  IN_PROGRESS --> COMPLETED
  COMPLETED --> SUBMITTED
  SUBMITTED --> APPROVED
  SUBMITTED --> REWORK
  REWORK --> IN_PROGRESS
  APPROVED --> CLOSED
  COMPLETED --> REOPENED
  APPROVED --> REOPENED
  REOPENED --> ASSIGNED
```

`CANCELLED` is reachable from `DRAFT`, `CREATED`, `ASSIGNED`, `ACCEPTED`, `ON_HOLD`, `REWORK`
and `REOPENED`. Blueprint names map as: OPEN = `CREATED`, UNDER_REVIEW = `SUBMITTED`,
REWORK_REQUIRED = `REWORK`. The exact rules are in `apps/api/src/constants/`.

## Data model

`prisma/schema.prisma` is the source of truth.

```mermaid
erDiagram
  Organization ||--o{ Membership : has
  User ||--o{ Membership : holds
  User ||--o| TechnicianProfile : has
  User ||--o{ Session : has
  Team ||--o{ Membership : groups
  Organization ||--o{ Customer : serves
  Customer ||--o{ CustomerContact : has
  Customer ||--o{ Site : owns
  Site ||--o{ Asset : contains
  Site ||--o{ WorkOrder : receives
  Asset |o--o{ WorkOrder : concerns
  Asset ||--o{ MaintenancePlan : schedules
  MaintenancePlan |o--o{ WorkOrder : generates
  SLAPolicy |o--o{ WorkOrder : targets
  WorkOrder ||--o{ Assignment : "assigned by"
  User ||--o{ Assignment : performs
  WorkOrder ||--o{ Inspection : has
  ChecklistTemplate ||--o{ ChecklistItem : defines
  ChecklistTemplate ||--o{ Inspection : "used by"
  Inspection ||--o{ InspectionResult : records
  ChecklistItem ||--o{ InspectionResult : answers
  WorkOrder ||--o{ ServiceReport : versions
  ServiceReport ||--o| Review : receives
  ServiceReport ||--o{ Signature : signed
  WorkOrder ||--o{ Attachment : evidences
  ServiceReport |o--o{ Attachment : includes
  Organization ||--o{ InventoryItem : stocks
  InventoryItem ||--o{ InventoryTransaction : ledger
  WorkOrder |o--o{ InventoryTransaction : consumes
  User ||--o{ Notification : receives
  Organization ||--o{ AuditLog : records
```

Also: `Invitation`, `PasswordResetToken`, `IdempotencyRecord`, `OutboxEvent`.
Timestamps are stored in UTC and formatted in the browser.
