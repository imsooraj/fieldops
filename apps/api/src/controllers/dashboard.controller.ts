import { z } from "zod";

import { getAnalytics, getDashboardSummary } from "../services/dashboard.service.js";
import { getRoutePlan, getSchedule } from "../services/schedule.service.js";
import { handle } from "../utils/handler.js";
import { getAuth, ok } from "../utils/http.js";

const rangeSchema = z
  .object({
    from: z.coerce.date(),
    to: z.coerce.date(),
    technicianId: z.string().uuid().optional(),
  })
  .refine((data) => data.to > data.from, { message: "End must be after start", path: ["to"] });

export const getDashboardSummaryController = handle(async (_req, res) => {
  ok(res, await getDashboardSummary(getAuth(res)), "Dashboard summary fetched successfully");
});

export const getAnalyticsController = handle(async (req, res) => {
  const { days } = z
    .object({ days: z.coerce.number().int().min(7).max(365).default(90) })
    .parse(req.query);
  ok(res, await getAnalytics(getAuth(res).organizationId, days));
});

export const getScheduleController = handle(async (req, res) => {
  ok(res, await getSchedule(getAuth(res), rangeSchema.parse(req.query)));
});

export const getRoutePlanController = handle(async (req, res) => {
  ok(res, await getRoutePlan(getAuth(res), rangeSchema.parse(req.query)));
});
