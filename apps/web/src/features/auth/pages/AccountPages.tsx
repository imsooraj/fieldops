import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import Button from "../../../components/ui/Button";
import { PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { showToast } from "../../../components/ui/toast";
import { api } from "../../../lib/api-client";
import { formatLabel } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import { useCurrentUser } from "../hooks/useCurrentUser";
import "./LoginPage.css";
import "../../../components/ui/ui.css";

const MIN_PASSWORD = 12;

function PublicCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main style={{ maxWidth: 440, margin: "10vh auto", padding: 16 }}>
      <section className="ui-panel ui-form">
        <h1>{title}</h1>
        {children}
        <Link className="ui-link" to="/login">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}

function PasswordInput(props: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <div className="ui-field">
      <label htmlFor={props.id}>{props.label}</label>
      <input
        id={props.id}
        type="password"
        required
        minLength={props.minLength}
        autoComplete={props.autoComplete}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  );
}

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const invitation = useQuery({
    queryKey: ["invitation", token],
    queryFn: () =>
      api.get<{ email: string; role: string; organizationName: string; hasAccount: boolean }>(
        `/invitations/accept/${encodeURIComponent(token)}`
      ),
    retry: false,
  });
  const accept = useApiMutation({
    mutationFn: () =>
      api.post("/invitations/accept", {
        token,
        name: name || invitation.data?.email,
        password,
      }),
    success: "Account ready. Please sign in.",
    onSuccess: () => navigate("/login"),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    accept.mutate();
  };
  const info = invitation.data;

  return (
    <PublicCard title="Join FieldOps">
      <QueryState query={invitation}>
        {info && (
          <form className="ui-form" onSubmit={submit}>
            <p>
              {info.organizationName} invited {info.email} as {formatLabel(info.role)}.
            </p>
            {!info.hasAccount && (
              <div className="ui-field">
                <label htmlFor="name">Your name</label>
                <input
                  id="name"
                  required
                  minLength={2}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            )}
            <PasswordInput
              id="password"
              label={info.hasAccount ? "Your existing password" : `Choose a password (${MIN_PASSWORD}+ characters)`}
              autoComplete={info.hasAccount ? "current-password" : "new-password"}
              minLength={info.hasAccount ? undefined : MIN_PASSWORD}
              value={password}
              onChange={setPassword}
            />
            <Button type="submit" disabled={accept.isPending}>
              Accept invitation
            </Button>
          </form>
        )}
      </QueryState>
    </PublicCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const reset = useApiMutation({
    mutationFn: () => api.post("/auth/reset-password", { token, password }),
    success: "Password updated. Please sign in.",
    onSuccess: () => navigate("/login"),
  });

  if (!token) {
    return (
      <PublicCard title="Reset your password">
        <p>Ask your administrator for a one-time password reset link.</p>
      </PublicCard>
    );
  }

  return (
    <PublicCard title="Choose a new password">
      <form
        className="ui-form"
        onSubmit={(event) => {
          event.preventDefault();
          reset.mutate();
        }}
      >
        <PasswordInput
          id="new-password"
          label={`New password (${MIN_PASSWORD}+ characters)`}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          value={password}
          onChange={setPassword}
        />
        <Button type="submit" disabled={reset.isPending}>
          Update password
        </Button>
      </form>
    </PublicCard>
  );
}

export function ProfilePage() {
  const { data: user } = useCurrentUser();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const supported = typeof Notification !== "undefined";
  const [permission, setPermission] = useState(supported ? Notification.permission : "denied");
  const change = useApiMutation({
    mutationFn: () => api.post("/auth/change-password", { currentPassword, newPassword }),
    success: "Password changed. Other devices were signed out.",
    onSuccess: () => {
      setCurrent("");
      setNew("");
    },
  });

  return (
    <div className="ui-stack">
      <PageHeader eyebrow="Account" title="My profile" />
      <div className="ui-grid">
        <Panel title="Details">
          <dl className="ui-details">
            <div><dt>Name</dt><dd>{user?.name}</dd></div>
            <div><dt>Email</dt><dd>{user?.email}</dd></div>
            <div><dt>Role</dt><dd>{formatLabel(user?.role)}</dd></div>
            <div><dt>Organization</dt><dd>{user?.organizationName}</dd></div>
          </dl>
        </Panel>
        <Panel title="Change password">
          <form
            className="ui-form"
            onSubmit={(event) => {
              event.preventDefault();
              change.mutate();
            }}
          >
            <PasswordInput id="current" label="Current password" autoComplete="current-password" value={currentPassword} onChange={setCurrent} />
            <PasswordInput id="next" label="New password" autoComplete="new-password" minLength={MIN_PASSWORD} value={newPassword} onChange={setNew} />
            <Button type="submit" disabled={change.isPending}>
              Change password
            </Button>
          </form>
        </Panel>
        <Panel title="Browser notifications">
          <p className="ui-sub">
            {!supported
              ? "This browser does not support notifications."
              : permission === "granted"
                ? "Enabled while FieldOps is open."
                : permission === "denied"
                  ? "Blocked. Change this in your browser's site settings."
                  : "Get an alert when you are assigned work or something needs attention."}
          </p>
          {permission === "default" && (
            <Button
              onClick={async () => {
                setPermission(await Notification.requestPermission());
                showToast("Notification preference saved", "info");
              }}
            >
              Enable notifications
            </Button>
          )}
        </Panel>
      </div>
    </div>
  );
}
