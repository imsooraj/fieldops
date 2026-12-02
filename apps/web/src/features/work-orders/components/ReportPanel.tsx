import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";

import Button from "../../../components/ui/Button";
import { Badge, Panel, QueryState } from "../../../components/ui/Page";
import PdfPreviewButton from "../../../components/ui/PdfPreview";
import { downloadFile } from "../../../lib/api-client";
import { formatDateTime } from "../../../lib/format";
import { idb, offlineSupported } from "../../../lib/offline/db";
import { useApiMutation } from "../../../lib/useApiMutation";
import { getReports, submitReport, submitReview } from "../api/work-order-records-api";
import type { WorkOrderDetailDTO } from "../types/work-order";
import SignaturePad from "./SignaturePad";

const EMPTY = { notes: "", diagnosis: "", correctiveAction: "", signerName: "" };

function ReportForm({ workOrderId }: { workOrderId: string }) {
  const draftKey = `report:${workOrderId}`;
  const [draft, setDraft] = useState(EMPTY);
  const [signature, setSignature] = useState("");
  const [savedLocally, setSavedLocally] = useState(false);
  // Stays the same across retries so a double submit cannot create two reports.
  const idempotencyKey = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!offlineSupported()) return;
    void idb.get<typeof EMPTY>("drafts", draftKey).then((saved) => saved && setDraft(saved));
  }, [draftKey]);

  const change = (field: keyof typeof EMPTY, value: string) => {
    const next = { ...draft, [field]: value };
    setDraft(next);

    if (offlineSupported()) {
      void idb.put("drafts", next, draftKey).then(() => setSavedLocally(true));
    }
  };

  const submit = useApiMutation({
    mutationFn: () =>
      submitReport(
        workOrderId,
        {
          notes: draft.notes,
          diagnosis: draft.diagnosis || undefined,
          correctiveAction: draft.correctiveAction || undefined,
          signature:
            signature && draft.signerName
              ? { signerName: draft.signerName, dataUrl: signature }
              : undefined,
        },
        idempotencyKey.current
      ),
    invalidate: ["reports", "work-orders", "attachments", "audit", "dashboard-summary"],
    success: "Service report submitted for review",
    onSuccess: () => {
      if (offlineSupported()) void idb.delete("drafts", draftKey);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit.mutate();
  };

  const area = (field: keyof typeof EMPTY, label: string, required = false) => (
    <div className="ui-field">
      <label htmlFor={field}>{label}</label>
      <textarea
        id={field}
        rows={3}
        required={required}
        minLength={required ? 10 : undefined}
        value={draft[field]}
        onChange={(event) => change(field, event.target.value)}
      />
    </div>
  );

  return (
    <form className="ui-form" onSubmit={onSubmit}>
      {area("notes", "Work summary *", true)}
      {area("diagnosis", "Diagnosis")}
      {area("correctiveAction", "Corrective action")}
      <div className="ui-field">
        <label htmlFor="signerName">Signer name (customer representative)</label>
        <input
          id="signerName"
          value={draft.signerName}
          onChange={(event) => change("signerName", event.target.value)}
        />
      </div>
      <SignaturePad onChange={setSignature} />
      <small className="ui-sub">
        Uploaded evidence and recorded parts are attached to this report automatically.
      </small>
      <div className="ui-form-actions">
        <span className="ui-sub" role="status">
          {savedLocally && "Draft saved on this device"}
        </span>
        <Button type="submit" disabled={submit.isPending}>
          {submit.isPending ? "Submitting…" : "Submit report"}
        </Button>
      </div>
    </form>
  );
}

function ReviewForm({ workOrderId }: { workOrderId: string }) {
  const [comments, setComments] = useState("");
  const review = useApiMutation({
    mutationFn: (decision: "APPROVED" | "REWORK") =>
      submitReview(workOrderId, { decision, comments: comments.trim() || undefined }),
    invalidate: ["reports", "work-orders", "reviews", "audit", "dashboard-summary"],
    success: "Review recorded",
  });

  return (
    <div className="ui-form">
      <div className="ui-field">
        <label htmlFor="review-comments">Review comments (required for rework)</label>
        <textarea
          id="review-comments"
          rows={3}
          value={comments}
          onChange={(event) => setComments(event.target.value)}
        />
      </div>
      <div className="ui-form-actions">
        <Button
          variant="danger"
          disabled={review.isPending || !comments.trim()}
          onClick={() => review.mutate("REWORK")}
        >
          Request rework
        </Button>
        <Button disabled={review.isPending} onClick={() => review.mutate("APPROVED")}>
          Approve report
        </Button>
      </div>
    </div>
  );
}

function ReportPanel({ workOrder }: { workOrder: WorkOrderDetailDTO }) {
  const reports = useQuery({
    queryKey: ["reports", workOrder.id],
    queryFn: () => getReports(workOrder.id),
  });
  const download = useApiMutation({
    mutationFn: () => downloadFile(`/work-orders/${workOrder.id}/report.pdf`, "service-report.pdf"),
  });

  return (
    <Panel
      title="Service reports and reviews"
      actions={
        reports.data?.length ? (
          <>
            <PdfPreviewButton
              title="Service report preview"
              path={`/work-orders/${workOrder.id}/report.pdf`}
              fileName="service-report.pdf"
            />
            <Button variant="secondary" onClick={() => download.mutate()}>
              Download PDF
            </Button>
          </>
        ) : null
      }
    >
      <QueryState query={reports}>
        <div className="ui-stack">
          {workOrder.availableActions.includes("submitReport") && (
            <ReportForm workOrderId={workOrder.id} />
          )}
          {workOrder.availableActions.includes("review") && (
            <ReviewForm workOrderId={workOrder.id} />
          )}
          {reports.data?.length === 0 && <p className="ui-state">No report submitted yet.</p>}

          {reports.data?.map((report) => (
            <article key={report.id}>
              <h3>
                Version {report.version} · {report.technician.name}
              </h3>
              <p className="ui-sub">Submitted {formatDateTime(report.submittedAt)}</p>
              <dl className="ui-details">
                <div>
                  <dt>Work summary</dt>
                  <dd>{report.notes}</dd>
                </div>
                <div>
                  <dt>Diagnosis</dt>
                  <dd>{report.diagnosis ?? "—"}</dd>
                </div>
                <div>
                  <dt>Corrective action</dt>
                  <dd>{report.correctiveAction ?? "—"}</dd>
                </div>
                <div>
                  <dt>Signed by</dt>
                  <dd>{report.signatures.map((s) => s.signerName).join(", ") || "—"}</dd>
                </div>
                <div>
                  <dt>Evidence</dt>
                  <dd>{report.attachments.map((a) => a.fileName).join(", ") || "—"}</dd>
                </div>
              </dl>
              {report.reviews.map((entry) => (
                <p key={entry.id}>
                  <Badge value={entry.decision} /> {entry.reviewer.name},{" "}
                  {formatDateTime(entry.reviewedAt)}
                  {entry.comments && ` — ${entry.comments}`}
                </p>
              ))}
            </article>
          ))}
        </div>
      </QueryState>
    </Panel>
  );
}

export default ReportPanel;
