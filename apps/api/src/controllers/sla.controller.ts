
import type { Request, Response, NextFunction } from "express";

import {
    upsertSLAPolicySchema,
    updateSLAPolicyStatusSchema,
} from "../validators/sla.validator.js";

import {
    getSLAPolicies,
    upsertSLAPolicy,
    updateSLAPolicyStatus,
} from "../services/sla.service.js";

import { AppError } from "../errors/app-error.js";

export async function getSLAPoliciesController(
    _req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const organizationId = res.locals.auth?.organizationId;

        if (!organizationId) {
            throw new AppError("Authentication required", 401, "UNAUTHORIZED");
        }

        const policies = await getSLAPolicies(organizationId);

        res.status(200).json({
            success: true,
            message: "SLA policies fetched successfully",
            data: policies,
        });
    } catch (error) {
        next(error);
    }
}

export async function upsertSLAPolicyController(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const organizationId = res.locals.auth?.organizationId;
        const actorId = res.locals.auth?.userId;

        if (!organizationId || !actorId) {
            throw new AppError("Authentication required", 401, "UNAUTHORIZED");
        }

        const parsed = upsertSLAPolicySchema.safeParse(req.body);

        if (!parsed.success) {
            throw new AppError(
                "Invalid SLA policy data",
                400,
                "VALIDATION_ERROR"
            );
        }

        const policy = await upsertSLAPolicy({
            organizationId,
            actorId,
            data: parsed.data,
        });

        res.status(200).json({
            success: true,
            message: "SLA policy saved successfully",
            data: policy,
        });
    } catch (error) {
        next(error);
    }
}

export async function updateSLAPolicyStatusController(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try {
        const organizationId = res.locals.auth?.organizationId;
        const actorId = res.locals.auth?.userId;
        const policyId = req.params.policyId;

        if (!organizationId || !actorId) {
            throw new AppError("Authentication required", 401, "UNAUTHORIZED");
        }

        if (typeof policyId !== "string" || !policyId.trim()) {
            throw new AppError(
                "Invalid policy ID",
                400,
                "INVALID_POLICY_ID"
            );
        }

        const parsed = updateSLAPolicyStatusSchema.safeParse(req.body);

        if (!parsed.success) {
            throw new AppError(
                "Invalid SLA policy status",
                400,
                "VALIDATION_ERROR"
            );
        }

        const policy = await updateSLAPolicyStatus({
            organizationId,
            actorId,
            policyId,
            data: parsed.data,
        });

        res.status(200).json({
            success: true,
            message: "SLA policy status updated successfully",
            data: policy,
        });
    } catch (error) {
        next(error);
    }
}
