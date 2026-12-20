import WKT from 'ol/format/WKT.js';
import MultiPolygon from 'ol/geom/MultiPolygon.js';
import Polygon from 'ol/geom/Polygon.js';

// Live Punjab BhuNaksha reads. Never fetch these endpoints directly from a device.
// All identifiers are resolved from a published Kisaan village on the server.
const SOURCE = 'https://gisbhunaksha.punjab.gov.in/rest/MapInfo/';
const A = 6378137;
const E2 = 0.0066943799901413165;
const K0 = 0.9996;
const RAD = Math.PI / 180;
const PRIME2 = E2 / (1 - E2);

// WGS84 geographic <-> UTM zone 43N. This matches sampled Punjab BhuNaksha
// coordinates but is NOT proof of cadastral map ground/survey accuracy.
export function toNative(lon: number, lat: number): [number, number] {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < 72 || lon > 80 ||
      lat < 28 || lat > 34) throw new Error('Map point is outside the supported Punjab range.');
  const phi = lat * RAD;
  const lambda = (lon - 75) * RAD;
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const n = A / Math.sqrt(1 - E2 * sin * sin);
  const t = tan * tan, c = PRIME2 * cos * cos, aa = cos * lambda;
  const m = A * ((1-E2/4-3*E2**2/64-5*E2**3/256)*phi
    -(3*E2/8+3*E2**2/32+45*E2**3/1024)*Math.sin(2*phi)
    +(15*E2**2/256+45*E2**3/1024)*Math.sin(4*phi)
    -(35*E2**3/3072)*Math.sin(6*phi));
  const x = K0*n*(aa+(1-t+c)*aa**3/6+(5-18*t+t*t+72*c-58*PRIME2)*aa**5/120)+500000;
  const y = K0*(m+n*tan*(aa**2/2+(5-t+9*c+4*c*c)*aa**4/24+
    (61-58*t+t*t+600*c-330*PRIME2)*aa**6/720));
  return [x,y];
}
export function toGeographic(x: number, y: number): [number, number] {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 100000 || x > 900000 ||
      y < 2900000 || y > 3900000) throw new Error('Invalid projected map point.');
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const m = y / K0, mu = m / (A*(1-E2/4-3*E2**2/64-5*E2**3/256));
  const phi = mu+(3*e1/2-27*e1**3/32)*Math.sin(2*mu)
    +(21*e1*e1/16-55*e1**4/32)*Math.sin(4*mu)
    +(151*e1**3/96)*Math.sin(6*mu)+(1097*e1**4/512)*Math.sin(8*mu);
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const n = A/Math.sqrt(1-E2*sin*sin);
  const r = A*(1-E2)/Math.pow(1-E2*sin*sin,1.5);
  const t=tan*tan, c=PRIME2*cos*cos, d=(x-500000)/(n*K0);
  const lat=phi-(n*tan/r)*(d*d/2-(5+3*t+10*c-4*c*c-9*PRIME2)*d**4/24+
    (61+90*t+298*c+45*t*t-252*PRIME2-3*c*c)*d**6/720);
  const lon=75*RAD+(d-(1+2*t+c)*d**3/6+
    (5-2*c+28*t-3*c*c+8*PRIME2+24*t*t)*d**5/120)/cos;
  return [lon/RAD,lat/RAD];
}
export class PunjabSourceError extends Error {
  constructor(readonly code: 'unavailable'|'invalid'|'not_found', message: string) { super(message); }
}
export const sourceIdPattern = /^[A-Za-z0-9_-]{1,128}$/;
export function validKhasra(s: string): boolean {
  // Digits, slash, hyphen, dot, and Unicode alphanumeric labels from the source.
  return s.length >= 1 && s.length <= 100 && /^[\p{L}\p{M}\p{N}/.\- ]+$/u.test(s) &&
    s.trim().length > 0;
}
async function sourcePost(endpoint: 'getMapPlots'|'getPlotAtXY'|'getPlotInfo', fields: Record<string,string>) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),12000);
  try {
    const response = await fetch(SOURCE+endpoint, {
      method: 'POST', redirect: 'error',
      headers: {'content-type':'application/x-www-form-urlencoded',accept:'application/json'},
      body: new URLSearchParams({state:'03',...fields}),
      signal:controller.signal,
    });
    if (response.status===204) return null;
    if (!response.ok) throw new PunjabSourceError('unavailable','Punjab BhuNaksha is temporarily unavailable.');
    const raw=await response.text();
    if (!raw.trim()) return null;
    if (raw.length > 2500000) throw new PunjabSourceError('invalid','Punjab returned an oversized response.');
    let data:unknown;
    try { data=JSON.parse(raw); }
    catch { throw new PunjabSourceError('invalid','Punjab returned an unreadable response.'); }
    return data;
  } catch(e) {
    if (e instanceof PunjabSourceError) throw e;
    throw new PunjabSourceError('unavailable','Punjab BhuNaksha could not be reached.');
  } finally { clearTimeout(timer); }
}
export interface OwnerRecord {
  fullName: string;
  share: string | null;
  khewat: string | null;
  landType: string | null;
  fieldArea: string | null;
}
function value(line: string, key: string) {
  const match=line.match(new RegExp('(?:^|\\n)'+key+':[^\\S\\r\\n]*([^\\r\\n]*)'));
  return match?.[1]?.trim().slice(0,300) || null;
}
export function parseOwners(info: unknown): OwnerRecord[] {
  if (typeof info !== 'string' || !info.trim()) return [];
  return info.split(/\r?\n-{10,}\r?\n/g).slice(0,250).flatMap(block=>{
    const fullName=value(block,'Owner Name');
    return fullName ? [{
      fullName,
      share:value(block,'Owner Share'),
      khewat:value(block,'Khewat No'),
      landType:value(block,'Land Type'),
      fieldArea:value(block,'Field Area'),
    }] : [];
  });
}
function textValue(value:unknown,max=120):string|null {
  if(value===null||value===undefined||typeof value==='object')return null;
  const raw=String(value).trim();
  return raw ? raw.slice(0,max) : null;
}
const wktReader = new WKT();

