import { useQuery } from "@tanstack/react-query";

import { apiRequest } from "../../../lib/api-client";

export type NotificationsResponse = {
  data: {
    id: string;
    type: string;
    payload: { message?: string; workOrderId?: string };
    readAt: string | null;
    createdAt: string;
  }[];
  unreadCount: number;
  pagination: { totalPages: number };
};

export function useNotifications(page = 1) {
  return useQuery({
    queryKey: ["notifications", page],
    queryFn: () =>
      apiRequest<NotificationsResponse>(`/api/v1/notifications?page=${page}&limit=20`),
    // A fallback in case the live connection drops.
    refetchInterval: 60_000,
  });
}
