import type { Config } from '@netlify/functions';
import { ownerKeyPattern, ownerSearchName } from '../../shared/village-owner-search';
import { fail, villageId } from '../lib/http';
import { sourceIdPattern } from '../lib/punjab-parcels';

const unavailable = () => fail(503, 'Owner search is temporarily unavailable.');

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return fail(405, 'Only POST is supported.');

  let village: string, name: string | null = null, ownerKey: string | null = null, offset: number;
  try {
    const raw = await request.text();
    if (raw.length > 2048) throw new Error();
    const input = JSON.parse(raw);
    if (!input || Object.keys(input).some(key => !['village', 'name', 'ownerKey', 'offset'].includes(key)) ||
        ('name' in input) === ('ownerKey' in input)) throw new Error();
    village = villageId(input.village);
    offset = input.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 300000) throw new Error();
    if (typeof input.name === 'string') name = ownerSearchName(input.name);
    if (typeof input.ownerKey === 'string' && ownerKeyPattern.test(input.ownerKey)) ownerKey = input.ownerKey;
    if (!name && !ownerKey) throw new Error();
  } catch {
    return fail(400, 'Provide a village and a valid owner name or selected owner.');
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !/^https:\/\/vyszgrzpkdjrdmhizqyr\.supabase\.co\/?$/.test(url) || !key) return unavailable();

  try {
    const response = await fetch(new URL('/rest/v1/rpc/kisaan_village_owner_search', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: 'Bearer ' + key },
      body: JSON.stringify({ p_village_id: village, p_name: name, p_owner_key: ownerKey, p_offset: offset }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return unavailable();
    const page = await response.json();
    const headers = { 'Cache-Control': 'no-store' };
    if (page?.available === false) return Response.json({ available: false }, { headers });
    if (page?.available !== true || !Array.isArray(page.items) || page.items.length > 30 ||
        (page.nextOffset !== null && page.nextOffset !== offset + 30)) return unavailable();
    const items = name
      ? page.items.map((item: { key?: unknown; fullName?: unknown }) => {
        if (typeof item?.key !== 'string' || !ownerKeyPattern.test(item.key) || typeof item.fullName !== 'string') throw new Error();
        return { key: item.key, fullName: item.fullName };
      })
      : page.items.map((item: { plotId?: unknown; khasra?: unknown; records?: unknown }) => {
        if (typeof item?.plotId !== 'string' || !sourceIdPattern.test(item.plotId) ||
            typeof item.khasra !== 'string' || !Array.isArray(item.records)) throw new Error();
        return { plotId: item.plotId, khasra: item.khasra, records: item.records.map(
          (entry: { share?: unknown; khewat?: unknown }) => ({
            share: typeof entry.share === 'string' ? entry.share : null,
            khewat: typeof entry.khewat === 'string' ? entry.khewat : null,
          }),
        ) };
      });
    return Response.json({ available: true, items, nextOffset: page.nextOffset,
      checkedAt: typeof page.checkedAt === 'string' ? page.checkedAt : null }, { headers });
  } catch {
    return unavailable();
  }
}

export const config: Config = {
  path: '/api/punjab/village-owners',
  rateLimit: { windowSize: 60, windowLimit: 40, aggregateBy: ['ip', 'domain'] },
};