function estimatedMapAreaSquareFeet(wkt: unknown, mapAreaRaw: string | null): number | null {
  if (typeof wkt !== 'string' || wkt.length > 250_000 || !/^\s*(?:MULTI)?POLYGON\s*\(/i.test(wkt) ||
      !mapAreaRaw || !/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(mapAreaRaw)) return null;
  const sourceArea = Number(mapAreaRaw);
  if (!Number.isFinite(sourceArea) || sourceArea <= 0) return null;

  try {
    const geometry = wktReader.readGeometry(wkt);
    if (!(geometry instanceof Polygon || geometry instanceof MultiPolygon)) return null;
    const [xmin, ymin, xmax, ymax] = geometry.getExtent();
    const [west, south] = toGeographic(xmin, ymin);
    const [east, north] = toGeographic(xmax, ymax);
    if (west < 72 || east > 80 || south < 28 || north > 34 || west >= east || south >= north) return null;

    // Live viewing uses UTM zone 43N metre coordinates. The original area
    // has no unit field, so estimate only when the outline agrees with it.
    const mapArea = geometry.getArea();
    if (!Number.isFinite(mapArea) || mapArea <= 0 || Math.abs(mapArea - sourceArea) > sourceArea * 0.001) return null;
    return mapArea / (0.3048 ** 2);
  } catch {
    return null;
  }
}

type SourceRow = Record<string,unknown>;
export function safeParcel(source: unknown, gisCode: string, expectedId?:string, expectedKhasra?:string) {
  if (!source || typeof source!=='object'||Array.isArray(source)) throw new PunjabSourceError('invalid','Punjab returned invalid parcel details.');
  const d=source as SourceRow;
  const plotId=textValue(d.plotid,128);
  const khasra=textValue(d.plotno,100);
  if (!plotId || !sourceIdPattern.test(plotId) || !khasra || !validKhasra(khasra) ||
    d.giscode !== gisCode || (expectedId&&plotId!==expectedId) ||
    (expectedKhasra&&khasra!==expectedKhasra)) {
    throw new PunjabSourceError('invalid','Punjab returned mismatched parcel information.');
  }
  const rawBounds=[d.xmin,d.ymin,d.xmax,d.ymax].map(Number);
  let bounds:[number,number,number,number]|null=null;
  if(rawBounds.every(Number.isFinite) && rawBounds[0]<rawBounds[2]&&rawBounds[1]<rawBounds[3]){
    try {
      const sw=toGeographic(rawBounds[0],rawBounds[1]),ne=toGeographic(rawBounds[2],rawBounds[3]);
      bounds=[sw[0],sw[1],ne[0],ne[1]];
    } catch { /* Do not invent unverified geographic bounds. */ }
  }
  const mapAreaRaw=textValue(d.map_area);
  const owners=parseOwners(d.info);
  return {
    source:'Punjab BhuNaksha (live)',plotId,khasra,
    areaRaw:textValue(d.area),mapAreaRaw,
    estimatedMapAreaSqFt:estimatedMapAreaSquareFeet(d.the_geom,mapAreaRaw),
    formattedAreaRaw:textValue(d.formatedArea ?? d.area_formatted),
    owners,ownershipAvailable:owners.length>0,
    ownerShareScopeVerified:false,
    bounds,
    checkedAt:new Date().toISOString(),
    notice:'Source area units, ownership share meaning and map accuracy are not independently verified. Verify with Punjab Revenue Department.',
  };
}
export async function searchLiveKhasra(gisCode:string,khasra:string) {
  const data=await sourcePost('getMapPlots',{giscode:gisCode}) as SourceRow|null;
  if (!data || !Array.isArray(data.id)||!Array.isArray(data.kide)||
      data.id.length!==data.kide.length || data.id.length>10000)
    throw new PunjabSourceError('invalid','Punjab returned an invalid parcel directory.');
  const results:{plotId:string;khasra:string}[]=[];
  for (let i=0;i<data.id.length;i++) {
    if (data.kide[i]!==khasra) continue;
    if(typeof data.id[i]!=='string'||!sourceIdPattern.test(data.id[i]))
      throw new PunjabSourceError('invalid','Punjab returned an invalid parcel identity.');
    if(results.length>=20)throw new PunjabSourceError('invalid','Too many identical khasra labels to display safely.');
    results.push({plotId:data.id[i],khasra});
  }
  return {source:'Punjab BhuNaksha (live)',results,count:results.length,checkedAt:new Date().toISOString()};
}
export async function liveParcelInfo(gisCode:string,plotId:string,khasra:string) {
  const data=await sourcePost('getPlotInfo',{giscode:gisCode,plotno:khasra,plotid:plotId});
  if (!data) throw new PunjabSourceError('not_found','This parcel was not returned by Punjab BhuNaksha.');
  return safeParcel(data,gisCode,plotId,khasra);
}
export async function liveParcelAt(gisCode:string,lon:number,lat:number) {
  const [x,y]=toNative(lon,lat);
  const hit=await sourcePost('getPlotAtXY',{giscode:gisCode,x:x.toFixed(3),y:y.toFixed(3)}) as SourceRow|null;
  if(!hit)return null;
  const plotId=textValue(hit.id,128),khasra=textValue(hit.kide,100);
  if(!plotId||!sourceIdPattern.test(plotId)||!khasra||!validKhasra(khasra))
    throw new PunjabSourceError('invalid','Punjab returned an invalid map selection.');
  return liveParcelInfo(gisCode,plotId,khasra);
}
