import { api, apiRequest } from "../../../lib/api-client";
import { withSnapshot } from "../../../lib/offline/db";

// Inspections, reports, reviews, parts and history belonging to one job.

export type ChecklistItemDTO = {
  id: string;
  question: string;
  description: string | null;
  responseType: "YES_NO" | "PASS_FAIL" | "TEXT" | "NUMBER" | "PHOTO";
  isRequired: boolean;
  isSafetyCritical: boolean;
  minValue: number | null;
  maxValue: number | null;
};

export type InspectionDTO = {
  id: string;
  status: "DRAFT" | "SUBMITTED";
  templateVersion: number;
  hasSafetyFailure: boolean;
  escalationNote: string | null;
  technician?: { name: string };
  template: { id: string; name: string; items: ChecklistItemDTO[] };
  results: { checklistItemId: string; response: unknown; notes: string | null }[];
};

export type ServiceReportDTO = {
  id: string;
  version: number;
  notes: string;
  diagnosis: string | null;
  correctiveAction: string | null;
  submittedAt: string;
  technician: { name: string };
  reviews: {
    id: string;
    decision: "APPROVED" | "REWORK";
    comments: string | null;
    reviewedAt: string;
    reviewer: { name: string };
  }[];
  signatures: { id: string; signerName: string; signerRole: string; signedAt: string }[];
  attachments: { id: string; fileName: string }[];
};

export type AttachmentDTO = {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  serviceReportId: string | null;
  createdAt: string;
  uploadedBy: { name: string };
};

export type MaterialUsageDTO = {
  id: string;
  type: "CONSUMED" | "RETURNED";
  quantity: string;
  createdAt: string;
  actor: { name: string };
  inventoryItem: { id: string; name: string; sku: string; unit: string };
};

export type AuditEntryDTO = {
  id: string;
  action: string;
  createdAt: string;
  actor: { name: string } | null;
  metadata: Record<string, unknown> | null;
};

const base = (workOrderId: string) => `/work-orders/${workOrderId}`;

export const getInspections = (workOrderId: string) =>
  withSnapshot(`inspections:${workOrderId}`, () =>
    api.get<InspectionDTO[]>(`${base(workOrderId)}/inspections`)
  );

export const startInspection = (workOrderId: string, templateId: string) =>
  api.post<InspectionDTO>(`${base(workOrderId)}/inspections`, { templateId });

export const submitInspection = (
  workOrderId: string,
  inspectionId: string,
  escalationNote?: string
) =>
  api.post(
    `${base(workOrderId)}/inspections/${inspectionId}/submit`,
    escalationNote ? { escalationNote } : {}
  );

export const getAttachments = (workOrderId: string) =>
  api.get<AttachmentDTO[]>(`${base(workOrderId)}/attachments`);

export const deleteAttachment = (workOrderId: string, attachmentId: string) =>
  api.delete(`${base(workOrderId)}/attachments/${attachmentId}`);

export const getReports = (workOrderId: string) =>
  api.get<ServiceReportDTO[]>(`${base(workOrderId)}/reports`);

export const submitReport = (workOrderId: string, payload: unknown, key: string) =>
  api.post(`${base(workOrderId)}/reports`, payload, { "Idempotency-Key": key });

export const submitReview = (
  workOrderId: string,
  payload: { decision: "APPROVED" | "REWORK"; comments?: string }
) => api.post(`${base(workOrderId)}/reviews`, payload);

export const getMaterialUsage = (workOrderId: string) =>
  api.get<MaterialUsageDTO[]>(`${base(workOrderId)}/material-usage`);

export const recordMaterialUsage = (
  workOrderId: string,
  payload: { inventoryItemId: string; quantity: number; notes?: string }
) =>
  api.post(`${base(workOrderId)}/material-usage`, payload, {
    "Idempotency-Key": crypto.randomUUID(),
  });

export const returnMaterial = (
  inventoryItemId: string,
  payload: { workOrderId: string; quantity: number }
) =>
  api.post(`/inventory-items/${inventoryItemId}/return`, payload, {
    "Idempotency-Key": crypto.randomUUID(),
  });

export const getAuditHistory = (workOrderId: string) =>
  apiRequest<{ data: AuditEntryDTO[] }>(
    `/api/v1${base(workOrderId)}/audit-history?limit=100`
  ).then((response) => response.data);
