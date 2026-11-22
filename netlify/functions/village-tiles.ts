import type { Config } from '@netlify/functions';
import { fail, query, villageId } from '../lib/http';
import { getVillage, getDirectoryVillage, presentMap } from '../lib/registry';
import { onDemandBounds } from '../lib/punjab-on-demand';

export function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z;
  const latitude = (row: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / n))) * 180 / Math.PI;
  return [x / n * 360 - 180, latitude(y + 1), (x + 1) / n * 360 - 180, latitude(y)];
}

export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let id: string, z: number, x: number, y: number;
  let lengthOverlay = false;
  try {
    const params = query(request, ['village', 'z', 'x', 'y', 'overlay'], ['village', 'z', 'x', 'y']);
    const overlay = params.get('overlay');
    if (overlay !== null && overlay !== 'length-krm') throw new Error();
    id = villageId(params.get('village'));
    const raw = ['z', 'x', 'y'].map(key => params.get(key)!);
    if (raw.some(value => !/^(0|[1-9]\d{0,5})$/.test(value))) throw new Error();
    [z, x, y] = raw.map(Number);
    if (z < 12 || z > 19 || x >= 2 ** z || y >= 2 ** z) throw new Error();
    lengthOverlay = overlay === 'length-krm';
  } catch { return fail(400, 'Use a valid village UUID and integer XYZ coordinates at zoom 12–19.'); }
  let gisCode: string, area: [number,number,number,number], originalVerified=false;
  try {
    const row=await getVillage(id);
    const approved=row?presentMap(row):null;
    if(approved?.available&&approved.bounds){
      gisCode=row!.gis_code;
      area=approved.bounds;
      originalVerified=true;
    }else{
      const directoryRow=await getDirectoryVillage(id);
      if(!directoryRow)return row
        ? fail(409,'Map not yet verified for this village.')
        : fail(404,'Village not found.');
      gisCode=directoryRow.gis_code;
      const fresh=await onDemandBounds(gisCode);
      if(!fresh)return fail(409,'BhuNaksha has not provided geographic map boundaries for this village.');
      area=fresh;
    }
  }catch{return fail(503,'Village map metadata or Punjab BhuNaksha is temporarily unavailable.');}
  if(!/^\d{15,17}$/.test(gisCode))return fail(409,'Invalid source village identity.');
  // Original Karam imagery still requires the separate, previously approved
  // village/source-layer verification. No other village may request it.
  if(lengthOverlay&&(!originalVerified||gisCode!=='0808904533628011'))
    return fail(409,'Original measurement overlay not yet verified for this village.');
  const bounds=tileBounds(z,x,y);
  if(bounds[2]<=area[0]||bounds[0]>=area[2]||bounds[3]<=area[1]||bounds[1]>=area[3])
    return fail(404,'Tile is outside the selected village.');
  const url = new URL('https://gisbhunaksha.punjab.gov.in/WMS');
  for (const [key, value] of Object.entries({
    SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', FORMAT: 'image/png', TRANSPARENT: 'true',
    LAYERS: lengthOverlay ? 'OVERLAY_LAYER' : 'VILLAGE_MAP',
    STYLES: lengthOverlay ? 'OVERLAY_LAYER' : 'VILLAGE_MAP',
    ...(lengthOverlay ? { overlay_codes: 'c8JskKkQTvyWcMpKwtkg0Q,' } : {}),
    state: '03', gis_code: gisCode,
    SRS: 'EPSG:4326', BBOX: bounds.join(','), WIDTH: '256', HEIGHT: '256',
  })) url.searchParams.set(key, value);
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (!response.ok || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'image/png') {
      return fail(502, 'Punjab WMS returned an invalid map response.');
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length < 8 || ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) {
      return fail(502, 'Punjab WMS returned an invalid PNG.');
    }
    return new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  } catch (cause) {
    return fail(cause instanceof Error && cause.name === 'TimeoutError' ? 504 : 502, 'Punjab WMS is temporarily unavailable.');
  }
}
export const config: Config = { path: '/api/punjab/village-tiles', rateLimit: { windowSize: 60, windowLimit: 360, aggregateBy: ['ip', 'domain'] } };
