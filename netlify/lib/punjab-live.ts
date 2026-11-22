import { getVillage, presentMap } from './registry';
import { PunjabSourceError } from './punjab-parcels';

export async function allowedVillage(id: string) {
  const row = await getVillage(id);
  if (!row) throw new PunjabSourceError('not_found','Village not found.');
  const map = presentMap(row);
  if (!map.available || !map.bounds || !/^\d{15,17}$/.test(row.gis_code))
    throw new PunjabSourceError('invalid','This village map has not been verified yet.');
  return {row,map};
}
export function liveError(error:unknown) {
  if(error instanceof PunjabSourceError) return Response.json({error:error.message},{
    status:error.code==='not_found'?404:error.code==='invalid'?502:503,
    headers:{'Cache-Control':'no-store'},
  });
  return Response.json({error:'The live Punjab service is temporarily unavailable.'},{
    status:503,headers:{'Cache-Control':'no-store'},
  });
}
