import type { Config } from '@netlify/functions';
import { villageWmsParams } from '../../src/punjab/config';

const upstream = 'https://gisbhunaksha.punjab.gov.in/WMS';
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

function error(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    const response = error('Only GET is supported.', 405);
    response.headers.set('Allow', 'GET');
    return response;
  }
  const query = new URL(request.url).searchParams;
  // The one-village web proof can switch only between its pinned cadastral map
  // and the real LENGTH_KRM map-image overlay, never arbitrary WMS layers.
  if (query.has('overlay') && query.get('overlay') !== 'length-krm') return error('Unsupported map overlay.', 400);
  const lengthOverlay = query.get('overlay') === 'length-krm';
  const expected = lengthOverlay ? {
    ...villageWmsParams,
    LAYERS: 'OVERLAY_LAYER',
    STYLES: 'OVERLAY_LAYER',
    overlay_codes: 'c8JskKkQTvyWcMpKwtkg0Q,',
  } : villageWmsParams;
  const fixedParams = new Map(Object.entries(expected).map(([k, v]) => [k.toUpperCase(), v]));
  const dynamic = new Map<string, string>();
  const seen = new Set<string>();
  for (const [key, value] of query) {
    const normalized = key.toUpperCase();
    if (seen.has(normalized)) return error('Duplicate WMS parameter.', 400);
    seen.add(normalized);
    if (normalized === 'OVERLAY' && value === 'length-krm') continue;
    if (fixedParams.has(normalized)) {
      if (value !== fixedParams.get(normalized)) return error('Unsupported WMS configuration.', 400);
    } else if (['BBOX', 'WIDTH', 'HEIGHT'].includes(normalized)) {
      dynamic.set(normalized, value);
    } else {
      return error('Unsupported WMS parameter.', 400);
    }
  }
  const bbox = dynamic.get('BBOX')?.split(',').map(Number);
  if (!bbox || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
      dynamic.get('BBOX')!.split(',').some(v => !v.trim()) ||
      bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) return error('Invalid BBOX.', 400);
  for (const key of ['WIDTH', 'HEIGHT']) {
    const value = dynamic.get(key) ?? '';
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 4096) {
      return error('Image dimensions must be between 1 and 4096.', 400);
    }
  }
  const url = new URL(upstream);
  for (const [key, value] of Object.entries(expected)) url.searchParams.set(key, value);
  for (const [key, value] of dynamic) url.searchParams.set(key, value);

  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/png') {
      return error('Punjab WMS returned an invalid map response.', 502);
    }
    const image = await response.arrayBuffer();
    if (image.byteLength < 8 || !pngSignature.every((byte, i) => new Uint8Array(image)[i] === byte)) {
      return error('Punjab WMS returned an invalid PNG.', 502);
    }
    return new Response(image, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  } catch (cause) {
    return error('Punjab WMS is temporarily unavailable.', cause instanceof Error && cause.name === 'TimeoutError' ? 504 : 502);
  }
}

export const config: Config = { path: '/api/punjab/wms' };
