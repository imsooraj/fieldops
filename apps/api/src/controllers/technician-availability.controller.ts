import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { getTechnicianAvailability } from "../services/technician-availability.service.js";

import {
  technicianAvailabilityQuerySchema,
} from "../validators/technician-availability.validator.js";

export async function getTechnicianAvailabilityController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const organizationId =
      res.locals.auth?.organizationId;

    if (!organizationId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });

      return;
    }

    const validation =
      technicianAvailabilityQuerySchema.safeParse(
        req.query
      );

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid availability filters",
        errors: validation.error.flatten().fieldErrors,
      });

      return;
    }

    const technicians =
      await getTechnicianAvailability(
        organizationId,
        validation.data
      );

    res.status(200).json({
      success: true,
      message: "Technician availability retrieved successfully",
      data: technicians,
      meta: {
        start: validation.data.start,
        end: validation.data.end,
        totalTechnicians: technicians.length,
      },
    });
  } catch (error) {
    next(error);
  }
}