import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { directoryApi } from "../../directory/api/directory-api";

import Button from "../../../components/ui/Button";
import { useCreateInvitation } from "../hooks/useCreateInvitation";
import { api } from "../../../lib/api-client";
import { formatDateTime } from "../../../lib/format";

import type { InvitationRole } from "../types/user";

import "./UserManagementPage.css";

const ROLE_OPTIONS: {
  value: InvitationRole;
  label: string;
  description: string;
}[] = [
  {
    value: "ADMIN",
    label: "Administrator",
    description: "Manage users and organization operations.",
  },
  {
    value: "DISPATCHER",
    label: "Dispatcher",
    description: "Manage work orders and technician assignments.",
  },
  {
    value: "MANAGER",
    label: "Manager",
    description: "Review work orders and monitor operations.",
  },
  {
    value: "TECHNICIAN",
    label: "Technician",
    description: "Receive and complete assigned field work.",
  },
  {
    value: "CUSTOMER",
    label: "Customer portal",
    description: "View their own sites, request service and download reports.",
  },
];

function UserManagementPage() {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitationRole>("TECHNICIAN");
  const [successMessage, setSuccessMessage] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [acceptUrl, setAcceptUrl] = useState("");
  const customers = useQuery({
    queryKey: ["customers", ""],
    queryFn: () => directoryApi.customers(),
    enabled: role === "CUSTOMER",
  });

  const invitationMutation = useCreateInvitation();
  const config = useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api.get<{ emailEnabled: boolean }>("/auth/config"),
  });
  const emailEnabled = config.data?.emailEnabled ?? false;
  const [delivered, setDelivered] = useState(true);

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    try {
      setSuccessMessage("");

      const invitation = await invitationMutation.mutateAsync({
        email: email.trim().toLowerCase(),
        role,
        customerId: role === "CUSTOMER" ? customerId : undefined,
      });

      setAcceptUrl(invitation.acceptUrl ?? "");

      setDelivered(invitation.emailSent || Boolean(invitation.acceptUrl));
      setSuccessMessage(
        `${
          invitation.emailSent
            ? `Invitation emailed to ${invitation.email}.`
            : `Invitation created for ${invitation.email}.`
        } It expires on ${formatDateTime(invitation.expiresAt)}.${
          !invitation.emailSent && !invitation.acceptUrl
            ? " The email could not be delivered. Check the email settings, then invite them again."
            : ""
        }`
      );

      setEmail("");
      setRole("TECHNICIAN");
    } catch (error) {
      console.error("Unable to invite employee:", error);
    }
  };

  const selectedRole = ROLE_OPTIONS.find(
    (option) => option.value === role
  );

  return (
    <div className="user-management-page">

      <div className="users-content-grid">
        <section className="users-card invite-card">
          <div className="users-card-heading">
            <div>
              <span className="users-heading-icon">+</span>
              <h2>Invite an employee</h2>
            </div>

            <span className="users-admin-label">
              ADMIN ONLY
            </span>
          </div>

          <p className="users-card-description">
            Create an invitation for an employee to join your
            organization.
          </p>

          <form onSubmit={handleSubmit} className="invite-form">
            <div className="users-form-field">
              <label htmlFor="employee-email">
                Employee email
              </label>

              <input
                id="employee-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                }}
                placeholder="employee@company.com"
                autoComplete="email"
                required
              />

              <span className="users-field-hint">
                Use the employee's work email address.
              </span>
            </div>

            <div className="users-form-field">
              <label htmlFor="employee-role">
                Assign role
              </label>

              <select
                id="employee-role"
                value={role}
                onChange={(event) => {
                  setRole(event.target.value as InvitationRole);
                }}
                required
              >
                {ROLE_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            {role === "CUSTOMER" && (
              <div className="users-form-field">
                <label htmlFor="portal-customer">Customer</label>
                <select
                  id="portal-customer"
                  value={customerId}
                  onChange={(event) => setCustomerId(event.target.value)}
                  required
                >
                  <option value="">Select a customer</option>
                  {customers.data?.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedRole && (
              <div className="selected-role-info">
                <span className="selected-role-indicator" />

                <div>
                  <strong>{selectedRole.label}</strong>
                  <p>{selectedRole.description}</p>
                </div>
              </div>
            )}

            {invitationMutation.isError && (
              <div className="users-alert users-alert-error" role="alert">
                <strong>Invitation failed</strong>
                <span>
                  {invitationMutation.error instanceof Error
                    ? invitationMutation.error.message
                    : "Unable to create the invitation. Please try again."}
                </span>
              </div>
            )}

            {successMessage && (
              <div
                className={`users-alert users-alert-${delivered ? "success" : "error"}`}
                role="status"
              >
                <strong>{delivered ? "Invitation created" : "Invitation not delivered"}</strong>
                <span>{successMessage}</span>
                {acceptUrl && (
                  <span style={{ overflowWrap: "anywhere" }}>
                    Share this one-time link with the employee: {acceptUrl}
                  </span>
                )}
              </div>
            )}

            <div className="invite-form-actions">
              <Button
                type="submit"
                variant="primary"
                disabled={invitationMutation.isPending}
              >
                {invitationMutation.isPending
                  ? "Sending..."
                  : emailEnabled
                    ? "Send invitation"
                    : "Create invitation"}
              </Button>
            </div>
          </form>
        </section>

        <aside className="users-side-column">
          <section className="users-card role-overview-card">
            <h2>Available roles</h2>

            <div className="role-overview-list">
              {ROLE_OPTIONS.map((option) => (
                <article
                  className="role-overview-item"
                  key={option.value}
                >
                  <div className="role-overview-title">
                    <strong>{option.label}</strong>
                    <span>{option.value}</span>
                  </div>

                  <p>{option.description}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="invitation-note">
            <div className="invitation-note-icon">i</div>

            <div>
              <strong>Invitation information</strong>
              <p>
                Invitations expire after 48 hours. Creating an
                invitation does not itself create an active user
                account.
              </p>
              <p>
                The invitee sets their password through the one-time
                link.{" "}
                {emailEnabled
                  ? "It is emailed to them automatically. Inviting the same address again sends a fresh link."
                  : "Email delivery is not configured, so share the link privately."}
              </p>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export default UserManagementPage;