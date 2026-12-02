import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import Button from "../../../components/ui/Button";
import { PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import ProfilePicture from "../../../components/ui/ProfilePicture";
import { api } from "../../../lib/api-client";
import { formatLabel } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import PushSettings from "../../notifications/components/PushSettings";
import { useCurrentUser } from "../hooks/useCurrentUser";
import "../../../components/ui/ui.css";

const MIN_PASSWORD = 12;

// Shared frame for the screens reached from an email or the sign-in page.
function PublicCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="public-page">
      <div className="public-brand">
        <span aria-hidden="true">F</span>SimpliField
      </div>
      <section className="ui-panel ui-form public-card">
        <h1>{title}</h1>
        {children}
        <Link className="ui-link public-back" to="/login">
          ← Back to sign in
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
  const [visible, setVisible] = useState(false);

  return (
    <div className="ui-field">
      <label htmlFor={props.id}>{props.label}</label>
      <div className="ui-password">
        <input
          id={props.id}
          type={visible ? "text" : "password"}
          required
          minLength={props.minLength}
          autoComplete={props.autoComplete}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value)}
        />
        <button
          type="button"
          className="ui-link"
          aria-pressed={visible}
          aria-label={`Show ${props.label.toLowerCase()}`}
          onClick={() => setVisible((previous) => !previous)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {props.minLength && <small>At least {props.minLength} characters.</small>}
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
    enabled: token.length > 0,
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

  if (!token || invitation.isError) {
    return (
      <PublicCard title="This invitation cannot be used">
        <p>
          The link is incomplete, expired, revoked or already accepted. Ask your administrator to
          send a new invitation.
        </p>
      </PublicCard>
    );
  }

  return (
    <PublicCard title="Join SimpliField">
      <QueryState query={invitation}>
        {info && (
          <form className="ui-form" onSubmit={submit}>
            <p>
              <strong>{info.organizationName}</strong> invited <strong>{info.email}</strong> to join
              as {formatLabel(info.role).toLowerCase()}.
            </p>
            {!info.hasAccount && (
              <div className="ui-field">
                <label htmlFor="name">Your name</label>
                <input
                  id="name"
                  required
                  minLength={2}
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            )}
            <PasswordInput
              id="password"
              label={info.hasAccount ? "Your existing password" : "Choose a password"}
              autoComplete={info.hasAccount ? "current-password" : "new-password"}
              minLength={info.hasAccount ? undefined : MIN_PASSWORD}
              value={password}
              onChange={setPassword}
            />
            <Button type="submit" disabled={accept.isPending}>
              {accept.isPending ? "Joining…" : "Accept invitation"}
            </Button>
          </form>
        )}
      </QueryState>
    </PublicCard>
  );
}

// Without a token: ask for a link by email.
function ForgotPassword() {
  const [email, setEmail] = useState("");
  const config = useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api.get<{ emailEnabled: boolean }>("/auth/config"),
  });
  const request = useApiMutation({
    mutationFn: () => api.post("/auth/forgot-password", { email }),
  });

  return (
    <PublicCard title="Reset your password">
      <QueryState query={config}>
        {config.data && !config.data.emailEnabled ? (
          <p>
            Email is not set up on this server. Ask your administrator for a one-time password reset
            link.
          </p>
        ) : request.isSuccess ? (
          <p className="ui-success" role="status">
            If <strong>{email}</strong> has an account, a reset link is on its way. It expires in one
            hour. Check your spam folder too.
          </p>
        ) : (
          <form
            className="ui-form"
            onSubmit={(event) => {
              event.preventDefault();
              request.mutate();
            }}
          >
            <p>Enter your work email and we will send you a link to choose a new password.</p>
            <div className="ui-field">
              <label htmlFor="reset-email">Work email</label>
              <input
                id="reset-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <Button type="submit" disabled={request.isPending}>
              {request.isPending ? "Sending…" : "Email me a reset link"}
            </Button>
          </form>
        )}
      </QueryState>
    </PublicCard>
  );
}

function ChooseNewPassword({ token }: { token: string }) {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const reset = useApiMutation({
    mutationFn: () => api.post("/auth/reset-password", { token, password }),
    success: "Password updated. Please sign in.",
    onSuccess: () => navigate("/login"),
  });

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
          label="New password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          value={password}
          onChange={setPassword}
        />
        {reset.isError && (
          <p className="ui-field-error" role="alert">
            {reset.error.message}{" "}
            <Link className="ui-link" to="/reset-password">
              Request a new link
            </Link>
          </p>
        )}
        <Button type="submit" disabled={reset.isPending}>
          {reset.isPending ? "Updating…" : "Update password"}
        </Button>
      </form>
    </PublicCard>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");

  return token ? <ChooseNewPassword token={token} /> : <ForgotPassword />;
}

export function ProfilePage() {
  const { data: user } = useCurrentUser();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const change = useApiMutation({
    mutationFn: () => api.post("/auth/change-password", { currentPassword, newPassword }),
    success: "Password changed. Other devices were signed out.",
    onSuccess: () => {
      setCurrent("");
      setNew("");
    },
  });

  return (
    <div className="ui-stack ui-narrow">
      <PageHeader eyebrow="Account" title="My profile" />
      <div className="ui-grid-2">
        <Panel title="Details">
          <div style={{ marginBottom: 16 }}>
            <ProfilePicture size={96} alt={`Profile picture of ${user?.name ?? "you"}`} />
          </div>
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
      </div>
      <Panel>
        <PushSettings />
      </Panel>
    </div>
  );
}
