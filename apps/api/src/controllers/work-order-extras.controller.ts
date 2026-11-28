import { z } from "zod";

import { prisma } from "../config/database.js";
import { consumeStock } from "../services/inventory.service.js";
import { buildServiceReportPdf } from "../services/report-pdf.service.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";
import { respondIdempotent } from "../utils/idempotent-response.js";
import { assertWorkOrderAccess } from "../utils/scope.js";

const materialUsageSchema = z.object({
  inventoryItemId: z.string().uuid(),
  quantity: z.number().finite().positive(),
  notes: z.string().trim().max(1000).optional(),
});

export const listMaterialUsageController = handle(async (req, res) => {
  const workOrderId = uuidParam(req, "workOrderId");
  await assertWorkOrderAccess(getAuth(res), workOrderId);

  const entries = await prisma.inventoryTransaction.findMany({
    where: { workOrderId },
    orderBy: { createdAt: "asc" },
    include: {
      inventoryItem: { select: { id: true, name: true, sku: true, unit: true } },
      actor: { select: { name: true } },
    },
  });

  ok(res, entries);
});

export const recordMaterialUsageController = handle(async (req, res) => {
  const auth = getAuth(res);
  const workOrderId = uuidParam(req, "workOrderId");
  const { inventoryItemId, quantity, notes } = materialUsageSchema.parse(req.body);

  await assertWorkOrderAccess(auth, workOrderId);
  await respondIdempotent(req, res, {
    payload: { workOrderId, inventoryItemId, quantity, notes: notes ?? null },
    required: true,
    status: 201,
    message: "Material usage recorded",
    isolationLevel: "Serializable",
    operation: (tx) =>
      consumeStock(
        {
          inventoryItemId,
          organizationId: auth.organizationId,
          actorId: auth.userId,
          role: auth.role,
          data: { workOrderId, quantity, notes },
        },
        tx
      ),
  });
});

export const downloadReportPdfController = handle(async (req, res) => {
  const { document, fileName } = await buildServiceReportPdf(
    getAuth(res),
    uuidParam(req, "workOrderId")
  );

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
  document.pipe(res);
});
