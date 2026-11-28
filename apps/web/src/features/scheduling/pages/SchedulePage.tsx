import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDateTime, toLocalInput } from "../../../lib/format";
import { withSnapshot } from "../../../lib/offline/db";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";

type Assignment = {
  id: string;
  scheduledStart: string;
  scheduledEnd: string;
  technician: { id: string; name: string };
  workOrder: {
    id: string;
    title: string;
    status: string;
    priority: string;
    site: { name: string; city: string; accessInstructions: string | null };
  };
};

type RoutePlan = {
  totalKm: number;
  stops: {
    workOrderId: string;
    title: string;
    siteName: string;
    address: string;
    latitude: number;
    longitude: number;
    legKm: number;
    scheduledStart: string;
  }[];
  unlocated: { workOrderId: string; title: string; address: string }[];
};

function range(day: string, days: number) {
  const from = new Date(`${day}T00:00:00`);
  const to = new Date(from.getTime() + days * 86_400_000);
  return { from: from.toISOString(), to: to.toISOString() };
}

function RoutePlanner({ day, technicianId }: { day: string; technicianId?: string }) {
  const query = useQuery({
    queryKey: ["route-plan", day, technicianId],
    queryFn: () =>
      api.get<RoutePlan>("/schedule/route-plan", { ...range(day, 1), technicianId }),
  });
  const plan = query.data;
  const directions = plan?.stops.length
    ? `https://www.google.com/maps/dir/${plan.stops
        .map((stop) => `${stop.latitude},${stop.longitude}`)
        .join("/")}`
    : "";

  return (
    <Panel
      title="Suggested route for the day"
      actions={
        directions && (
          <a className="ui-button" href={directions} target="_blank" rel="noreferrer">
            Open directions
          </a>
        )
      }
    >
      <QueryState query={query}>
        {plan && plan.stops.length + plan.unlocated.length === 0 && (
          <p className="ui-state">No visits scheduled on this day.</p>
        )}
        <ol className="ui-list">
          {plan?.stops.map((stop, index) => (
            <li key={`${stop.workOrderId}-${index}`}>
              <span>
                {index + 1}. {stop.siteName}
                <small className="ui-sub">
                  {stop.title} · {stop.address}
                </small>
              </span>
              <span className="ui-sub">{stop.legKm} km</span>
            </li>
          ))}
          {plan?.unlocated.map((visit) => (
            <li key={visit.workOrderId}>
              <span>
                {visit.title}
                <small className="ui-sub">{visit.address} — no map coordinates</small>
              </span>
            </li>
          ))}
        </ol>
        {plan && plan.stops.length > 1 && (
          <p className="ui-sub">About {plan.totalKm} km in a straight line.</p>
        )}
      </QueryState>
    </Panel>
  );
}

function SchedulePage() {
  const { data: user } = useCurrentUser();
  const [day, setDay] = useState(() => toLocalInput(new Date().toISOString()).slice(0, 10));
  const [technicianId, setTechnicianId] = useState("");
  const isTechnician = user?.role === "TECHNICIAN";
  const query = useQuery({
    queryKey: ["schedule", day],
    queryFn: () =>
      withSnapshot(`schedule:${day}`, () => api.get<Assignment[]>("/schedule", range(day, 7))),
  });
  const technicians = [
    ...new Map(query.data?.map((a) => [a.technician.id, a.technician.name])).entries(),
  ];
  const visible = query.data?.filter((a) => !technicianId || a.technician.id === technicianId);
  const routeFor = isTechnician ? undefined : technicianId;

  return (
    <div className="ui-stack">
      <PageHeader
        eyebrow="Scheduling"
        title={isTechnician ? "My schedule" : "Schedule"}
        description="Seven days from the selected date."
        actions={
          <>
            <div className="ui-field">
              <label htmlFor="day">From</label>
              <input id="day" type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            </div>
            {!isTechnician && (
              <div className="ui-field">
                <label htmlFor="tech">Technician</label>
                <select id="tech" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)}>
                  <option value="">Everyone</option>
                  {technicians.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        }
      />
      <Panel title="Visits">
        <QueryState query={query}>
          {visible?.length === 0 && <p className="ui-state">Nothing scheduled.</p>}
          <ul className="ui-list">
            {visible?.map((a) => (
              <li key={a.id}>
                <span>
                  <Link className="ui-link" to={`/app/work-orders/${a.workOrder.id}`}>
                    {a.workOrder.title}
                  </Link>
                  <small className="ui-sub">
                    {formatDateTime(a.scheduledStart)} · {a.workOrder.site.name},{" "}
                    {a.workOrder.site.city}
                    {!isTechnician && ` · ${a.technician.name}`}
                  </small>
                </span>
                <span className="ui-actions">
                  <Badge value={a.workOrder.priority} />
                  <Badge value={a.workOrder.status} />
                </span>
              </li>
            ))}
          </ul>
        </QueryState>
      </Panel>
      {(isTechnician || routeFor) && <RoutePlanner day={day} technicianId={routeFor} />}
      {!isTechnician && !routeFor && (
        <p className="ui-sub">Choose a technician to plan their route.</p>
      )}
    </div>
  );
}

export default SchedulePage;
