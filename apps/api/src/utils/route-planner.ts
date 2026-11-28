export interface GeoPoint {
  latitude: number;
  longitude: number;
}

// Great-circle distance in kilometres.
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;

  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/*
 * Nearest-neighbour ordering: a straight-line heuristic that is good enough for
 * a technician's handful of daily visits. It does not account for roads.
 */
export function planRoute<T extends GeoPoint>(stops: T[], start?: GeoPoint) {
  const remaining = [...stops];
  const ordered: (T & { legKm: number })[] = [];
  let current: GeoPoint | undefined = start;

  while (remaining.length > 0) {
    let bestIndex = 0;

    if (current) {
      for (let i = 1; i < remaining.length; i += 1) {
        if (distanceKm(current, remaining[i]!) < distanceKm(current, remaining[bestIndex]!)) {
          bestIndex = i;
        }
      }
    }

    const [next] = remaining.splice(bestIndex, 1);
    const legKm = current ? Math.round(distanceKm(current, next!) * 10) / 10 : 0;
    ordered.push({ ...next!, legKm });
    current = next;
  }

  return {
    stops: ordered,
    totalKm: Math.round(ordered.reduce((sum, stop) => sum + stop.legKm, 0) * 10) / 10,
  };
}
