import { getAuth, ok, uuidParam } from "../utils/http.js";
import { archiveChecklistTemplate } from "../services/checklist-templates.service.js";

import type { Request, Response, NextFunction } from "express";

import {
  createChecklistTemplate,
  getChecklistTemplates,
  getChecklistTemplateById,
  addChecklistItem,
  publishChecklistTemplate,
  createChecklistTemplateVersion,
  updateChecklistItem,
  reorderChecklistItems,
} from "../services/checklist-templates.service.js";

import {
  createChecklistTemplateSchema,
  addChecklistItemSchema,
  listChecklistTemplatesQuerySchema,
  updateChecklistItemSchema,
  reorderChecklistItemsSchema,
} from "../validators/checklist-templates.validator.js";

import { AppError } from "../errors/app-error.js";

// ======================================================
// ROUTE PARAM HELPER
// ======================================================

function getSingleRouteParam(
  value: string | string[] | undefined,
  paramName: string
): string {
  const normalizedValue = Array.isArray(value) ? value[0] : value;

  if (
    typeof normalizedValue !== "string" ||
    normalizedValue.trim().length === 0
  ) {
    throw new AppError(
      `Invalid ${paramName}`,
      400,
      "INVALID_ROUTE_PARAM"
    );
  }

  return normalizedValue;
}

// ======================================================
// CREATE TEMPLATE
// ======================================================

export async function createChecklistTemplateController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const validation = createChecklistTemplateSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid checklist template details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const template = await createChecklistTemplate({
      input: validation.data,
      organizationId: auth.organizationId,
      actorId: auth.userId,
    });

    res.status(201).json({
      success: true,
      message: "Checklist template created successfully",
      data: template,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// LIST TEMPLATES
// ======================================================

export async function getChecklistTemplatesController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const organizationId = res.locals.auth?.organizationId;

    if (!organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const validation = listChecklistTemplatesQuerySchema.safeParse(
      req.query
    );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid query parameters",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await getChecklistTemplates(
      organizationId,
      // Technicians only ever see templates that are ready to use.
      res.locals.auth?.role === "TECHNICIAN"
        ? { ...validation.data, status: "PUBLISHED" as const }
        : validation.data
    );

    res.status(200).json({
      success: true,
      message: "Checklist templates fetched successfully",
      ...result,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// GET TEMPLATE BY ID
// ======================================================

export async function getChecklistTemplateByIdController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const organizationId = res.locals.auth?.organizationId;

    if (!organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const template = await getChecklistTemplateById(
      templateId,
      organizationId
    );

    res.status(200).json({
      success: true,
      message: "Checklist template fetched successfully",
      data: template,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// ADD CHECKLIST ITEM
// ======================================================

export async function addChecklistItemController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const validation = addChecklistItemSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid checklist item details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const item = await addChecklistItem({
      templateId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      input: validation.data,
    });

    res.status(201).json({
      success: true,
      message: "Checklist item created successfully",
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// PUBLISH TEMPLATE
// ======================================================

export async function publishChecklistTemplateController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const template = await publishChecklistTemplate({
      templateId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
    });

    res.status(200).json({
      success: true,
      message: "Checklist template published successfully",
      data: template,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// CREATE NEW TEMPLATE VERSION
// ======================================================

export async function createChecklistTemplateVersionController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const template = await createChecklistTemplateVersion({
      templateId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
    });

    res.status(201).json({
      success: true,
      message: "New checklist template version created successfully",
      data: template,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// UPDATE CHECKLIST ITEM
// ======================================================

export async function updateChecklistItemController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const itemId = getSingleRouteParam(
      req.params.itemId,
      "itemId"
    );

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const validation = updateChecklistItemSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid checklist item details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const item = await updateChecklistItem({
      templateId,
      itemId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      input: validation.data,
    });

    res.status(200).json({
      success: true,
      message: "Checklist item updated successfully",
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

// ======================================================
// REORDER CHECKLIST ITEMS
// ======================================================

export async function reorderChecklistItemsController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templateId = getSingleRouteParam(
      req.params.templateId,
      "templateId"
    );

    const auth = res.locals.auth;

    if (!auth?.userId || !auth?.organizationId) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    const validation = reorderChecklistItemsSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid item ordering",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const items = await reorderChecklistItems({
      templateId,
      organizationId: auth.organizationId,
      actorId: auth.userId,
      input: validation.data,
    });

    res.status(200).json({
      success: true,
      message: "Checklist items reordered successfully",
      data: items,
    });
  } catch (error) {
    next(error);
  }
}

export async function archiveChecklistTemplateController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = getAuth(res);
    const data = await archiveChecklistTemplate({
      templateId: uuidParam(req, "templateId"),
      organizationId: auth.organizationId,
      actorId: auth.userId,
    });

    ok(res, data, "Checklist template archived");
  } catch (error) {
    next(error);
  }
}
