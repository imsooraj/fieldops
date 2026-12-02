import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import Button from "../../../components/ui/Button";
import FormDialog from "../../../components/ui/FormDialog";
import { Badge, DataTable, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import PdfPreviewButton from "../../../components/ui/PdfPreview";
import { api, downloadFile } from "../../../lib/api-client";
import { formatDate } from "../../../lib/format";
import { choose, required } from "../../../lib/form-schemas";
import { useApiMutation } from "../../../lib/useApiMutation";
import { getWorkOrders } from "../../work-orders/api/work-orders-api";

type PortalSite = {
  id: string;
  name: string;
  address: string;
  city: string;
  assets: { id: string; name: string; type: string; warrantyExpiresAt: string | null }[];
};

const requestSchema = z.object({
  siteId: choose("site"),
  title: required("Title", 3),
  description: required("Description", 10),
});

// Customer self-service: requests, progress, reports and equipment.
function PortalPage() {
  const [requesting, setRequesting] = useState(false);
  const sites = useQuery({
    queryKey: ["portal", "sites"],
    queryFn: () => api.get<PortalSite[]>("/portal/sites"),
  });
  const jobs = useQuery({
    queryKey: ["work-orders", "portal"],
    queryFn: () => getWorkOrders({ page: 1, limit: 50, search: "", status: "", priority: "" }),
  });
  const request = useApiMutation({
    mutationFn: (values: object) => api.post("/portal/service-requests", values),
    invalidate: ["work-orders"],
    success: "Request sent. We will be in touch.",
    onSuccess: () => setRequesting(false),
  });
  const download = useApiMutation({
    mutationFn: (id: string) => downloadFile(`/work-orders/${id}/report.pdf`, "service-report.pdf"),
  });

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Customer portal"
        title="Your service"
        actions={<Button onClick={() => setRequesting(true)}>Request service</Button>}
      />
      <Panel title="Service history">
        <QueryState query={jobs}>
          <DataTable
            caption="Your work orders"
            rows={jobs.data?.data ?? []}
            empty="No service visits yet."
            columns={[
              { header: "Job", cell: (w) => w.title },
              { header: "Site", cell: (w) => w.site?.name },
              { header: "Status", cell: (w) => <Badge value={w.status} /> },
              { header: "Requested", cell: (w) => formatDate(w.createdAt) },
              {
                header: "Report",
                cell: (w) =>
                  w.status === "APPROVED" || w.status === "CLOSED" ? (
                    <span className="ui-actions">
                      <PdfPreviewButton
                        className="ui-link"
                        title={`Service report: ${w.title}`}
                        path={`/work-orders/${w.id}/report.pdf`}
                        fileName="service-report.pdf"
                      />
                      <button type="button" className="ui-link" onClick={() => download.mutate(w.id)}>
                        Download PDF
                      </button>
                    </span>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        </QueryState>
      </Panel>
      <Panel title="Your sites and equipment">
        <QueryState query={sites}>
          <ul className="ui-list">
            {sites.data?.map((site) => (
              <li key={site.id}>
                <span>
                  <strong>{site.name}</strong>
                  <small className="ui-sub">
                    {site.address}, {site.city}
                  </small>
                  {site.assets.map((asset) => (
                    <small className="ui-sub" key={asset.id}>
                      {asset.name} · warranty until {formatDate(asset.warrantyExpiresAt)}
                    </small>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </QueryState>
      </Panel>
      {requesting && (
        <FormDialog
          title="Request service"
          fields={[
            {
              name: "siteId",
              label: "Site",
              type: "select",
              options: [
                { value: "", label: "Select a site" },
                ...(sites.data ?? []).map((s) => ({ value: s.id, label: s.name })),
              ],
            },
            { name: "title", label: "What is the problem?" },
            { name: "description", label: "Details", type: "textarea" },
          ]}
          schema={requestSchema}
          submitLabel="Send request"
          pending={request.isPending}
          onClose={() => setRequesting(false)}
          onSubmit={(values: object) => request.mutate(values)}
        />
      )}
    </div>
  );
}

export default PortalPage;
