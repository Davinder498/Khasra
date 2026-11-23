import type { Config } from '@netlify/functions';
import { fail, query, villageId } from '../lib/http';
import { getDirectoryVillage, supportsOriginalKaram } from '../lib/registry';
import { onDemandBounds, hasLiveKaramOverlay } from '../lib/punjab-on-demand';
import type { KaramAvailability } from '../../shared/villages';

// Farmer-facing availability, checked after the base map renders. Only the
// directory's original GIS ID can be queried; no user-chosen WMS parameters.
export default async function handler(request:Request) {
  if(request.method!=='GET')return fail(405,'Only GET is supported.');
  let id:string;
  try{id=villageId(query(request,['village'],['village']).get('village'));}
  catch{return fail(400,'A valid village UUID is required.');}
  try{
    const row=await getDirectoryVillage(id);
    if(!row)return fail(404,'Village not found.');
    const path='/api/punjab/village-tiles?village='+id+'&z={z}&x={x}&y={y}&overlay=length-krm';
    const available=supportsOriginalKaram(row.gis_code)||
      (await (async()=>{
        const bounds=await onDemandBounds(row.gis_code);
        return bounds?hasLiveKaramOverlay(row.gis_code,bounds):false;
      })());
    const body:KaramAvailability={
      available,measurementTilePath:available?path:null,
    };
    return Response.json(body,{headers:{
      'Cache-Control':'no-store',
      // Time-limited availability; never permanent source/legal verification.
      'Netlify-CDN-Cache-Control':available
        ?'public, max-age=120, durable':'public, max-age=30, durable',
    }});
  }catch{
    return fail(503,'Original Karam markings could not be checked. Please try again.');
  }
}
export const config:Config={
  path:'/api/villages/karam',
  rateLimit:{windowSize:60,windowLimit:40,aggregateBy:['ip','domain']},
};
