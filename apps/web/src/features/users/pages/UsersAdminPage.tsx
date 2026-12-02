import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import FormDialog from "../../../components/ui/FormDialog";
import { Badge, DataTable, Modal, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate, formatLabel } from "../../../lib/format";
import { list, optional } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import { directoryApi } from "../../directory/api/directory-api";
import UserManagementPage from "./UserManagementPage";

const ROLES = ["ADMIN", "DISPATCHER", "MANAGER", "TECHNICIAN", "CUSTOMER"];

type Member = {
  id: string;
  name: string;
  email: string;
  status: string;
  memberships: { role: string; teamId: string | null; customerId: string | null }[];
};
type Invitation = {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string;
};
type Team = { id: string; name: string };
type Profile = {
  skills: string[];
  phone: string | null;
  workDays: number[];
  dayStart: string;
  dayEnd: string;
  isAvailable: boolean;
  baseLatitude: number | null;
  baseLongitude: number | null;
};

const profileSchema = z.object({
  phone: optional,
  skills: list,
  workDays: list.transform((days) => days.map(Number)),
  dayStart: z.string().min(1),
  dayEnd: z.string().min(1),
  isAvailable: z.boolean(),
});

function ProfileDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["technician-profile", member.id],
    queryFn: () => api.get<Profile>(`/users/${member.id}/technician-profile`),
  });
  const save = useApiMutation({
    mutationFn: (values: object) =>
      api.put(`/users/${member.id}/technician-profile`, {
        ...values,
        baseLatitude: query.data?.baseLatitude,
        baseLongitude: query.data?.baseLongitude,
      }),
    invalidate: ["technician-profile", "dispatch"],
    success: "Technician profile saved",
    onSuccess: onClose,
  });

  if (!query.data) return null;

  return (
    <FormDialog
      title={`Technician profile: ${member.name}`}
      fields={[
        { name: "phone", label: "Phone" },
        { name: "skills", label: "Skills", hint: "Comma separated" },
        { name: "workDays", label: "Working days", hint: "1 = Monday … 7 = Sunday" },
        { name: "dayStart", label: "Day starts (HH:MM)" },
        { name: "dayEnd", label: "Day ends (HH:MM)" },
        { name: "isAvailable", label: "Available for new work", type: "checkbox" },
      ]}
      schema={profileSchema}
      defaultValues={{
        ...query.data,
        phone: query.data.phone ?? "",
        skills: query.data.skills.join(", "),
        workDays: query.data.workDays.join(", "),
      }}
      pending={save.isPending}
      onClose={onClose}
      onSubmit={(values: object) => save.mutate(values)}
    />
  );
}

type ResetResult = { resetUrl: string | null; emailSent: boolean; email: string };

