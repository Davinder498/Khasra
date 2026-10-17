import type { Config } from '@netlify/functions';

// M2A intentionally serves one fixed village. Mobile controls XYZ coordinates only.
const upstream = 'https://gisbhunaksha.punjab.gov.in/WMS';
const villageBounds = [75.17184189347017, 31.956417233638447, 75.18793049251077, 31.97068918680263] as const;
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

function fail(status: number, error: string) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const latitude = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / n))) * 180 / Math.PI;
  return [x / n * 360 - 180, latitude(y + 1), (x + 1) / n * 360 - 180, latitude(y)];
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  const entries = [...new URL(request.url).searchParams];
  if (entries.length !== 3 || new Set(entries.map(([key]) => key)).size !== 3 ||
      entries.some(([key]) => !['z', 'x', 'y'].includes(key))) {
    return fail(400, 'Only z, x and y tile coordinates are supported.');
  }
  const query = new URL(request.url).searchParams;
  const raw = ['z', 'x', 'y'].map(key => query.get(key) ?? '');
  if (raw.some(value => !/^(0|[1-9]\d*)$/.test(value))) return fail(400, 'Invalid tile coordinates.');
  const [z, x, y] = raw.map(Number);
  if (z < 12 || z > 19 || x >= 2 ** z || y >= 2 ** z) return fail(400, 'Tile is outside the supported zoom range.');
  const [west, south, east, north] = tileBounds(z, x, y);
  if (east <= villageBounds[0] || west >= villageBounds[2] ||
      north <= villageBounds[1] || south >= villageBounds[3]) {
    return fail(404, 'Tile is outside the test village.');
  }

  const url = new URL(upstream);
  for (const [key, value] of Object.entries({
    SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', FORMAT: 'image/png',
    TRANSPARENT: 'true', LAYERS: 'VILLAGE_MAP', STYLES: 'VILLAGE_MAP',
    state: '03', gis_code: '0808904533628011', SRS: 'EPSG:4326',
    BBOX: [west, south, east, north].join(','), WIDTH: '256', HEIGHT: '256',
  })) url.searchParams.set(key, value);
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/png') {
      return fail(502, 'Punjab WMS returned an invalid map response.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 8 || !pngSignature.every((byte, index) => bytes[index] === byte)) {
      return fail(502, 'Punjab WMS returned an invalid PNG.');
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  } catch (cause) {
    return fail(cause instanceof Error && cause.name === 'TimeoutError' ? 504 : 502,
      'Punjab WMS is temporarily unavailable.');
  }
}

export const config: Config = { path: '/api/punjab/mobile-tiles' };
