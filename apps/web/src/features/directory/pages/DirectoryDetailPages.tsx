import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { placeFrom } from "../../../components/ui/google-maps";
import MapButton from "../../../components/ui/MapDialog";
import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import { directoryApi, type WorkOrderSummary } from "../api/directory-api";
import WarrantyDate from "../components/WarrantyDate";
import * as forms from "../forms";

const useCanEdit = () => {
  const { data: user } = useCurrentUser();
  return user?.role === "ADMIN" || user?.role === "DISPATCHER";
};

function History({ title, items }: { title: string; items: WorkOrderSummary[] }) {
  return (
    <Panel title={title}>
      {items.length === 0 ? (
        <p className="ui-state">No work orders yet.</p>
      ) : (
        <ul className="ui-list">
          {items.map((w) => (
            <li key={w.id}>
              <span>
                <Link className="ui-link" to={`/app/work-orders/${w.id}`}>
                  {w.title}
                </Link>
                <small className="ui-sub">{formatDate(w.createdAt)}</small>
              </span>
              <Badge value={w.status} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Facts({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <Panel>
      <dl className="ui-details">
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export function CustomerDetailPage() {
  const { id = "" } = useParams();
  const [dialog, setDialog] = useState<"edit" | "contact" | null>(null);
  const canEdit = useCanEdit();
  const query = useQuery({ queryKey: ["customers", id], queryFn: () => directoryApi.customer(id) });
  const options = {
    invalidate: ["customers"],
    success: "Saved",
    onSuccess: () => setDialog(null),
  };
  const edit = useApiMutation({
    mutationFn: (values: object) => api.patch(`/customers/${id}`, values),
    ...options,
  });
  const addContact = useApiMutation({
    mutationFn: (values: object) => api.post(`/customers/${id}/contacts`, values),
    ...options,
  });
  const removeContact = useApiMutation({
    mutationFn: (contactId: string) => api.delete(`/customers/${id}/contacts/${contactId}`),
    ...options,
  });
  const customer = query.data;

  return (
    <div className="ui-stack">
      <QueryState query={query}>
        {customer && (
          <>
            <PageHeader
              eyebrow="Customer"
              title={customer.name}
              actions={
                canEdit && (
                  <>
                    <Button variant="secondary" onClick={() => setDialog("edit")}>
                      Edit
                    </Button>
                    <Button onClick={() => setDialog("contact")}>Add contact</Button>
                  </>
                )
              }
            />
            <Facts entries={[["Email", customer.email], ["Phone", customer.phone]]} />
            <div className="ui-grid">
              <Panel title="Contacts">
                <ul className="ui-list">
                  {customer.contacts.map((c) => (
                    <li key={c.id}>
                      <span>
                        {c.name} {c.isPrimary && <Badge value="Primary" tone="active" />}
                        <small className="ui-sub">
                          {[c.title, c.email, c.phone].filter(Boolean).join(" · ")}
                        </small>
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          className="ui-link"
                          onClick={() => removeContact.mutate(c.id)}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {customer.contacts.length === 0 && <p className="ui-state">No contacts.</p>}
              </Panel>
              <Panel title="Sites">
                <ul className="ui-list">
                  {customer.sites.map((s) => (
                    <li key={s.id}>
                      <Link className="ui-link" to={`/app/sites/${s.id}`}>
                        {s.name}
                      </Link>
                      <span className="ui-sub">
                        {s.city} · {s._count.assets} assets
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
            <History title="Recent work orders" items={customer.workOrders} />

            {dialog === "edit" && (
              <FormDialog
                title="Edit customer"
                fields={forms.customerFields}
                schema={forms.customerSchema}
                defaultValues={{
                  name: customer.name,
                  email: customer.email ?? "",
                  phone: customer.phone ?? "",
                }}
                pending={edit.isPending}
                onClose={() => setDialog(null)}
                onSubmit={(values: object) => edit.mutate(values)}
              />
            )}
            {dialog === "contact" && (
              <FormDialog
                title="Add contact"
                fields={forms.contactFields}
                schema={forms.contactSchema}
                pending={addContact.isPending}
                onClose={() => setDialog(null)}
                onSubmit={(values: object) => addContact.mutate(values)}
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

// Turns a record into string defaults for the edit form.
function defaults(record: object, names: string[], dateFields: string[] = []) {
  const source = record as Record<string, unknown>;

  return Object.fromEntries(
    names.map((name) => {
      const value = source[name] == null ? "" : String(source[name]);
      return [name, dateFields.includes(name) ? value.slice(0, 10) : value];
    })
  );
}

export function SiteDetailPage() {
  const { id = "" } = useParams();
  const [editing, setEditing] = useState(false);
  const canEdit = useCanEdit();
  const query = useQuery({ queryKey: ["sites", "detail", id], queryFn: () => directoryApi.site(id) });
  const edit = useApiMutation({
    mutationFn: (values: object) => api.patch(`/sites/${id}`, values),
    invalidate: ["sites"],
    success: "Site saved",
    onSuccess: () => setEditing(false),
  });
  const site = query.data;

  return (
    <div className="ui-stack">
      <QueryState query={query}>
        {site && (
          <>
            <PageHeader
              eyebrow="Site"
              title={site.name}
              description={
                <Link className="ui-link" to={`/app/customers/${site.customer.id}`}>
                  {site.customer.name}
                </Link>
              }
              actions={
                <>
                  <MapButton
                    title={`Map: ${site.name}`}
                    places={[
                      placeFrom(
                        `${site.name}, ${site.address}, ${site.city}`,
                        site,
                        [site.address, site.city, site.state, site.country].filter(Boolean).join(", ")
                      ),
                    ]}
                  />
                  {canEdit && (
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  )}
                </>
              }
            />
            <Facts
              entries={[
                ["Address", [site.address, site.city, site.state, site.postalCode].filter(Boolean).join(", ")],
                ["Country", site.country],
                ["Coordinates", site.latitude == null ? null : `${site.latitude}, ${site.longitude}`],
                ["Access instructions", site.accessInstructions],
              ]}
            />
            <Panel title="Equipment">
              <ul className="ui-list">
                {site.assets.map((a) => (
                  <li key={a.id}>
                    <Link className="ui-link" to={`/app/assets/${a.id}`}>
                      {a.name}
                    </Link>
                    <span className="ui-sub">
                      {a.type} · {a.serialNumber ?? "no serial"}
                    </span>
                  </li>
                ))}
              </ul>
              {site.assets.length === 0 && <p className="ui-state">No equipment recorded.</p>}
            </Panel>
            <History title="Work-order history" items={site.workOrders} />
            {editing && (
              <FormDialog
                title="Edit site"
                fields={forms.siteFields}
                schema={forms.siteSchema}
                defaultValues={defaults(site, forms.siteFields.map((f) => f.name))}
                pending={edit.isPending}
                onClose={() => setEditing(false)}
                onSubmit={(values: object) => edit.mutate(values)}
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export function AssetDetailPage() {
  const { id = "" } = useParams();
  const [editing, setEditing] = useState(false);
  const canEdit = useCanEdit();
  const query = useQuery({ queryKey: ["assets", "detail", id], queryFn: () => directoryApi.asset(id) });
  const edit = useApiMutation({
    mutationFn: (values: object) => api.patch(`/assets/${id}`, values),
    invalidate: ["assets"],
    success: "Asset saved",
    onSuccess: () => setEditing(false),
  });
  const asset = query.data;

  return (
    <div className="ui-stack">
      <QueryState query={query}>
        {asset && (
          <>
            <PageHeader
              eyebrow="Asset"
              title={asset.name}
              description={
                <Link className="ui-link" to={`/app/sites/${asset.site.id}`}>
                  {asset.site.customer.name} — {asset.site.name}
                </Link>
              }
              actions={
                canEdit && (
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                )
              }
            />
            <Facts
              entries={[
                ["Type", asset.type],
                ["Serial number", asset.serialNumber],
                ["Manufacturer", asset.manufacturer],
                ["Model", asset.model],
                ["Installed", formatDate(asset.installedAt)],
                ["Warranty provider", asset.warrantyProvider],
                ["Warranty expires", <WarrantyDate key="warranty" value={asset.warrantyExpiresAt} />],
                ["Maintenance notes", asset.maintenanceDetails?.notes],
              ]}
            />
            <Panel title="Preventive maintenance plans">
              <ul className="ui-list">
                {asset.maintenancePlans.map((p) => (
                  <li key={p.id}>
                    <span>{p.title}</span>
                    <span className="ui-sub">
                      Every {p.intervalDays} days · next {formatDate(p.nextDueAt)}
                    </span>
                  </li>
                ))}
              </ul>
              {asset.maintenancePlans.length === 0 && <p className="ui-state">No plans.</p>}
            </Panel>
            <History title="Maintenance history" items={asset.workOrders} />
            {editing && (
              <FormDialog
                title="Edit asset"
                fields={forms.assetFields}
                schema={forms.assetSchema}
                defaultValues={{
                  ...defaults(asset, forms.assetFields.map((f) => f.name), [
                    "installedAt",
                    "warrantyExpiresAt",
                  ]),
                  notes: asset.maintenanceDetails?.notes ?? "",
                }}
                pending={edit.isPending}
                onClose={() => setEditing(false)}
                onSubmit={(values: object) => edit.mutate(values)}
              />
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}
