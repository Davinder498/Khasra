import type { Config } from '@netlify/functions';
import { fail, query, villageId } from '../lib/http';
import { getVillage, getDirectoryVillage, onDemandVillageMap, presentMap } from '../lib/registry';

export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let id: string;
  try { id = villageId(query(request, ['village'], ['village']).get('village')); }
  catch { return fail(400, 'A valid village UUID is required.'); }
  try {
    const row = await getVillage(id);
    if(row){
      const verified=presentMap(row);
      if(verified.available)return Response.json(verified,{headers:{'Cache-Control':'no-store'}});
    }
    const directoryRow=await getDirectoryVillage(id);
    if(directoryRow)return Response.json(await onDemandVillageMap(directoryRow),{headers:{'Cache-Control':'no-store'}});
    return row
      ? Response.json(presentMap(row),{headers:{'Cache-Control':'no-store'}})
      : fail(404,'Village not found.');
  } catch { return fail(503, 'Village metadata is temporarily unavailable. Please retry.'); }
}
export const config: Config = { path: '/api/villages/map', rateLimit: { windowSize: 60, windowLimit: 90, aggregateBy: ['ip', 'domain'] } };
