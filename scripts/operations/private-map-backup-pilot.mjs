// Manual private pilot only: no Cron, no public routes, no owner data.
import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
import {GIS,BUCKET,SIZE,MAX_BYTES,LAYERS,windows,fetchOriginal,sha256} from './private-map-backup-contract.mjs';
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const rights=process.env.KHASRA_MAP_ARCHIVE_PERMISSION_REF?.trim();
if(process.argv.length!==2||!rights||rights.length>200||process.env.KHASRA_MAP_ARCHIVE_APPROVED!=='yes')throw Error('Document dataset-specific permission for archival first; pilot disabled');
if(url!=='https://vyszgrzpkdjrdmhizqyr.supabase.co'||!key)throw Error('Dedicated Khasra project credentials required');
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const {data:v,error}=await db.from('villages').select('id,gis_code,geographic_bounds,district_code').eq('gis_code',GIS).eq('district_code','08').eq('map_status','raster_verified').single();
if(error||!v)throw Error('Reviewed pilot village missing');
const plan=windows(v.geographic_bounds);
const {data:buckets,error:listError}=await db.storage.listBuckets();
if(listError)throw Error('Cannot list storage buckets');
const existing=buckets.find(b=>b.id===BUCKET);
if(!existing){const {error}=await db.storage.createBucket(BUCKET,{public:false,fileSizeLimit:MAX_BYTES,allowedMimeTypes:['image/png']});if(error)throw Error('Private bucket creation failed');}
const {data:bucket,error:bucketError}=await db.storage.getBucket(BUCKET);
if(bucketError||!bucket||bucket.public!==false||bucket.file_size_limit!==MAX_BYTES||!Array.isArray(bucket.allowed_mime_types)||bucket.allowed_mime_types.length!==1||bucket.allowed_mime_types[0]!=='image/png')throw Error('Private restricted bucket required');
const run=randomUUID(),rows=[];let total=0;
for(const window of plan){
 for(const layer of LAYERS){
  const data=await fetchOriginal(layer,window.bounds);
  const path=[GIS,run,window.id,layer+'.png'].join('/');
  const {error:writeError}=await db.storage.from(BUCKET).upload(path,data.bytes,{contentType:'image/png',upsert:false});
  if(writeError)throw Error('Storage upload failed; pilot run '+run);
  const {data:copy,error:readError}=await db.storage.from(BUCKET).download(path);
  if(readError||!copy||sha256(Buffer.from(await copy.arrayBuffer()))!==data.sha256)throw Error('Storage readback mismatch; pilot run '+run);
  rows.push({village_id:v.id,layer_code:layer,storage_bucket:BUCKET,storage_path:path,source_hash:data.sha256,captured_at:new Date().toISOString(),current_asset:false,metadata:{pilot:true,run,window:window.id,bounds:window.bounds,crs:'EPSG:4326',width:SIZE,height:SIZE,bytes:data.bytes.length,drawn_pixels:data.drawnPixels,source:'Punjab BhuNaksha WMS 1.1.1',permission_ref:rights,readback_verified:true,visual_review:'pending'}});
  total+=data.bytes.length;
  await new Promise(resolve=>setTimeout(resolve,1500));
 }
}
const {error:saveError}=await db.from('map_assets').insert(rows);
if(saveError)throw Error('Manifest not committed; inspect private orphan files for pilot run '+run);
console.log(JSON.stringify({status:'private_pilot_saved',gis:GIS,run,images:rows.length,bytes:total,visual_review:'pending',full_village_detail_coverage:false}));
