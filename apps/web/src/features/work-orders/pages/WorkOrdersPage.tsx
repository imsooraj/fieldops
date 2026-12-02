import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { PageHeader, Pagination, Panel, QueryState } from "../../../components/ui/Page";
import { formatLabel } from "../../../lib/format";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import WorkOrdersTable from "../components/WorkOrdersTable";
import { useWorkOrders } from "../hooks/useWorkOrders";
import {
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
  type WorkOrderFilters,
} from "../types/work-order";

function WorkOrdersPage() {
  const { data: user } = useCurrentUser();
  const [params] = useSearchParams();
  const initial: WorkOrderFilters = {
    page: 1,
    limit: 10,
    search: "",
    status: (params.get("status") ?? "") as WorkOrderFilters["status"],
    priority: "",
    overdue: params.get("overdue") === "true",
  };
  const [filters, setFilters] = useState(initial);
  const [search, setSearch] = useState("");

  // Debounce typing so each keystroke does not become a request.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((previous) =>
        previous.search === search.trim()
          ? previous
          : { ...previous, search: search.trim(), page: 1 }
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useWorkOrders(filters);
  const update = (change: Partial<WorkOrderFilters>) =>
    setFilters((previous) => ({ ...previous, page: 1, ...change }));
  const canCreate = user?.role === "ADMIN" || user?.role === "DISPATCHER";
  const isTechnician = user?.role === "TECHNICIAN";

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Operations"
        title={isTechnician ? "My jobs" : "Work orders"}
        description={
          isTechnician
            ? "Work currently assigned to you."
            : "Manage, assign and track field service work."
        }
        actions={
          canCreate && (
            <Link className="ui-button ui-button-primary" to="/app/work-orders/new">
              New work order
            </Link>
          )
        }
      />

      <Panel>
        <div className="ui-toolbar" role="search">
          <div className="ui-field">
            <label htmlFor="work-order-search">Search</label>
            <input
              id="work-order-search"
              type="search"
              placeholder="Title, customer, site, serial…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="ui-field">
            <label htmlFor="work-order-status">Status</label>
            <select
              id="work-order-status"
              value={filters.status}
              onChange={(event) =>
                update({ status: event.target.value as WorkOrderFilters["status"] })
              }
            >
              <option value="">All statuses</option>
              {WORK_ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {formatLabel(status)}
                </option>
              ))}
            </select>
          </div>
          <div className="ui-field">
            <label htmlFor="work-order-priority">Priority</label>
            <select
              id="work-order-priority"
              value={filters.priority}
              onChange={(event) =>
                update({ priority: event.target.value as WorkOrderFilters["priority"] })
              }
            >
              <option value="">All priorities</option>
              {WORK_ORDER_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {formatLabel(priority)}
                </option>
              ))}
            </select>
          </div>
          <div className="ui-field ui-field-inline">
            <label htmlFor="work-order-overdue">Overdue only</label>
            <input
              id="work-order-overdue"
              type="checkbox"
              checked={Boolean(filters.overdue)}
              onChange={(event) => update({ overdue: event.target.checked })}
            />
          </div>
        </div>
      </Panel>

      <Panel title={
          query.data
            ? `${query.data.pagination.totalRecords} work order${query.data.pagination.totalRecords === 1 ? "" : "s"}`
            : undefined
        }>
        <QueryState query={query}>
          <WorkOrdersTable workOrders={query.data?.data ?? []} />
          <Pagination
            page={filters.page}
            totalPages={query.data?.pagination.totalPages ?? 1}
            onChange={(page) => setFilters((previous) => ({ ...previous, page }))}
          />
        </QueryState>
      </Panel>
    </div>
  );
}

export default WorkOrdersPage;
