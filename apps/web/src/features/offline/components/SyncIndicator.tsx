import { useState } from "react";

import Button from "../../../components/ui/Button";
import { Badge, Modal } from "../../../components/ui/Page";
import { formatDateTime } from "../../../lib/format";
import { discardOperation, retryOperation } from "../../../lib/offline/queue";
import { useSyncStatus } from "../hooks/useSyncStatus";

// Shows connectivity and pending changes, and resolves rejected ones.
function SyncIndicator() {
  const { online, operations, pending, failed } = useSyncStatus();
  const [open, setOpen] = useState(false);

  const label = failed
    ? `${failed} failed to sync`
    : pending
      ? `${pending} pending sync`
      : online
        ? "Synced"
        : "Offline";

  return (
    <>
      <button type="button" className="ui-link" onClick={() => setOpen(true)} aria-live="polite">
        <Badge value={label} tone={failed ? "danger" : pending || !online ? "pending" : "active"} />
      </button>

      {open && (
        <Modal title="Offline changes" onClose={() => setOpen(false)}>
          <p className="ui-sub">
            {online ? "You are online." : "You are offline. Changes are saved on this device."}
          </p>
          {operations.length === 0 && <p className="ui-state">Everything is synced.</p>}
          <ul className="ui-list">
            {operations.map((operation) => (
              <li key={operation.id}>
                <span>
                  {operation.label}
                  <small className="ui-sub">
                    {formatDateTime(new Date(operation.createdAt).toISOString())}
                    {operation.error && ` · ${operation.error}`}
                  </small>
                </span>
                <span className="ui-actions">
                  <Badge value={operation.status} />
                  {operation.status === "failed" && (
                    <>
                      <Button variant="secondary" onClick={() => void retryOperation(operation)}>
                        Retry
                      </Button>
                      <Button variant="danger" onClick={() => void discardOperation(operation.id)}>
                        Discard
                      </Button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {failed > 0 && (
            <p className="ui-notice">
              The server refused these changes, usually because the job changed meanwhile. Open
              the job to see its current state, then retry or discard. Nothing was overwritten.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

export default SyncIndicator;
