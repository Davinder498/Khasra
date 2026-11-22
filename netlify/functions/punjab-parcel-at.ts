import type { Config } from '@netlify/functions';
import {fail,query,villageId} from '../lib/http';
import {allowedVillage,liveError} from '../lib/punjab-live';
import {liveParcelAt} from '../lib/punjab-parcels';
export default async function handler(request:Request) {
 if(request.method!=='GET')return fail(405,'Only GET is supported.');
 let id:string,lon:number,lat:number;
 try {
  const params=query(request,['village','lon','lat'],['village','lon','lat']);
  id=villageId(params.get('village'));
  const x=params.get('lon')!,y=params.get('lat')!;
  if(!/^-?\d{1,3}(?:\.\d{1,9})?$/.test(x)|| !/^-?\d{1,2}(?:\.\d{1,9})?$/.test(y))throw new Error();
  lon=Number(x);lat=Number(y);
  if(lon<72||lon>80||lat<28||lat>34)throw new Error();
 }catch{return fail(400,'Provide a valid village and map coordinates.');}
 try {
  const {row,map}=await allowedVillage(id);
  const b=map.bounds!;
  if(lon<b[0]||lon>b[2]||lat<b[1]||lat>b[3])
   return fail(400,'The selected point is outside the village.');
  const data=await liveParcelAt(row.gis_code,lon,lat);
  return data ? Response.json({...data,villageId:id},{headers:{'Cache-Control':'no-store'}})
   :Response.json({status:'no_parcel',message:'No cadastral parcel at this position.'},
      {headers:{'Cache-Control':'no-store'}});
 }catch(e){return liveError(e);}
}
export const config:Config={path:'/api/punjab/parcel-at',
 rateLimit:{windowSize:60,windowLimit:30,aggregateBy:['ip','domain']}};
