import { useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { formatDate, formatDateTime, formatLabel } from "../../../lib/format";
import BarChart from "../../analytics/components/BarChart";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import DonutChart from "../components/DonutChart";
import Metric, { type Tone } from "../components/Metric";
import TechnicianTable from "../components/TechnicianTable";
import TrendChart from "../components/TrendChart";
import WelcomeCard from "../components/WelcomeCard";
import { useAnalytics } from "../hooks/useAnalytics";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import { PERIODS } from "../types/analytics";
import type { DashboardWorkOrder } from "../types/dashboard";
import "../components/dashboard.css";

// Same people who could open the former Analytics page.
const INSIGHT_ROLES = ["ADMIN", "MANAGER", "DISPATCHER"];

const PRIORITY_ORDER = ["LOW", "MEDIUM", "HIGH", "URGENT"];
const PRIORITY_COLORS: Record<string, string> = {
  LOW: "#94a3b8",
  MEDIUM: "#2563eb",
  HIGH: "#c98412",
  URGENT: "#c53030",
};

const percent = (value: number | null | undefined) => (value == null ? "—" : `${value}%`);

// Green at 95% and above, amber from 80%, red below.
const toneFor = (value: number | null | undefined): Tone =>
  value == null ? "neutral" : value >= 95 ? "good" : value >= 80 ? "warn" : "bad";

function JobList({ title, jobs, empty }: { title: string; jobs: DashboardWorkOrder[]; empty: string }) {
  return (
    <Panel title={title}>
      {jobs.length === 0 ? (
        <p className="ui-state">{empty}</p>
      ) : (
        <ul className="ui-list">
          {jobs.map((job) => (
            <li key={job.id}>
              <span>
                <Link className="ui-link" to={`/app/work-orders/${job.id}`}>
                  {job.title}
                </Link>
                <small className="ui-sub">
                  {job.site.name} · {formatDateTime(job.scheduledStart ?? job.createdAt)}
                </small>
              </span>
              <span className="ui-actions">
                <Badge value={job.priority} />
                <Badge value={job.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function DashboardPage() {
  const { data: user } = useCurrentUser();
  const [days, setDays] = useState<number>(90);
  const [now] = useState(() => new Date());
  const query = useDashboardSummary();
  const data = query.data;
  const showInsights = Boolean(user && INSIGHT_ROLES.includes(user.role));
  const analyticsQuery = useAnalytics(days, showInsights);
  const insights = analyticsQuery.data;

  // Portal users have their own home page.
  if (user?.role === "CUSTOMER") {
    return <Navigate to="/app/portal" replace />;
  }

  const isTechnician = user?.role === "TECHNICIAN";
  const periodLabel = PERIODS.find((period) => period.days === days)?.label ?? `${days} days`;

  const statusPanel = data && (
    <Panel title="Work order status">
      <BarChart
        title="Work orders by status"
        valueHeader="Work orders"
        data={Object.entries(data.statusCounts).map(([status, count]) => ({
          label: formatLabel(status),
          value: count,
          href: `/app/work-orders?status=${status}`,
        }))}
      />
    </Panel>
  );

  const activityPanel = data && (
    <Panel title="Recent activity">
      {data.recentActivity.length === 0 && <p className="ui-state">No activity yet.</p>}
      <ul className="ui-list">
        {data.recentActivity.map((entry) => (
          <li key={entry.id}>
            <span>
              {formatLabel(entry.action)}
              {entry.workOrder && (
                <small className="ui-sub">
                  <Link className="ui-link" to={`/app/work-orders/${entry.workOrder.id}`}>
                    {entry.workOrder.title}
                  </Link>
                </small>
              )}
            </span>
            <span className="ui-sub">
              {entry.actor?.name ?? "System"} · {formatDateTime(entry.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description={
          isTechnician ? "Your assigned work at a glance." : "Field operations, work-order activity and service levels."
        }
        actions={
          showInsights && (
            <div className="dashboard-period">
              <div className="segmented" role="group" aria-label="Period">
                {PERIODS.map((period) => (
                  <button
                    key={period.days}
                    type="button"
                    aria-pressed={days === period.days}
                    onClick={() => setDays(period.days)}
                  >
                    {period.label}
                  </button>
                ))}
              </div>
              <small>Applies to service levels and technician figures</small>
            </div>
          )
        }
      />
      <WelcomeCard
        name={user?.name}
        role={user?.role}
        organization={user?.organizationName}
        summary={data}
        now={now}
      />
      <QueryState query={query}>
        {data && (
          <>
            <section className="metric-group" aria-label="Work">
              <h2>Work</h2>
              <div className="ui-stats">
                <Metric
                  label={isTechnician ? "Assigned to me" : "Total work orders"}
                  value={data.totalWorkOrders}
                  to="/app/work-orders"
                />
                <Metric
                  label="Overdue"
                  value={data.overdueCount}
                  to="/app/work-orders?overdue=true"
                  tone={data.overdueCount > 0 ? "bad" : "neutral"}
                />
                <Metric label="Upcoming (7 days)" value={data.upcomingCount} to="/app/schedule" />
                <Metric label="In progress" value={data.inProgressCount} to="/app/work-orders?status=IN_PROGRESS" />
                <Metric label="Pending review" value={data.pendingReviewCount} to="/app/work-orders?status=SUBMITTED" />
              </div>
            </section>

            {showInsights && (
              <section className="metric-group" aria-label="Service levels">
                <h2>Service levels · last {periodLabel}</h2>
                <QueryState query={analyticsQuery}>
                  {insights && (
                    <div className="ui-stats">
                      <Metric
                        label="Resolution SLA met"
                        value={percent(insights.sla.resolutionCompliancePercent)}
                        meter={insights.sla.resolutionCompliancePercent}
                        tone={toneFor(insights.sla.resolutionCompliancePercent)}
                      />
                      <Metric
                        label="Response SLA met"
                        value={percent(insights.sla.responseCompliancePercent)}
                        meter={insights.sla.responseCompliancePercent}
                        tone={toneFor(insights.sla.responseCompliancePercent)}
                      />
                      <Metric
                        label="SLA breaches"
                        value={insights.sla.breached}
                        tone={insights.sla.breached > 0 ? "bad" : "good"}
                      />
                      <Metric
                        label="Overdue now"
                        value={insights.overdueCount}
                        to="/app/work-orders?overdue=true"
                        tone={insights.overdueCount > 0 ? "bad" : "neutral"}
                      />
                    </div>
                  )}
                </QueryState>
              </section>
            )}

            {showInsights ? (
              insights && (
                <>
                  <div className="ui-grid-2">
                    {statusPanel}
                    <Panel title="Work orders by priority">
                      <DonutChart
                        title="Work orders by priority"
                        slices={[...insights.priorityDistribution]
                          .sort((a, b) => PRIORITY_ORDER.indexOf(a.label) - PRIORITY_ORDER.indexOf(b.label))
                          .map((entry) => ({
                            key: entry.label,
                            label: formatLabel(entry.label),
                            value: entry.count,
                            color: PRIORITY_COLORS[entry.label] ?? "#64748b",
                            href: `/app/work-orders?priority=${entry.label}`,
                          }))}
                      />
                    </Panel>
                  </div>

                  <div className="ui-grid-2">
                    <Panel title="Weekly resolution SLA compliance">
                      <TrendChart
                        title="Weekly resolution SLA compliance"
                        valueHeader="Compliance"
                        points={insights.sla.trend.map((week) => ({
                          label: formatDate(week.week),
                          value: week.compliancePercent,
                          detail: `${week.breached} of ${week.total} breached`,
                        }))}
                      />
                    </Panel>
                    <Panel title="Open workload by technician">
                      <BarChart
                        title="Open workload by technician"
                        valueHeader="Active jobs"
                        data={insights.technicians.map((tech) => ({ label: tech.name, value: tech.active }))}
                      />
                    </Panel>
                  </div>

                  <div className="ui-grid-2">
                    <JobList title="Overdue" jobs={data.overdueWorkOrders} empty="Nothing overdue." />
                    <JobList title="Upcoming visits" jobs={data.upcomingWorkOrders} empty="No visits this week." />
                  </div>

                  <div className="ui-grid-2">
                    <JobList title="Recently created" jobs={data.recentWorkOrders} empty="No work orders yet." />
                    {activityPanel}
                  </div>

                  <Panel title="Technician performance">
                    <TechnicianTable rows={insights.technicians} />
                  </Panel>
                </>
              )
            ) : (
              <>
                <div className="ui-grid-3">
                  <JobList title="Overdue" jobs={data.overdueWorkOrders} empty="Nothing overdue." />
                  <JobList title="Upcoming visits" jobs={data.upcomingWorkOrders} empty="No visits this week." />
                  {statusPanel}
                </div>
                <div className="ui-grid-2">
                  <JobList title="Recently created" jobs={data.recentWorkOrders} empty="No work orders yet." />
                  {activityPanel}
                </div>
              </>
            )}
          </>
        )}
      </QueryState>
    </div>
  );
}

export default DashboardPage;
