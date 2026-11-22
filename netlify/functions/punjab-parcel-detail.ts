import type { Config } from '@netlify/functions';
import {fail,query,villageId} from '../lib/http';
import {allowedVillage,liveError} from '../lib/punjab-live';
import {validKhasra,sourceIdPattern,liveParcelInfo} from '../lib/punjab-parcels';
export default async function handler(request:Request) {
 if(request.method!=='GET')return fail(405,'Only GET is supported.');
 let id:string,khasra:string,plotId:string;
 try {
  const params=query(request,['village','khasra','plotId'],['village','khasra','plotId']);
  id=villageId(params.get('village'));
  khasra=(params.get('khasra')||'').normalize('NFC').trim();
  plotId=params.get('plotId')||'';
  if(!validKhasra(khasra)||!sourceIdPattern.test(plotId))throw new Error();
 }catch{return fail(400,'Provide a valid village, khasra and plot ID.');}
 try {
  const {row}=await allowedVillage(id);
  return Response.json({...await liveParcelInfo(row.gis_code,plotId,khasra),villageId:id},
   {headers:{'Cache-Control':'no-store'}});
 }catch(e){return liveError(e);}
}
export const config:Config={path:'/api/punjab/parcel-detail',
 rateLimit:{windowSize:60,windowLimit:30,aggregateBy:['ip','domain']}};
