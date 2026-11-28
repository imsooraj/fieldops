import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { DataTable, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate, formatLabel } from "../../../lib/format";
import BarChart from "../components/BarChart";

type Analytics = {
  overdueCount: number;
  statusDistribution: { label: string; count: number }[];
  priorityDistribution: { label: string; count: number }[];
  sla: {
    resolutionCompliancePercent: number | null;
    responseCompliancePercent: number | null;
    breached: number;
    trend: { week: string; total: number; breached: number; compliancePercent: number }[];
  };
  technicians: {
    technicianId: string;
    name: string;
    active: number;
    completed: number;
    rework: number;
    averageResolutionHours: number | null;
  }[];
};

const percent = (value: number | null | undefined) => (value == null ? "—" : `${value}%`);

function AnalyticsPage() {
  const [days, setDays] = useState(90);
  const query = useQuery({
    queryKey: ["analytics", days],
    queryFn: () => api.get<Analytics>("/analytics", { days }),
  });
  const data = query.data;

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Insights"
        title="Analytics"
        actions={
          <div className="ui-field">
            <label htmlFor="period">Period</label>
            <select id="period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
              <option value={365}>Last 12 months</option>
            </select>
          </div>
        }
      />
      <QueryState query={query}>
        {data && (
          <>
            <div className="ui-stats">
              {[
                ["Resolution SLA met", percent(data.sla.resolutionCompliancePercent)],
                ["Response SLA met", percent(data.sla.responseCompliancePercent)],
                ["SLA breaches", String(data.sla.breached)],
                ["Overdue now", String(data.overdueCount)],
              ].map(([label, value]) => (
                <div className="ui-stat" key={label}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <div className="ui-grid">
              <Panel title="Work orders by status">
                <BarChart
                  title="Work orders by status"
                  valueHeader="Work orders"
                  data={data.statusDistribution.map((d) => ({
                    label: formatLabel(d.label),
                    value: d.count,
                  }))}
                />
              </Panel>
              <Panel title="Work orders by priority">
                <BarChart
                  title="Work orders by priority"
                  valueHeader="Work orders"
                  data={data.priorityDistribution.map((d) => ({
                    label: formatLabel(d.label),
                    value: d.count,
                  }))}
                />
              </Panel>
              <Panel title="Weekly resolution SLA compliance">
                <BarChart
                  title="Weekly resolution SLA compliance"
                  valueHeader="Compliance"
                  max={100}
                  suffix="%"
                  data={data.sla.trend.map((w) => ({
                    label: formatDate(w.week),
                    value: w.compliancePercent,
                    detail: `${w.breached} of ${w.total} breached`,
                  }))}
                />
              </Panel>
              <Panel title="Open workload by technician">
                <BarChart
                  title="Open workload by technician"
                  valueHeader="Active jobs"
                  data={data.technicians.map((t) => ({ label: t.name, value: t.active }))}
                />
              </Panel>
            </div>
            <Panel title="Technician performance">
              <DataTable
                caption="Technician performance"
                rows={data.technicians.map((t) => ({ id: t.technicianId, ...t }))}
                empty="No assignments in this period."
                columns={[
                  { header: "Technician", cell: (t) => t.name },
                  { header: "Active", cell: (t) => t.active },
                  { header: "Completed", cell: (t) => t.completed },
                  { header: "Rework requests", cell: (t) => t.rework },
                  {
                    header: "Avg. hours to complete",
                    cell: (t) => t.averageResolutionHours ?? "—",
                  },
                ]}
              />
            </Panel>
          </>
        )}
      </QueryState>
    </div>
  );
}

export default AnalyticsPage;
