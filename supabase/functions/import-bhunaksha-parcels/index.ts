import {createClient} from "npm:@supabase/supabase-js@2.118.0";
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store"}});
const describeError=(err:unknown):string=>{
 if(err instanceof Error)return err.message.slice(0,650);
 if(err!==null&&typeof err==="object"){
  const e=err as Record<string,unknown>;
  const diagnostic=["code","message","details","hint"].filter(k=>typeof e[k]==="string"&&String(e[k]).trim()).map(k=>k+"="+String(e[k]));
  if(diagnostic.length)return diagnostic.join(" | ").replace(/\s+/g," ").slice(0,650);
  try{return JSON.stringify(err).slice(0,650)}catch{return "Unserializable error"}
 }
 return String(err).slice(0,650);
};
async function upstream(endpoint:string,params:Record<string,string>){
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch("https://gisbhunaksha.punjab.gov.in/rest/MapInfo/"+endpoint,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded","accept":"application/json"},body:new URLSearchParams(params),signal:controller.signal});
 if(!r.ok)throw Error("Source HTTP "+r.status); const raw=await r.text();if(!raw.trim()||raw.length>2000000)throw Error("Source empty or oversized");return JSON.parse(raw)}finally{clearTimeout(timer)}
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return respond({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return respond({error:"Invalid project configuration"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:auth}=await db.from("bhunaksha_import_control").select("shared_token_sha256").eq("id",true).single();
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64||!auth)return respond({error:"Unauthorized"},401);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(v=>v.toString(16).padStart(2,"0")).join("");
 if(hash!==auth.shared_token_sha256)return respond({error:"Unauthorized"},401);
 const {data:cfg,error:cfgErr}=await db.from("parcel_import_control").select("*").eq("id",true).single();
 if(cfgErr||!cfg)return respond({error:"Control missing"},503);
 if(!cfg.enabled)return respond({status:"paused"});
 const {data:village,error:vErr}=await db.from("villages").select("gis_code,id,map_status,published").eq("id",cfg.village_id).single();
 const supportedPilotVillages=new Set(["0100101009030352","0808904533628011"]);
 if(vErr||!village||!supportedPilotVillages.has(village.gis_code)||
    village.map_status!=="raster_verified"||village.published!==true){
   return respond({error:"Village not approved for parcel pilot"},503);
 }
 const {data:queue,error:queueErr}=await db.from("parcel_village_queue").select("status").eq("village_id",village.id).single();
 if(queueErr||queue?.status!=="running")return respond({error:"Village not active in parcel queue"},503);
 try{
  if(cfg.phase==="inventory"){
   const data=await upstream("getMapPlots",{state:"03",giscode:village.gis_code});
   if(!data||!Array.isArray(data.id)||!Array.isArray(data.kide)||data.id.length!==data.kide.length||data.id.length<1||data.id.length>30000||new Set(data.id).size!==data.id.length)throw Error("Invalid plot inventory shape");
   const rows=data.id.map((id:unknown,i:number)=>{
     if(typeof id!=="string"||!id||typeof data.kide[i]!=="string")throw Error("Invalid inventory entry");
     return {village_id:village.id,source_plot_id:id,plot_no_raw:data.kide[i],source_ordinal:i+1};
   });
   // The importer stages the complete verified inventory before any detail requests.
   for(let i=0;i<rows.length;i+=100){const {error}=await db.from("parcel_import_inventory").upsert(rows.slice(i,i+100),{onConflict:"village_id,source_plot_id",ignoreDuplicates:true});if(error)throw error}
   const {count,error}=await db.from("parcel_import_inventory").select("*",{count:"exact",head:true}).eq("village_id",village.id);
   if(error||count!==rows.length)throw Error("Inventory count mismatch");
   const {error:updateError}=await db.from("parcel_import_control").update({phase:"details",inventory_count:rows.length,last_error:null,last_run_at:new Date().toISOString()}).eq("id",true);
   if(updateError)throw updateError;
   await db.from("parcel_village_queue").update({source_inventory_count:rows.length,last_checked_at:new Date().toISOString()}).eq("village_id",village.id).eq("status","running");
   return respond({status:"inventory_saved",source_features:rows.length});
  }
  if(cfg.phase!=="details")return respond({status:"paused_phase",phase:cfg.phase});
  const {count:done,error:countError}=await db.from("parcel_import_inventory").select("*",{count:"exact",head:true}).eq("village_id",village.id).eq("status","done");
  if(countError)throw countError;
  if((done||0)>=cfg.pilot_max_details){
   await db.from("parcel_import_control").update({enabled:false,phase:"review",last_run_at:new Date().toISOString()}).eq("id",true);
   await db.from("parcel_village_queue").update({status:"review",last_checked_at:new Date().toISOString()}).eq("village_id",village.id);
   return respond({status:"pilot_limit_reached",done});
  }
  const {data:queued,error:queueError}=await db.from("parcel_import_inventory").select("source_plot_id,plot_no_raw,attempts").eq("village_id",village.id).eq("status","queued").lte("next_attempt_at",new Date().toISOString()).order("source_ordinal").limit(Math.min(cfg.max_requests_per_run,cfg.pilot_max_details-(done||0)));
  if(queueError)throw queueError;
  let success=0;
  for(const item of queued||[]){
   let stage="request";
   try{
    const data=await upstream("getPlotInfo",{state:"03",giscode:village.gis_code,plotid:item.source_plot_id,plotno:item.plot_no_raw});
    if(!data||data.plotid!==item.source_plot_id||typeof data.the_geom!=="string"||!data.the_geom.startsWith("MULTIPOLYGON"))throw Error("Plot ID or geometry mismatch");
    stage="payload_validation";
    const row={village_id:village.id,source_plot_id:item.source_plot_id,plot_no_raw:item.plot_no_raw,geometry_wkt_raw:data.the_geom,area_raw:data.area==null?null:String(data.area),map_area_raw:data.map_area==null?null:String(data.map_area),formatted_area_raw:data.area_formatted==null?null:String(data.area_formatted),source_data:data,source_checked_at:new Date().toISOString(),record_status:"unverified"};
    stage="parcel_upsert";
    const {error:writeError}=await db.from("parcels").upsert(row,{onConflict:"village_id,source_plot_id"});
    if(writeError)throw writeError;
    stage="checkpoint_update";
    const {error:doneError}=await db.from("parcel_import_inventory").update({status:"done",attempts:item.attempts+1,source_checked_at:new Date().toISOString(),last_error:null}).eq("village_id",village.id).eq("source_plot_id",item.source_plot_id);
    if(doneError)throw doneError;
    success++;
   }catch(e){
    const message=(stage+": "+describeError(e)).slice(0,700);
    const blocked=/Source HTTP (401|403|429)/.test(message);
    const exhausted=item.attempts>=2;
    await db.from("parcel_import_inventory").update({status:blocked||exhausted?"failed":"queued",attempts:item.attempts+1,last_error:message,next_attempt_at:new Date(Date.now()+600000).toISOString()}).eq("village_id",village.id).eq("source_plot_id",item.source_plot_id);
    if(blocked){await db.from("parcel_import_control").update({enabled:false,last_error:message,last_run_at:new Date().toISOString()}).eq("id",true);return respond({status:blocked?"source_blocked":"review_required",error:message},503)}
   }
   await new Promise(resolve=>setTimeout(resolve,1500));
  }
  const newDone=(done||0)+success,review=newDone>=cfg.pilot_max_details;
  await db.from("parcel_import_control").update({enabled:!review,phase:review?"review":"details",last_run_at:new Date().toISOString()}).eq("id",true);
  if(review)await db.from("parcel_village_queue").update({status:"review",last_checked_at:new Date().toISOString()}).eq("village_id",village.id);
  return respond({status:review?"pilot_ready_for_review":"progress",saved_this_run:success,total_saved:newDone,inventory:cfg.inventory_count});
 }catch(e){
  const msg=("worker: "+describeError(e)).slice(0,700);
  await db.from("parcel_import_control").update({enabled:false,last_error:msg,last_run_at:new Date().toISOString()}).eq("id",true);
  return respond({status:"stopped",error:msg},503);
 }
});
