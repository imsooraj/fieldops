import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, DataTable, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import { directoryApi } from "../api/directory-api";
import * as forms from "../forms";

const useCanEdit = () => {
  const { data: user } = useCurrentUser();
  return user?.role === "ADMIN" || user?.role === "DISPATCHER";
};

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="ui-field">
      <label htmlFor="directory-search">Search</label>
      <input
        id="directory-search"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function CustomersPage() {
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const canEdit = useCanEdit();
  const query = useQuery({
    queryKey: ["customers", search],
    queryFn: () => directoryApi.customers(search),
  });
  const create = useApiMutation({
    mutationFn: (values: object) => api.post("/customers", values),
    invalidate: ["customers"],
    success: "Customer created",
    onSuccess: () => setAdding(false),
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Directory"
        title="Customers"
        actions={canEdit && <Button onClick={() => setAdding(true)}>New customer</Button>}
      />
      <Panel>
        <SearchBox value={search} onChange={setSearch} />
        <QueryState query={query}>
          <DataTable
            caption="Customers"
            rows={query.data ?? []}
            empty="No customers found."
            columns={[
              {
                header: "Customer",
                cell: (c) => (
                  <Link className="ui-link" to={`/app/customers/${c.id}`}>
                    {c.name}
                  </Link>
                ),
              },
              { header: "Email", cell: (c) => c.email ?? "—" },
              { header: "Phone", cell: (c) => c.phone ?? "—" },
              { header: "Sites", cell: (c) => c._count?.sites ?? 0 },
            ]}
          />
        </QueryState>
      </Panel>
      {adding && (
        <FormDialog
          title="New customer"
          fields={forms.customerFields}
          schema={forms.customerSchema}
          pending={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={(values: object) => create.mutate(values)}
        />
      )}
    </div>
  );
}

export function SitesPage() {
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const canEdit = useCanEdit();
  const query = useQuery({
    queryKey: ["sites", search],
    queryFn: () => directoryApi.sites(search),
  });
  const customers = useQuery({
    queryKey: ["customers", ""],
    queryFn: () => directoryApi.customers(),
    enabled: adding,
  });
  const create = useApiMutation({
    mutationFn: (values: object) => api.post("/sites", values),
    invalidate: ["sites"],
    success: "Site created",
    onSuccess: () => setAdding(false),
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Directory"
        title="Sites"
        actions={canEdit && <Button onClick={() => setAdding(true)}>New site</Button>}
      />
      <Panel>
        <SearchBox value={search} onChange={setSearch} />
        <QueryState query={query}>
          <DataTable
            caption="Sites"
            rows={query.data ?? []}
            empty="No sites found."
            columns={[
              {
                header: "Site",
                cell: (s) => (
                  <Link className="ui-link" to={`/app/sites/${s.id}`}>
                    {s.name}
                  </Link>
                ),
              },
              { header: "Customer", cell: (s) => s.customer.name },
              { header: "City", cell: (s) => s.city },
              { header: "Assets", cell: (s) => s._count?.assets ?? 0 },
              { header: "Work orders", cell: (s) => s._count?.workOrders ?? 0 },
            ]}
          />
        </QueryState>
      </Panel>
      {adding && (
        <FormDialog
          title="New site"
          fields={[
            {
              name: "customerId",
              label: "Customer",
              type: "select",
              options: [
                { value: "", label: "Select a customer" },
                ...(customers.data ?? []).map((c) => ({ value: c.id, label: c.name })),
              ],
            },
            ...forms.siteFields,
          ]}
          schema={forms.newSiteSchema}
          defaultValues={{ country: "India" }}
          pending={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={(values: object) => create.mutate(values)}
        />
      )}
    </div>
  );
}

export function AssetsPage() {
  const [search, setSearch] = useState("");
  const [warranty, setWarranty] = useState("");
  const [adding, setAdding] = useState(false);
  const canEdit = useCanEdit();
  const query = useQuery({
    queryKey: ["assets", "list", search, warranty],
    queryFn: () => directoryApi.assets(search, warranty),
  });
  const sites = useQuery({
    queryKey: ["sites", ""],
    queryFn: () => directoryApi.sites(),
    enabled: adding,
  });
  const create = useApiMutation({
    mutationFn: (values: object) => api.post("/assets", values),
    invalidate: ["assets"],
    success: "Asset created",
    onSuccess: () => setAdding(false),
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Directory"
        title="Assets and warranties"
        actions={canEdit && <Button onClick={() => setAdding(true)}>New asset</Button>}
      />
      <Panel>
        <div className="ui-toolbar">
          <SearchBox value={search} onChange={setSearch} />
          <div className="ui-field">
            <label htmlFor="warranty">Warranty</label>
            <select id="warranty" value={warranty} onChange={(e) => setWarranty(e.target.value)}>
              <option value="">Any</option>
              <option value="expiring">Expiring within 60 days</option>
              <option value="expired">Expired</option>
            </select>
          </div>
        </div>
        <QueryState query={query}>
          <DataTable
            caption="Assets"
            rows={query.data ?? []}
            empty="No assets found."
            columns={[
              {
                header: "Asset",
                cell: (a) => (
                  <Link className="ui-link" to={`/app/assets/${a.id}`}>
                    {a.name}
                  </Link>
                ),
              },
              { header: "Type", cell: (a) => a.type },
              { header: "Serial", cell: (a) => a.serialNumber ?? "—" },
              {
                header: "Location",
                cell: (a) => (
                  <span>
                    {a.site.name}
                    <small>{a.site.customer.name}</small>
                  </span>
                ),
              },
              {
                header: "Warranty",
                cell: (a) => (
                  <span>
                    {formatDate(a.warrantyExpiresAt)}{" "}
                    {a.warrantyExpiresAt && new Date(a.warrantyExpiresAt) < new Date() && (
                      <Badge value="Expired" />
                    )}
                  </span>
                ),
              },
            ]}
          />
        </QueryState>
      </Panel>
      {adding && (
        <FormDialog
          title="New asset"
          fields={[
            {
              name: "siteId",
              label: "Site",
              type: "select",
              options: [
                { value: "", label: "Select a site" },
                ...(sites.data ?? []).map((s) => ({
                  value: s.id,
                  label: `${s.customer.name} — ${s.name}`,
                })),
              ],
            },
            ...forms.assetFields,
          ]}
          schema={forms.newAssetSchema}
          pending={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={(values: object) => create.mutate(values)}
        />
      )}
    </div>
  );
}
