import type { Config } from '@netlify/functions';
import { clearSessionCookie, getSession, getUser, sessionCookie, type WebSession } from '../lib/web-auth';
import { fail } from '../lib/http';

const PROJECT_URL='https://vyszgrzpkdjrdmhizqyr.supabase.co';
const noStore={ 'Cache-Control':'no-store', 'Pragma':'no-cache' };
type Action='sign_up'|'sign_in'|'sign_out'|'recover'|'update_password'|'recover_session';

function authConfig(){
  const url=process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY;
  if(url!==PROJECT_URL||!key?.startsWith('sb_publishable_'))throw new Error('Auth service is not configured.');
  return {url,key};
}
function validEmail(value:unknown):value is string{
  return typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPassword(value:unknown):value is string{
  return typeof value==='string'&&value.length>=8&&value.length<=1024;
}
function validToken(value:unknown,maximum=4096):value is string{
  return typeof value==='string'&&value.length>=20&&value.length<=maximum&&!/\s/.test(value);
}
async function forward(path:string,payload?:Record<string,string>,accessToken?:string){
  const {url,key}=authConfig();
  const headers=new Headers({apikey:key,accept:'application/json'});
  if(payload)headers.set('content-type','application/json');
  if(accessToken)headers.set('authorization','Bearer '+accessToken);
  return fetch(url+'/auth/v1/'+path,{
    method:'POST',headers,...(payload?{body:JSON.stringify(payload)}:{}),
    redirect:'error',signal:AbortSignal.timeout(12_000),
  });
}
function publicError(status:number){
  if(status===429)return fail(429,'Too many sign-in requests. Wait a moment and try again.');
  if(status>=500)return fail(503,'Email sign-in is temporarily unavailable. Please try again.');
  return fail(400,'We could not complete that account request. Check the details or try again.');
}
function parseSession(value:unknown):WebSession|null{
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>;
  if(!validToken(row.access_token)||!validToken(row.refresh_token,2048)||
    typeof row.expires_in!=='number'||row.expires_in<30||row.expires_in>86_400)return null;
  return {access_token:row.access_token,refresh_token:row.refresh_token,
    expires_at:Date.now()+row.expires_in*1000};
}
async function responseBody(response:Response){
  const length=Number(response.headers.get('content-length'));
  if(Number.isFinite(length)&&length>16_000)throw new Error('Auth response is too large.');
  const text=await response.text();
  if(text.length>16_000)throw new Error('Auth response is too large.');
  try{return JSON.parse(text) as Record<string,unknown>;}catch{return null;}
}
async function sessionResult(request:Request,session:WebSession){
  const user=await getUser(session.access_token);
  if(!user)return fail(401,'Your sign-in expired. Sign in again.');
  return Response.json({user},{headers:{...noStore,'Set-Cookie':sessionCookie(session,request)}});
}
async function handleGet(request:Request){
  if(new URL(request.url).search)return fail(400,'Unexpected account query.');
  try{
    const {session,refreshed}=await getSession(request);
    if(!session)return Response.json({user:null},{headers:{...noStore,'Set-Cookie':clearSessionCookie(request)}});
    const user=await getUser(session.access_token);
    if(!user)return Response.json({user:null},{headers:{...noStore,'Set-Cookie':clearSessionCookie(request)}});
    return Response.json({user},{headers:{...noStore,
      ...(refreshed?{'Set-Cookie':sessionCookie(session,request)}:{})}});
  }catch{return fail(503,'Email sign-in is temporarily unavailable. Please try again.');}
}
export default async function handler(request:Request){
  if(request.method==='GET')return handleGet(request);
  if(request.method!=='POST')return fail(405,'Only GET and POST are supported.');
  const origin=request.headers.get('origin');
  if(!origin||origin!==new URL(request.url).origin)return fail(403,'This account request is not allowed.');
  const declared=Number(request.headers.get('content-length')||0);
  if(declared>12_000)return fail(413,'Account request is too large.');
  let body:Record<string,unknown>;
  try{
    const raw=await request.text();
    if(raw.length>12_000)throw new Error();
    const parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error();
    body=parsed as Record<string,unknown>;
  }catch{return fail(400,'A valid account request is required.');}
  const action=body.action as Action;
  const allowed:Record<Action,string[]>={
    sign_up:['action','email','password'],sign_in:['action','email','password'],
    sign_out:['action'],recover:['action','email'],update_password:['action','password'],
    recover_session:['action','accessToken','refreshToken','expiresIn'],
  };
  if(!Object.hasOwn(allowed,action)||Object.keys(body).some(key=>!allowed[action].includes(key)))
    return fail(400,'Unsupported account request.');
  try{
    if(action==='sign_up'||action==='sign_in'){
      if(!validEmail(body.email)||!validPassword(body.password))return fail(400,'Enter a valid email and password.');
      const upstream=await forward(action==='sign_up'?'signup':'token?grant_type=password',
        {email:body.email.trim().toLowerCase(),password:body.password});
      if(!upstream.ok)return publicError(upstream.status);
      const result=await responseBody(upstream);
      if(action==='sign_up'&&result&&'user' in result&&!('access_token' in result))
        return Response.json({confirmationRequired:true},{headers:noStore});
      const session=parseSession(result);
      if(!session)return publicError(action==='sign_in'?400:502);
      return sessionResult(request,session);
    }
    if(action==='recover'){
      if(!validEmail(body.email))return fail(400,'Enter a valid email address.');
      const redirect=process.env.KISAAN_AUTH_RECOVERY_REDIRECT;
      if(redirect!=='https://khasra.netlify.app/?auth=recovery')
        return fail(503,'Account recovery is not configured yet.');
      const upstream=await forward('recover?redirect_to='+encodeURIComponent(redirect),
        {email:body.email.trim().toLowerCase()});
      return upstream.ok?Response.json({ok:true},{headers:noStore}):publicError(upstream.status);
    }
    if(action==='recover_session'){
      if(!validToken(body.accessToken)||!validToken(body.refreshToken,2048)||
        typeof body.expiresIn!=='number'||body.expiresIn<30||body.expiresIn>86_400)
        return fail(400,'The recovery link is invalid or expired. Request a new one.');
      return sessionResult(request,{access_token:body.accessToken,refresh_token:body.refreshToken,
        expires_at:Date.now()+body.expiresIn*1000});
    }
    const {session,refreshed}=await getSession(request);
    if(!session)return Response.json({error:'Sign in again to continue.'},{status:401,headers:noStore});
    if(action==='sign_out'){
      const upstream=await forward('logout',undefined,session.access_token);
      if(!upstream.ok&&upstream.status!==401)return publicError(upstream.status);
      return Response.json({ok:true},{headers:{...noStore,'Set-Cookie':clearSessionCookie(request)}});
    }
    if(!validPassword(body.password))return fail(400,'Enter a valid password.');
    const upstream=await forward('user',{password:body.password},session.access_token);
    if(!upstream.ok)return publicError(upstream.status);
    return Response.json({ok:true},{headers:{...noStore,
      ...(refreshed?{'Set-Cookie':sessionCookie(session,request)}:{})}});
  }catch{return fail(503,'Email sign-in is temporarily unavailable. Please try again.');}
}
export const config:Config={
  path:'/api/auth',
  rateLimit:{windowSize:60,windowLimit:8,aggregateBy:['ip','domain']},
};
