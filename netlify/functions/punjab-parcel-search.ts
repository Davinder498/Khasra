import type { Config } from '@netlify/functions';
import {fail,query,villageId} from '../lib/http';
import {allowedVillage,liveError} from '../lib/punjab-live';
import {validKhasra,searchLiveKhasra} from '../lib/punjab-parcels';
export default async function handler(request:Request) {
 if(request.method!=='GET')return fail(405,'Only GET is supported.');
 let id:string,khasra:string;
 try {
  const params=query(request,['village','khasra'],['village','khasra']);
  id=villageId(params.get('village'));
  khasra=(params.get('khasra')||'').normalize('NFC').trim();
  if(!validKhasra(khasra))throw new Error();
 }catch{return fail(400,'Provide a valid village and khasra number.');}
 try {
  const {row}=await allowedVillage(id);
  const data=await searchLiveKhasra(row.gis_code,khasra);
  return Response.json({...data,villageId:id},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return liveError(e);}
}
export const config:Config={path:'/api/punjab/parcel-search',
 rateLimit:{windowSize:60,windowLimit:20,aggregateBy:['ip','domain']}};
