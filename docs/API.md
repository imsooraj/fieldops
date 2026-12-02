# API reference

Base path `/api/v1`. Sign in first; the session is an HttpOnly cookie. Users belonging to
several organizations also send `X-Organization-ID`.

Roles: **A** admin, **D** dispatcher, **M** manager, **T** technician, **C** customer.

## Conventions

```json
{ "success": true, "message": "OK", "data": {} }
```

```json
{ "success": false, "message": "Invalid request data", "code": "VALIDATION_ERROR",
  "errors": { "title": ["Title must contain at least 3 characters"] } }
```

Paginated lists add `pagination`. Retryable writes accept an `Idempotency-Key` header
(required for reports and material usage); a replay returns `Idempotency-Replayed: true`.

## Authentication and accounts

| Method and path | Roles | Purpose |
| --- | --- | --- |
| POST `/auth/login`, `/auth/logout` | public | Sign in and out |
| POST `/auth/refresh` | any | Rotate the session |
| GET `/me`, `/auth/me` | any | Current user and role |
| POST `/auth/change-password` | any | Change own password |
| POST `/auth/reset-password` | public (token) | Set a new password |
| POST `/auth/forgot-password` | public | Email a reset link; always answers 202 |
| GET `/auth/config` | public | `{ emailEnabled }` |
| GET `/notifications/push` | any | VAPID public key, or `null` |
| PUT, DELETE `/notifications/push/subscription` | any | Register or remove this browser |
| GET, POST `/invitations`; POST `/invitations/:id/revoke` | A | Invite people |
| GET `/invitations/accept/:token`; POST `/invitations/accept` | public (token) | Join |

## Work orders

| Method and path | Roles | Purpose |
| --- | --- | --- |
| GET `/work-orders` | all, scoped | `search status priority siteId customerId assetId technicianId overdue scheduledFrom scheduledTo page limit sortBy sortOrder` |
| POST `/work-orders` | A D | Create |
| GET `/work-orders/:id` | all, scoped | Detail with `availableActions` |
| PATCH `/work-orders/:id` | A D | Edit fields; body includes `version` |
| POST `/work-orders/:id/{publish,accept,start,pause,resume,complete,cancel,reopen}` | by lifecycle | Optional `reason`; `accept start pause resume complete` are technician only |
| PATCH `/work-orders/:id/status` | staff | Same rules, by `nextStatus` |
| POST `/work-orders/:id/close` | A M | Close an approved job |
| POST `/work-orders/:id/assignments`; PATCH `…/:assignmentId` | A D | Assign, reassign, reschedule |
| DELETE `/work-orders/:id/assignments/:assignmentId` | A D | Remove an unaccepted technician; job returns to `CREATED` |
| GET `/work-orders/:id/audit`, `/audit-history` | A D M | History |

## Inspections, evidence, reports

| Method and path | Roles | Purpose |
| --- | --- | --- |
| GET, POST `/work-orders/:id/inspections` | staff / T | List, start |
| PUT `…/inspections/:inspectionId/items/:itemId` | T | Save one answer |
| PUT `/work-orders/:id/inspection-results` | T | Save several answers atomically |
| POST `…/inspections/:inspectionId/submit` | T | Optional `escalationNote` |
| GET, POST `/work-orders/:id/attachments` | staff | Multipart field `files`; JPEG, PNG, WebP, PDF, 10 MB each |
| GET `…/attachments/:attachmentId/content`; DELETE `…/:attachmentId` | scoped | Download, remove |
| GET, POST `/work-orders/:id/reports` (or `/service-reports`) | staff / T | Report versions |
| GET `/work-orders/:id/report.pdf` | all, scoped | PDF; customers only when approved |
| GET `/reviews/queue` | A M | Awaiting review |
| POST `/work-orders/:id/reviews`, `/service-reports/:reportId/review` | A M | Approve or rework |
| GET, POST `/checklist-templates` | staff / A M | Templates |
| POST `…/:id/items`, PATCH `…/:id/items/:itemId`, `…/items/reorder`, `…/publish`, `…/archive`, POST `…/versions` | A M | Authoring |

## Directory, scheduling, stock

| Method and path | Roles | Purpose |
| --- | --- | --- |
| GET, POST, PATCH `/customers`, `/sites`, `/assets` | A D M read, A D write | `?search`, `?warranty=expiring\|expired` |
| POST, DELETE `/customers/:id/contacts` | A D | Contacts |
| GET `/schedule?from&to&technicianId` | staff | Assignments (technicians see their own) |
| GET `/schedule/route-plan?from&to&technicianId` | staff | Visit order, legs, totals. `status`: `ok`, `no-visits`, `no-locations`, `missing-base`. `source`: `road` or `straight-line` with `fallbackReason`. Appointment order is never broken |
| GET `/technicians/availability?start&end` | A D M | Availability, conflicts, skills |
| GET `/technicians/directory?start&end&page&pageSize` | A D M | Paged availability: `search status skills requiredSkills teamId noConflicts sort technicianId`; returns `summary` counts and skill list |
| GET, POST, PATCH `/maintenance-plans` | A D M | Recurring maintenance |
| GET `/inventory-items`, `/inventory-items/low-stock`, `…/:id/transactions` | staff | Stock and ledger |
| POST `/inventory-items`, `…/:id/receive`, `…/:id/adjust` | A M | Manage stock |
| POST `…/:id/consume`, `…/:id/return` | staff | Job-linked movements |
| GET, POST `/work-orders/:id/material-usage` | staff | Parts used on a job |

## Insight and administration

| Method and path | Roles | Purpose |
| --- | --- | --- |
| GET `/dashboard/summary` | all, role-specific | Overview |
| GET `/analytics?days` | A D M | SLA, distribution, workload |
| GET `/search?search` | staff | Jobs, customers, sites, assets |
| GET `/notifications`; PATCH `/notifications/read-all`, `/:id/read` | own | Inbox |
| GET `/events` | any | Server-Sent Events |
| GET, PATCH `/users`; POST `/users/:id/password-reset` | A (list: A D M) | Members |
| GET, PUT `/users/:id/technician-profile`, `/users/me/technician-profile` | A / T | Skills and hours |
| GET, PATCH `/organization`; GET, POST, DELETE `/organization/teams` | A | Settings, teams |
| GET `/organization/audit-events` | A M | Organization audit trail |
| GET, PUT `/sla/policies`; PATCH `…/:id/status` | A (read: A M) | SLA targets |
| GET `/portal/sites`; POST `/portal/service-requests` | C | Self-service |

Health checks (outside `/api/v1`): `GET /health`, `GET /health/ready`.

## Examples

```http
GET /api/v1/work-orders?status=ASSIGNED&priority=HIGH&page=1&limit=20
```

```json
{
  "success": true,
  "data": [{ "id": "7c1e…", "title": "Air Conditioner Maintenance",
             "status": "ASSIGNED", "priority": "HIGH" }],
  "pagination": { "totalRecords": 1, "currentPage": 1, "pageSize": 20,
                  "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false }
}
```

```http
POST /api/v1/work-orders/7c1e…/service-reports
Idempotency-Key: 3f0f6c1a-6a0f-4a57-9f1a-2d0b0b8a9c11

{ "notes": "Replaced the filter and verified cooling.", "diagnosis": "Blocked filter" }
```
