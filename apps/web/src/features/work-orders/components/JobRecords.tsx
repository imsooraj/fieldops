import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";

import Button from "../../../components/ui/Button";
import { Panel, QueryState } from "../../../components/ui/Page";
import { api, fetchBlob } from "../../../lib/api-client";
import { formatDateTime, formatLabel } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import {
  deleteAttachment,
  getAttachments,
  getAuditHistory,
  getMaterialUsage,
  recordMaterialUsage,
  returnMaterial,
  type AttachmentDTO,
} from "../api/work-order-records-api";
import WorkOrderFileUpload from "./WorkOrderFileUpload";

// Images are fetched with credentials and shown through an object URL.
function Thumbnail({ workOrderId, file }: { workOrderId: string; file: AttachmentDTO }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let objectUrl = "";
    let active = true;

    fetchBlob(`/work-orders/${workOrderId}/attachments/${file.id}/content`)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workOrderId, file.id]);

  return (
    <a className="ui-link" href={url || undefined} target="_blank" rel="noreferrer">
      {file.mimeType.startsWith("image/") && url ? (
        <img src={url} alt={file.fileName} />
      ) : (
        file.fileName
      )}
    </a>
  );
}

export function EvidencePanel({ workOrderId, canUpload }: { workOrderId: string; canUpload: boolean }) {
  const files = useQuery({
    queryKey: ["attachments", workOrderId],
    queryFn: () => getAttachments(workOrderId),
  });
  const remove = useApiMutation({
    mutationFn: (id: string) => deleteAttachment(workOrderId, id),
    invalidate: ["attachments"],
    success: "File removed",
  });

  return (
    <Panel title="Photos and attachments">
      <QueryState query={files}>
        {files.data?.length === 0 && <p className="ui-state">No files yet.</p>}
        <div className="ui-thumbs">
          {files.data?.map((file) => (
            <figure className="ui-thumb" key={file.id} style={{ margin: 0 }}>
              <Thumbnail workOrderId={workOrderId} file={file} />
              <figcaption>
                {file.fileName}
                <span className="ui-sub">{file.uploadedBy.name}</span>
              </figcaption>
              {canUpload && !file.serviceReportId && (
                <button type="button" className="ui-link" onClick={() => remove.mutate(file.id)}>
                  Remove
                </button>
              )}
            </figure>
          ))}
        </div>
        {canUpload && <WorkOrderFileUpload workOrderId={workOrderId} />}
      </QueryState>
    </Panel>
  );
}

type StockItem = { id: string; name: string; sku: string; unit: string; currentStock: string };

export function MaterialsPanel({ workOrderId, canRecord }: { workOrderId: string; canRecord: boolean }) {
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const usage = useQuery({
    queryKey: ["material-usage", workOrderId],
    queryFn: () => getMaterialUsage(workOrderId),
  });
  const items = useQuery({
    queryKey: ["inventory", "picker"],
    queryFn: () => api.get<StockItem[]>("/inventory-items", { limit: 100, isActive: "true" }),
    enabled: canRecord,
  });
  const record = useApiMutation({
    mutationFn: () =>
      recordMaterialUsage(workOrderId, { inventoryItemId: itemId, quantity: Number(quantity) }),
    invalidate: ["material-usage", "inventory", "audit"],
    success: "Parts recorded",
    onSuccess: () => setItemId(""),
  });

  // Returns one unit of an unused part to stock.
  const giveBack = useApiMutation({
    mutationFn: (inventoryItemId: string) =>
      returnMaterial(inventoryItemId, { workOrderId, quantity: 1 }),
    invalidate: ["material-usage", "inventory", "audit"],
    success: "Returned to stock",
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    record.mutate();
  };

  return (
    <Panel title="Parts used">
      <QueryState query={usage}>
        {usage.data?.length === 0 ? (
          <p className="ui-state">No parts recorded.</p>
        ) : (
          <ul className="ui-list">
            {usage.data?.map((entry) => (
              <li key={entry.id}>
                <span>
                  {entry.inventoryItem.name}
                  <small className="ui-sub">
                    {entry.actor.name} · {formatDateTime(entry.createdAt)}
                  </small>
                </span>
                <strong>
                  {entry.type === "RETURNED" && "Returned "}
                  {Number(entry.quantity)} {entry.inventoryItem.unit}{" "}
                  {canRecord && entry.type === "CONSUMED" && (
                    <button
                      type="button"
                      className="ui-link"
                      disabled={giveBack.isPending}
                      onClick={() => giveBack.mutate(entry.inventoryItem.id)}
                    >
                      Return 1
                    </button>
                  )}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </QueryState>

      {canRecord && (
        <form className="ui-toolbar" onSubmit={onSubmit}>
          <div className="ui-field">
            <label htmlFor="part">Part</label>
            <select id="part" required value={itemId} onChange={(e) => setItemId(e.target.value)}>
              <option value="">Select a part</option>
              {items.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({Number(item.currentStock)} {item.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label htmlFor="quantity">Quantity</label>
            <input
              id="quantity"
              type="number"
              min="0.001"
              step="any"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={record.isPending}>
            Record usage
          </Button>
        </form>
      )}
    </Panel>
  );
}

export function AuditPanel({ workOrderId }: { workOrderId: string }) {
  const audit = useQuery({
    queryKey: ["audit", workOrderId],
    queryFn: () => getAuditHistory(workOrderId),
  });

  return (
    <Panel title="Audit history">
      <QueryState query={audit}>
        <ul className="ui-list">
          {audit.data?.map((entry) => (
            <li key={entry.id}>
              <span>
                {formatLabel(entry.action)}
                {typeof entry.metadata?.newStatus === "string" && (
                  <small className="ui-sub">
                    {formatLabel(entry.metadata.previousStatus as string)} →{" "}
                    {formatLabel(entry.metadata.newStatus)}
                  </small>
                )}
              </span>
              <span className="ui-sub">
                {entry.actor?.name ?? "System"} · {formatDateTime(entry.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      </QueryState>
    </Panel>
  );
}
