
import type { Request, Response, NextFunction } from "express";
import { login } from "../services/auth.service.js";
import { loginSchema } from "../validators/auth.validator.js";
import { revokeSession } from "../services/sessions.service.js";

import { SESSION_COOKIE_NAME, sessionCookieOptions } from "./admin.controller.js";

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. Validate incoming request data.
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid login details",
        errors: validation.error.flatten().fieldErrors,
      });
      return;
    }

    // 2. Authenticate the user and create a session.
    const result = await login(validation.data);

    if (!result) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
      return;
    }

    // 3. Set the raw session token as an HttpOnly cookie.
    res.cookie(SESSION_COOKIE_NAME, result.token, {
      ...sessionCookieOptions(),
      expires: result.session.expiresAt,
    });

    // 4. Return safe account and organization information.
    res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        user: result.user,
        memberships: result.memberships,
        session: {
          id: result.session.id,
          expiresAt: result.session.expiresAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}


export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];

    // Revoke the database session if a cookie exists.
    if (token) {
      await revokeSession(token);
    }

    // Clear the browser cookie.
    res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());

    res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    next(error);
  }
}

