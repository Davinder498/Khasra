import type { SavedMapFeature } from './saved-map';

const METRES_PER_KARAM = 1.6764;
type Point = [number, number];
type Event = { point: Point; delta: number };
type Edge = { start: Point; end: Point; karam: number };

// The saved-map RPC emits native XY to eight decimal places. Use that exact
// decimal grid for topology only. Distances use the original numeric points.
function grid(value: number): bigint {
  const scaled = Math.round(value * 1e8);
  if (!Number.isSafeInteger(scaled)) throw new Error('Invalid native coordinate');
  return BigInt(scaled);
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function calculateSavedBoundaries(map: {
  metadata: { projection: string };
  features: readonly Pick<SavedMapFeature, 'geometry'>[];
}): Edge[] {
  if (map.metadata.projection !== 'native') throw new Error('Native geometry required');
  const lines = new Map<string, Map<number, Event>>();

  function addSegment(a: number[], b: number[]) {
    let [x, y] = a;
    let [u, v] = b;
    if (x > u || (x === u && y > v)) [x, y, u, v] = [u, v, x, y];
    const ix = grid(x), iy = grid(y);
    const dx = grid(u) - ix, dy = grid(v) - iy;
    const divisor = gcd(dx, dy);
    if (!divisor) return;
    const sx = dx / divisor, sy = dy / divisor;
    const key = [sx, sy, sx * iy - sy * ix].join('/');
    let events = lines.get(key);
    if (!events) lines.set(key, events = new Map());
    const ends: [Point, number][] = [[[x, y], 1], [[u, v], -1]];
    for (const [point, delta] of ends) {
      const position = point[sx === 0n ? 1 : 0];
      const event = events.get(position);
      if (event) event.delta += delta;
      else events.set(position, { point, delta });
    }
  }

  for (const { geometry } of map.features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) addSegment(ring[i - 1], ring[i]);
      }
    }
  }

  // Sweep each occupied line. A long edge shared with two shorter edges
  // is split at their common vertex. Gaps on the same line stay empty.
  const edges: Edge[] = [];
  for (const events of lines.values()) {
    let active = 0;
    let previous: Point | undefined;
    for (const [, { point, delta }] of [...events].sort(([a], [b]) => a - b)) {
      if (active > 0 && previous) {
        const metres = Math.hypot(point[0] - previous[0], point[1] - previous[1]);
        edges.push({ start: previous, end: point, karam: metres / METRES_PER_KARAM });
      }
      active += delta;
      previous = point;
    }
  }
  return edges;
}
