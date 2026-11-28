import { randomUUID } from "node:crypto";

import { prisma } from "../config/database.js";
import { ROLES } from "../constants/roles.js";
import { AppError, notFound } from "../errors/app-error.js";
import { storage } from "../storage/storage.js";
import type { AuthContext } from "../types/auth.types.js";
import { ALLOWED_UPLOADS, detectMimeType } from "../utils/file-type.js";
import { assertWorkOrderAccess } from "../utils/scope.js";
import { createAuditLog } from "./audit-logs.service.js";

const publicFields = {
  id: true,
  workOrderId: true,
  serviceReportId: true,
  fileName: true,
  mimeType: true,
  size: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true } },
} as const;

export async function listAttachments(auth: AuthContext, workOrderId: string) {
  await assertWorkOrderAccess(auth, workOrderId);

  return prisma.attachment.findMany({
    where: { workOrderId },
    select: publicFields,
    orderBy: { createdAt: "asc" },
  });
}

export async function addAttachments(
  auth: AuthContext,
  workOrderId: string,
  files: Express.Multer.File[]
) {
  const workOrder = await assertWorkOrderAccess(auth, workOrderId);

  if (workOrder.status === "CLOSED" || workOrder.status === "CANCELLED") {
    throw new AppError("Files cannot be added to this work order", 409, "WORK_ORDER_LOCKED");
  }

  if (files.length === 0) {
    throw new AppError("Select at least one file", 400, "NO_FILES");
  }

  // Validate everything before storing anything.
  const prepared = files.map((file) => {
    const mimeType = detectMimeType(file.buffer);

    if (!mimeType) {
      throw new AppError(
        `${file.originalname}: only JPEG, PNG, WebP and PDF files are allowed`,
        400,
        "UNSUPPORTED_FILE_TYPE"
      );
    }

    return {
      body: file.buffer,
      data: {
        organizationId: auth.organizationId,
        workOrderId,
        uploadedById: auth.userId,
        storageKey: `${auth.organizationId}/${workOrderId}/${randomUUID()}.${ALLOWED_UPLOADS[mimeType]}`,
        fileName: file.originalname.replace(/[^\w.\- ]+/g, "_").slice(-150),
        mimeType,
        size: file.size,
      },
    };
  });

  for (const item of prepared) {
    await storage().put(item.data.storageKey, item.body, item.data.mimeType);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const created = [];

      for (const { data } of prepared) {
        const attachment = await tx.attachment.create({ data, select: publicFields });
        created.push(attachment);

        await createAuditLog(tx, {
          organizationId: auth.organizationId,
          actorId: auth.userId,
          workOrderId,
          action: "ATTACHMENT_ADDED",
          entityType: "ATTACHMENT",
          entityId: attachment.id,
          metadata: { fileName: data.fileName, size: data.size },
        });
      }

      return created;
    });
  } catch (error) {
    // Do not leave orphaned objects when the metadata cannot be saved.
    await Promise.allSettled(prepared.map((item) => storage().delete(item.data.storageKey)));
    throw error;
  }
}

async function findAttachment(auth: AuthContext, workOrderId: string, attachmentId: string) {
  await assertWorkOrderAccess(auth, workOrderId);

  const attachment = await prisma.attachment.findFirst({
    where: { id: attachmentId, workOrderId },
  });

  if (!attachment) throw notFound("Attachment");

  return attachment;
}

// Permission is verified before any content or signed URL is issued.
export async function getAttachmentContent(
  auth: AuthContext,
  workOrderId: string,
  attachmentId: string
) {
  const attachment = await findAttachment(auth, workOrderId, attachmentId);
  const url = await storage().signedUrl(attachment.storageKey, attachment.fileName);

  return {
    attachment,
    url,
    body: url ? null : await storage().get(attachment.storageKey),
  };
}

export async function deleteAttachment(
  auth: AuthContext,
  workOrderId: string,
  attachmentId: string
) {
  const attachment = await findAttachment(auth, workOrderId, attachmentId);

  if (attachment.serviceReportId) {
    throw new AppError(
      "Evidence attached to a submitted report cannot be removed",
      409,
      "ATTACHMENT_LOCKED"
    );
  }

  if (auth.role !== ROLES.ADMIN && attachment.uploadedById !== auth.userId) {
    throw new AppError("You can only remove your own uploads", 403, "ATTACHMENT_FORBIDDEN");
  }

  await prisma.$transaction(async (tx) => {
    await tx.attachment.delete({ where: { id: attachment.id } });
    await createAuditLog(tx, {
      organizationId: auth.organizationId,
      actorId: auth.userId,
      workOrderId,
      action: "ATTACHMENT_REMOVED",
      entityType: "ATTACHMENT",
      entityId: attachment.id,
      metadata: { fileName: attachment.fileName },
    });
  });

  await storage().delete(attachment.storageKey);
}
