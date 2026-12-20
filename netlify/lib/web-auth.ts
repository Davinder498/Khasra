const PROJECT_URL='https://vyszgrzpkdjrdmhizqyr.supabase.co';
export const SESSION_COOKIE='khasra_session';
export type WebSession={access_token:string;refresh_token:string;expires_at:number};
export type AuthUser={id:string;email:string|null;email_confirmed_at:string|null};
function config(){
  const url=process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY;
  if(url!==PROJECT_URL||!key?.startsWith('sb_publishable_'))throw new Error('Account service is not configured.');
  return {url,key};
}
function sessionValue(value:unknown):Omit<WebSession,'expires_at'> & {expires_in:number}|null{
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>;
  if(typeof row.access_token!=='string'||row.access_token.length>4096||
    typeof row.refresh_token!=='string'||row.refresh_token.length>2048||
    typeof row.expires_in!=='number'||row.expires_in<30||row.expires_in>86_400)return null;
  return {access_token:row.access_token,refresh_token:row.refresh_token,expires_in:row.expires_in};
}
export function sessionCookie(session:WebSession,request:Request){
  const value=Buffer.from(JSON.stringify(session),'utf8').toString('base64url');
  if(value.length>3800)throw new Error('Authentication session is too large.');
  const secure=new URL(request.url).protocol==='https:'?'; Secure':'';
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure}`;
}
export function clearSessionCookie(request:Request){
  const secure=new URL(request.url).protocol==='https:'?'; Secure':'';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}
export async function getSession(request:Request):Promise<{session:WebSession|null;refreshed:boolean}>{
  const cookie=request.headers.get('cookie')||'';
  const match=new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookie);
  if(!match||match[1].length>3800)return {session:null,refreshed:false};
  let parsed:WebSession;
  try{
    const value=JSON.parse(Buffer.from(match[1],'base64url').toString('utf8')) as Record<string,unknown>;
    if(typeof value.access_token!=='string'||typeof value.refresh_token!=='string'||
      typeof value.expires_at!=='number'||value.access_token.length>4096||value.refresh_token.length>2048)
      return {session:null,refreshed:false};
    parsed=value as unknown as WebSession;
  }catch{return {session:null,refreshed:false};}
  if(parsed.expires_at>Date.now()+60_000)return {session:parsed,refreshed:false};
  const {url,key}=config();
  try{
    const response=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{
      method:'POST',headers:{apikey:key,'content-type':'application/json',accept:'application/json'},
      body:JSON.stringify({refresh_token:parsed.refresh_token}),
      redirect:'error',signal:AbortSignal.timeout(8_000),
    });
    if(!response.ok){
      if(response.status<500)return {session:null,refreshed:false};
      throw new Error('Auth service is temporarily unavailable.');
    }
    const fresh=sessionValue(await response.json().catch(()=>null));
    if(!fresh)return {session:null,refreshed:false};
    return {session:{access_token:fresh.access_token,refresh_token:fresh.refresh_token,
      expires_at:Date.now()+fresh.expires_in*1000},refreshed:true};
  }catch(error){throw error;}
}
export async function getUser(accessToken:string):Promise<AuthUser|null>{
  const {url,key}=config();
  try{
    const response=await fetch(url+'/auth/v1/user',{
      headers:{apikey:key,authorization:'Bearer '+accessToken,accept:'application/json'},
      redirect:'error',signal:AbortSignal.timeout(8_000),
    });
    if(!response.ok)return null;
    const body=await response.json().catch(()=>null);
    if(typeof body?.id!=='string')return null;
    return {id:body.id,email:typeof body.email==='string'?body.email:null,
      email_confirmed_at:typeof body.email_confirmed_at==='string'?body.email_confirmed_at:null};
  }catch{return null;}
}
export function validAuthConfig(){config();return true;}
