import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDateTime, formatDuration, formatLabel } from "../../../lib/format";
import { optional, positiveNumber, required } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";

type Organization = {
  name: string;
  settings: { timezone?: string; supportEmail?: string } | null;
};
type Policy = {
  id: string;
  priority: string;
  responseTargetMinutes: number;
  resolutionTargetMinutes: number;
  isActive: boolean;
};
type Team = { id: string; name: string; members: { userId: string; user: { name: string } }[] };
type AuditEvent = {
  id: string;
  action: string;
  createdAt: string;
  actor: { name: string } | null;
};

const organizationSchema = z
  .object({
    name: required("Name"),
    timezone: optional,
    supportEmail: optional,
  })
  .transform(({ name, ...settings }) => ({ name, settings }));

const policySchema = z.object({
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  responseTargetMinutes: positiveNumber("Response target").int(),
  resolutionTargetMinutes: positiveNumber("Resolution target").int(),
});

function SettingsPage() {
  const [dialog, setDialog] = useState<"organization" | "policy" | "team" | null>(null);
  const organization = useQuery({
    queryKey: ["organization"],
    queryFn: () => api.get<Organization>("/organization"),
  });
  const policies = useQuery({
    queryKey: ["sla"],
    queryFn: () => api.get<Policy[]>("/sla/policies"),
  });
  const teams = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/organization/teams"),
  });
  const audit = useQuery({
    queryKey: ["audit", "organization"],
    queryFn: () => api.get<AuditEvent[]>("/organization/audit-events", { limit: 20 }),
  });
  const action = useApiMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    invalidate: ["organization", "sla", "teams", "audit"],
    success: "Settings saved",
    onSuccess: () => setDialog(null),
  });
  const close = () => setDialog(null);
  const org = organization.data;

  return (
    <div className="ui-stack">
      <PageHeader eyebrow="Administration" title="Organization settings" />
      <div className="ui-grid-3">
        <Panel
          title="Organization"
          actions={<Button variant="secondary" onClick={() => setDialog("organization")}>Edit</Button>}
        >
          <QueryState query={organization}>
            <dl className="ui-details">
              <div><dt>Name</dt><dd>{org?.name}</dd></div>
              <div><dt>Time zone</dt><dd>{org?.settings?.timezone || "—"}</dd></div>
              <div><dt>Support email</dt><dd>{org?.settings?.supportEmail || "—"}</dd></div>
            </dl>
          </QueryState>
        </Panel>
        <Panel title="Teams" actions={<Button onClick={() => setDialog("team")}>New team</Button>}>
          <QueryState query={teams}>
            {teams.data?.length === 0 && <p className="ui-state">No teams yet.</p>}
            <ul className="ui-list">
              {teams.data?.map((team) => (
                <li key={team.id}>
                  <span>
                    {team.name}
                    <small className="ui-sub">
                      {team.members.map((m) => m.user.name).join(", ") || "No members"}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="ui-link"
                    onClick={() => action.mutate(() => api.delete(`/organization/teams/${team.id}`))}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </QueryState>
        </Panel>
        <Panel title="SLA policies" actions={<Button onClick={() => setDialog("policy")}>Set target</Button>}>
          <QueryState query={policies}>
            {policies.data?.length === 0 && <p className="ui-state">No SLA targets set.</p>}
            <ul className="ui-list">
              {policies.data?.map((p) => (
                <li key={p.id}>
                  <span>
                    {formatLabel(p.priority)}
                    <small className="ui-sub">
                      Respond in {formatDuration(p.responseTargetMinutes)} · resolve in{" "}
                      {formatDuration(p.resolutionTargetMinutes)}
                    </small>
                  </span>
                  <span className="ui-actions">
                    <Badge value={p.isActive ? "Active" : "Inactive"} />
                    <button
                      type="button"
                      className="ui-link"
                      onClick={() =>
                        action.mutate(() =>
                          api.patch(`/sla/policies/${p.id}/status`, { isActive: !p.isActive })
                        )
                      }
                    >
                      {p.isActive ? "Disable" : "Enable"}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </QueryState>
        </Panel>
      </div>
        <Panel title="Recent audit events">
          <QueryState query={audit}>
            <ul className="ui-list ui-list-scroll">
              {audit.data?.map((event) => (
                <li key={event.id}>
                  <span>{formatLabel(event.action)}</span>
                  <span className="ui-sub">
                    {event.actor?.name ?? "System"} · {formatDateTime(event.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </QueryState>
        </Panel>

      {dialog === "organization" && org && (
        <FormDialog
          title="Edit organization"
          fields={[
            { name: "name", label: "Name" },
            { name: "timezone", label: "Time zone" },
            { name: "supportEmail", label: "Support email", type: "email" },
          ]}
          schema={organizationSchema}
          defaultValues={{
            name: org.name,
            timezone: org.settings?.timezone ?? "Asia/Kolkata",
            supportEmail: org.settings?.supportEmail ?? "",
          }}
          onClose={close}
          onSubmit={(values: object) => action.mutate(() => api.patch("/organization", values))}
        />
      )}
      {dialog === "team" && (
        <FormDialog
          title="New team"
          fields={[{ name: "name", label: "Team name" }]}
          schema={z.object({ name: required("Name") })}
          onClose={close}
          onSubmit={(values: object) => action.mutate(() => api.post("/organization/teams", values))}
        />
      )}
      {dialog === "policy" && (
        <FormDialog
          title="Set SLA target"
          fields={[
            {
              name: "priority",
              label: "Priority",
              type: "select",
              options: ["URGENT", "HIGH", "MEDIUM", "LOW"].map((value) => ({
                value,
                label: formatLabel(value),
              })),
            },
            { name: "responseTargetMinutes", label: "Respond within (minutes)", type: "number" },
            { name: "resolutionTargetMinutes", label: "Resolve within (minutes)", type: "number" },
          ]}
          schema={policySchema}
          defaultValues={{ priority: "URGENT" }}
          onClose={close}
          onSubmit={(values: object) => action.mutate(() => api.put("/sla/policies", values))}
        />
      )}
    </div>
  );
}

export default SettingsPage;
