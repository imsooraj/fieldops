import { prisma } from "../config/database.js";
import { ROLES } from "../constants/roles.js";
import { AppError } from "../errors/app-error.js";
import { storage } from "../storage/storage.js";
import type { AuthContext } from "../types/auth.types.js";
import { renderServiceReport, type ReportData, type Tone } from "../utils/report-pdf-layout.js";
import { assertWorkOrderAccess } from "../utils/scope.js";

// Dates use the organization's time zone (Settings); UTC when none is set.
function dateFormatter(timeZone?: string) {
  const build = (zone: string) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
  let format: Intl.DateTimeFormat;

  try {
    format = build(timeZone || "UTC");
  } catch {
    format = build("UTC");
  }

  return (value?: Date | null) => (value ? format.format(value) : "-");
}

function answer(
  type: string,
  response: unknown
): { result: string; tone: Tone } {
  if (response === null || response === undefined || response === "") {
    return { result: type === "PHOTO" ? "Not provided" : "-", tone: "plain" };
  }
  if (type === "PHOTO") return { result: "Photo attached", tone: "plain" };
  if (type === "YES_NO") {
    // "No" is not necessarily a failure, so neither answer is coloured red.
    return { result: response === true || response === "true" ? "Yes" : "No", tone: "plain" };
  }
  if (type === "PASS_FAIL") {
    const value = String(response).toUpperCase();
    return value === "PASS"
      ? { result: "Pass", tone: "good" }
      : value === "FAIL"
        ? { result: "Fail", tone: "bad" }
        : { result: value, tone: "plain" };
  }

  return { result: String(response), tone: "plain" };
}

export async function buildServiceReportPdf(auth: AuthContext, workOrderId: string) {
  await assertWorkOrderAccess(auth, workOrderId);

  const workOrder = await prisma.workOrder.findUniqueOrThrow({
    where: { id: workOrderId },
    include: {
      site: { include: { customer: { include: { organization: true } } } },
      asset: true,
      serviceReports: {
        orderBy: { version: "desc" },
        take: 1,
        include: {
          technician: { select: { name: true } },
          signatures: true,
          reviews: { include: { reviewer: { select: { name: true } } } },
        },
      },
      inspections: {
        where: { status: "SUBMITTED" },
        include: { template: { include: { items: true } }, results: true },
      },
      inventoryTransactions: {
        where: { type: { in: ["CONSUMED", "RETURNED"] } },
        include: { inventoryItem: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const report = workOrder.serviceReports[0];

  if (!report) {
    throw new AppError("No service report has been submitted yet", 404, "SERVICE_REPORT_NOT_FOUND");
  }

  const approved = report.reviews.some((review) => review.decision === "APPROVED");

  // Customers only ever receive approved reports.
  if (auth.role === ROLES.CUSTOMER && !approved) {
    throw new AppError("This report is not available yet", 403, "REPORT_NOT_APPROVED");
  }

  const { organization } = workOrder.site.customer;
  const settings = organization.settings as { timezone?: string } | null;
  const formatDate = dateFormatter(settings?.timezone);
  const rework = report.reviews.some((review) => review.decision === "REWORK");

  const data: ReportData = {
    organizationName: organization.name,
    reference: workOrder.id,
    title: workOrder.title,
    version: report.version,
    status: approved
      ? { label: "Approved", tone: "good" }
      : rework
        ? { label: "Rework requested", tone: "bad" }
        : { label: "Awaiting approval", tone: "warn" },
    generatedAt: formatDate(new Date()),
    details: [
      ["Customer", workOrder.site.customer.name],
      ["Technician", report.technician.name],
      ["Site", workOrder.site.name],
      ["Address", `${workOrder.site.address}, ${workOrder.site.city}`],
      ["Asset", workOrder.asset?.name ?? "-"],
      ["Serial no.", workOrder.asset?.serialNumber ?? "-"],
      ["Completed", formatDate(workOrder.completedAt)],
      ["Submitted", formatDate(report.submittedAt)],
      ["Work order", workOrder.id],
    ],
    narrative: (
      [
        ["Work summary", report.notes],
        ["Diagnosis", report.diagnosis],
        ["Corrective action", report.correctiveAction],
      ] as const
    ).filter((entry): entry is [(typeof entry)[0], string] => Boolean(entry[1])),
    inspections: workOrder.inspections.map((inspection) => ({
      name: `${inspection.template.name} (v${inspection.templateVersion})`,
      rows: [...inspection.template.items]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => {
          const result = inspection.results.find((r) => r.checklistItemId === item.id);

          return {
            question: item.question,
            ...answer(item.responseType, result?.response),
            notes: result?.notes || "-",
          };
        }),
      escalation: inspection.escalationNote,
    })),
    parts: workOrder.inventoryTransactions.map((entry) => ({
      name: entry.inventoryItem.name,
      sku: entry.inventoryItem.sku,
      type: entry.type === "RETURNED" ? "Returned" : "Used",
      quantity: `${entry.quantity.toString()} ${entry.inventoryItem.unit}`,
    })),
    signatures: await Promise.all(
      report.signatures.map(async (signature) => ({
        name: signature.signerName,
        role: signature.signerRole,
        signedAt: formatDate(signature.signedAt),
        image: await storage().get(signature.storageKey),
      }))
    ),
    reviews: report.reviews.map((review) => ({
      decision: review.decision === "APPROVED" ? "Approved" : "Rework",
      tone: review.decision === "APPROVED" ? "good" : "bad",
      reviewer: review.reviewer.name,
      date: formatDate(review.reviewedAt),
      // Review comments are internal quality notes.
      comments: auth.role === ROLES.CUSTOMER ? null : review.comments,
    })),
  };

  return {
    document: renderServiceReport(data),
    fileName: `service-report-${workOrder.id.slice(0, 8)}.pdf`,
  };
}
