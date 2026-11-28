import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { showToast } from "../../../components/ui/toast";
import {
  flushQueue,
  listQueue,
  subscribeToQueue,
  type QueuedOperation,
} from "../../../lib/offline/queue";

const subscribeOnline = (listener: () => void) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

export function useSyncStatus() {
  const queryClient = useQueryClient();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const [operations, setOperations] = useState<QueuedOperation[]>([]);

  const reload = useCallback(() => {
    void listQueue().then(setOperations).catch(() => setOperations([]));
  }, []);

  useEffect(() => {
    reload();
    return subscribeToQueue(reload);
  }, [reload]);

  // Send waiting changes when connectivity returns, and retry periodically
  // for the case where the network is up but the server is not.
  useEffect(() => {
    if (!online) return;

    const sync = () =>
      void flushQueue().then((count) => {
        if (count === 0) return;
        showToast(`${count} offline change${count > 1 ? "s" : ""} synced`);
        void queryClient.invalidateQueries();
      });

    sync();
    const timer = window.setInterval(sync, 30_000);
    return () => window.clearInterval(timer);
  }, [online, queryClient]);

  return {
    online,
    operations,
    pending: operations.filter((o) => o.status === "pending").length,
    failed: operations.filter((o) => o.status === "failed").length,
  };
}
