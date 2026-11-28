import type { Request, Response, NextFunction } from "express";
import { z } from "zod";

import * as service from "../services/customers.service.js";
import * as schema from "../validators/customers.validator.js";
import { getAuth, ok, uuidParam } from "../utils/http.js";

const listQuery = z.object({
  search: z.string().trim().max(150).optional(),
  customerId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  warranty: z.enum(["expiring", "expired"]).optional(),
});

// Forwards rejected promises to the central error handler.
const handle =
  (run: (req: Request, res: Response) => Promise<void>) =>
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await run(req, res);
    } catch (error) {
      next(error);
    }
  };

export const getCustomersController = handle(async (req, res) => {
  const { search } = listQuery.parse(req.query);
  ok(res, await service.getCustomers(getAuth(res).organizationId, search));
});

export const getCustomerController = handle(async (req, res) => {
  ok(res, await service.getCustomerById(getAuth(res).organizationId, uuidParam(req, "customerId")));
});

export const createCustomerController = handle(async (req, res) => {
  const input = schema.createCustomerSchema.parse(req.body);
  const customer = await service.createCustomer(input, getAuth(res).organizationId);
  ok(res, customer, "Customer created successfully", 201);
});

export const updateCustomerController = handle(async (req, res) => {
  const input = schema.updateCustomerSchema.parse(req.body);
  ok(res, await service.updateCustomer(getAuth(res), uuidParam(req, "customerId"), input));
});

export const addContactController = handle(async (req, res) => {
  const input = schema.contactSchema.parse(req.body);
  const contact = await service.addContact(getAuth(res), uuidParam(req, "customerId"), input);
  ok(res, contact, "Contact added", 201);
});

export const removeContactController = handle(async (req, res) => {
  await service.removeContact(
    getAuth(res),
    uuidParam(req, "customerId"),
    uuidParam(req, "contactId")
  );
  ok(res, null, "Contact removed");
});

export const getSitesController = handle(async (req, res) => {
  ok(res, await service.getSites(getAuth(res).organizationId, listQuery.parse(req.query)));
});

export const getSiteController = handle(async (req, res) => {
  ok(res, await service.getSiteById(getAuth(res).organizationId, uuidParam(req, "siteId")));
});

export const createSiteController = handle(async (req, res) => {
  const input = schema.createSiteSchema.parse(req.body);
  ok(res, await service.createSite(getAuth(res), input), "Site created", 201);
});

export const updateSiteController = handle(async (req, res) => {
  const input = schema.updateSiteSchema.parse(req.body);
  ok(res, await service.updateSite(getAuth(res), uuidParam(req, "siteId"), input));
});

export const getAssetsController = handle(async (req, res) => {
  ok(res, await service.getAssets(getAuth(res).organizationId, listQuery.parse(req.query)));
});

export const getAssetController = handle(async (req, res) => {
  ok(res, await service.getAssetById(getAuth(res).organizationId, uuidParam(req, "assetId")));
});

export const createAssetController = handle(async (req, res) => {
  const input = schema.createAssetSchema.parse(req.body);
  ok(res, await service.createAsset(getAuth(res), input), "Asset created", 201);
});

export const updateAssetController = handle(async (req, res) => {
  const input = schema.updateAssetSchema.parse(req.body);
  ok(res, await service.updateAsset(getAuth(res), uuidParam(req, "assetId"), input));
});
