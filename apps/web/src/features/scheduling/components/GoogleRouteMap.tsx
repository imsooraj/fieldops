import { useCallback, useEffect, useRef, useState } from "react";

import { formatDateTime } from "../../../lib/format";
import type { Point } from "../route-types";
import { loadGoogleMaps, type GoogleMaps, type GoogleMarker } from "./google-maps-loader";
import type { RouteMapProps } from "./RouteMap";

const COLOR = { base: "#14243a", stop: "#2563eb", selected: "#b45309", line: "#2563eb" };

const position = (point: Point) => ({ lat: point.latitude, lng: point.longitude });

// Built as elements with text content: names typed by users cannot inject markup.
function popup(title: string, lines: string[]) {
  const element = document.createElement("div");
  element.appendChild(document.createElement("strong")).textContent = title;

  for (const line of lines) {
    element.appendChild(document.createElement("div")).textContent = line;
  }

  return element;
}

type Pin = { marker: GoogleMarker; fill: string; content: HTMLElement };

export default function GoogleRouteMap(
  props: RouteMapProps & { apiKey: string; onFail: () => void }
) {
  const { base, stops, geometry, connect, selectedId, apiKey } = props;
  const container = useRef<HTMLDivElement>(null);
  const [maps, setMaps] = useState<GoogleMaps | null>(null);
  const map = useRef<InstanceType<GoogleMaps["Map"]> | null>(null);
  const info = useRef<InstanceType<GoogleMaps["InfoWindow"]> | null>(null);
  const pins = useRef(new Map<string, Pin>());
  const points = useRef<{ lat: number; lng: number }[]>([]);
  // Callbacks change on every render; the map must not be rebuilt for that.
  const handlers = useRef(props);

  useEffect(() => {
    handlers.current = props;
  });

  useEffect(() => {
    let cancelled = false;

    loadGoogleMaps(apiKey, () => handlers.current.onFail())
      .then((loaded) => {
        if (!cancelled) setMaps(loaded);
      })
      .catch(() => {
        if (!cancelled) handlers.current.onFail();
      });

    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  const fitAll = useCallback(() => {
    if (!maps || !map.current || points.current.length === 0) return;
    info.current?.close();

    if (points.current.length === 1) {
      map.current.setCenter(points.current[0]!);
      map.current.setZoom(15);
      return;
    }

    const bounds = new maps.LatLngBounds();
    points.current.forEach((point) => bounds.extend(point));
    map.current.fitBounds(bounds, 48);
  }, [maps]);

  // Markers and line follow the plan.
  useEffect(() => {
    if (!maps || !container.current) return;

    map.current ??= new maps.Map(container.current, {
      center: { lat: 20, lng: 78 },
      zoom: 4,
      // Ctrl + wheel zooms, so scrolling the page does not move the map.
      gestureHandling: "cooperative",
      mapTypeControl: false,
      streetViewControl: false,
    });
    info.current ??= new maps.InfoWindow();
    const instance = map.current;
    const known = pins.current;
    const path: { lat: number; lng: number }[] = [];

    const add = (id: string, point: Point, text: string, label: string, fill: string, content: HTMLElement) => {
      path.push(position(point));
      const marker = new maps.Marker({ map: instance, position: position(point), title: label });
      marker.setLabel({ text, color: "#ffffff", fontWeight: "700", fontSize: "12px" });
      marker.addListener("click", () => handlers.current.onSelect(id));
      known.set(id, { marker, fill, content });
    };

    if (base) {
      add("base", base, "★", "Start: technician base", COLOR.base, popup("Technician base", ["Route starts here"]));
    }
    stops.forEach((stop, index) => {
      add(
        stop.assignmentId,
        stop,
        String(index + 1),
        `Stop ${index + 1}: ${stop.siteName}`,
        COLOR.stop,
        popup(`${index + 1}. ${stop.title}`, [
          `${stop.customerName} · ${stop.siteName}`,
          stop.address,
          `Booked ${formatDateTime(stop.scheduledStart)}`,
        ])
      );
    });

    const line =
      connect && path.length > 1
        ? new maps.Polyline(
            geometry
              ? {
                  map: instance,
                  path: geometry.map(([lat, lng]) => ({ lat, lng })),
                  strokeColor: COLOR.line,
                  strokeOpacity: 0.85,
                  strokeWeight: 5,
                }
              : {
                  // Dashes: a different look from any road route.
                  map: instance,
                  path,
                  strokeOpacity: 0,
                  icons: [
                    {
                      icon: { path: "M 0,-1 0,1", strokeColor: COLOR.selected, strokeOpacity: 1, scale: 3 },
                      offset: "0",
                      repeat: "16px",
                    },
                  ],
                }
          )
        : null;

    points.current = geometry ? [...path, ...geometry.map(([lat, lng]) => ({ lat, lng }))] : path;
    fitAll();

    return () => {
      known.forEach(({ marker }) => marker.setMap(null));
      known.clear();
      line?.setMap(null);
      info.current?.close();
    };
  }, [maps, base, stops, geometry, connect, fitAll]);

  // Selection only restyles and recentres; it does not redraw the route.
  useEffect(() => {
    if (!maps || !map.current) return;

    pins.current.forEach(({ marker, fill }, id) => {
      const selected = id === selectedId;
      marker.setIcon({
        path: maps.SymbolPath.CIRCLE,
        scale: selected ? 18 : 14,
        fillColor: selected ? COLOR.selected : fill,
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 2,
      });
      marker.setZIndex(selected ? 1000 : 1);
    });

    const chosen = pins.current.get(selectedId);

    if (chosen) {
      map.current.panTo(chosen.marker.getPosition()!);
      if ((map.current.getZoom() ?? 0) < 14) map.current.setZoom(14);
      info.current?.setContent(chosen.content);
      info.current?.open({ map: map.current, anchor: chosen.marker });
    }
  }, [maps, selectedId, stops]);

  return (
    <>
      <div className="route-map-box">
        <div ref={container} className="route-map" role="region" aria-label="Map of the day's route" />
        {maps ? (
          <button type="button" className="ui-button route-fit" onClick={fitAll}>
            Fit all stops
          </button>
        ) : (
          <p className="ui-state route-map-loading">Loading map…</p>
        )}
      </div>
      {connect && (
        <p className="route-legend">
          <span className={geometry ? "line-road" : "line-straight"} aria-hidden="true" />
          {geometry ? "Road route" : "Straight-line connection (not a road)"}
        </p>
      )}
    </>
  );
}
