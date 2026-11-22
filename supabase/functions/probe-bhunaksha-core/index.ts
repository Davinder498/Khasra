import {createClient} from "npm:@supabase/supabase-js@2.118.0";
const PILOT_VILLAGES:Record<string,string>={"0808904533628011":"565eb9e2-e822-4a13-826a-fdac55f6a2d5","0808700200428279":"7c395cd9-be96-4fd8-8c61-90e2cc5d6051"};
const json=(v:unknown,status=200)=>Response.json(v,{status,headers:{"cache-control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST") return json({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return json({error:"Project configuration"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64)return json({error:"Unauthorized"},401);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const {data:auth,error:authError}=await db.from("bhunaksha_import_control").select("shared_token_sha256").eq("id",true).single();
 if(authError||auth?.shared_token_sha256!==digest)return json({error:"Unauthorized"},401);
 const payload=await req.json().catch(()=>({}));
 const gisCode=typeof payload?.giscode==="string"?payload.giscode:"0808904533628011";
 const villageId=PILOT_VILLAGES[gisCode];
 if(!villageId)return json({error:"Village not included in bounded Gurdaspur test"},400);
 const {data:control,error:controlError}=await db.from("parcel_import_control").select("village_id").eq("id",true).single();
 if(controlError)return json({error:"Control unavailable"},503);
 const {data:plan,error:planError}=await db.from("district_core_import_plan").select("district_code,is_active,reference_village_id,advance_enabled").eq("district_code","08").single();
 if(planError||plan?.is_active!==true||(![plan?.reference_village_id,control?.village_id].includes(villageId))||plan?.advance_enabled)
   return json({error:"Reference pilot is not isolated"},409);
 const {data:node,error:nodeError}=await db.from("bhunaksha_import_nodes").select("gis_code").eq("depth",5).eq("gis_code",gisCode).eq("status","done").limit(1);
 if(nodeError||!node?.length)return json({error:"Village directory gate failed"},409);
 const ctl=new AbortController();
 const timeout=setTimeout(()=>ctl.abort(),12000);
 try{
  const response=await fetch("https://gisbhunaksha.punjab.gov.in/rest/Layers/getLayers",{
    method:"POST",headers:{"content-type":"application/x-www-form-urlencoded","accept":"application/json"},
    body:new URLSearchParams({state:"03",layerType:"TABLE_LAYER_MASTER",giscode:gisCode}),
    signal:ctl.signal
  });
  if(!response.ok)throw new Error("Layer catalog HTTP "+response.status);
  const raw=await response.text();
  if(raw.length>2000000||raw.length===0)throw new Error("Invalid layer catalog size");
  let parsed:unknown;
  try{parsed=JSON.parse(raw)}catch{throw new Error("Layer catalog JSON parse failed")}
  if(!Array.isArray(parsed))throw new Error("Unexpected layer catalog contract");
  type Layer={id?:unknown;layerCode?:unknown;layerDescription?:unknown;categoryTitle?:unknown;geometryType?:unknown;extraAttributes?:unknown;layerType?:unknown};
  const layers=parsed as Layer[];
  const safeString=(v:unknown)=>typeof v==="string"?v.slice(0,200):typeof v==="number"?String(v):null;
  const overview=layers.slice(0,100).map(r=>({
    id:safeString(r.id),layerCode:safeString(r.layerCode),
    description:safeString(r.layerDescription),geometryType:safeString(r.geometryType),
    extraAttributes:safeString(r.extraAttributes),layerType:safeString(r.layerType)
  }));
  const match=overview.find(r=>[r.layerCode,r.description].some(t=>t?.toUpperCase().includes("LENGTH_KRM")));
  const checkedAt=new Date().toISOString();
  const {error:saveError}=await db.from("village_core_source_capabilities").update({
   source_layer_status:match?"layer_listed":"absent",
   length_krm_layer_code:match?.layerCode||null,
   length_krm_geometry_type:match?.geometryType||null,
   measurement_contract_status:match?"unverified":"source_absent",
   source_layer_metadata:{layer_count:parsed.length,layers:overview,source:"/rest/Layers/getLayers",note:"Listing does not establish original numeric length data access"},
   last_checked_at:checkedAt,last_error:null
  }).eq("village_id",villageId);
  if(saveError)throw new Error("Catalog checkpoint failed: "+saveError.message);
  return json({status:"source_catalog_checked",giscode:gisCode,layers:parsed.length,
   length_krm_listed:Boolean(match),layer:match||null,
   measurement_contract_verified:false,source_checked_at:checkedAt});
 }catch(e){
  const reason=e instanceof Error?e.message.slice(0,250):"Unknown source layer error";
  await db.from("village_core_source_capabilities").update({
   source_layer_status:"error",measurement_contract_status:"error",
   last_error:reason,last_checked_at:new Date().toISOString()
  }).eq("village_id",villageId);
  return json({status:"source_catalog_error",error:reason},503);
 }finally{clearTimeout(timeout)}
});
