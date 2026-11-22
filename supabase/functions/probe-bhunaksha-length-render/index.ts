// One-off source validation utility. No Cron. Never returns owner or parcel personal data.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
const json=(a:unknown,s=200)=>Response.json(a,{status:s,headers:{"cache-control":"no-store"}});
const b=(d:Uint8Array,i:number)=>(((d[i]<<24)>>>0)|(d[i+1]<<16)|(d[i+2]<<8)|d[i+3])>>>0;
async function alphaPixels(d:Uint8Array){
 const sig=[137,80,78,71,13,10,26,10];
 if(d.length<33||sig.some((x,i)=>d[i]!==x))throw new Error("PNG signature");
 let width=0,height=0,ct=-1,depth=-1,interlace=-1;
 const idats:Uint8Array[]=[];let total=0;
 for(let i=8;i+12<=d.length;){
  const len=b(d,i);if(len>2000000||i+12+len>d.length)throw new Error("PNG chunk size");
  const type=String.fromCharCode(...d.slice(i+4,i+8));
  if(type==="IHDR"){width=b(d,i+8);height=b(d,i+12);depth=d[i+16];ct=d[i+17];interlace=d[i+20];}
  if(type==="IDAT"){idats.push(d.slice(i+8,i+8+len));total+=len}
  i+=12+len;if(type==="IEND")break;
 }
 const channels=ct===6?4:ct===2?3:0;
 if(!channels||depth!==8||interlace!==0||width<1||height<1||width*height>512*512)
  return {width,height,color_type:ct,bit_depth:depth,alpha_nonzero:null,reason:"unsupported PNG mode"};
 const merged=new Uint8Array(total);let pos=0;for(const x of idats){merged.set(x,pos);pos+=x.length}
 const inflate=new Response(new Blob([merged]).stream().pipeThrough(new DecompressionStream("deflate")));
 const raw=new Uint8Array(await inflate.arrayBuffer());
 const stride=width*channels;if(raw.length!==(stride+1)*height)throw new Error("Unexpected decompressed size");
 let prev=new Uint8Array(stride),count=0,any=0;let off=0;
 for(let y=0;y<height;y++){
  const filter=raw[off++],row=new Uint8Array(stride);if(filter>4)throw new Error("PNG filter");
  for(let j=0;j<stride;j++){
   let a=j>=channels?row[j-channels]:0,up=prev[j],ul=j>=channels?prev[j-channels]:0;
   const pred=a+up-ul;const da=Math.abs(pred-a),db=Math.abs(pred-up),dc=Math.abs(pred-ul);
   const pa=da<=db&&da<=dc?a:db<=dc?up:ul;
   const adjust=filter===0?0:filter===1?a:filter===2?up:filter===3?Math.floor((a+up)/2):pa;
   row[j]=(raw[off++]+adjust)&255;
  }
  for(let j=0;j<stride;j+=channels)if(channels===3||row[j+3]>0){count++;if(row[j+channels-1]>0)any++}
  prev=row;
 }
 return {width,height,color_type:ct,bit_depth:depth,alpha_nonzero:count};
}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return json({error:"POST only"},405);
 const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
 if(!url.includes("vyszgrzpkdjrdmhizqyr.supabase.co")||!key)return json({error:"Configuration"},503);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=req.headers.get("x-kisaan-cron-token")||"";
 if(token.length!==64)return json({error:"Unauthorized"},401);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(n=>n.toString(16).padStart(2,"0")).join("");
 const {data:auth,error}=await db.from("bhunaksha_import_control").select("shared_token_sha256").eq("id",true).single();
 if(error||auth?.shared_token_sha256!==digest)return json({error:"Unauthorized"},401);
 const payload=await req.json().catch(()=>({}));
 const chuharpur=payload?.giscode==="0808700200428279";
 if(payload?.giscode!==undefined&&!["0808700200428279","0808904533628011"].includes(payload.giscode))
  return json({error:"Only approved pilot village codes accepted"},400);
 const giscode=chuharpur?"0808700200428279":"0808904533628011";
 const native=chuharpur?"548500,3543240,548660,3543400":"516935,3537115,517095,3537275";
 const geo=chuharpur?"75.5136,32.0243,75.5153,32.0256":"75.17930,31.96995,75.18085,31.97115";
 const tests=[
  {name:"native_1300",version:"1.3.0",coord:"CRS",srs:"EPSG:3857",bbox:native,style:"OVERLAY_LAYER"},
  {name:"geographic_1100",version:"1.1.1",coord:"SRS",srs:"EPSG:4326",bbox:geo,style:"OVERLAY_LAYER"},
  {name:"geographic_1100_empty_style",version:"1.1.1",coord:"SRS",srs:"EPSG:4326",bbox:geo,style:""}
 ];
 const outcomes=[];
 for(const t of tests){
  try{
   const u=new URL("https://gisbhunaksha.punjab.gov.in/WMS");
   for(const [k,v] of Object.entries({SERVICE:"WMS",VERSION:t.version,REQUEST:"GetMap",
    LAYERS:"OVERLAY_LAYER",STYLES:t.style,FORMAT:"image/png",TRANSPARENT:"true",WIDTH:"256",HEIGHT:"256",
    BBOX:t.bbox,state:"03",gis_code:giscode,overlay_codes:"c8JskKkQTvyWcMpKwtkg0Q,"}))
    u.searchParams.set(k,v);
   u.searchParams.set(t.coord,t.srs);
   const response=await fetch(u,{redirect:"error",signal:AbortSignal.timeout(12000)});
   const bytes=new Uint8Array(await response.arrayBuffer());
   outcomes.push({test:t.name,status:response.status,mime:response.headers.get("content-type"),
    bytes:bytes.length,pixels:response.ok&&bytes.length<1500000?await alphaPixels(bytes):null});
  }catch(e){outcomes.push({test:t.name,error:e instanceof Error?e.message.slice(0,130):"unknown"})}
 }
 return json({status:"source_overlay_probe",giscode,outcomes});
});
