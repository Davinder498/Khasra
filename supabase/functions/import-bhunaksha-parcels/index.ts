import {createClient} from "npm:@supabase/supabase-js@2.118.0";
import {parseBackupInventory} from "./inventory.ts";

type DB = ReturnType<typeof createClient>;
type Control = {village_id:string;enabled:boolean;auto_advance:boolean;phase:string;inventory_count:number|null;pilot_max_details:number;max_requests_per_run:number};
const now=()=>new Date().toISOString();
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
const describe=(e:unknown):string=>{
 if(e instanceof Error)return e.message.slice(0,550);
 if(e&&typeof e==="object"){
  const x=e as Record<string,unknown>;
  const parts=["code","message","details","hint"].filter(k=>typeof x[k]==="string"&&String(x[k]).trim()).map(k=>k+"="+String(x[k]));
  if(parts.length)return parts.join(" | ").replace(/\s+/g," ").slice(0,550);
  try{return JSON.stringify(e).slice(0,550)}catch{return "Unserializable error"}
 }
 return String(e).slice(0,550);
};
async function upstream(endpoint:"getMapPlots"|"getPlotInfo",giscode:string,plot?:{source_plot_id:string;plot_no_raw:string}){
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
 try{
  const body=new URLSearchParams({state:"03",giscode});
  if(plot){body.set("plotid",plot.source_plot_id);body.set("plotno",plot.plot_no_raw)}
  const response=await fetch("https://gisbhunaksha.punjab.gov.in/rest/MapInfo/"+endpoint,{
   method:"POST",headers:{"content-type":"application/x-www-form-urlencoded","accept":"application/json"},body,signal:controller.signal
  });
  if(!response.ok)throw new Error("Source HTTP "+response.status);
  const raw=await response.text();
  if(!raw.trim()||raw.length>2000000)throw new Error("Source empty or oversized");
  try{return JSON.parse(raw)}catch{throw new Error("Source invalid JSON")}
 }finally{clearTimeout(timer)}
}
async function updateQueue(db:DB,villageId:string,patch:Record<string,unknown>){
 const {error}=await db.from("parcel_village_queue").update({...patch,last_checked_at:now(),updated_at:now()}).eq("village_id",villageId);
 if(error)throw error;
}
async function updateControl(db:DB,patch:Record<string,unknown>){
 const {error}=await db.from("parcel_import_control").update({...patch,last_run_at:now()}).eq("id",true);
 if(error)throw error;
}
async function countStatus(db:DB,villageId:string,status:string){
 const {count,error}=await db.from("parcel_import_inventory").select("source_plot_id",{count:"exact",head:true}).eq("village_id",villageId).eq("status",status);
 if(error)throw error;return count??0;
}
async function sourceError(db:DB,c:Control,reason:string,global:boolean){
 const {data:q,error}=await db.from("parcel_village_queue").select("failure_count").eq("village_id",c.village_id).single();
 if(error)throw error;
 const attempts=(q?.failure_count??0)+1;
 const quarantined=global||attempts>=3;
 await updateQueue(db,c.village_id,{
   status:global?"blocked":quarantined?"review":"running",
   failure_count:attempts,last_error:reason,
   next_attempt_at:new Date(Date.now()+Math.min(3600000,600000*Math.pow(2,attempts-1))).toISOString()
 });
 if(global)await updateControl(db,{enabled:false,phase:"review",last_error:reason});
 else if(quarantined)await updateControl(db,{enabled:c.auto_advance,phase:"review",last_error:reason});
 else await updateControl(db,{last_error:reason});
 return json({status:global?"globally_paused":quarantined?"village_needs_review":"retry_later",error:reason,village_id:c.village_id,attempts},global?503:200);
}
async function reconcile(db:DB,c:Control){
 const {data,error}=await db.from("parcel_village_reconciliation")
  .select("inventoried_features,import_done,import_queued,import_failed,import_unresolved,stored_features,valid_geometries,plot_identity_mismatches,ready_for_source_review")
  .eq("village_id",c.village_id).single();
 if(error||!data)throw error||new Error("Missing reconciliation row");
 const geometryReady=data.ready_for_source_review===true&&data.inventoried_features===c.inventory_count;
 // Core completion is distinct from geometry-only completeness; original LENGTH_KRM
 // numeric source contract is unverified, so never auto-advance based on polygon count.
 const {data:core,error:coreError}=await db.from("village_core_import_audit")
  .select("fully_resolved_core,measurement_contract_status,owner_source_errors,original_measurements_present")
  .eq("village_id",c.village_id).maybeSingle();
 if(coreError)throw coreError;
 const ready=geometryReady&&core?.fully_resolved_core===true&&core?.measurement_contract_status==="structured_verified";
 const reason=!geometryReady?"Reconciliation mismatch (inventory/stored/geometry/source IDs)"
  :"Core ownership/measurement source validation is pending; district advance blocked";
 await updateQueue(db,c.village_id,{
  status:ready?"complete":"review",completed_at:ready?now():null,
  last_error:ready?null:reason
 });
 await updateControl(db,{phase:ready?"complete":"review",enabled:ready?c.enabled:c.auto_advance,last_error:ready?null:reason});
 return json({status:ready?"village_core_complete":"village_core_review_required",village_id:c.village_id,
   geometry_ready:geometryReady,core_ready:ready,reconciliation:data,core});
}
async function work(db:DB,c:Control,leaseToken:string){
 const {data:village,error:vErr}=await db.from("villages").select("id,gis_code,district_code").eq("id",c.village_id).single();
 if(vErr||!village)throw vErr||new Error("Village missing");
 // District isolation: do not allow old statewide or Jalandhar imports to resume.
 const {data:activeDistricts,error:districtError}=await db.from("district_core_import_plan")
  .select("district_code").eq("is_active",true);
 if(districtError)throw districtError;
 if(activeDistricts?.length!==1||activeDistricts[0].district_code!==village.district_code)
  throw new Error("District isolation violation: exactly one matching active district required");
 const {count:runningCount,error:runningErr}=await db.from("parcel_village_queue")
  .select("village_id",{count:"exact",head:true}).eq("status","running");
 if(runningErr)throw runningErr;
 if((runningCount??0)>1)throw new Error("Village isolation violation: more than one running village");
 // STRICT ELIGIBILITY: completed depth-5 GIS-code import from the separate village Cron.
 const {data:node,error:nErr}=await db.from("bhunaksha_import_nodes").select("gis_code")
  .eq("depth",5).eq("status","done").eq("gis_code",village.gis_code).limit(1);
 if(nErr)throw nErr;
 if(!node?.length)return sourceError(db,c,"Village missing from completed GIS-code importer",false);
 const {data:queue,error:qErr}=await db.from("parcel_village_queue").select("status,next_attempt_at").eq("village_id",c.village_id).single();
 if(qErr||queue?.status!=="running")throw qErr||new Error("Village is not marked running in queue");
 if(queue.next_attempt_at&&new Date(queue.next_attempt_at).getTime()>Date.now())return json({status:"retry_delay",village_id:c.village_id});
 if(c.phase==="inventory"){
  try{
   const data=await upstream("getMapPlots",village.gis_code);
   const rows=parseBackupInventory(data).map(row=>({village_id:c.village_id,...row}));
   for(let i=0;i<rows.length;i+=150){
    const {error}=await db.from("parcel_import_inventory").upsert(rows.slice(i,i+150),{onConflict:"village_id,source_plot_id",ignoreDuplicates:true});
    if(error)throw error;
   }
   const {count,error}=await db.from("parcel_import_inventory").select("*",{count:"exact",head:true}).eq("village_id",c.village_id);
   if(error||count!==rows.length)throw error||new Error("Inventory count mismatch");
   await updateQueue(db,c.village_id,{source_inventory_count:rows.length,failure_count:0,last_error:null});
   await updateControl(db,{phase:"details",inventory_count:rows.length,last_error:null});
   return json({status:"inventory_saved",village_id:c.village_id,source_features:rows.length});
  }catch(e){
   const message="inventory: "+describe(e);
   // Defer only an exact empty source inventory, under the existing lease.
   // All other failures, rate limits and the third attempt use the existing path.
   if(message==="inventory: Inventory contains zero source features; availability unconfirmed"&&!c.auto_advance){
    const {data:attempts,error:deferError}=await db.rpc("kisaan_defer_empty_inventory",{p_village_id:c.village_id,p_token:leaseToken});
    if(deferError)throw deferError;
    if(typeof attempts==="number"&&(attempts===1||attempts===2))
     return json({status:"empty_inventory_deferred",village_id:c.village_id,attempts,retry_after_minutes:attempts===1?10:20});
   }
   return sourceError(db,c,message,/Source HTTP (401|403|429)/.test(message)||/code=42501/.test(message));
  }
 }
 if(c.phase!=="details")return json({status:"phase_not_ready",phase:c.phase});
 const [done,failed,waiting]=await Promise.all([countStatus(db,c.village_id,"done"),countStatus(db,c.village_id,"failed"),countStatus(db,c.village_id,"queued")]);
 if(failed>0){
  await updateQueue(db,c.village_id,{status:"review",last_error:"Unresolved source feature failures"});
  await updateControl(db,{enabled:c.auto_advance,phase:"review",last_error:"Unresolved source feature failures"});
  return json({status:"village_needs_review",failed,village_id:c.village_id});
 }
 if(waiting===0)return reconcile(db,c);
 if(!c.auto_advance&&done>=c.pilot_max_details){
  await updateQueue(db,c.village_id,{status:"review"});
  await updateControl(db,{enabled:false,phase:"review"});
  return json({status:"pilot_limit_reached",done,village_id:c.village_id});
 }
 const workStartedAt=Date.now();
 // Bounded batches: max two concurrent upstream calls, 26s source budget, 45s Cron timeout.
 const limit=Math.min(Math.max(1,c.max_requests_per_run),c.auto_advance?25:Math.max(0,c.pilot_max_details-done));
 const {data:items,error:itemsErr}=await db.from("parcel_import_inventory")
  .select("source_plot_id,plot_no_raw,attempts").eq("village_id",c.village_id).eq("status","queued")
  .lte("next_attempt_at",now()).order("source_ordinal").limit(limit);
 if(itemsErr)throw itemsErr;
 let saved=0;
 let permissionError:string|null=null,reviewError:string|null=null,throttleError:string|null=null;
 const selected=items||[];
 for(let start=0;start<selected.length;start+=2){
  if(Date.now()-workStartedAt>32000)break;
  const outcomes=await Promise.allSettled(selected.slice(start,start+2).map(async(item)=>{
   let stage="source_request";
   try{
    const data=await upstream("getPlotInfo",village.gis_code,item);
    stage="source_validation";
    if(!data||data.plotid!==item.source_plot_id||typeof data.the_geom!=="string"||!data.the_geom.startsWith("MULTIPOLYGON"))
     throw new Error("Mismatched plot ID or absent MULTIPOLYGON");
    const row={village_id:c.village_id,source_plot_id:item.source_plot_id,plot_no_raw:item.plot_no_raw,
     geometry_wkt_raw:data.the_geom,area_raw:data.area==null?null:String(data.area),
     map_area_raw:data.map_area==null?null:String(data.map_area),
     formatted_area_raw:(data.formatedArea??data.area_formatted)==null?null:String(data.formatedArea??data.area_formatted),
     source_data:data,source_checked_at:now(),record_status:"unverified"};
    stage="parcel_atomic_checkpoint";
    const {error:saveErr}=await db.rpc("kisaan_parcel_save_and_checkpoint",{p_row:row,p_attempts:item.attempts,p_token:leaseToken});
    if(saveErr)throw saveErr;
    saved++;
   }catch(e){
    // A stale lease, stale checkpoint or unavailable RPC is not a source parcel failure.
    // Stop the run instead of advancing attempts or quarantining the village.
    if(stage==="parcel_atomic_checkpoint"&&["55000","PGRST202","42883"].includes(String((e as {code?:string})?.code)))throw e;
    const message=(stage+": "+describe(e)).slice(0,700);
    const blocked=/Source HTTP (401|403)/.test(message)||/code=(42501|42P01)/.test(message);
    const throttled=/Source HTTP (429|500|502|503|504)/.test(message);
    const exhausted=!throttled&&item.attempts>=2;
    const {error:errWrite}=await db.from("parcel_import_inventory").update({
     status:blocked||exhausted?"failed":"queued",
     attempts:item.attempts+(throttled?0:1),last_error:message,
     next_attempt_at:new Date(Date.now()+(throttled?900000:600000)).toISOString()
    }).eq("village_id",c.village_id).eq("source_plot_id",item.source_plot_id);
    if(errWrite)throw errWrite;
    if(blocked)permissionError=message;
    else if(throttled)throttleError=message;
    else if(exhausted)reviewError=message;
   }
  }));
  const rejected=outcomes.find(x=>x.status==="rejected");
  if(rejected?.status==="rejected")throw rejected.reason;
  // All in-flight parcels checkpointed before transitions or backoff.
  if(permissionError){
   await updateQueue(db,c.village_id,{status:"blocked",last_error:permissionError});
   await updateControl(db,{enabled:false,phase:"review",last_error:permissionError});
   return json({status:"globally_paused",village_id:c.village_id,error:permissionError,saved_this_run:saved},503);
  }
  if(reviewError){
   await updateQueue(db,c.village_id,{status:"review",last_error:reviewError});
   await updateControl(db,{enabled:c.auto_advance,phase:"review",last_error:reviewError});
   return json({status:"village_needs_review",village_id:c.village_id,error:reviewError,saved_this_run:saved});
  }
  if(throttleError){
   // 429 means source cooldown, not corrupt inventory or permanently failed village.
   await updateQueue(db,c.village_id,{last_error:throttleError,next_attempt_at:new Date(Date.now()+900000).toISOString()});
   await updateControl(db,{last_error:throttleError});
   return json({status:"source_backoff",village_id:c.village_id,saved_this_run:saved,retry_after_minutes:15});
  }
  if(start+2<selected.length)await new Promise(resolve=>setTimeout(resolve,1000));
 }
 const newDone=done+saved;
 if(newDone>=c.inventory_count!){
  const {data:updated,error}=await db.from("parcel_import_control").select("*").eq("id",true).single();
  if(error)throw error;
  return reconcile(db,updated as Control);
 }
 if(!c.auto_advance&&newDone>=c.pilot_max_details){
  await updateQueue(db,c.village_id,{status:"review"});
  await updateControl(db,{enabled:false,phase:"review"});
  return json({status:"pilot_ready_for_review",saved_this_run:saved,total_saved:newDone,inventory:c.inventory_count});
 }
 await updateControl(db,{last_error:null});
 return json({status:items?.length?"progress":"waiting_retry",village_id:c.village_id,saved_this_run:saved,total_saved:newDone,inventory:c.inventory_count});
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return json({error:"Project configuration"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64)return json({error:"Unauthorized"},401);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const {data:auth,error:authError}=await db.from("bhunaksha_import_control").select("shared_token_sha256").eq("id",true).single();
 if(authError||auth?.shared_token_sha256!==digest)return json({error:"Unauthorized"},401);
 const {data:initial,error:initError}=await db.from("parcel_import_control").select("*").eq("id",true).single();
 if(initError||!initial)return json({error:"Control unavailable"},503);
 if(!initial.enabled)return json({status:"paused"});
 const leaseToken=crypto.randomUUID();
 const {data:locked,error:leaseError}=await db.rpc("kisaan_parcel_acquire_run",{p_token:leaseToken});
 if(leaseError)return json({error:"Unable to acquire run lease: "+describe(leaseError)},503);
 if(!locked)return json({status:"already_running"});
 try{
  let c=initial as Control;
  if(c.auto_advance&&["review","complete"].includes(c.phase)){
   const {data:next,error:pickError}=await db.rpc("kisaan_parcel_claim_next_village");
   if(pickError)throw pickError;
   if(!next?.length)return json({status:"idle_waiting_for_resolved_villages"});
   const {data:current,error:readError}=await db.from("parcel_import_control").select("*").eq("id",true).single();
   if(readError||!current)throw readError||new Error("Missing new village control");
   c=current as Control;
  }
  return await work(db,c,leaseToken);
 }catch(e){
  const msg="worker: "+describe(e);
  await db.from("parcel_import_control").update({enabled:false,last_error:msg,last_run_at:now()}).eq("id",true).eq("lease_token",leaseToken);
  return json({status:"worker_stopped",error:msg},503);
 }finally{
  await db.rpc("kisaan_parcel_release_run",{p_token:leaseToken});
 }
});
