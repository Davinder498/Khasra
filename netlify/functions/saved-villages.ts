import type { Config } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { clearSessionCookie, getSession, getUser, sessionCookie } from '../lib/web-auth';
import { fail, query, villageId } from '../lib/http';

const PROJECT_URL='https://vyszgrzpkdjrdmhizqyr.supabase.co';
const noStore={ 'Cache-Control':'no-store' };

function database(accessToken:string){
  const url=process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY;
  if(url!==PROJECT_URL||!key?.startsWith('sb_publishable_'))throw new Error('Saved villages are not configured.');
  return createClient(url,key,{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{
      headers:{Authorization:'Bearer '+accessToken},
      fetch:(input,init)=>fetch(input,{...init,redirect:'error',signal:AbortSignal.timeout(8_000)}),
    },
  });
}
function sameOrigin(request:Request){
  const origin=request.headers.get('origin');
  return Boolean(origin&&origin===new URL(request.url).origin);
}
function notSignedIn(request:Request){
  return Response.json({error:'Sign in to use saved villages.'},{status:401,
    headers:{...noStore,'Set-Cookie':clearSessionCookie(request)}});
}

export default async function handler(request:Request){
  if(!['GET','POST','DELETE'].includes(request.method))return fail(405,'Unsupported saved-village request.');
  if(request.method!=='GET'&&!sameOrigin(request))return fail(403,'This saved-village request is not allowed.');
  try{
    const {session,refreshed}=await getSession(request);
    if(!session)return notSignedIn(request);
    const user=await getUser(session.access_token);
    if(!user)return notSignedIn(request);
    const db=database(session.access_token);
    const responseHeaders={...noStore,...(refreshed?{'Set-Cookie':sessionCookie(session,request)}:{})};
    if(request.method==='GET'){
      if(new URL(request.url).search)return fail(400,'Unexpected saved-village query.');
      const {data,error}=await db.from('user_saved_villages')
        .select('village_id,created_at,village_directory!inner(name_display,english_auto,village_code,district_name_raw,tehsil_name_raw)')
        .eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
      if(error)return fail(503,'Saved villages are temporarily unavailable.');
      return Response.json({villages:data},{headers:responseHeaders});
    }
    if(request.method==='POST'){
      const declared=Number(request.headers.get('content-length')||0);
      if(declared>1024)return fail(413,'Saved-village request is too large.');
      if(!request.headers.get('content-type')?.toLowerCase().includes('application/json'))
        return fail(415,'Use JSON for this request.');
      let body:Record<string,unknown>;
      try{
        const raw=await request.text();
        if(raw.length>1024)throw new Error();
        const parsed=JSON.parse(raw);
        if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();
        body=parsed as Record<string,unknown>;
      }catch{return fail(400,'A village selection is required.');}
      if(Object.keys(body).length!==1||!Object.hasOwn(body,'villageId'))return fail(400,'A village selection is required.');
      let id:string;
      try{id=villageId(typeof body.villageId==='string'?body.villageId:null);}
      catch{return fail(400,'A valid village selection is required.');}
      const {error}=await db.from('user_saved_villages').upsert(
        {user_id:user.id,village_id:id},{onConflict:'user_id,village_id',ignoreDuplicates:true});
      if(error)return fail(error.code==='23503'?404:503,
        error.code==='23503'?'Village not found.':'Could not save this village. Please retry.');
      return Response.json({ok:true},{headers:responseHeaders});
    }
    let id:string;
    try{id=villageId(query(request,['village'],['village']).get('village'));}
    catch{return fail(400,'A valid village selection is required.');}
    const {error}=await db.from('user_saved_villages').delete()
      .eq('user_id',user.id).eq('village_id',id);
    if(error)return fail(503,'Could not remove this village. Please retry.');
    return Response.json({ok:true},{headers:responseHeaders});
  }catch{return fail(503,'Saved villages are temporarily unavailable.');}
}
export const config:Config={
  path:'/api/saved-villages',
  rateLimit:{windowSize:60,windowLimit:60,aggregateBy:['ip','domain']},
};
