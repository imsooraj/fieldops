import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { getOrganizationUsers } from "../services/users.service.js";
import { getUsersQuerySchema } from "../validators/users.validator.js";

export async function getOrganizationUsersController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const organizationId = res.locals.auth?.organizationId;

    if (!organizationId) {
      res.status(401).json({
        success: false,
        message: "Authentication required",
      });
      return;
    }

    const validation = getUsersQuerySchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid user filters",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await getOrganizationUsers(
      organizationId,
      validation.data
    );

    res.status(200).json({
      success: true,
      message: "Users retrieved successfully",
      data: result.users,
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
}