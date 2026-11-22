import type { Config } from '@netlify/functions';
import {fail,query,villageId} from '../lib/http';
import {allowedVillage,liveError} from '../lib/punjab-live';
import {sourceIdPattern} from '../lib/punjab-parcels';
import {tileBounds} from './village-tiles';
export default async function handler(request:Request) {
 if(request.method!=='GET')return fail(405,'Only GET is supported.');
 let id:string,plotId:string,z:number,x:number,y:number;
 try {
  const params=query(request,['village','plotId','z','x','y'],['village','plotId','z','x','y']);
  id=villageId(params.get('village'));plotId=params.get('plotId')||'';
  const raw=['z','x','y'].map(key=>params.get(key)!);
  if(!sourceIdPattern.test(plotId)||raw.some(s=>!/^(0|[1-9]\d{0,5})$/.test(s)))throw new Error();
  [z,x,y]=raw.map(Number);
  if(z<12||z>19||x>=2**z||y>=2**z)throw new Error();
 }catch{return fail(400,'Invalid parcel highlight request.');}
 try {
  const {row,map}=await allowedVillage(id);
  const b=tileBounds(z,x,y),a=map.bounds!;
  if(b[2]<=a[0]||b[0]>=a[2]||b[3]<=a[1]||b[1]>=a[3])
   return fail(404,'Outside the selected village.');
  const url=new URL('https://gisbhunaksha.punjab.gov.in/WMS');
  for(const [key,value] of Object.entries({
   SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',TRANSPARENT:'true',
   LAYERS:'PLOT_LIST',STYLES:'PLOT_SELECTION',plot_id:plotId,state:'03',
   gis_code:row.gis_code,SRS:'EPSG:4326',BBOX:b.join(','),WIDTH:'256',HEIGHT:'256',
  }))url.searchParams.set(key,value);
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok || response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='image/png')
   return fail(502,'The live parcel highlight is not available.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<8||![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))
   return fail(502,'Punjab returned an invalid parcel highlight.');
  return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'no-store'}});
 }catch(e){return liveError(e);}
}
export const config:Config={path:'/api/punjab/parcel-highlight',
 rateLimit:{windowSize:60,windowLimit:160,aggregateBy:['ip','domain']}};
