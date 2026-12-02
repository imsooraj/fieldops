export type MapPlace = {
  label: string;
  // "latitude,longitude", or a postal address for Google to look up.
  query: string;
};

// Origin, destination and up to 20 waypoints.
export const MAX_MAP_POINTS = 22;

export function placeFrom(
  label: string,
  site: { latitude?: number | null; longitude?: number | null },
  address: string
): MapPlace {
  return {
    label,
    query:
      site.latitude != null && site.longitude != null
        ? `${site.latitude},${site.longitude}`
        : address,
  };
}

/*
 * With VITE_GOOGLE_MAPS_API_KEY the supported Maps Embed API is used. Without a
 * key, Google's keyless embed address works for development, but Google does
 * not document or guarantee it.
 */
export function embedUrl(
  places: MapPlace[],
  key: string = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? ""
): string {
  const queries = places.slice(0, MAX_MAP_POINTS).map((place) => place.query);
  const [origin = "", ...rest] = queries;
  const destination = rest.pop();

  if (key) {
    const params = new URLSearchParams(
      destination === undefined
        ? { key, q: origin }
        : { key, origin, destination, mode: "driving" }
    );

    if (rest.length > 0) params.set("waypoints", rest.join("|"));

    return `https://www.google.com/maps/embed/v1/${destination === undefined ? "place" : "directions"}?${params}`;
  }

  const params = new URLSearchParams(
    destination === undefined
      ? { q: origin, z: "16" }
      : { saddr: origin, daddr: [...rest, destination].join(" to:") }
  );
  params.set("output", "embed");

  return `https://maps.google.com/maps?${params}`;
}

// Opens the Google Maps site or app, for live navigation.
export function directionsUrl(places: MapPlace[]): string {
  const queries = places.map((place) => encodeURIComponent(place.query));

  return queries.length === 1
    ? `https://www.google.com/maps/search/?api=1&query=${queries[0]}`
    : `https://www.google.com/maps/dir/${queries.join("/")}`;
}
