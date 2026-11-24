import {PNG} from 'pngjs';
import {createHash} from 'node:crypto';
export const GIS='0808904533628011';
export const BUCKET='khasra-private-map-backup';
export const SIZE=1024;
export const MAX_BYTES=2_000_000;
export const LAYERS=['VILLAGE_MAP','LENGTH_KRM'];
export function pilotBounds(value){
 if(!Array.isArray(value)||value.length!==4||!value.every(Number.isFinite))throw Error('Missing source bounds');
 const [w,s,e,n]=value;
 if(w<75.17||e>75.19||s<31.95||n>31.98||w>=e||s>=n)throw Error('Pilot bounds outside reviewed village');
 return value.slice();
}
export function windows(bounds){
 const [w,s,e,n]=pilotBounds(bounds),x=(w+e)/2,y=(s+n)/2;
 return [{id:'overview',bounds:[w,s,e,n]},{id:'southwest',bounds:[w,s,x,y]}];
}
export function sourceUrl(layer,bounds){
 if(!LAYERS.includes(layer))throw Error('Unsupported backup layer');
 const extent=pilotBounds(bounds);
 const u=new URL('https://gisbhunaksha.punjab.gov.in/WMS');
 const overlay=layer==='LENGTH_KRM';
 for(const [k,v] of Object.entries({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',FORMAT:'image/png',TRANSPARENT:'true',
 LAYERS:overlay?'OVERLAY_LAYER':'VILLAGE_MAP',STYLES:overlay?'OVERLAY_LAYER':'VILLAGE_MAP',
 ...(overlay?{overlay_codes:'c8JskKkQTvyWcMpKwtkg0Q,'}:{}),state:'03',gis_code:GIS,SRS:'EPSG:4326',
 BBOX:extent.join(','),WIDTH:String(SIZE),HEIGHT:String(SIZE)}))u.searchParams.set(k,v);
 return u;
}
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export function validatePng(bytes){
 if(bytes.length<33||bytes.length>MAX_BYTES||!Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid PNG size/signature');
 const input=Buffer.from(bytes);
 if(input.readUInt32BE(8)!==13||input.toString('ascii',12,16)!=='IHDR'||input.readUInt32BE(16)!==SIZE||input.readUInt32BE(20)!==SIZE)throw Error('Unexpected PNG dimensions');
 // Header and expected dimensions bounded before decoding. Reject empty or single-color images.
 const decoded=PNG.sync.read(input,{checkCRC:true});
 let drawn=0,first=null,variation=false;
 for(let i=0;i<decoded.data.length;i+=4){
  if(decoded.data[i+3]===0)continue;
  drawn++;
  const color=decoded.data.readUInt32BE(i);
  if(first===null)first=color;else if(first!==color)variation=true;
 }
 // Transparent background plus one ink color is a valid map; opaque single-color fill is not.
 if(drawn<10||(drawn===SIZE*SIZE&&!variation))throw Error('Blank or uniform map image');
 return {sha256:sha256(input),bytes:input.length,drawnPixels:drawn};
}
export async function fetchOriginal(layer,bounds,fetcher=fetch){
 const response=await fetcher(sourceUrl(layer,bounds),{redirect:'error',signal:AbortSignal.timeout(22000)});
 if(!response.ok)throw Error('Source HTTP '+response.status);
 if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='image/png')throw Error('Source is not PNG');
 if(Number(response.headers.get('content-length'))>MAX_BYTES)throw Error('Source image too large');
 if(!response.body)throw Error('Missing source image');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES)throw Error('Source image too large');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=Buffer.concat(chunks,size);
 return {bytes,...validatePng(bytes)};
}
