import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, DataTable, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate, formatLabel } from "../../../lib/format";
import { choose, optional, positiveNumber, required } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";
import { directoryApi } from "../../directory/api/directory-api";

type Plan = {
  id: string;
  title: string;
  priority: string;
  intervalDays: number;
  nextDueAt: string;
  isActive: boolean;
  asset: { name: string; site: { name: string } };
};

const planSchema = z.object({
  assetId: choose("asset"),
  title: required("Title", 3),
  description: optional,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  intervalDays: positiveNumber("Interval").int("Whole days only"),
  leadDays: z.coerce.number().int().min(0).max(90),
  nextDueAt: z.string().min(1, "Choose the first due date"),
});

function MaintenancePage() {
  const [adding, setAdding] = useState(false);
  const query = useQuery({
    queryKey: ["maintenance"],
    queryFn: () => api.get<Plan[]>("/maintenance-plans"),
  });
  const assets = useQuery({
    queryKey: ["assets", "list", "", ""],
    queryFn: () => directoryApi.assets(),
    enabled: adding,
  });
  const create = useApiMutation({
    mutationFn: (values: object) => api.post("/maintenance-plans", values),
    invalidate: ["maintenance"],
    success: "Plan created",
    onSuccess: () => setAdding(false),
  });
  const toggle = useApiMutation({
    mutationFn: (plan: Plan) =>
      api.patch(`/maintenance-plans/${plan.id}`, { isActive: !plan.isActive }),
    invalidate: ["maintenance"],
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Planning"
        title="Recurring preventive maintenance"
        description="Work orders are created automatically before each due date."
        actions={<Button onClick={() => setAdding(true)}>New plan</Button>}
      />
      <Panel>
        <QueryState query={query}>
          <DataTable
            caption="Maintenance plans"
            rows={query.data ?? []}
            empty="No maintenance plans yet."
            columns={[
              { header: "Plan", cell: (p) => p.title },
              {
                header: "Asset",
                cell: (p) => (
                  <span>
                    {p.asset.name}
                    <small>{p.asset.site.name}</small>
                  </span>
                ),
              },
              { header: "Every", cell: (p) => `${p.intervalDays} days` },
              { header: "Next due", cell: (p) => formatDate(p.nextDueAt) },
              { header: "Priority", cell: (p) => <Badge value={p.priority} /> },
              {
                header: "State",
                cell: (p) => (
                  <span className="ui-actions">
                    <Badge value={p.isActive ? "Active" : "Inactive"} />
                    <button type="button" className="ui-link" onClick={() => toggle.mutate(p)}>
                      {p.isActive ? "Pause" : "Resume"}
                    </button>
                  </span>
                ),
              },
            ]}
          />
        </QueryState>
      </Panel>
      {adding && (
        <FormDialog
          title="New maintenance plan"
          fields={[
            {
              name: "assetId",
              label: "Asset",
              type: "select",
              options: [
                { value: "", label: "Select an asset" },
                ...(assets.data ?? []).map((a) => ({
                  value: a.id,
                  label: `${a.site.name} — ${a.name}`,
                })),
              ],
            },
            { name: "title", label: "Title" },
            { name: "description", label: "Instructions", type: "textarea" },
            {
              name: "priority",
              label: "Priority",
              type: "select",
              options: ["LOW", "MEDIUM", "HIGH", "URGENT"].map((value) => ({
                value,
                label: formatLabel(value),
              })),
            },
            { name: "intervalDays", label: "Repeat every (days)", type: "number" },
            { name: "leadDays", label: "Create the job this many days early", type: "number" },
            { name: "nextDueAt", label: "First due date", type: "date" },
          ]}
          schema={planSchema}
          defaultValues={{ priority: "MEDIUM", intervalDays: "90", leadDays: "7" }}
          pending={create.isPending}
          onClose={() => setAdding(false)}
          onSubmit={(values: object) => create.mutate(values)}
        />
      )}
    </div>
  );
}

export default MaintenancePage;
