import type { Request, Response, NextFunction } from "express";

import {
  addAttachments,
  deleteAttachment,
  getAttachmentContent,
  listAttachments,
} from "../services/attachments.service.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";

export async function listAttachmentsController(req: Request, res: Response, next: NextFunction) {
  try {
    ok(res, await listAttachments(getAuth(res), uuidParam(req, "workOrderId")));
  } catch (error) {
    next(error);
  }
}

export async function uploadAttachmentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const files = Array.isArray(req.files) ? req.files : [];
    const created = await addAttachments(getAuth(res), uuidParam(req, "workOrderId"), files);

    ok(res, created, "Files uploaded", 201);
  } catch (error) {
    next(error);
  }
}

export async function downloadAttachmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { attachment, url, body } = await getAttachmentContent(
      getAuth(res),
      uuidParam(req, "workOrderId"),
      uuidParam(req, "attachmentId")
    );

    if (url) {
      res.redirect(302, url);
      return;
    }

    res.setHeader("Content-Type", attachment.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(attachment.fileName)}"`
    );
    res.setHeader("Cache-Control", "private, max-age=60");
    // Allow the web app (a different origin in development) to render images.
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    res.send(body);
  } catch (error) {
    next(error);
  }
}

export async function deleteAttachmentController(req: Request, res: Response, next: NextFunction) {
  try {
    await deleteAttachment(
      getAuth(res),
      uuidParam(req, "workOrderId"),
      uuidParam(req, "attachmentId")
    );

    ok(res, null, "Attachment removed");
  } catch (error) {
    next(error);
  }
}
