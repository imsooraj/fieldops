import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { directionsUrl, type MapPlace } from "../../../components/ui/google-maps";
import { Badge, QueryState } from "../../../components/ui/Page";
import { api } from "../../../lib/api-client";
import { formatDate, formatDateTime, formatDuration } from "../../../lib/format";
import { useCurrentUser } from "../../auth/hooks/useCurrentUser";
import type { FallbackReason, RoutePlan, RouteStop } from "../route-types";
import "./RoutePlanner.css";

// The map library is downloaded only when a route is shown.
const RouteMap = lazy(() => import("./RouteMap"));

const FALLBACK_TEXT =
  "Road routing is unavailable. Distances are calculated directly between locations and do not follow roads or account for traffic.";

const REASONS: Record<FallbackReason, string> = {
  "not-configured": "No routing server is set up (ROUTING_URL).",
  timeout: "The routing server took too long to answer.",
  unavailable: "The routing server could not be reached.",
  "no-route": "No road route was found between these locations.",
  "too-many-stops": "Road routing handles up to 25 stops in a day.",
  "invalid-response": "The routing server sent an answer SimpliField could not read.",
};

const time = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(value));

function mapPlaces(plan: RoutePlan): MapPlace[] {
  const stops = plan.stops.map((stop) => ({
    label: `${stop.siteName}, ${stop.address}`,
    query: `${stop.latitude},${stop.longitude}`,
  }));

  return plan.start
    ? [
        { label: "Technician base", query: `${plan.start.latitude},${plan.start.longitude}` },
        ...stops,
      ]
    : stops;
}

function Leg({ stop, source }: { stop: RouteStop; source: RoutePlan["source"] }) {
  if (stop.legKm === null) return null;

  return (
    <p className="route-leg-line">
      <strong>{stop.legKm} km</strong> {source === "road" ? "by road" : "in a straight line"}
      {stop.legMinutes !== null && ` · about ${formatDuration(stop.legMinutes)}`} from the previous
      point
    </p>
  );
}

