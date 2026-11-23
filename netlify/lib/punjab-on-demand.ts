// Bounded on-demand *live preview* of Punjab BhuNaksha maps.
// This never changes the verified-map database flag or the private backup.
// The user selects a Kisaan village UUID; GIS identity comes only from our
// already imported directory, never from arbitrary mobile parameters.
import { PNG } from 'pngjs';
import type { Bounds } from '../../shared/villages';

const SOURCE = 'https://gisbhunaksha.punjab.gov.in';
const MAX_RESPONSE = 2_000_000;
const SIZE = 256;
const MAX_CACHE = 80;
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string,{bounds: Bounds; until: number; visuallyCandidate: boolean}>();

function getCached(gisCode:string) {
  const item=cache.get(gisCode);
  if(!item)return null;
  if(item.until<Date.now()){cache.delete(gisCode);return null;}
  return item;
}
function cacheBounds(gisCode:string,bounds:Bounds,visuallyCandidate=false) {
  cache.delete(gisCode);
  cache.set(gisCode,{bounds,visuallyCandidate,until:Date.now()+TTL_MS});
  if(cache.size>MAX_CACHE)cache.delete(cache.keys().next().value!);
}

export function validateLiveBounds(value:unknown, gisCode:string):Bounds|null {
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const source=value as Record<string,unknown>;
  // If Bhunaksha responds with a different GIS identity, never display it.
  if(source.gisCode!==gisCode)return null;
  const b=[source.xmin,source.ymin,source.xmax,source.ymax];
  if(b.some(v=>typeof v!=='number'||!Number.isFinite(v)))return null;
  const [west,south,east,north]=b as number[];
  if(west<73||east>79||south<28||north>35||west>=east||south>=north
    ||east-west>2||north-south>2)return null;
  return [west,south,east,north];
}
async function sourceFetch(url:string, init?:RequestInit):Promise<Response>{
  const response=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(12000)});
  // A 403 or rate limit is never interpreted as a missing village map.
  if(!response.ok)throw new Error('Punjab BhuNaksha is temporarily unavailable.');
  return response;
}
export async function onDemandBounds(gisCode:string):Promise<Bounds|null> {
  if(!/^\d{15,17}$/.test(gisCode))return null;
  const cached=getCached(gisCode);
  if(cached)return cached.bounds;
  const response=await sourceFetch(SOURCE+'/rest/MapInfo/getVVVVExtentGeoref',{
    method:'POST',
    headers:{'content-type':'application/x-www-form-urlencoded',accept:'application/json'},
    body:new URLSearchParams({state:'03',giscode:gisCode,srs:'4326'}),
  });
  if(!response.headers.get('content-type')?.toLowerCase().includes('json'))
    throw new Error('Punjab BhuNaksha returned unexpected map metadata.');
  const text=await response.text();
  if(text.length>100_000)throw new Error('Punjab BhuNaksha returned unexpected map metadata.');
  let data:unknown;
  try{data=JSON.parse(text);}
  catch{throw new Error('Punjab BhuNaksha returned unreadable map metadata.');}
  const bounds=validateLiveBounds(data,gisCode);
  if(bounds)cacheBounds(gisCode,bounds);
  return bounds;
}
function hasDrawingPng(bytes:Uint8Array) {
  if(bytes.byteLength<24||bytes.byteLength>MAX_RESPONSE)return false;
  const buffer=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(![137,80,78,71,13,10,26,10].every((v,i)=>buffer[i]===v) ||
    buffer.readUInt32BE(16)!==SIZE||buffer.readUInt32BE(20)!==SIZE)return false;
  let image;
  try{image=PNG.sync.read(buffer);}
  catch{return false;}
  let dark=0,colored=0;
  for(let i=0;i<image.data.length;i+=4){
    if(image.data[i+3]===0)continue;
    if(Math.min(image.data[i],image.data[i+1],image.data[i+2])<120)dark++;
    if(Math.min(image.data[i],image.data[i+1],image.data[i+2])<230)colored++;
  }
  return dark>=40&&colored>=100;
}
export async function hasOnDemandRaster(gisCode:string,bounds:Bounds):Promise<boolean> {
  const cached=getCached(gisCode);
  if(cached?.visuallyCandidate)return true;
  const params=new URLSearchParams({
    SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',
    TRANSPARENT:'true',LAYERS:'VILLAGE_MAP',STYLES:'VILLAGE_MAP',
    state:'03',gis_code:gisCode,SRS:'EPSG:4326',BBOX:bounds.join(','),
    WIDTH:String(SIZE),HEIGHT:String(SIZE),
  });
  const response=await sourceFetch(SOURCE+'/WMS?'+params);
  if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='image/png')
    throw new Error('Punjab BhuNaksha returned an unexpected map format.');
  const length=Number(response.headers.get('content-length'));
  if(Number.isFinite(length)&&length>MAX_RESPONSE)throw new Error('Punjab BhuNaksha map response too large.');
  const buffer=new Uint8Array(await response.arrayBuffer());
  const candidate=hasDrawingPng(buffer);
  if(candidate)cacheBounds(gisCode,bounds,true);
  return candidate;
}

