import type { Config } from '@netlify/functions';
import { fail, query, villageId } from '../lib/http';
import { getVillage, getDirectoryVillage, presentMap } from '../lib/registry';
import { onDemandBounds } from '../lib/punjab-on-demand';
import type { Bounds } from '../../shared/villages';

// Single image for the selected, visible camera area. Punjab WMS labels each
// request independently, so making 4–16 WMS XYZ requests for the same area
// can repeat the same khasra and Karam numbers across adjacent tiles.
// No arbitrary source URL, GIS code, layer, WMS style or CRS is accepted.
export default async function handler(request:Request) {
  if(request.method!=='GET')return fail(405,'Only GET is supported.');
  let id:string,viewport:Bounds,width:number,height:number,lengthOverlay:boolean;
  try {
    const q=query(request,[
      'village','west','south','east','north','width','height','overlay',
    ],['village','west','south','east','north','width','height']);
    id=villageId(q.get('village'));
    const raw=['west','south','east','north'].map(key=>q.get(key)!);
    if(raw.some(value=>!/^\d{1,3}(?:\.\d{1,8})?$/.test(value)))throw new Error('Invalid bounds');
    viewport=raw.map(Number) as Bounds;
    const size=['width','height'].map(key=>q.get(key)!);
    if(size.some(value=>!/^[1-9]\d{1,3}$/.test(value)))throw new Error('Invalid dimensions');
    [width,height]=size.map(Number);
    lengthOverlay=q.get('overlay')==='length-krm';
    if(q.has('overlay')&&!lengthOverlay)throw new Error('Invalid layer');
    if(width<256||height<256||width>1024||height>1024||
      width*height>1_048_576)throw new Error('Invalid size');
    if(viewport[0]>=viewport[2]||viewport[1]>=viewport[3]||
      viewport[0]<73||viewport[2]>79||viewport[1]<28||viewport[3]>35||
      viewport[2]-viewport[0]>0.7||viewport[3]-viewport[1]>0.7)
      throw new Error('Invalid geographic map window');
  }catch{return fail(400,'Use a selected village and valid geographic image window.');}
  // One directory lookup for the common on-demand path. Previously every
  // zoom image also made an unnecessary published-registry Supabase request.
  // The GIS identity and boundary still come only from server-side records
  // and the official BhuNaksha extent, never untrusted phone coordinates.
  let gisCode:string,area:Bounds;
  const startedAt=Date.now();
  try{
    const directory=await getDirectoryVillage(id);
    if(!directory)return fail(404,'Village not found.');
    gisCode=directory.gis_code;
    let publishedBounds:Bounds|null=null;
    if(directory.map_status==='raster_verified'){
      const published=await getVillage(id);
      const approved=published?presentMap(published):null;
      if(published?.gis_code===gisCode&&approved?.available&&approved.bounds)
        publishedBounds=approved.bounds;
    }
    if(publishedBounds)area=publishedBounds;
    else{
      const extent=await onDemandBounds(gisCode);
      if(!extent)return fail(409,'The selected village has no usable live map.');
      area=extent;
    }
  }catch{return fail(503,'Live village map metadata could not be retrieved.');}
  if(!/^\d{15,17}$/.test(gisCode))return fail(409,'Unusable village identity.');
  // Refuse whole-province/off-village arbitrary requests. A small margin is
  // allowed so the phone can pan naturally along village boundaries.
  if(viewport[2]<=area[0]||viewport[0]>=area[2]||
     viewport[3]<=area[1]||viewport[1]>=area[3]||
     viewport[0]<area[0]-0.20||viewport[2]>area[2]+0.20||
     viewport[1]<area[1]-0.20||viewport[3]>area[3]+0.20)
    return fail(404,'The map window is outside the selected village.');
  const url=new URL('https://gisbhunaksha.punjab.gov.in/WMS');
  for(const [key,value] of Object.entries({
    SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',
    TRANSPARENT:'true',LAYERS:lengthOverlay?'OVERLAY_LAYER':'VILLAGE_MAP',
    STYLES:lengthOverlay?'OVERLAY_LAYER':'VILLAGE_MAP',
    ...(lengthOverlay?{overlay_codes:'c8JskKkQTvyWcMpKwtkg0Q,'}:{}),
    state:'03',gis_code:gisCode,SRS:'EPSG:4326',BBOX:viewport.join(','),
    WIDTH:String(width),HEIGHT:String(height),
  }))url.searchParams.set(key,value);
  const sourceStartedAt=Date.now();
  try{
    const response=await fetch(url,{
      redirect:'error',signal:AbortSignal.timeout(22_000),
    });
    if(!response.ok||response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='image/png')
      return fail(502,'Punjab BhuNaksha returned an invalid map image.');
    const length=Number(response.headers.get('content-length'));
    if(Number.isFinite(length)&&length>2_000_000)
      return fail(502,'Punjab BhuNaksha returned an oversized map image.');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length<24||bytes.length>2_000_000||
      ![137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))
      return fail(502,'Punjab BhuNaksha returned an invalid PNG image.');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(view.getUint32(16)!==width||view.getUint32(20)!==height)
      return fail(502,'Punjab BhuNaksha returned the wrong image size.');
    return new Response(bytes,{headers:{
      'Content-Type':'image/png','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff',
      // Public performance diagnostics only; no parcel or owner identifiers.
      'Server-Timing':`lookup;dur=${sourceStartedAt-startedAt},wms;dur=${Date.now()-sourceStartedAt}`,
    }});
  }catch(error){
    return fail(error instanceof Error&&error.name==='TimeoutError'?504:502,
      'The live Punjab map image is temporarily unavailable.');
  }
}
export const config:Config={
  path:'/api/punjab/village-image',
  rateLimit:{windowSize:60,windowLimit:90,aggregateBy:['ip','domain']},
};
