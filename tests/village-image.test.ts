import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PNG } from 'pngjs';
import handler from '../netlify/functions/village-image';

const id='c3cd5d26-11d6-405f-9d76-0e405dca5fee';
const gis='0100702120429880';
const b=[75.39968476441219,31.200501020635894,75.45145853627771,31.23184570544605];
const path='/api/punjab/village-image?village='+id+
  '&west=75.410000&south=31.210000&east=75.420000&north=31.220000&width=512&height=512';
const request=(p:string)=>new Request('http://localhost'+p);
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{
  status,headers:{'content-type':'application/json'}});
let calls:ReturnType<typeof vi.fn>;
function png(width:number,height:number){
  return new Response(new Uint8Array(PNG.sync.write(new PNG({width,height}))),{
    headers:{'content-type':'image/png'}});
}
beforeEach(()=>{
  vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
  calls=vi.fn().mockImplementation(async(input:string|URL,init?:RequestInit)=>{
    const url=new URL(String(input));
    if(url.hostname.endsWith('.supabase.co')){
      if(url.pathname.endsWith('/village_directory'))
        return json({id,gis_code:gis,map_status:'unverified',name_raw:'ਉੱਗੀ-1',
          village_code:'29880',district_code:'01',district_name_raw:'ਜਲੰਧਰ',
          tehsil_code:'007',tehsil_name_raw:'ਨਕੋਦਰ',
          kanungo_code:'021',kanungo_name_raw:'',patwar_code:'204',patwar_name_raw:''});
      return json(null);
    }
    if(url.pathname.endsWith('/rest/MapInfo/getVVVVExtentGeoref')){
      expect(new URLSearchParams(String(init?.body)).get('giscode')).toBe(gis);
      return json({gisCode:gis,xmin:b[0],ymin:b[1],xmax:b[2],ymax:b[3]});
    }
    if(url.pathname.endsWith('/WMS'))
      return png(Number(url.searchParams.get('WIDTH')),Number(url.searchParams.get('HEIGHT')));
    throw new Error('Unexpected request '+url.pathname);
  });
  vi.stubGlobal('fetch',calls);
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('single selected-village live WMS viewport',()=>{
  it('returns one geographically bounded PNG image with original base labels',async()=>{
    const response=await handler(request(path));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Server-Timing')).toMatch(
      /^lookup;dur=\\d+,wms;dur=\\d+$/,
    );
    // Non-published villages must not perform the old extra registry read.
    expect(calls.mock.calls.filter(([u])=>
      new URL(String(u)).hostname.endsWith('.supabase.co'))).toHaveLength(1);
    const remote=calls.mock.calls.map(([u])=>new URL(String(u)))
      .find(x=>x.pathname==='/WMS')!;
    expect(remote.hostname).toBe('gisbhunaksha.punjab.gov.in');
    expect(remote.searchParams.get('gis_code')).toBe(gis);
    expect(remote.searchParams.get('LAYERS')).toBe('VILLAGE_MAP');
    expect(remote.searchParams.get('BBOX')).toBe('75.41,31.21,75.42,31.22');
    expect(remote.searchParams.get('WIDTH')).toBe('512');
    expect(remote.searchParams.get('HEIGHT')).toBe('512');
    expect(remote.searchParams.get('SRS')).toBe('EPSG:4326');
    expect(calls.mock.calls.filter(([u])=>String(u).includes('/WMS'))).toHaveLength(1);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(24);
  });
  it('uses the identical viewport for original Karam imagery without invented lengths',async()=>{
    const response=await handler(request(path+'&overlay=length-krm'));
    expect(response.status).toBe(200);
    const remote=calls.mock.calls.map(([u])=>new URL(String(u)))
      .find(x=>x.pathname==='/WMS')!;
    expect(remote.searchParams.get('BBOX')).toBe('75.41,31.21,75.42,31.22');
    expect(remote.searchParams.get('LAYERS')).toBe('OVERLAY_LAYER');
    expect(remote.searchParams.get('STYLES')).toBe('OVERLAY_LAYER');
    expect(remote.searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
    expect(remote.searchParams.get('gis_code')).toBe(gis);
  });
  it.each([
    path+'&gis_code=evil',path+'&LAYERS=arbitrary',path+'&overlay=wrong',
    path+'&width=9000',path.replace('west=75.410000','west=0'),
    path.replace('west=75.410000','west=75.999000'),
    path.replace('east=75.420000','east=75.300000'),
    path.replace('width=512','width=512&width=512'),
  ])('rejects invalid, off-village and arbitrary WMS parameters: %s',async(input)=>{
    const response=await handler(request(input));
    expect([400,404]).toContain(response.status);
    expect(calls.mock.calls.some(([u])=>String(u).includes('/WMS'))).toBe(false);
  });
  it('fails closed when the source image content is not a real correctly-sized PNG',async()=>{
    const original=calls.getMockImplementation() as (input:string|URL,init?:RequestInit)=>Promise<Response>;
    calls.mockImplementation(async(input:string|URL,init?:RequestInit)=>{
      if(new URL(String(input)).pathname==='/WMS')return png(256,256);
      return original(input,init);
    });
    expect((await handler(request(path))).status).toBe(502);
  });
  it('does not classify a source outage as missing village data',async()=>{
    const original=calls.getMockImplementation() as (input:string|URL,init?:RequestInit)=>Promise<Response>;
    calls.mockImplementation(async(input:string|URL,init?:RequestInit)=>{
      if(new URL(String(input)).pathname==='/WMS')return new Response('unavailable',{status:503});
      return original(input,init);
    });
    expect((await handler(request(path))).status).toBe(502);
  });
});
