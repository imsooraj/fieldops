import { Link } from "react-router-dom";

import { rolesFor } from "../../../app/navigation";
import { formatLabel } from "../../../lib/format";
import type { UserRole } from "../../auth/types/auth";
import type { DashboardSummary } from "../types/dashboard";
import { attentionLine, greetingFor } from "../welcome";
import "./WelcomeCard.css";

interface Props {
  name?: string;
  role?: UserRole;
  organization?: string;
  summary?: DashboardSummary;
  now: Date;
}

function WelcomeCard({ name, role, organization, summary, now }: Props) {
  const firstName = name?.trim().split(/\s+/)[0];
  const mine = role === "TECHNICIAN";
  const canCreate = role ? rolesFor("/app/work-orders/new").includes(role) || rolesFor("/app/dispatch").includes(role) : false;

  return (
    <section className="welcome" aria-label="Welcome">
      <div className="welcome-main">
        <h2>
          {greetingFor(now.getHours())}
          {firstName ? `, ${firstName}` : ""}
        </h2>
        <p>{attentionLine(summary, mine)}</p>
        <div className="welcome-actions">
          {canCreate && (
            <Link className="ui-button ui-button-primary" to="/app/work-orders/new">
              New work order
            </Link>
          )}
          <Link className="ui-button" to="/app/schedule">
            View schedule
          </Link>
          <Link className="ui-button" to="/app/work-orders">
            All work orders
          </Link>
        </div>
      </div>

      <dl className="welcome-facts">
        <div>
          <dt>Today</dt>
          <dd>
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short", year: "numeric" })}
          </dd>
        </div>
        {role && (
          <div>
            <dt>Role</dt>
            <dd>{formatLabel(role)}</dd>
          </div>
        )}
        {organization && (
          <div>
            <dt>Organisation</dt>
            <dd>{organization}</dd>
          </div>
        )}
        {summary && (
          <div>
            <dt>{mine ? "Assigned to me" : "Total work orders"}</dt>
            <dd>{summary.totalWorkOrders}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

export default WelcomeCard;
