import type { Config } from '@netlify/functions';
import { fail, query, villageId } from '../lib/http';
import { getVillage, getDirectoryVillage, onDemandVillageMap, presentMap } from '../lib/registry';

export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let id: string;
  try { id = villageId(query(request, ['village'], ['village']).get('village')); }
  catch { return fail(400, 'A valid village UUID is required.'); }
  try {
    // Read the small public directory first. Most Punjab villages have an
    // on-demand map; avoid an unnecessary second Supabase read for them.
    const directoryRow=await getDirectoryVillage(id);
    if(!directoryRow)return fail(404,'Village not found.');
    if(directoryRow.map_status==='raster_verified'){
      const row=await getVillage(id);
      if(row){
        const approved=presentMap(row);
        if(approved.available)return Response.json(approved,{headers:{
          'Cache-Control':'no-store',
          'Netlify-CDN-Cache-Control':'public, max-age=30, durable',
        }});
      }
    }
    const sourceMap=await onDemandVillageMap(directoryRow);
    return Response.json(sourceMap,{headers:sourceMap.available
      ? {'Cache-Control':'no-store','Netlify-CDN-Cache-Control':'public, max-age=30, durable'}
      : {'Cache-Control':'no-store'}});
  } catch { return fail(503, 'Village metadata is temporarily unavailable. Please retry.'); }
}
export const config: Config = { path: '/api/villages/map', rateLimit: { windowSize: 60, windowLimit: 90, aggregateBy: ['ip', 'domain'] } };
