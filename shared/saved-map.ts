// Local, owner-free parcel selection for an approved saved GeoJSON map.
// Uses stored geometry only; it never requests or exposes private ownership data.
export type SavedMapFeature = {
  type: 'Feature';
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] };
  properties: { sourcePlotId: string; khasra: string | null; mapAreaRaw: string | null };
};

function insideRing(lon: number, lat: number, ring: number[][]): boolean {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2 ||
      ![a[0], a[1], b[0], b[1]].every(Number.isFinite)) return false;
    const [ax, ay] = a, [bx, by] = b;
    const cross = (lon - ax) * (by - ay) - (lat - ay) * (bx - ax);
    if (Math.abs(cross) < 1e-11 &&
      lon >= Math.min(ax, bx) && lon <= Math.max(ax, bx) &&
      lat >= Math.min(ay, by) && lat <= Math.max(ay, by)) return true;
    if ((ay > lat) !== (by > lat) && lon < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

function insidePolygon(lon: number, lat: number, rings: number[][][]): boolean {
  return Array.isArray(rings) && rings.length > 0 &&
    insideRing(lon, lat, rings[0]) &&
    !rings.slice(1).some(hole => insideRing(lon, lat, hole));
}

export function findSavedParcelAt(
  features: readonly SavedMapFeature[], lon: number, lat: number,
): SavedMapFeature['properties'] | null {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || !Array.isArray(features)) return null;
  // Source IDs distinguish duplicate or empty khasra labels.
  for (const feature of features) {
    const geometry = feature?.geometry;
    if (!geometry) continue;
    if (geometry.type === 'Polygon' && insidePolygon(lon, lat, geometry.coordinates))
      return feature.properties;
    if (geometry.type === 'MultiPolygon' &&
      Array.isArray(geometry.coordinates) &&
      geometry.coordinates.some((polygon: number[][][]) => insidePolygon(lon, lat, polygon)))
      return feature.properties;
  }
  return null;
}

export function searchSavedKhasra(features: readonly SavedMapFeature[], query: string) {
  const exact = query.trim();
  return features.filter(({ properties }) => exact && properties.khasra === exact)
    .map(({ properties }) => ({ plotId: properties.sourcePlotId, khasra: exact }));
}
