import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { Badge, PageHeader, Panel, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDateTime, toLocalInput } from "../../../lib/format";
import { withSnapshot } from "../../../lib/offline/db";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import RoutePlanner from "../components/RoutePlanner";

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

function range(day: string, days: number) {
  const from = new Date(`${day}T00:00:00`);
  const to = new Date(from.getTime() + days * 86_400_000);
  return { from: from.toISOString(), to: to.toISOString() };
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
  // Keep the chosen person listed when the new dates hold none of their visits.
  const [chosenName, setChosenName] = useState("");
  if (technicianId && !technicians.some(([id]) => id === technicianId)) {
    technicians.push([technicianId, chosenName]);
  }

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
                <select id="tech" value={technicianId} onChange={(e) => {
                  setTechnicianId(e.target.value);
                  setChosenName(e.target.selectedOptions[0]?.text ?? "");
                }}>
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
      {(isTechnician || routeFor) && (
        // A new day or person starts with nothing selected.
        <RoutePlanner
          key={`${day}:${routeFor ?? ""}`}
          day={day}
          {...range(day, 1)}
          technicianId={routeFor}
        />
      )}
      {!isTechnician && !routeFor && (
        <Panel title="Route planning">
          <p className="ui-state">Choose a technician above to plan their route for the selected day.</p>
        </Panel>
      )}
    </div>
  );
}

export default SchedulePage;
