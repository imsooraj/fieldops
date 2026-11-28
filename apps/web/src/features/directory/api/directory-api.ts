import { api } from "../../../lib/api-client";

export type WorkOrderSummary = {
  id: string;
  title: string;
  status: string;
  priority: string;
  createdAt: string;
};

export type CustomerDTO = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  _count?: { sites: number };
};

export type CustomerDetailDTO = CustomerDTO & {
  contacts: {
    id: string;
    name: string;
    email: string | null;
    phone: string | null;
    title: string | null;
    isPrimary: boolean;
  }[];
  sites: { id: string; name: string; city: string; _count: { assets: number } }[];
  workOrders: WorkOrderSummary[];
};

export type SiteDTO = {
  id: string;
  customerId: string;
  name: string;
  address: string;
  city: string;
  state: string | null;
  postalCode: string | null;
  country: string;
  latitude: number | null;
  longitude: number | null;
  accessInstructions: string | null;
  customer: { id: string; name: string };
  _count?: { assets: number; workOrders: number };
};

export type AssetDTO = {
  id: string;
  siteId: string;
  name: string;
  type: string;
  serialNumber: string | null;
  manufacturer: string | null;
  model: string | null;
  installedAt: string | null;
  warrantyProvider: string | null;
  warrantyExpiresAt: string | null;
  maintenanceDetails: { notes?: string } | null;
  isActive: boolean;
  site: { id: string; name: string; customer: { name: string } };
};

export type SiteDetailDTO = SiteDTO & { assets: AssetDTO[]; workOrders: WorkOrderSummary[] };

export type AssetDetailDTO = AssetDTO & {
  workOrders: (WorkOrderSummary & { completedAt: string | null })[];
  maintenancePlans: { id: string; title: string; nextDueAt: string; intervalDays: number }[];
};

export const directoryApi = {
  customers: (search?: string) => api.get<CustomerDTO[]>("/customers", { search }),
  customer: (id: string) => api.get<CustomerDetailDTO>(`/customers/${id}`),
  sites: (search?: string) => api.get<SiteDTO[]>("/sites", { search }),
  site: (id: string) => api.get<SiteDetailDTO>(`/sites/${id}`),
  assets: (search?: string, warranty?: string) =>
    api.get<AssetDTO[]>("/assets", { search, warranty }),
  asset: (id: string) => api.get<AssetDetailDTO>(`/assets/${id}`),
};