/** Source-drawn Karam annotations are checked only on demand, after base map. */
const karamCache=new Map<string,{available:boolean;until:number}>();
const KARAM_SAMPLE=256;
export async function hasLiveKaramOverlay(gisCode:string,bounds:Bounds):Promise<boolean> {
  if(!/^\d{15,17}$/.test(gisCode))return false;
  if(!validateLiveBounds({gisCode,xmin:bounds[0],ymin:bounds[1],xmax:bounds[2],ymax:bounds[3]},gisCode))
    return false;
  const saved=karamCache.get(gisCode);
  if(saved&&saved.until>Date.now())return saved.available;
  const params=new URLSearchParams({
    SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',
    TRANSPARENT:'true',LAYERS:'OVERLAY_LAYER',STYLES:'OVERLAY_LAYER',
    overlay_codes:'c8JskKkQTvyWcMpKwtkg0Q,',
    state:'03',gis_code:gisCode,SRS:'EPSG:4326',BBOX:bounds.join(','),
    WIDTH:String(KARAM_SAMPLE),HEIGHT:String(KARAM_SAMPLE),
  });
  const response=await sourceFetch(SOURCE+'/WMS?'+params);
  if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='image/png')
    throw new Error('Punjab BhuNaksha returned unexpected Karam imagery.');
  const len=Number(response.headers.get('content-length'));
  if(Number.isFinite(len)&&len>MAX_RESPONSE)
    throw new Error('Punjab BhuNaksha Karam imagery too large.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length<24||bytes.length>MAX_RESPONSE)
    throw new Error('Punjab BhuNaksha Karam imagery invalid.');
  const buffer=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(![137,80,78,71,13,10,26,10].every((v,i)=>buffer[i]===v)||
    buffer.readUInt32BE(16)!==KARAM_SAMPLE||buffer.readUInt32BE(20)!==KARAM_SAMPLE)
    throw new Error('Punjab BhuNaksha Karam imagery invalid.');
  let img;
  try{img=PNG.sync.read(buffer);}catch{throw new Error('Punjab BhuNaksha Karam image could not be read.');}
  let visible=0,ink=0;
  for(let i=0;i<img.data.length;i+=4){
    if(img.data[i+3]<24)continue;
    visible++;
    if(Math.min(img.data[i],img.data[i+1],img.data[i+2])<220)ink++;
  }
  // Source markings exist, not proof of legal numeric distances or alignment.
  const available=visible>=45&&visible<0.85*KARAM_SAMPLE*KARAM_SAMPLE&&ink>=30;
  karamCache.delete(gisCode);
  karamCache.set(gisCode,{available,until:Date.now()+5*60_000});
  if(karamCache.size>80)karamCache.delete(karamCache.keys().next().value!);
  return available;
}
