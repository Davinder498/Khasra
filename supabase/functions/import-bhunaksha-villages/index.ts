import { createClient } from "npm:@supabase/supabase-js@2.118.0";
const json=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{"content-type":"application/json"}});
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const hash=async(t:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(t)))).map(x=>x.toString(16).padStart(2,"0")).join("");
async function source(path:string,params:Record<string,string>){
 const abort=new AbortController(), timer=setTimeout(()=>abort.abort(),12000);
 try{const r=await fetch("https://gisbhunaksha.punjab.gov.in/"+path,{method:"POST",redirect:"error",headers:{"content-type":"application/x-www-form-urlencoded","accept":"application/json"},body:new URLSearchParams(params),signal:abort.signal});
 if(!r.ok)throw Error("BhuNaksha HTTP "+r.status);
 const t=await r.text();if(t.length>1_000_000)throw Error("Oversized upstream response");if(!t.trim())throw Error("Empty upstream JSON response");try{return JSON.parse(t)}catch{throw Error("Malformed upstream JSON response")}}
 finally{clearTimeout(timer)}
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return json({error:"Configuration missing"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:cfg,error:cfgErr}=await db.from("bhunaksha_import_control").select("*").eq("id",true).single();
 if(cfgErr||!cfg)return json({error:"Pilot not initialized"},503);
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64||(await hash(token))!==cfg.shared_token_sha256)return json({error:"Unauthorized"},401);
 if(!cfg.enabled)return json({status:"paused"});
 let processed=0;
 try{
 const {count:initial}=await db.from("bhunaksha_import_nodes").select("*",{count:"exact",head:true}).eq("depth",5).eq("status","done");
 if((initial||0)>=cfg.max_resolved_villages){await db.from("bhunaksha_import_control").update({enabled:false,last_error:"Inventory safety cap reached; review before increasing",last_run_at:new Date().toISOString()}).eq("id",true);return json({status:"limit_reached",resolved:initial})}
 for(let i=0;i<Math.min(3,cfg.max_requests_per_run);i++){
  const {data:nodes,error:nodeError}=await db.from("bhunaksha_import_nodes").select("*").eq("status","queued").lte("next_attempt_at",new Date().toISOString()).order("depth",{ascending:false}).order("path_key").limit(1);
  if(nodeError)throw nodeError;
  const {data:rootNodes,error:rootError}=await db.from("bhunaksha_import_nodes").select("*").eq("path_key","root").eq("status","queued").limit(1);
  if(rootError)throw rootError;
  const n=rootNodes?.[0]??nodes?.[0];if(!n)break;
  try{
   if(n.depth<5){
    const response=await source("rest/Levels/ListsAfterLevel",{state:"03",level:String(n.depth),codes:n.depth?n.codes.join(",")+",":"",hasmap:"false"});
    if(!Array.isArray(response)||!Array.isArray(response[0]))throw Error("Unexpected hierarchy shape");
    const children=response[0].map((x:Record<string,unknown>)=>{if(!x||typeof x.code!=="string"||!/^\d{1,12}$/.test(x.code)||typeof x.value!=="string"||!x.value.trim())throw Error("Invalid level record");return x;});
    const records=children.filter((x:Record<string,unknown>)=>n.depth!==0||cfg.import_scope==="statewide"||x.code===cfg.district_filter).map((x:Record<string,unknown>)=>{const codes=[...n.codes,x.code],names=[...n.names_raw,x.value];return {path_key:codes.join("/"),depth:codes.length,codes,names_raw:names,source_has_data:(x.extraParms as Record<string,unknown>|null)?.hasData??null}});
    if(records.length){const {error}=await db.from("bhunaksha_import_nodes").upsert(records,{onConflict:"path_key",ignoreDuplicates:true});if(error)throw error}
    const {error}=await db.from("bhunaksha_import_nodes").update({status:"done",attempts:n.attempts+1,observed_at:new Date().toISOString()}).eq("path_key",n.path_key);if(error)throw error;
   } else{
    const b=await source("rest/MapInfo/getVVVVExtentGeoref",{state:"03",gisLevels:n.codes.join(",")+",",srs:"0"});
    if(!b||typeof b!=="object"||Array.isArray(b))throw Error("Invalid extent result");
    const gis=typeof b.gisCode==="string"&&/^\d{15,17}$/.test(b.gisCode)?b.gisCode:null;
    const vals=[b.xmin,b.ymin,b.xmax,b.ymax],bounds=vals.every(v=>typeof v==="number"&&Number.isFinite(v))&&vals[0]<vals[2]&&vals[1]<vals[3]?vals:null;
    const observed=new Date().toISOString();
    if(gis){
     const row={state_code:"03",district_code:n.codes[0],tehsil_code:n.codes[1],kanungo_code:n.codes[2],patwar_code:n.codes[3],village_code:n.codes[4],district_name_raw:n.names_raw[0],tehsil_name_raw:n.names_raw[1],kanungo_name_raw:n.names_raw[2],patwar_name_raw:n.names_raw[3],name_raw:n.names_raw[4],gis_code:gis,native_bounds:bounds,source_has_data:n.source_has_data,source_observed_at:observed,source_evidence:{source:"Punjab BhuNaksha",raw:b,hierarchy:n.codes},attribution:"Punjab BhuNaksha · Director, Land Records, Punjab",use_notice:"Provisional viewing data; not for legal, administrative or financial use.",map_status:"unverified",published:false};
     const {error}=await db.from("villages").upsert(row,{onConflict:"gis_code",ignoreDuplicates:true});if(error)throw error;
    }
    const {error}=await db.from("bhunaksha_import_nodes").update({status:gis?"done":"unresolved",gis_code:gis,native_bounds:bounds,source_response:b,observed_at:observed,attempts:n.attempts+1}).eq("path_key",n.path_key);if(error)throw error;
   }
   processed++;
  }catch(e){
   const message=String(e instanceof Error?e.message:e).slice(0,250);const fatal=/HTTP 401|HTTP 403|HTTP 429|Invalid level record|Unexpected hierarchy/.test(message);
   const malformedVillage=n.depth===5&&/Empty upstream JSON response|Malformed upstream JSON response|Invalid extent result|Unexpected end of JSON input/.test(message);
   const exhausted=n.attempts>=2;
   await db.from("bhunaksha_import_nodes").update({status:!fatal&&exhausted&&malformedVillage?"unresolved":fatal||exhausted?"failed":"queued",last_error:message,attempts:n.attempts+1,next_attempt_at:new Date(Date.now()+600000).toISOString()}).eq("path_key",n.path_key);
   await db.from("bhunaksha_import_control").update({enabled:!(fatal||(exhausted&&!malformedVillage)),last_error:message,last_run_at:new Date().toISOString()}).eq("id",true);
   return json({status:fatal||(exhausted&&!malformedVillage)?"stopped":exhausted&&malformedVillage?"unresolved":"retry",message,processed},fatal||(exhausted&&!malformedVillage)?503:200);
  }
  if(i<2)await delay(1500);
 }
 const countWhere=async(status:string,depth?:number)=>{
   let q=db.from("bhunaksha_import_nodes").select("*",{count:"exact",head:true}).eq("status",status);
   if(depth!==undefined)q=q.eq("depth",depth);
   const {count,error}=await q;
   if(error)throw error;
   return count||0;
 };
 const resolved=await countWhere("done",5);
 const queued=await countWhere("queued");
 const failed=await countWhere("failed");
 const unresolved=await countWhere("unresolved");
 const capReached=resolved>=cfg.max_resolved_villages;
 const finished=queued===0&&failed===0&&unresolved===0&&!capReached;
 const review=queued===0&&(failed>0||unresolved>0);
 const stop=capReached||finished||review;
 const message=capReached?"Inventory safety cap reached; review before increasing":review?"Import has failed or unresolved records; review before declaring complete":null;
 await db.from("bhunaksha_import_control").update({enabled:!stop,last_run_at:new Date().toISOString(),last_error:message}).eq("id",true);
 return json({status:capReached?"limit_reached":finished?"complete":review?"review_required":"progress",processed,resolved,queued,failed,unresolved});
 }catch(e){const message=String(e instanceof Error?e.message:e).slice(0,300);await db.from("bhunaksha_import_control").update({enabled:false,last_error:message,last_run_at:new Date().toISOString()}).eq("id",true);return json({status:"stopped",message},503)}
});
