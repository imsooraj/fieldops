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

// True when stop `a` has to be visited before stop `b`.
export type MustPrecede<T> = (a: T, b: T) => boolean;

/*
 * Nearest-neighbour ordering: a straight-line heuristic that is good enough for
 * a technician's handful of daily visits. It does not account for roads.
 */
export function planRoute<T extends GeoPoint>(
  stops: T[],
  start?: GeoPoint,
  mustPrecede?: MustPrecede<T>
) {
  const remaining = [...stops];
  const ordered: (T & { legKm: number })[] = [];
  let current: GeoPoint | undefined = start;

  while (remaining.length > 0) {
    // Only stops with nothing left that has to come first.
    const allowed = remaining.filter(
      (stop) => !mustPrecede || !remaining.some((other) => other !== stop && mustPrecede(other, stop))
    );
    let next = (allowed[0] ?? remaining[0])!;

    if (current) {
      for (const stop of allowed) {
        if (distanceKm(current, stop) < distanceKm(current, next)) next = stop;
      }
    }

    remaining.splice(remaining.indexOf(next), 1);
    const legKm = current ? Math.round(distanceKm(current, next) * 10) / 10 : 0;
    ordered.push({ ...next, legKm });
    current = next;
  }

  return {
    stops: ordered,
    totalKm: Math.round(ordered.reduce((sum, stop) => sum + stop.legKm, 0) * 10) / 10,
  };
}

export const pathCost = (cost: number[][], path: number[]) =>
  path.slice(1).reduce((sum, point, i) => sum + cost[path[i]!]![point]!, 0);

/*
 * Orders points using a travel-cost matrix, always starting at point 0:
 * nearest neighbour first, then 2-opt swaps while they shorten the trip.
 * `mustPrecede` (by point index) restricts both steps.
 */
export function optimizeOrder(cost: number[][], mustPrecede?: MustPrecede<number>): number[] {
  const remaining = cost.map((_, index) => index).slice(1);
  let order = [0];

  const valid = (path: number[]) =>
    !mustPrecede ||
    path.every((later, j) => path.slice(0, j).every((earlier) => !mustPrecede(later, earlier)));

  while (remaining.length > 0) {
    const from = cost[order[order.length - 1]!]!;
    const allowed = remaining.filter(
      (point) =>
        !mustPrecede || !remaining.some((other) => other !== point && mustPrecede(other, point))
    );
    let best = (allowed[0] ?? remaining[0])!;

    for (const point of allowed) {
      if (from[point]! < from[best]!) best = point;
    }

    order.push(...remaining.splice(remaining.indexOf(best), 1));
  }

  // One-way streets make costs asymmetric, so each candidate is priced in full.
  for (let improved = true; improved; ) {
    improved = false;

    for (let i = 1; i < order.length - 1; i += 1) {
      for (let j = i + 1; j < order.length; j += 1) {
        const candidate = [
          ...order.slice(0, i),
          ...order.slice(i, j + 1).reverse(),
          ...order.slice(j + 1),
        ];

        if (valid(candidate) && pathCost(cost, candidate) < pathCost(cost, order) - 1e-9) {
          order = candidate;
          improved = true;
        }
      }
    }
  }

  return order;
}