function UsersAdminPage() {
  const { data: user } = useCurrentUser();
  const [profileFor, setProfileFor] = useState<Member | null>(null);
  const [resetResult, setResetResult] = useState<ResetResult | null>(null);
  const [portalFor, setPortalFor] = useState<Member | null>(null);
  const isAdmin = user?.role === "ADMIN";
  const members = useQuery({
    queryKey: ["users"],
    queryFn: () => api.get<Member[]>("/users", { limit: 100, includeInactive: "true" }),
  });
  const invitations = useQuery({
    queryKey: ["invitations"],
    queryFn: () => api.get<Invitation[]>("/invitations"),
    enabled: isAdmin,
  });
  const teams = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.get<Team[]>("/organization/teams"),
  });
  const customers = useQuery({
    queryKey: ["customers", ""],
    queryFn: () => directoryApi.customers(),
  });
  const update = useApiMutation({
    mutationFn: ({ id, change }: { id: string; change: object }) =>
      api.patch(`/users/${id}`, change),
    invalidate: ["users"],
    success: "User updated",
    onSuccess: () => setPortalFor(null),
  });
  const revoke = useApiMutation({
    mutationFn: (id: string) => api.post(`/invitations/${id}/revoke`),
    invalidate: ["invitations"],
    success: "Invitation revoked",
  });
  const reset = useApiMutation({
    mutationFn: (id: string) => api.post<ResetResult>(`/users/${id}/password-reset`),
    onSuccess: (result) => setResetResult(result),
  });

  return (
    <div className="ui-stack">
      <PageHeader eyebrow="Administration" title="Users and access" />
      <Panel title="Members">
        <QueryState query={members}>
          <DataTable
            caption="Organization members"
            rows={members.data ?? []}
            empty="No users."
            columns={[
              {
                header: "Name",
                cell: (m) => (
                  <span>
                    {m.name}
                    <small>{m.email}</small>
                  </span>
                ),
              },
              {
                header: "Role",
                cell: (m) =>
                  isAdmin && m.id !== user.id ? (
                    <select
                      aria-label={`Role for ${m.name}`}
                      value={m.memberships[0]?.role}
                      onChange={(e) =>
                        e.target.value === "CUSTOMER"
                          ? setPortalFor(m)
                          : update.mutate({ id: m.id, change: { role: e.target.value } })
                      }
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {formatLabel(role)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    formatLabel(m.memberships[0]?.role)
                  ),
              },
              {
                header: "Team",
                cell: (m) =>
                  isAdmin ? (
                    <select
                      aria-label={`Team for ${m.name}`}
                      value={m.memberships[0]?.teamId ?? ""}
                      onChange={(e) =>
                        update.mutate({ id: m.id, change: { teamId: e.target.value || null } })
                      }
                    >
                      <option value="">No team</option>
                      {teams.data?.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    (teams.data?.find((t) => t.id === m.memberships[0]?.teamId)?.name ?? "—")
                  ),
              },
              { header: "Status", cell: (m) => <Badge value={m.status} /> },
              {
                header: "Actions",
                cell: (m) => (
                  <span className="ui-actions">
                    {isAdmin && m.memberships[0]?.role === "TECHNICIAN" && (
                      <button type="button" className="ui-link" onClick={() => setProfileFor(m)}>
                        Skills
                      </button>
                    )}
                    {isAdmin && m.id !== user.id && (
                      <>
                        <button type="button" className="ui-link" onClick={() => reset.mutate(m.id)}>
                          Reset password
                        </button>
                        <button
                          type="button"
                          className="ui-link"
                          onClick={() =>
                            update.mutate({
                              id: m.id,
                              change: { status: m.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
                            })
                          }
                        >
                          {m.status === "ACTIVE" ? "Deactivate" : "Activate"}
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

      {isAdmin && (
        <>
          <UserManagementPage />
          <Panel title="Invitations">
            <QueryState query={invitations}>
              <DataTable
                caption="Invitations"
                rows={invitations.data ?? []}
                empty="No invitations."
                columns={[
                  { header: "Email", cell: (i) => i.email },
                  { header: "Role", cell: (i) => formatLabel(i.role) },
                  { header: "Status", cell: (i) => <Badge value={i.status} /> },
                  { header: "Expires", cell: (i) => formatDate(i.expiresAt) },
                  {
                    header: "Actions",
                    cell: (i) =>
                      i.status === "PENDING" && (
                        <button type="button" className="ui-link" onClick={() => revoke.mutate(i.id)}>
                          Revoke
                        </button>
                      ),
                  },
                ]}
              />
            </QueryState>
          </Panel>
        </>
      )}

      {profileFor && <ProfileDialog member={profileFor} onClose={() => setProfileFor(null)} />}
      {portalFor && (
        <FormDialog
          title={`Portal access: ${portalFor.name}`}
          fields={[
            {
              name: "customerId",
              label: "Customer",
              type: "select",
              options: (customers.data ?? []).map((c) => ({ value: c.id, label: c.name })),
            },
          ]}
          schema={z.object({ customerId: z.string().min(1, "Choose a customer") })}
          defaultValues={{ customerId: customers.data?.[0]?.id }}
          onClose={() => setPortalFor(null)}
          onSubmit={({ customerId }: { customerId: string }) =>
            update.mutate({ id: portalFor.id, change: { role: "CUSTOMER", customerId } })
          }
        />
      )}
      {resetResult && (
        <Modal title="Password reset" onClose={() => setResetResult(null)}>
          {resetResult.emailSent ? (
            <p className="ui-success">
              A reset link was emailed to <strong>{resetResult.email}</strong>. It expires in one
              hour.
            </p>
          ) : (
            <p className="ui-notice">
              {resetResult.resetUrl
                ? "No email was sent. Share this link privately; it expires in one hour."
                : "The email could not be delivered. Check the email settings and try again."}
            </p>
          )}
          {resetResult.resetUrl && (
            <p style={{ overflowWrap: "anywhere" }}>{resetResult.resetUrl}</p>
          )}
        </Modal>
      )}
    </div>
  );
}

export default UsersAdminPage;
