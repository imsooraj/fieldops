import PDFDocument from "pdfkit";

import { prisma } from "../config/database.js";
import { ROLES } from "../constants/roles.js";
import { AppError } from "../errors/app-error.js";
import { storage } from "../storage/storage.js";
import type { AuthContext } from "../types/auth.types.js";
import { assertWorkOrderAccess } from "../utils/scope.js";

const formatDate = (value?: Date | null) =>
  value ? `${value.toISOString().slice(0, 16).replace("T", " ")} UTC` : "-";

export async function buildServiceReportPdf(auth: AuthContext, workOrderId: string) {
  await assertWorkOrderAccess(auth, workOrderId);

  const workOrder = await prisma.workOrder.findUniqueOrThrow({
    where: { id: workOrderId },
    include: {
      site: { include: { customer: true } },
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

  const signatures = await Promise.all(
    report.signatures.map(async (signature) => ({
      ...signature,
      image: await storage().get(signature.storageKey),
    }))
  );

  const doc = new PDFDocument({ margin: 50, size: "A4" });
  const heading = (text: string) => doc.moveDown().fontSize(13).text(text).moveDown(0.3).fontSize(10);
  const line = (label: string, value: string) => doc.text(`${label}: ${value}`);

  doc.fontSize(20).text("FieldOps Service Report").fontSize(10).fillColor("#555");
  doc.text(`Report version ${report.version} - ${approved ? "Approved" : "Awaiting approval"}`);
  doc.fillColor("#000");

  heading("Job");
  line("Title", workOrder.title);
  line("Reference", workOrder.id);
  line("Customer", workOrder.site.customer.name);
  line("Site", `${workOrder.site.name}, ${workOrder.site.address}, ${workOrder.site.city}`);
  line(
    "Asset",
    workOrder.asset
      ? `${workOrder.asset.name} (${workOrder.asset.serialNumber ?? "no serial"})`
      : "-"
  );
  line("Technician", report.technician.name);
  line("Completed", formatDate(workOrder.completedAt));
  line("Submitted", formatDate(report.submittedAt));

  heading("Work summary");
  doc.text(report.notes);

  if (report.diagnosis) {
    heading("Diagnosis");
    doc.text(report.diagnosis);
  }

  if (report.correctiveAction) {
    heading("Corrective action");
    doc.text(report.correctiveAction);
  }

  for (const inspection of workOrder.inspections) {
    heading(`Inspection: ${inspection.template.name} (v${inspection.templateVersion})`);

    for (const item of [...inspection.template.items].sort((a, b) => a.sortOrder - b.sortOrder)) {
      const result = inspection.results.find((r) => r.checklistItemId === item.id);
      const answer =
        item.responseType === "PHOTO"
          ? result?.response ? "Photo attached" : "-"
          : String(result?.response ?? "-");
      line(item.question, result?.notes ? `${answer} (${result.notes})` : answer);
    }

    if (inspection.escalationNote) line("Safety escalation", inspection.escalationNote);
  }

  if (workOrder.inventoryTransactions.length > 0) {
    heading("Parts used");
    for (const entry of workOrder.inventoryTransactions) {
      const sign = entry.type === "RETURNED" ? "returned " : "";
      line(entry.inventoryItem.name, `${sign}${entry.quantity.toString()} ${entry.inventoryItem.unit}`);
    }
  }

  for (const signature of signatures) {
    heading(`Signed by ${signature.signerName} (${signature.signerRole})`);
    doc.image(signature.image, { fit: [220, 80] });
    doc.text(formatDate(signature.signedAt));
  }

  for (const review of report.reviews) {
    heading("Review");
    line("Decision", review.decision);
    line("Reviewer", review.reviewer.name);
    line("Date", formatDate(review.reviewedAt));
    // Review comments are internal quality notes.
    if (review.comments && auth.role !== ROLES.CUSTOMER) line("Comments", review.comments);
  }

  doc.end();

  return { document: doc, fileName: `service-report-${workOrder.id.slice(0, 8)}.pdf` };
}
