import { useEffect, useState } from "react";

import { embedUrl, MAX_MAP_POINTS, type MapPlace } from "../../../components/ui/google-maps";
import type { Point, RouteStop } from "../route-types";
import GoogleRouteMap from "./GoogleRouteMap";

export type RouteMapProps = {
  base: Point | null;
  stops: RouteStop[];
  // Road shape from the routing server; null means no road route exists.
  geometry: [number, number][] | null;
  // False when there is no route at all.
  connect: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
};

const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? "";

const place = (label: string, point: Point): MapPlace => ({
  label,
  query: `${point.latitude},${point.longitude}`,
});

/*
 * Without an API key only Google's embedded view is possible: the whole route as
 * Google would drive it, or the one place chosen in the list.
 */
export function EmbeddedRouteMap(props: RouteMapProps) {
  const { base, stops, geometry, connect, selectedId } = props;
  const all = [
    ...(base ? [place("Technician base", base)] : []),
    ...stops.map((stop) => place(stop.siteName, stop)),
  ];
  const index = stops.findIndex((stop) => stop.assignmentId === selectedId);
  const chosen =
    selectedId === "base" && base
      ? place("Technician base", base)
      : index >= 0
        ? place(stops[index]!.siteName, stops[index]!)
        : null;
  const shown = chosen ? [chosen] : connect ? all : all.slice(0, 1);

  if (shown.length === 0) return null;

  return (
    <>
      <iframe
        className="route-map"
        title="Map of the day's route"
        src={embedUrl(shown, KEY)}
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      <p className="route-map-note">
        {chosen
          ? `Showing ${chosen.label}. Select it again to see the whole route.`
          : !connect
            ? "Select a stop in the list to see it."
            : geometry
              ? "Google draws its own path, which may differ slightly from the routing server's."
              : "Google draws its own directions here. The distances listed are straight-line estimates, not the length of this path."}
        {!chosen && all.length > MAX_MAP_POINTS && ` Only the first ${MAX_MAP_POINTS} points are shown.`}
      </p>
    </>
  );
}

export default function RouteMap(props: RouteMapProps) {
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!online) return <p className="ui-state">The map needs an internet connection.</p>;

  if (KEY && !failed) {
    return <GoogleRouteMap {...props} apiKey={KEY} onFail={() => setFailed(true)} />;
  }

  return (
    <>
      {failed && (
        <p className="ui-notice" role="alert">
          The interactive map could not load. Check the Google Maps API key.
        </p>
      )}
      <EmbeddedRouteMap {...props} />
    </>
  );
}
