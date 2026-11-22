// Strict, read-only Punjab Bhunaksha map probe. No Supabase credentials and no publication.
import { PNG } from 'pngjs';

export const PUNJAB_ORIGIN = 'https://gisbhunaksha.punjab.gov.in';
const pngSignature = [137,80,78,71,13,10,26,10];
const MAX_BYTES = 2_000_000;
export const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export class SourcePause extends Error {
  constructor(status) { super(`Source returned HTTP ${status}; stop the pilot rather than retrying.`); this.name='SourcePause'; this.status=status; }
}
async function request(fetchImpl,url,options={}) {
  const response=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(25_000)});
  if(response.status===403 || response.status===429)throw new SourcePause(response.status);
  return response;
}
function boundedBytes(response) {
  const size=Number(response.headers.get('content-length'));
  if(Number.isFinite(size) && size>MAX_BYTES)throw new Error('Source response too large');
  return response.arrayBuffer().then(bytes=>{
    if(bytes.byteLength>MAX_BYTES)throw new Error('Source response too large');
    return new Uint8Array(bytes);
  });
}
export function validateGeographicExtent(json,gisCode) {
  const bounds=[json?.xmin,json?.ymin,json?.xmax,json?.ymax];
  if(json?.gisCode!==gisCode || bounds.some(v=>typeof v!=='number'||!Number.isFinite(v)) ||
    bounds[0]>=bounds[2] || bounds[1]>=bounds[3] ||
    bounds[0]<73 || bounds[2]>79 || bounds[1]<28 || bounds[3]>35)
    throw new Error('missing, invalid, or mismatched Punjab geographic extent');
  return bounds;
}
export function centerTile(bounds,z=16) {
  const n=2**z;
  const lon=(bounds[0]+bounds[2])/2,lat=(bounds[1]+bounds[3])/2;
  const x=Math.floor((lon+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n);
  const north=(v)=>Math.atan(Math.sinh(Math.PI*(1-2*v/n)))*180/Math.PI;
  return {z,x,y,bounds:[x/n*360-180,north(y+1),(x+1)/n*360-180,north(y)]};
}
export function inspectPng(bytes,expectedSize) {
  if(bytes.length<24||!pngSignature.every((byte,i)=>bytes[i]===byte))throw new Error('invalid PNG signature');
  // Check PNG IHDR before decoding, so a tiny compressed image cannot request huge allocations.
  const hdr=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(hdr.readUInt32BE(16)!==expectedSize||hdr.readUInt32BE(20)!==expectedSize)
    throw new Error('unexpected PNG size');
  const png=PNG.sync.read(hdr);
  if(png.width!==expectedSize||png.height!==expectedSize)throw new Error('unexpected PNG size');
  let nontransparent=0,dark=0,nonwhite=0;
  for(let i=0;i<png.data.length;i+=4){
    const r=png.data[i],g=png.data[i+1],b=png.data[i+2],a=png.data[i+3];
    if(!a)continue;
    nontransparent++;
    if(Math.min(r,g,b)<120)dark++;
    if(Math.min(r,g,b)<230)nonwhite++;
  }
  return {width:png.width,height:png.height,nontransparent,dark,nonwhite,
    likelyDrawing:dark>=40&&nonwhite>=100};
}
async function getImage(fetchImpl,params,size) {
  const url=new URL(PUNJAB_ORIGIN+'/WMS');
  for(const [key,value] of Object.entries({
    SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',
    TRANSPARENT:'true',LAYERS:'VILLAGE_MAP',STYLES:'VILLAGE_MAP',
    state:'03',gis_code:params.gisCode,SRS:'EPSG:4326',BBOX:params.bounds.join(','),
    WIDTH:String(size),HEIGHT:String(size),
  }))url.searchParams.set(key,value);
  const response=await request(fetchImpl,url.toString());
  if(!response.ok||response.headers.get('content-type')?.split(';')[0].toLowerCase().trim()!=='image/png')
    throw new Error(`map image unavailable: HTTP ${response.status}`);
  const bytes=await boundedBytes(response);
  const metrics=inspectPng(bytes,size);
  return {bytes,metrics};
}
export async function probeVillage(entry,{fetchImpl=fetch,sleep=pause,pauseMs=1700}={}) {
  if(!/^08\d{13,15}$/.test(entry.gisCode)||!/^\d{3}$/.test(entry.tehsilCode))
    throw new Error('manifest identity must be a Gurdaspur Bhunaksha source path');
  const observedAt=new Date().toISOString();
  const base={gisCode:entry.gisCode,villageCode:entry.villageCode,sourceLabel:entry.label,
    tehsilCode:entry.tehsilCode,observedAt};
  try{
    const response=await request(fetchImpl,PUNJAB_ORIGIN+'/rest/MapInfo/getVVVVExtentGeoref',{
      method:'POST',body:new URLSearchParams({state:'03',giscode:entry.gisCode,srs:'4326'}),
      headers:{'content-type':'application/x-www-form-urlencoded'},
    });
    if(!response.ok||!response.headers.get('content-type')?.toLowerCase().includes('json'))
      return {result:{...base,status:'source_error',reason:`extent HTTP ${response.status} or invalid content type`}};
    const json=await response.json();
    let bounds;
    try{bounds=validateGeographicExtent(json,entry.gisCode)}
    catch(e){return {result:{...base,status:'no_valid_extent',reason:e.message}};}
    await sleep(pauseMs);
    const full=await getImage(fetchImpl,{gisCode:entry.gisCode,bounds},512);
    await sleep(pauseMs);
    const xyz=centerTile(bounds);
    const center=await getImage(fetchImpl,{gisCode:entry.gisCode,bounds:xyz.bounds},256);
    const candidate=full.metrics.likelyDrawing && center.metrics.likelyDrawing;
    return {
      result:{...base,status:candidate?'visual_review_required':'pixel_review_required',
        geographicBounds:bounds,fullImage:full.metrics,centerTile:center.metrics,
        tileXYZ:{z:xyz.z,x:xyz.x,y:xyz.y},
        note:'PNG pixel metrics do not establish genuine cadastral lines, correct village identity, georeferencing, or publication approval.'},
      fullBytes:full.bytes,tileBytes:center.bytes,
    };
  }catch(e){
    if(e instanceof SourcePause)throw e;
    return {result:{...base,status:'source_error',reason:e instanceof Error?
      (e.name==='TimeoutError'?'request timeout':e.message.slice(0,150)):'unknown source failure'}};
  }
}
