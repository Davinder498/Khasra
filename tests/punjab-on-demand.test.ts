import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import metadata from '../netlify/functions/village-map';
import tiles from '../netlify/functions/village-tiles';
import karam from '../netlify/functions/village-karam';
import parcelAt from '../netlify/functions/punjab-parcel-at';
import { validateLiveBounds } from '../netlify/lib/punjab-on-demand';
import { supportsOriginalKaram } from '../netlify/lib/registry';

const id='7c395cd9-be96-4fd8-8c61-90e2cc5d6051';
const gis='0808700200428279';
const b=[75.51411809711,32.02437765782,75.52717928076,32.02907121073];
const directory={id,gis_code:gis,name_raw:'ਚੁਹਡ਼ਪੁਰ-',village_code:'28279',district_code:'08',
  district_name_raw:'ਗੁਰਦਾਸਪੁਰ',tehsil_code:'087',tehsil_name_raw:'ਗੁਰਦਾਸਪੁਰ',
  kanungo_code:'002',kanungo_name_raw:'ਛਾਵਲਾ',patwar_code:'004',patwar_name_raw:'ਜਗਤਪੁਰ ਖੁਰਦ',
  map_status:'unverified'};
let sourceGis=gis;
let sourceBounds=b;
let sourceDirectory:typeof directory=directory;
let calls:ReturnType<typeof vi.fn>;
const request=(path:string)=>new Request('http://localhost'+path);
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
function raster(size:number,dark=true,transparent=false){
  const image=new PNG({width:size,height:size});
  for(let i=0;i<image.data.length;i+=4){
    image.data[i]=255;image.data[i+1]=255;image.data[i+2]=255;image.data[i+3]=transparent?0:255;
  }
  if(dark)for(let y=0;y<size;y++){
    const index=(y*size+Math.floor(size/2))*4;
    image.data[index]=35;image.data[index+1]=35;image.data[index+2]=35;image.data[index+3]=255;
  }
  return new Response(new Uint8Array(PNG.sync.write(image)),{headers:{'content-type':'image/png'}});
}
function fakeFetch(input:string|URL,init?:RequestInit){
  const url=new URL(String(input));
  if(url.hostname.endsWith('.supabase.co')){
    if(url.pathname.endsWith('/village_directory'))return Promise.resolve(json(sourceDirectory));
    return Promise.resolve(json(null));
  }
  if(url.pathname.endsWith('/rest/MapInfo/getVVVVExtentGeoref')){
    const args=new URLSearchParams(String(init?.body??''));
    expect(args.get('giscode')).toBe(sourceGis);
    expect(args.get('srs')).toBe('4326');
    return Promise.resolve(json({gisCode:sourceGis,xmin:sourceBounds[0],ymin:sourceBounds[1],xmax:sourceBounds[2],ymax:sourceBounds[3]}));
  }
  if(url.pathname.endsWith('/WMS')){
    expect(url.searchParams.get('gis_code')).toBe(sourceGis);
    expect(url.searchParams.get('SRS')).toBe('EPSG:4326');
    const original=url.searchParams.get('LAYERS')==='OVERLAY_LAYER';
    return Promise.resolve(raster(Number(url.searchParams.get('WIDTH')),true,original));
  }
  if(url.pathname.endsWith('/rest/MapInfo/getPlotAtXY')){
    return Promise.resolve(json({id:'plot_8_4',kide:'8//4'}));
  }
  if(url.pathname.endsWith('/rest/MapInfo/getPlotInfo')){
    return Promise.resolve(json({plotid:'plot_8_4',plotno:'8//4',giscode:gis,
      area:'144',map_area:'144',formatedArea:'144',info:'',xmin:548000,
      ymin:3540000,xmax:548100,ymax:3540100}));
  }
  throw new Error('Unexpected upstream host or path: '+url.toString());
}
beforeEach(()=>{
  vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
  sourceGis=gis;
  sourceBounds=b;
  sourceDirectory=directory;
  calls=vi.fn().mockImplementation(fakeFetch);
  vi.stubGlobal('fetch',calls);
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe('Province-wide live map on demand (not a verified-map publication)',()=>{
  it('requires matching GIS identity and plausible Punjab coordinates',()=>{
    expect(validateLiveBounds({gisCode:gis,xmin:b[0],ymin:b[1],xmax:b[2],ymax:b[3]},gis)).toEqual(b);
    expect(validateLiveBounds({gisCode:'wrong',xmin:b[0],ymin:b[1],xmax:b[2],ymax:b[3]},gis)).toBeNull();
    expect(validateLiveBounds({gisCode:gis,xmin:0,ymin:0,xmax:360,ymax:90},gis)).toBeNull();
  });
  it('opens a live provisional map for a directory village without changing its verification status',async()=>{
    const response=await metadata(request('/api/villages/map?village='+id));
    expect(response.status).toBe(200);
    const map=await response.json();
    expect(map).toMatchObject({available:true,bounds:b,verifiedAt:null,
      backupMapPath:null,village:{id,mapStatus:'unverified'}});
    expect(map.measurementTilePath).toContain('overlay=length-krm');
    expect(map.notice).toContain('provisional');
    expect(map.notice.toLowerCase()).not.toContain('verified');
    expect(map.tilePath).toContain('village='+id);
    expect(response.headers.get('Netlify-CDN-Cache-Control')).toContain('max-age=30');
    const dbReads=calls.mock.calls.filter(([input])=>String(input).includes('.supabase.co'));
    expect(dbReads).toHaveLength(1); // No unnecessary published-registry lookup.
    const wholeSample=calls.mock.calls.map(([input])=>new URL(String(input)))
      .find(url=>url.pathname==='/WMS');
    expect(wholeSample?.searchParams.get('WIDTH')).toBe('256');
    expect(wholeSample?.searchParams.get('HEIGHT')).toBe('256');
    expect(JSON.stringify(map)).not.toContain(gis);
    expect(calls.mock.calls.some(([url])=>String(url).includes('getVVVVExtentGeoref'))).toBe(true);
  });
  it('does not CDN-cache unavailable or missing-source map results',async()=>{
    // Use another source GIS identity: the successful previous test may have
    // populated the deliberately short-lived in-memory cache for Chuharpur.
    const missingGis='0201600602337508';
    calls.mockImplementationOnce(async()=>json({...directory,gis_code:missingGis}))
      .mockImplementationOnce(async()=>json({gisCode:missingGis,xmin:null,ymin:null,xmax:null,ymax:null}));
    const response=await metadata(request('/api/villages/map?village='+id));
    expect(response.status).toBe(200);
    const payload=await response.json();
    expect(payload.available).toBe(false);
    expect(response.headers.get('Netlify-CDN-Cache-Control')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it('serves a bounded live XYZ tile for the same directory village',async()=>{
    const response=await tiles(request('/api/punjab/village-tiles?village='+id+'&z=16&x=46516&y=26607'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const wms=calls.mock.calls.map(([url])=>new URL(url)).find(url=>url.pathname==='/WMS');
    expect(wms?.searchParams.get('gis_code')).toBe(gis);
    expect(wms?.searchParams.get('WIDTH')).toBe('256');
  });
  it('serves original source Karam overlays only for evidenced village GIS IDs',async()=>{
    expect(supportsOriginalKaram(gis)).toBe(true); // Chuharpur has prior PNG evidence
    const map=await (await metadata(request('/api/villages/map?village='+id))).json();
    expect(map.measurementTilePath).toContain('overlay=length-krm');
    const response=await tiles(request('/api/punjab/village-tiles?village='+id+'&z=16&x=46516&y=26607&overlay=length-krm'));
    expect(response.status).toBe(200);
    const wms=calls.mock.calls.map(([url])=>new URL(String(url))).filter(u=>u.pathname==='/WMS').pop();
    expect(wms?.searchParams.get('LAYERS')).toBe('OVERLAY_LAYER');
    expect(wms?.searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
    expect(wms?.searchParams.get('gis_code')).toBe(gis);
  });
  it('opens source Karam labels for Sadhpur using its exact original GIS identity',async()=>{
    sourceGis='0201600602337507';
    sourceBounds=[75.10288183541437,31.663681260351215,75.12452934803908,31.68165645731898];
    sourceDirectory={...directory,name_raw:'ਸਾਧਪੁਰ',village_code:'37507',gis_code:sourceGis,
      district_code:'02',district_name_raw:'ਅੰਮ੍ਰਿਤਸਰ',tehsil_code:'016',tehsil_name_raw:'ਅੰਮ੍ਰਿਤਸਰ-1'};
    const map=await (await metadata(request('/api/villages/map?village='+id))).json();
    expect(map.available).toBe(true);
    expect(map.measurementTilePath).toContain('overlay=length-krm');
    const response=await tiles(request('/api/punjab/village-tiles?village='+id+'&z=16&x=46442&y=26683&overlay=length-krm'));
    expect(response.status).toBe(200);
    const wms=calls.mock.calls.map(([url])=>new URL(String(url))).filter(u=>u.pathname==='/WMS').pop();
    expect(wms?.searchParams.get('gis_code')).toBe(sourceGis);
    expect(wms?.searchParams.get('LAYERS')).toBe('OVERLAY_LAYER');
    expect(wms?.searchParams.get('STYLES')).toBe('OVERLAY_LAYER');
  });
  it('does not offer original Karam imagery for an untested GIS identity',()=>{
    expect(supportsOriginalKaram('0201600602337508')).toBe(false);
    expect(supportsOriginalKaram('')).toBe(false);
  });
  it('detects original Karam marks after map rendering for a new source village',async()=>{
    sourceGis='0201600602337508';
    sourceDirectory={...directory,gis_code:sourceGis,map_status:'unverified'};
    const response=await karam(request('/api/villages/karam?village='+id));
    expect(response.status).toBe(200);
    const result=await response.json();
    expect(result.available).toBe(true);
    expect(result.measurementTilePath).toBe('/api/punjab/village-tiles?village='+id+
      '&z={z}&x={x}&y={y}&overlay=length-krm');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const overlays=calls.mock.calls.map(([url])=>new URL(String(url)))
      .filter(url=>url.pathname==='/WMS'&&url.searchParams.get('LAYERS')==='OVERLAY_LAYER');
    expect(overlays).toHaveLength(1);
    expect(overlays[0].searchParams.get('gis_code')).toBe(sourceGis);
    expect(overlays[0].searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
    expect(overlays[0].searchParams.get('BBOX')).toBe(sourceBounds.join(','));
    expect(overlays[0].searchParams.get('WIDTH')).toBe('256');
    expect(calls.mock.calls.filter(([url])=>String(url).includes('getMapPlots'))).toHaveLength(0);
  });
  it('does not advertise Karam from transparent empty source imagery',async()=>{
    sourceGis='0201600602337509';
    sourceDirectory={...directory,gis_code:sourceGis};
    calls.mockImplementation(async(input:string|URL,init?:RequestInit)=>{
      if(new URL(String(input)).pathname==='/WMS')return raster(256,false,true);
      return fakeFetch(input,init);
    });
    const response=await karam(request('/api/villages/karam?village='+id));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({available:false,measurementTilePath:null});
  });
  it('does not silently treat upstream source errors as missing Karam',async()=>{
    sourceGis='0201600602337510';
    sourceDirectory={...directory,gis_code:sourceGis};
    calls.mockImplementation(async(input:string|URL,init?:RequestInit)=>{
      if(new URL(String(input)).pathname==='/WMS')return new Response('down',{status:503});
      return fakeFetch(input,init);
    });
    const response=await karam(request('/api/villages/karam?village='+id));
    expect(response.status).toBe(503);
    expect(response.headers.get('Netlify-CDN-Cache-Control')).toBeNull();
  });
  it('rejects altered GIS codes and unsupported methods on lazy Karam route',async()=>{
    expect((await karam(request('/api/villages/karam?village='+id+'&gis_code=override'))).status).toBe(400);
    expect((await karam(new Request('http://localhost/api/villages/karam',{method:'POST'}))).status).toBe(405);
    expect(calls).not.toHaveBeenCalled();
  });
  it('pins identical cadastral and Karam tile bounds for pixel alignment',async()=>{
    sourceGis='0201600602337511';
    sourceDirectory={...directory,gis_code:sourceGis};
    const xyz='/api/punjab/village-tiles?village='+id+'&z=16&x=46516&y=26607';
    const base=await tiles(request(xyz));
    const original=await tiles(request(xyz+'&overlay=length-krm'));
    expect(base.status).toBe(200);
    expect(original.status).toBe(200);
    const sourceCalls=calls.mock.calls.map(([u])=>new URL(String(u)))
      .filter(u=>u.pathname==='/WMS');
    const map=sourceCalls.find(u=>u.searchParams.get('LAYERS')==='VILLAGE_MAP')!;
    const markings=sourceCalls.find(u=>u.searchParams.get('LAYERS')==='OVERLAY_LAYER')!;
    for(const param of ['state','gis_code','SRS','BBOX','WIDTH','HEIGHT','VERSION']) {
      expect(markings.searchParams.get(param)).toBe(map.searchParams.get(param));
    }
  });
  it('rejects any live XYZ tile outside its source geographic extent',async()=>{
    const response=await tiles(request('/api/punjab/village-tiles?village='+id+'&z=16&x=0&y=0'));
    expect(response.status).toBe(404);
  });
  it('can request live parcel details for a village not previously published',async()=>{
    const response=await parcelAt(request('/api/punjab/parcel-at?village='+id+'&lon=75.520&lat=32.027'));
    expect(response.status).toBe(200);
    const parcel=await response.json();
    expect(parcel).toMatchObject({villageId:id,khasra:'8//4',ownershipAvailable:false,owners:[]});
    expect(calls.mock.calls.some(([url])=>String(url).includes('getPlotInfo'))).toBe(true);
  });
});
