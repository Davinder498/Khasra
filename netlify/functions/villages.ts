import type { Config } from '@netlify/functions';
import { coverageNotice } from '../../shared/villages';
import { fail, query } from '../lib/http';
import { searchVillages } from '../lib/registry';

export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let q: string;
  try {
    const params = query(request, ['q'], ['q']);
    q = params.get('q')!.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if (q.length < 2 || q.length > 80 || !/^[\p{L}\p{M}\p{N} .’'\-]+$/u.test(q)) throw new Error();
  } catch { return fail(400, 'Search must contain 2–80 letters, numbers, spaces or name punctuation.'); }
  try {
    return Response.json({ villages: await searchVillages(q, null, null), limit: 20, coverage: coverageNotice },
      { headers: { 'Cache-Control': 'public, max-age=30' } });
  } catch { return fail(503, 'Village search is temporarily unavailable. Please retry or browse.'); }
}
export const config: Config = { path: '/api/villages', rateLimit: { windowSize: 60, windowLimit: 90, aggregateBy: ['ip', 'domain'] } };
