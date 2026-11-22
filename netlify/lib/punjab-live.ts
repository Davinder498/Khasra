import { getVillage, getDirectoryVillage, onDemandVillageMap, presentMap } from './registry';
import { PunjabSourceError } from './punjab-parcels';

export async function allowedVillage(id: string) {
  const row=await getVillage(id);
  if(row){
    const map=presentMap(row);
    if(map.available&&map.bounds&&/^\d{15,17}$/.test(row.gis_code))return {row,map};
  }
  const directoryRow=await getDirectoryVillage(id);
  if(!directoryRow)throw new PunjabSourceError('not_found','Village not found.');
  const preview=await onDemandVillageMap(directoryRow);
  if(!preview.available||!preview.bounds)
    throw new PunjabSourceError('invalid','Punjab BhuNaksha has not supplied a usable live map for this village.');
  return {row:directoryRow,map:preview};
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
