import { Link, Navigate } from "react-router-dom";

import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { formatDateTime, formatLabel } from "../../../lib/format";
import BarChart from "../../analytics/components/BarChart";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import type { DashboardWorkOrder } from "../types/dashboard";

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
  const query = useDashboardSummary();
  const data = query.data;

  // Portal users have their own home page.
  if (user?.role === "CUSTOMER") {
    return <Navigate to="/app/portal" replace />;
  }

  const isTechnician = user?.role === "TECHNICIAN";

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description={
          isTechnician ? "Your assigned work at a glance." : "Field operations and work-order activity."
        }
      />
      <QueryState query={query}>
        {data && (
          <>
            <section className="ui-stats" aria-label="Key figures">
              {[
                [isTechnician ? "Assigned to me" : "Total work orders", data.totalWorkOrders, ""],
                ["Overdue", data.overdueCount, "?overdue=true"],
                ["Upcoming (7 days)", data.upcomingCount, ""],
                ["In progress", data.inProgressCount, "?status=IN_PROGRESS"],
                ["Pending review", data.pendingReviewCount, "?status=SUBMITTED"],
              ].map(([label, value, search]) => (
                <Link className="ui-stat" key={label} to={`/app/work-orders${search}`}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </Link>
              ))}
            </section>

            <div className="ui-grid">
              <JobList title="Overdue" jobs={data.overdueWorkOrders} empty="Nothing overdue." />
              <JobList title="Upcoming visits" jobs={data.upcomingWorkOrders} empty="No visits this week." />
              <Panel title="Work order status">
                <BarChart
                  title="Work orders by status"
                  valueHeader="Work orders"
                  data={Object.entries(data.statusCounts).map(([status, count]) => ({
                    label: formatLabel(status),
                    value: count,
                  }))}
                />
              </Panel>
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
            </div>

            <JobList title="Recently created" jobs={data.recentWorkOrders} empty="No work orders yet." />
          </>
        )}
      </QueryState>
    </div>
  );
}

export default DashboardPage;
