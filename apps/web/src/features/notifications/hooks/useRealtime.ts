import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { showToast } from "../../../components/ui/toast";
import { API_BASE_URL } from "../../../lib/api-client";
import { currentSubscription, syncPush } from "../push";

// Server-Sent Events: live notifications and work-order changes.
export function useRealtime(userId?: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId || typeof EventSource === "undefined") return;

    void syncPush().catch(() => undefined);

    const source = new EventSource(`${API_BASE_URL}/api/v1/events`, { withCredentials: true });
    const refresh = (...keys: string[]) =>
      keys.forEach((key) => void queryClient.invalidateQueries({ queryKey: [key] }));

    source.addEventListener("notification", (event) => {
      const { payload } = JSON.parse((event as MessageEvent).data) as {
        payload: { message?: string };
      };
      const message = payload.message ?? "You have a new notification";

      refresh("notifications");
      showToast(message, "info");

      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
        // With a push subscription the service worker shows this instead.
        void currentSubscription().then((subscription) => {
          if (!subscription) new Notification("SimpliField", { body: message, icon: "/favicon.svg" });
        });
      }
    });

    source.addEventListener("work-order", () =>
      refresh("work-orders", "dashboard-summary", "dispatch", "reviews", "schedule", "route-plan", "audit")
    );

    return () => source.close();
  }, [userId, queryClient]);
}
