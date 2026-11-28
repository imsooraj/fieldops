import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { DataTable, PageHeader, Pagination, Panel, QueryState } from "../../../components/ui/Page";
import { apiRequest } from "../../../lib/api-client";
import { formatDateTime } from "../../../lib/format";

type QueueResponse = {
  data: {
    id: string;
    title: string;
    site: { name: string; customer: { name: string } };
    serviceReports: { version: number; submittedAt: string; technician: { name: string } }[];
  }[];
  pagination: { totalPages: number; totalRecords: number };
};

// Evidence, approval actions and history live on the work-order page.
function ReviewQueuePage() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["reviews", page],
    queryFn: () => apiRequest<QueueResponse>(`/api/v1/reviews/queue?page=${page}&limit=20`),
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Quality"
        title="Review queue"
        description="Submitted reports waiting for a decision, oldest first."
      />
      <Panel title={query.data ? `${query.data.pagination.totalRecords} waiting` : undefined}>
        <QueryState query={query}>
          <DataTable
            caption="Reports awaiting review"
            rows={query.data?.data ?? []}
            empty="Nothing to review. All caught up."
            columns={[
              {
                header: "Work order",
                cell: (w) => (
                  <Link className="ui-link" to={`/app/work-orders/${w.id}`}>
                    {w.title}
                  </Link>
                ),
              },
              {
                header: "Site",
                cell: (w) => (
                  <span>
                    {w.site.name}
                    <small>{w.site.customer.name}</small>
                  </span>
                ),
              },
              { header: "Technician", cell: (w) => w.serviceReports[0]?.technician.name },
              { header: "Report", cell: (w) => `v${w.serviceReports[0]?.version}` },
              { header: "Submitted", cell: (w) => formatDateTime(w.serviceReports[0]?.submittedAt) },
            ]}
          />
          <Pagination
            page={page}
            totalPages={query.data?.pagination.totalPages ?? 1}
            onChange={setPage}
          />
        </QueryState>
      </Panel>
    </div>
  );
}

export default ReviewQueuePage;