export default function RoutePlanner(props: {
  // The chosen day, and its bounds as ISO times.
  day: string;
  from: string;
  to: string;
  technicianId?: string;
}) {
  const { data: user } = useCurrentUser();
  const [selectedId, setSelectedId] = useState("");
  const query = useQuery({
    queryKey: ["route-plan", props.from, props.technicianId],
    queryFn: () =>
      api.get<RoutePlan>("/schedule/route-plan", {
        from: props.from,
        to: props.to,
        technicianId: props.technicianId,
      }),
  });
  const plan = query.data;
  const canEditSites = user?.role === "ADMIN" || user?.role === "DISPATCHER";
  const canEditBase = user?.role === "ADMIN";
  const routed = plan?.status === "ok";
  const byRoad = plan?.source === "road";
  const showMap = Boolean(plan && (plan.stops.length > 0 || plan.start));
  const stops = useMemo(() => plan?.stops ?? [], [plan]);
  const toggle = (id: string) => setSelectedId((current) => (current === id ? "" : id));
  const dayLabel = formatDate(`${props.day}T00:00:00`);

  return (
    <section className="ui-panel route" aria-labelledby="route-title">
      <div className="ui-panel-header">
        <h2 id="route-title">Route plan</h2>
        {plan && routed && (
          // The map is already on screen; this hands over to the app for navigation.
          <a className="ui-button" href={directionsUrl(mapPlaces(plan))} target="_blank" rel="noreferrer">
            Navigate in Google Maps ↗
          </a>
        )}
      </div>

      <QueryState query={query}>
        {plan?.status === "no-visits" && (
          <p className="ui-state">
            {plan.technician.name || "This technician"} has no visits on {dayLabel}. Choose another
            date.
          </p>
        )}

        {plan && plan.status !== "no-visits" && (
          <div className={`route-grid ${showMap ? "" : "route-grid-full"}`}>
            <div className="route-summary-area">
              {routed && (
                <>
                  <span className={`ui-badge ${byRoad ? "ui-badge-active" : "ui-badge-warning"}`}>
                    {byRoad ? "Road route" : "Straight-line estimate"}
                  </span>
                  <dl className="route-totals">
                    <div>
                      <dt>{byRoad ? "Driving distance" : "Straight-line distance"}</dt>
                      <dd>{plan.totalKm} km</dd>
                    </div>
                    <div>
                      <dt>Driving time</dt>
                      <dd>
                        {plan.totalMinutes !== null
                          ? formatDuration(plan.totalMinutes)
                          : "Not available"}
                      </dd>
                    </div>
                    <div>
                      <dt>Stops</dt>
                      <dd>{plan.stops.length}</dd>
                    </div>
                  </dl>
                </>
              )}
              <p className="route-context">
                {plan.technician.name} · {dayLabel}
                {plan.start &&
                  ` · Starts at technician base (${plan.start.latitude.toFixed(4)}, ${plan.start.longitude.toFixed(4)})`}
              </p>

              {routed && !byRoad && (
                <div className="ui-notice" role="alert">
                  <p>{FALLBACK_TEXT}</p>
                  {plan.fallbackReason && <p>Reason: {REASONS[plan.fallbackReason]}</p>}
                  {plan.unreachable.length > 0 && <p>Not reachable: {plan.unreachable.join(", ")}</p>}
                  {plan.fallbackReason &&
                    !["not-configured", "too-many-stops"].includes(plan.fallbackReason) && (
                      <button type="button" className="ui-button" onClick={() => query.refetch()}>
                        Try road routing again
                      </button>
                    )}
                </div>
              )}

              {plan.status === "missing-base" && (
                <div className="ui-notice" role="alert">
                  <p>
                    <strong>A route cannot be planned.</strong> {plan.technician.name} has no valid
                    base location, so there is no starting point. Visits are listed by appointment
                    time.
                  </p>
                  {canEditBase ? (
                    <Link className="ui-link" to="/app/admin/users">
                      Set it in User Management → Skills
                    </Link>
                  ) : (
                    <p>Ask an administrator to add the base location.</p>
                  )}
                </div>
              )}
              {plan.status === "no-locations" && (
                <p className="ui-notice" role="alert">
                  <strong>A route cannot be planned:</strong> none of the day's sites has usable map
                  coordinates.
                </p>
              )}
              {plan.orderLimitedByAppointments && (
                <p className="route-context">
                  A shorter order exists, but it would break appointment times, so the booked
                  sequence is kept.
                </p>
              )}
            </div>

            <div className="route-list-area">
              {stops.length > 0 && (
                <ol className="route-list" aria-label="Stops in order">
                  {plan.start && (
                    <li className={selectedId === "base" ? "is-selected" : undefined}>
                      <button
                        type="button"
                        aria-pressed={selectedId === "base"}
                        onClick={() => toggle("base")}
                      >
                        <span className="route-pin route-pin-base" aria-hidden="true">
                          ★
                        </span>
                        <span>
                          <strong>Technician base</strong>
                        </span>
                      </button>
                    </li>
                  )}
                  {stops.map((stop, index) => {
                    const selected = selectedId === stop.assignmentId;

                    return (
                      <li key={stop.assignmentId} className={selected ? "is-selected" : undefined}>
                        <Leg stop={stop} source={plan.source} />
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => toggle(stop.assignmentId)}
                        >
                          <span className="route-pin route-pin-stop" aria-hidden="true">
                            {index + 1}
                          </span>
                          <span>
                            <strong>
                              <span className="ui-sr-only">Stop {index + 1}: </span>
                              {stop.title}
                            </strong>
                            <span>
                              {stop.customerName} · {stop.siteName}
                            </span>
                            <span>{stop.address}</span>
                            <span>
                              {formatDateTime(stop.scheduledStart)} – {time(stop.scheduledEnd)}
                            </span>
                          </span>
                          <Badge value={stop.priority} />
                        </button>
                        {stop.lateByMinutes !== null && (
                          <p className="route-late">
                            Tight schedule: driving from the previous visit would arrive about{" "}
                            {formatDuration(stop.lateByMinutes)} late.
                          </p>
                        )}
                        {selected && (
                          <p className="route-more">
                            <Badge value={stop.status} />
                            <Link className="ui-link" to={`/app/work-orders/${stop.workOrderId}`}>
                              Open work order
                            </Link>
                            {canEditSites && (
                              <Link className="ui-link" to={`/app/sites/${stop.siteId}`}>
                                Open site
                              </Link>
                            )}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}

              {plan.unlocated.length > 0 && (
                <div className="route-attention">
                  <h3>Locations requiring attention ({plan.unlocated.length})</h3>
                  <p>These visits cannot be included in the optimized route.</p>
                  <ul>
                    {plan.unlocated.map((visit) => (
                      <li key={visit.assignmentId}>
                        <Link className="ui-link" to={`/app/work-orders/${visit.workOrderId}`}>
                          {visit.title}
                        </Link>
                        <span>
                          {visit.siteName}, {visit.address}
                        </span>
                        <span>
                          {visit.problem === "missing"
                            ? "The site has no latitude and longitude."
                            : "The site's coordinates are not valid."}{" "}
                          Booked {formatDateTime(visit.scheduledStart)}.
                        </span>
                        {canEditSites ? (
                          <Link className="ui-link" to={`/app/sites/${visit.siteId}`}>
                            Update site coordinates
                          </Link>
                        ) : (
                          <span>Ask your dispatcher to update the site.</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {routed && (
                <p className="route-context">
                  Ends at the last stop. Times do not include live traffic or time spent on site.
                </p>
              )}
            </div>

            {showMap && (
              <div className="route-map-area">
                <Suspense fallback={<p className="ui-state">Loading map…</p>}>
                  <RouteMap
                    base={plan.start}
                    stops={stops}
                    geometry={plan.geometry}
                    connect={routed}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                </Suspense>
              </div>
            )}
          </div>
        )}
      </QueryState>
    </section>
  );
}
