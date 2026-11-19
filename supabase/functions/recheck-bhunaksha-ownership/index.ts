import {createClient} from "npm:@supabase/supabase-js@2.118.0";
const VILLAGE_ID="565eb9e2-e822-4a13-826a-fdac55f6a2d5",GIS_CODE="0808904533628011";
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return json({error:"Project config"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64)return json({error:"Unauthorized"},401);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const {data:auth,error:authError}=await db.from("bhunaksha_import_control").select("shared_token_sha256").eq("id",true).single();
 if(authError||auth?.shared_token_sha256!==digest)return json({error:"Unauthorized"},401);
 const {data:plan,error:planErr}=await db.from("district_core_import_plan")
  .select("reference_village_id,is_active,advance_enabled").eq("district_code","08").single();
 if(planErr||!plan?.is_active||plan.reference_village_id!==VILLAGE_ID||plan.advance_enabled)
  return json({error:"Pilot not isolated"},409);
 const {data:rows,error:pickErr}=await db.from("parcel_core_ownership_recheck")
  .select("parcel_id,attempts").eq("village_id",VILLAGE_ID).eq("status","pending")
  .lte("next_attempt_at",new Date().toISOString()).order("created_at").limit(10);
 if(pickErr)return json({error:"Retry queue error"},503);
 if(!rows?.length)return json({status:"no_pending_records"});
 const {data:parcels,error:parcelErr}=await db.from("parcels").select("id,source_plot_id,plot_no_raw,source_data")
  .eq("village_id",VILLAGE_ID).in("id",rows.map(r=>r.parcel_id));
 if(parcelErr||parcels?.length!==rows.length)return json({error:"Parcel selection mismatch"},503);
 const byId=new Map((parcels||[]).map(p=>[p.id,p]));
 const counts={retrieved:0,source_empty:0,source_error:0,blocked:0};
 let halt=false,started=Date.now();
 for(let i=0;i<rows.length&&!halt;i+=2){
  if(Date.now()-started>30000)break;
  const results=await Promise.allSettled(rows.slice(i,i+2).map(async item=>{
   const parcel=byId.get(item.parcel_id);
   if(!parcel)throw new Error("Missing parcel in batch");
   let status:"retrieved"|"source_empty"|"source_error"|"blocked"="source_error",reason:string|null=null;
   try{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    let response:Response;
    try{
     response=await fetch("https://gisbhunaksha.punjab.gov.in/rest/MapInfo/getPlotInfo",{
      method:"POST",headers:{"content-type":"application/x-www-form-urlencoded","accept":"application/json"},
      body:new URLSearchParams({state:"03",giscode:GIS_CODE,plotid:parcel.source_plot_id,plotno:parcel.plot_no_raw??""}),
      signal:controller.signal
     });
    }finally{clearTimeout(timer)}
    if([401,403,429].includes(response.status)){halt=true;status="blocked";throw new Error("Source HTTP "+response.status)}
    if(!response.ok)throw new Error("Source HTTP "+response.status);
    const raw=await response.text();
    if(!raw||raw.length>2000000)throw new Error("Invalid source response size");
    let data:Record<string,unknown>;
    try{data=JSON.parse(raw)}catch{throw new Error("Source invalid JSON")}
    if(data.plotid!==parcel.source_plot_id||typeof data.info!=="string")
      throw new Error("Source identity or owner-field mismatch");
    const info=data.info as string;
    if(info.startsWith("ERROR:"))throw new Error("Upstream owner-service error");
    if(info&&!info.includes("Owner Name:"))throw new Error("Unrecognized owner text structure");
    status=info?"retrieved":"source_empty";
    // Preserve the geometry/area source fields and trigger normal ownership parsing.
    const {error:upErr}=await db.from("parcels").update({
     source_data:{...(parcel.source_data as Record<string,unknown>),info},
     source_checked_at:new Date().toISOString()
    }).eq("id",item.parcel_id).eq("village_id",VILLAGE_ID);
    if(upErr)throw new Error("Parcel ownership checkpoint failed");
   }catch(e){reason=e instanceof Error?e.message.slice(0,240):"Unknown source error";if(status!=="blocked")status="source_error"}
   const next= new Date(Date.now()+(status==="source_error"?86400000:status==="blocked"?3600000:31536000000)).toISOString();
   const {error:updateErr}=await db.from("parcel_core_ownership_recheck").update({
    status,attempts:item.attempts+1,last_attempt_at:new Date().toISOString(),
    last_error:reason,next_attempt_at:next
   }).eq("parcel_id",item.parcel_id).eq("status","pending");
   if(updateErr)throw updateErr;
   counts[status]++;
  }));
  const rejected=results.find(r=>r.status==="rejected");
  if(rejected?.status==="rejected")return json({status:"checkpoint_error",error:"Persistence failure",counts},503);
  if(i+2<rows.length)await new Promise(r=>setTimeout(r,1000));
 }
 return json({status:halt?"source_cooldown":"ownership_recheck_complete",village:"Nanoharni",
  selected:rows.length,results:counts,auto_advance:false,elapsed_ms:Date.now()-started});
});
