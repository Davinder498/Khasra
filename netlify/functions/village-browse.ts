import type { Config } from '@netlify/functions';
import { coverageNotice } from '../../shared/villages';
import { fail, query } from '../lib/http';
import { browseVillages, searchVillages } from '../lib/registry';

export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let district: string | null;
  let tehsil: string | null;
  try {
    const params = query(request, ['district', 'tehsil']);
    district = params.get('district'); tehsil = params.get('tehsil');
    if ((district !== null && !/^\d{2}$/.test(district)) ||
        (tehsil !== null && (!district || !/^\d{3}$/.test(tehsil)))) throw new Error();
  } catch { return fail(400, 'Use a district code and an optional tehsil code.'); }
  try {
    const villages = tehsil ? await searchVillages(null, district, tehsil) : [];
    const items = tehsil ? [] : await browseVillages(district);
    return Response.json({ level: tehsil ? 'village' : district ? 'tehsil' : 'district', items, villages,
      limit: tehsil ? 20 : 100, coverage: coverageNotice }, { headers: { 'Cache-Control': 'public, max-age=30' } });
  } catch { return fail(503, 'Village browsing is temporarily unavailable. Please retry.'); }
}
export const config: Config = { path: '/api/villages/browse', rateLimit: { windowSize: 60, windowLimit: 90, aggregateBy: ['ip', 'domain'] } };
