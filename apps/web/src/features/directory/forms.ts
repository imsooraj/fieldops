import { z } from "zod";

import type { Field } from "../../components/ui/FormDialog";
import { choose, optional, optionalDate, optionalNumber, required } from "../../lib/form-schemas";

export const customerFields: Field[] = [
  { name: "name", label: "Company name" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone" },
];
export const customerSchema = z.object({
  name: required("Name"),
  email: optional,
  phone: optional,
});

export const contactFields: Field[] = [
  { name: "name", label: "Name" },
  { name: "title", label: "Job title" },
  { name: "email", label: "Email", type: "email" },
  { name: "phone", label: "Phone" },
  { name: "isPrimary", label: "Primary contact", type: "checkbox" },
];
export const contactSchema = z.object({
  name: required("Name"),
  title: optional,
  email: optional,
  phone: optional,
  isPrimary: z.boolean().default(false),
});

export const siteFields: Field[] = [
  { name: "name", label: "Site name" },
  { name: "address", label: "Address" },
  { name: "city", label: "City" },
  { name: "state", label: "State" },
  { name: "postalCode", label: "Postal code" },
  { name: "country", label: "Country" },
  { name: "latitude", label: "Latitude", type: "number", hint: "Used for route planning" },
  { name: "longitude", label: "Longitude", type: "number" },
  { name: "accessInstructions", label: "Access instructions", type: "textarea" },
];
export const siteSchema = z.object({
  name: required("Name"),
  address: required("Address", 3),
  city: required("City"),
  state: optional,
  postalCode: optional,
  country: required("Country"),
  latitude: optionalNumber,
  longitude: optionalNumber,
  accessInstructions: optional,
});
export const newSiteSchema = siteSchema.extend({ customerId: choose("customer") });

export const assetFields: Field[] = [
  { name: "name", label: "Equipment name" },
  { name: "type", label: "Type", hint: "HVAC, Electrical, Plumbing…" },
  { name: "serialNumber", label: "Serial number" },
  { name: "manufacturer", label: "Manufacturer" },
  { name: "model", label: "Model" },
  { name: "installedAt", label: "Installed on", type: "date" },
  { name: "warrantyProvider", label: "Warranty provider" },
  { name: "warrantyExpiresAt", label: "Warranty expires", type: "date" },
  { name: "notes", label: "Maintenance notes", type: "textarea" },
];
export const assetSchema = z.object({
  name: required("Name"),
  type: required("Type"),
  serialNumber: optional,
  manufacturer: optional,
  model: optional,
  installedAt: optionalDate,
  warrantyProvider: optional,
  warrantyExpiresAt: optionalDate,
  notes: optional,
});
export const newAssetSchema = assetSchema.extend({ siteId: choose("site") });
