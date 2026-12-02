import { useState } from "react";
import { Link } from "react-router-dom";

import Button from "../../../components/ui/Button";
import { PageHeader, Pagination, Panel, QueryState } from "../../../components/ui/Page";
import { apiRequest } from "../../../lib/api-client";
import { formatDateTime, formatLabel } from "../../../lib/format";
import { useApiMutation } from "../../../lib/useApiMutation";
import PushSettings from "../components/PushSettings";
import { useNotifications } from "../hooks/useNotifications";

function NotificationsPage() {
  const [page, setPage] = useState(1);
  const query = useNotifications(page);
  const markRead = useApiMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" }),
    invalidate: ["notifications"],
  });
  const markAll = useApiMutation({
    mutationFn: () => apiRequest("/api/v1/notifications/read-all", { method: "PATCH" }),
    invalidate: ["notifications"],
  });
  const unread = query.data?.unreadCount ?? 0;

  return (
    <div className="ui-stack ui-narrow">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        description={query.data ? (unread ? `${unread} unread` : "You are all caught up.") : undefined}
        actions={
          <Button variant="secondary" disabled={!unread} onClick={() => markAll.mutate()}>
            Mark all as read
          </Button>
        }
      />
      <Panel>
        <PushSettings />
      </Panel>
      <Panel>
        <QueryState query={query}>
          {query.data?.data.length === 0 && <p className="ui-state">No notifications yet.</p>}
          <ul className="ui-list ui-inbox">
            {query.data?.data.map((item) => (
              <li key={item.id} className={item.readAt ? undefined : "is-unread"}>
                <span>
                  {!item.readAt && <span className="ui-sr-only">Unread: </span>}
                  <span className="ui-inbox-message">
                    {item.payload.message ?? formatLabel(item.type)}
                  </span>
                  <small className="ui-sub">
                    {formatLabel(item.type)} · {formatDateTime(item.createdAt)}
                  </small>
                </span>
                <span className="ui-actions">
                  {item.payload.workOrderId && (
                    <Link
                      className="ui-link"
                      to={`/app/work-orders/${item.payload.workOrderId}`}
                      onClick={() => !item.readAt && markRead.mutate(item.id)}
                    >
                      Open job
                    </Link>
                  )}
                  {!item.readAt && (
                    <button type="button" className="ui-link" onClick={() => markRead.mutate(item.id)}>
                      Mark read
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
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

export default NotificationsPage;
