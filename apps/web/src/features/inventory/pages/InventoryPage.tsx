import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, DataTable, Modal, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDateTime, formatLabel } from "../../../lib/format";
import { optional, positiveNumber, required } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";

type Item = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  currentStock: string;
  lowStockAt: string;
  isActive: boolean;
};

type Transaction = {
  id: string;
  type: string;
  quantity: string;
  notes: string | null;
  createdAt: string;
  actor?: { name: string };
  workOrder?: { title: string } | null;
};

const isLow = (item: Item) =>
  Number(item.lowStockAt) > 0 && Number(item.currentStock) <= Number(item.lowStockAt);

const itemSchema = z.object({
  sku: required("SKU", 1),
  name: required("Name"),
  unit: required("Unit", 1),
  description: optional,
  lowStockAt: z.coerce.number().min(0, "Cannot be negative"),
});

const receiveSchema = z.object({ quantity: positiveNumber("Quantity"), notes: optional });
const adjustSchema = z.object({
  direction: z.enum(["INCREASE", "DECREASE"]),
  quantity: positiveNumber("Quantity"),
  notes: required("Reason", 3),
});

function InventoryPage() {
  const { data: user } = useCurrentUser();
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [dialog, setDialog] = useState<{ type: "new" | "edit" | "receive" | "adjust" | "ledger"; item?: Item } | null>(
    null
  );
  const canManage = user?.role === "ADMIN" || user?.role === "MANAGER";
  const query = useQuery({
    queryKey: ["inventory", search, lowOnly],
    queryFn: () =>
      api.get<Item[]>("/inventory-items", {
        search,
        lowStockOnly: lowOnly ? "true" : undefined,
        limit: 100,
      }),
  });
  const ledger = useQuery({
    queryKey: ["inventory", "ledger", dialog?.item?.id],
    queryFn: () =>
      api.get<Transaction[]>(`/inventory-items/${dialog!.item!.id}/transactions`, { limit: 50 }),
    enabled: dialog?.type === "ledger",
  });
  const mutate = useApiMutation({
    mutationFn: ({ path, values }: { path: string; values: object }) => api.post(path, values),
    invalidate: ["inventory"],
    success: "Inventory updated",
    onSuccess: () => setDialog(null),
  });
  const edit = useApiMutation({
    mutationFn: (values: object) => api.patch(`/inventory-items/${dialog!.item!.id}`, values),
    invalidate: ["inventory"],
    success: "Item saved",
    onSuccess: () => setDialog(null),
  });
  const close = () => setDialog(null);

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Stock"
        title="Inventory and spare parts"
        description="Every stock change is recorded in a ledger."
        actions={canManage && <Button onClick={() => setDialog({ type: "new" })}>New item</Button>}
      />
      <Panel>
        <div className="ui-toolbar">
          <div className="ui-field">
            <label htmlFor="stock-search">Search</label>
            <input
              id="stock-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="ui-field ui-field-inline">
            <label htmlFor="low-only">Low stock only</label>
            <input
              id="low-only"
              type="checkbox"
              checked={lowOnly}
              onChange={(e) => setLowOnly(e.target.checked)}
            />
          </div>
        </div>
        <QueryState query={query}>
          <DataTable
            caption="Stock catalogue"
            rows={query.data ?? []}
            empty="No items found."
            columns={[
              {
                header: "Item",
                cell: (i) => (
                  <span>
                    <strong>{i.name}</strong>
                    <small>{i.sku}</small>
                  </span>
                ),
              },
              {
                header: "In stock",
                cell: (i) => (
                  <span>
                    {Number(i.currentStock)} {i.unit}{" "}
                    {isLow(i) && <Badge value="Low stock" tone="danger" />}
                  </span>
                ),
              },
              { header: "Alert at", cell: (i) => Number(i.lowStockAt) },
              {
                header: "Actions",
                cell: (i) => (
                  <span className="ui-actions">
                    <button type="button" className="ui-link" onClick={() => setDialog({ type: "ledger", item: i })}>
                      Ledger
                    </button>
                    {canManage && (
                      <>
                        <button type="button" className="ui-link" onClick={() => setDialog({ type: "receive", item: i })}>
                          Receive
                        </button>
                        <button type="button" className="ui-link" onClick={() => setDialog({ type: "adjust", item: i })}>
                          Adjust
                        </button>
                        <button type="button" className="ui-link" onClick={() => setDialog({ type: "edit", item: i })}>
                          Edit
                        </button>
                      </>
                    )}
                  </span>
                ),
              },
            ]}
          />
        </QueryState>
      </Panel>

      {dialog?.type === "new" && (
        <FormDialog
          title="New inventory item"
          fields={[
            { name: "sku", label: "SKU" },
            { name: "name", label: "Name" },
            { name: "unit", label: "Unit", hint: "pcs, kg, m…" },
            { name: "description", label: "Description", type: "textarea" },
            { name: "lowStockAt", label: "Low-stock alert level", type: "number" },
          ]}
          schema={itemSchema}
          defaultValues={{ lowStockAt: "0" }}
          pending={mutate.isPending}
          onClose={close}
          onSubmit={(values: object) => mutate.mutate({ path: "/inventory-items", values })}
        />
      )}
      {dialog?.type === "edit" && (
        <FormDialog
          title={`Edit ${dialog.item!.sku}`}
          fields={[
            { name: "name", label: "Name" },
            { name: "unit", label: "Unit" },
            { name: "lowStockAt", label: "Low-stock alert level", type: "number" },
            { name: "isActive", label: "Active", type: "checkbox" },
          ]}
          schema={z.object({
            name: required("Name"),
            unit: required("Unit", 1),
            lowStockAt: z.coerce.number().min(0, "Cannot be negative"),
            isActive: z.boolean(),
          })}
          defaultValues={{
            name: dialog.item!.name,
            unit: dialog.item!.unit,
            lowStockAt: String(Number(dialog.item!.lowStockAt)),
            isActive: dialog.item!.isActive,
          }}
          pending={edit.isPending}
          onClose={close}
          onSubmit={(values: object) => edit.mutate(values)}
        />
      )}
      {(dialog?.type === "receive" || dialog?.type === "adjust") && (
        <FormDialog
          title={`${formatLabel(dialog.type)} stock: ${dialog.item!.name}`}
          fields={[
            ...(dialog.type === "adjust"
              ? [
                  {
                    name: "direction",
                    label: "Direction",
                    type: "select" as const,
                    options: [
                      { value: "INCREASE", label: "Increase" },
                      { value: "DECREASE", label: "Decrease" },
                    ],
                  },
                ]
              : []),
            { name: "quantity", label: "Quantity", type: "number" },
            { name: "notes", label: dialog.type === "adjust" ? "Reason" : "Notes" },
          ]}
          schema={dialog.type === "adjust" ? adjustSchema : receiveSchema}
          defaultValues={{ direction: "INCREASE" }}
          pending={mutate.isPending}
          onClose={close}
          onSubmit={(values: object) =>
            mutate.mutate({ path: `/inventory-items/${dialog.item!.id}/${dialog.type}`, values })
          }
        />
      )}
      {dialog?.type === "ledger" && (
        <Modal title={`Ledger: ${dialog.item!.name}`} onClose={close}>
          <QueryState query={ledger}>
            <ul className="ui-list">
              {ledger.data?.map((t) => (
                <li key={t.id}>
                  <span>
                    {formatLabel(t.type)} {Number(t.quantity)}
                    <small className="ui-sub">
                      {[t.workOrder?.title, t.notes].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <span className="ui-sub">
                    {t.actor?.name} · {formatDateTime(t.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </QueryState>
        </Modal>
      )}
    </div>
  );
}

export default InventoryPage;
