import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import parcelSearch from '../netlify/functions/punjab-parcel-search';
import parcelAt from '../netlify/functions/punjab-parcel-at';
import parcelDetail from '../netlify/functions/punjab-parcel-detail';
import parcelHighlight from '../netlify/functions/punjab-parcel-highlight';
import {formatEstimatedMapArea} from '../shared/client-api';
import {parseOwners,safeParcel,toNative,toGeographic,validKhasra} from '../netlify/lib/punjab-parcels';

const id='565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const code='0808904533628011';
const plotId='_3PApIFqTs2mw0VK_o8sYA';
const khasra='10//21';
const row={
 id,name_raw:'ਨਾਨੋਹਾਰਨੀ',village_code:'28011',gis_code:code,
 district_code:'08',district_name_raw:'ਗੁਰਦਾਸਪੁਰ',tehsil_code:'089',
 tehsil_name_raw:'ਕਲਾਨੌਰ',kanungo_code:'045',kanungo_name_raw:'ਭੰਡਾਲ',
 patwar_code:'336',patwar_name_raw:'ਭੰਡਾਲ',map_status:'raster_verified',
 geographic_bounds:[75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263],
 verified_at:'2026-11-19T00:00:00Z',attribution:'Punjab BhuNaksha',
 use_notice:'Provisional viewing only.',village_aliases:[],
};
const rawOwner='Khewat No: 57\nOwner Name: ਟੈਸਟ ਸਿੰਘ ਪਿਤਾ ਕਰਤਾਰ ਸਿੰਘ\nOwner Share: 1/4\nLand Type: Agricultural\nField Area: 2 ਕਨਾਲ 4 ਮਰਲਾ\n--------------------------------------------------\nKhewat No: 57\nOwner Name: Test B\nOwner Share: 1/2\nLand Type: Agricultural\nField Area: 2 ਕਨਾਲ 4 ਮਰਲਾ';
const source={
 giscode:code,plotid:plotId,plotno:khasra,area:4046.86,
 map_area:4046.856422321362,formatedArea:'4047.0',
 xmin:516980,ymin:3537160,xmax:517040,ymax:3537200,
 info:rawOwner,the_geom:'MULTIPOLYGON(((...)))',
 infoLinks:'<img src=x onerror=alert(1)>',
 ownerplots:['10//21'],
};
const request=(path:string)=>new Request('http://localhost'+path);
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
let calls:ReturnType<typeof vi.fn>;
let upstream:Record<string,unknown>;
beforeEach(()=>{
 vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
 vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
 upstream={
  getMapPlots:{id:['not-match',plotId,'another'],kide:['5//3',khasra,'6//2']},
  getPlotInfo:source,
  getPlotAtXY:{id:plotId,kide:khasra},
 };
 calls=vi.fn().mockImplementation(async(input:string|URL,init?:RequestInit)=>{
  const url=new URL(String(input));
  if(url.hostname==='vyszgrzpkdjrdmhizqyr.supabase.co')return json(row);
  if(url.hostname!=='gisbhunaksha.punjab.gov.in')throw new Error('wrong host');
  if(url.pathname==='/WMS')return new Response(new Uint8Array([137,80,78,71,13,10,26,10,0]),{headers:{'content-type':'image/png'}});
  const kind=url.pathname.split('/').pop()!;
  const form=new URLSearchParams(String(init?.body??''));
  expect(form.get('state')).toBe('03');
  expect(form.get('giscode')).toBe(code);
  expect(init?.method).toBe('POST');
  return json(upstream[kind]??null);
 });
 vi.stubGlobal('fetch',calls);
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
const prefix=`?village=${id}`;
describe('Live-first Kisaan Punjab parcel adapter',()=>{
 it('converts actual sampled Punjab geographic/native coordinates within decimetres',()=>{
  const [x,y]=toNative(75.65796358865596,31.33061405329907);
  expect(Math.abs(x-562596.0741)).toBeLessThan(.1);
  expect(Math.abs(y-3466430.1078)).toBeLessThan(.1);
  const [lon,lat]=toGeographic(x,y);
  expect(Math.abs(lon-75.65796358865596)).toBeLessThan(.00000001);
  expect(Math.abs(lat-31.33061405329907)).toBeLessThan(.00000001);
  expect(()=>toNative(NaN,31)).toThrow();
  expect(()=>toNative(0,0)).toThrow();
 });
 it('parses untrusted Punjabi owner blocks without inferring parcel-wide shares',()=>{
  expect(parseOwners(rawOwner)).toEqual([
   {fullName:'ਟੈਸਟ ਸਿੰਘ ਪਿਤਾ ਕਰਤਾਰ ਸਿੰਘ',share:'1/4',khewat:'57',
     landType:'Agricultural',fieldArea:'2 ਕਨਾਲ 4 ਮਰਲਾ'},
   {fullName:'Test B',share:'1/2',khewat:'57',
     landType:'Agricultural',fieldArea:'2 ਕਨਾਲ 4 ਮਰਲਾ'},
  ]);
  expect(parseOwners('')).toEqual([]);
  expect(parseOwners('Owner Name:  \r\nOwner Share: 1/2')).toEqual([]);
  expect(parseOwners('Owner Name: Test C\r\nOwner Share:  \r\nKhewat No: 8')).toEqual([
   {fullName:'Test C',share:null,khewat:'8',landType:null,fieldArea:null},
  ]);
  expect(safeParcel({...source,info:''},code,plotId,khasra).ownershipAvailable).toBe(false);
  expect(safeParcel(source,code,plotId,khasra).ownerShareScopeVerified).toBe(false);
  expect(JSON.stringify(safeParcel(source,code,plotId,khasra))).not.toContain('onerror');
  expect(validKhasra(khasra)).toBe(true);
  expect(validKhasra('https://evil.test/')).toBe(false);
 });
 it('looks up source plot IDs without silently merging duplicate khasra labels',async()=>{
  upstream.getMapPlots={id:[plotId,'separate-plot-id'],kide:[khasra,khasra]};
  const response=await parcelSearch(request('/api/punjab/parcel-search'+prefix+'&khasra=10%2F%2F21'));
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data.results).toEqual([{plotId,khasra},{plotId:'separate-plot-id',khasra}]);
  expect(data.source).toContain('live');
  expect(data.villageId).toBe(id);
  const upstreamCall=calls.mock.calls.find(([url])=>String(url).endsWith('/getMapPlots'));
  expect(upstreamCall![1].body.toString()).toContain('giscode='+code);
 });
 it('returns safe parcel details and all original owner share strings',async()=>{
  const response=await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'));
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data.khasra).toBe(khasra);
  expect(data.mapAreaRaw).toBe('4046.856422321362');
  expect(data.owners).toHaveLength(2);
  expect(data.owners[0].share).toBe('1/4');
  expect(data.bounds).toHaveLength(4);
  expect(JSON.stringify(data)).not.toContain('the_geom');
  expect(JSON.stringify(data)).not.toContain('onerror');
 });
 it('calculates the square-foot estimate from a matching Punjab map outline',async()=>{
  upstream.getPlotInfo={...source, map_area: 5000,
   the_geom: 'MULTIPOLYGON(((516980 3537160, 517080 3537160, 517080 3537210, 516980 3537210, 516980 3537160)))'};
  const response=await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'));
  expect(response.status).toBe(200);
  const data=await response.json();
  expect(data.mapAreaRaw).toBe('5000');
  expect(data.estimatedMapAreaSqFt).toBeCloseTo(53819.552, 3);
  expect(formatEstimatedMapArea(data.estimatedMapAreaSqFt)).toBe('53,820 sq ft');
  expect(JSON.stringify(data)).not.toContain('the_geom');
 });
 it('withholds the estimate for mismatched areas or non-Punjab coordinates',()=>{
  const localOutline='POLYGON((516980 3537160, 517080 3537160, 517080 3537210, 516980 3537210, 516980 3537160))';
  const unknownOutline='POLYGON((0 0, 100 0, 100 50, 0 50, 0 0))';
  expect(safeParcel({...source, the_geom: localOutline},code).estimatedMapAreaSqFt).toBeNull();
  expect(safeParcel({...source, the_geom: unknownOutline, map_area: 5000},code).estimatedMapAreaSqFt).toBeNull();
  expect(safeParcel({...source, the_geom: localOutline, map_area: null},code).estimatedMapAreaSqFt).toBeNull();
  expect(formatEstimatedMapArea(undefined)).toBeNull();
 });
 it('uses live native XY plot hit to fetch details after map click',async()=>{
  const response=await parcelAt(request('/api/punjab/parcel-at'+prefix+'&lon=75.17981447&lat=31.97036220'));
  expect(response.status).toBe(200);
  const hit=calls.mock.calls.find(([url])=>String(url).endsWith('/getPlotAtXY'));
  const form=new URLSearchParams(String(hit![1].body));
  expect(Number(form.get('x'))).toBeGreaterThan(516900);
  expect(Number(form.get('x'))).toBeLessThan(517100);
  expect(Number(form.get('y'))).toBeGreaterThan(3537000);
  expect(calls.mock.calls.some(([url])=>String(url).endsWith('/getPlotInfo'))).toBe(true);
 });
 it('returns a definite no-plot result for genuine source HTTP 204',async()=>{
  calls.mockImplementationOnce(async()=>json(row)).mockResolvedValueOnce(new Response(null,{status:204}));
  const response=await parcelAt(request('/api/punjab/parcel-at'+prefix+'&lon=75.17981447&lat=31.97036220'));
  expect(response.status).toBe(200);
  expect((await response.json()).status).toBe('no_parcel');
 });
 it('refuses mismatched source village or plot identity',async()=>{
  upstream.getPlotInfo={...source,plotid:'WRONG'};
  expect((await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'))).status).toBe(502);
  upstream.getPlotInfo={...source,plotid:plotId,giscode:'OTHER'};
  expect((await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'))).status).toBe(502);
 });
 it.each([
  '/api/punjab/parcel-search'+prefix+'&khasra=invalid%26x',
  '/api/punjab/parcel-search'+prefix+'&khasra=1&khasra=2',
  '/api/punjab/parcel-detail'+prefix+'&plotId=%2F..&khasra=1',
  '/api/punjab/parcel-at'+prefix+'&lon=200&lat=33',
  '/api/punjab/parcel-at'+prefix+'&lon=75.18&lat=32.9',
  '/api/punjab/parcel-at'+prefix+'&lon=75.18&lat=31.96&host=evil',
 ])('rejects abusive or out-of-village requests: %s',async path=>{
  const result=path.includes('parcel-search')?await parcelSearch(request(path)):
    path.includes('parcel-detail')?await parcelDetail(request(path)):await parcelAt(request(path));
  expect(result.status).toBe(400);
 });
 it('never accepts an unknown village absent from the imported public directory',async()=>{
  calls.mockImplementationOnce(async()=>json(null)).mockImplementationOnce(async()=>json(null));
  const result=await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'));
  expect(result.status).toBe(404);
  expect(calls).toHaveBeenCalledTimes(2);
 });
 it('returns a controlled retry error if the live source fails',async()=>{
  calls.mockImplementationOnce(async()=>json(row)).mockResolvedValueOnce(new Response('secret failure',{status:503}));
  const response=await parcelDetail(request('/api/punjab/parcel-detail'+prefix+'&plotId='+plotId+'&khasra=10%2F%2F21'));
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain('secret failure');
 });
 it('renders a selected parcel highlight through the fixed WMS, never a user-provided WMS URL',async()=>{
  const q=prefix+'&plotId='+plotId+'&z=16&x=46454&y=26621';
  const response=await parcelHighlight(request('/api/punjab/parcel-highlight'+q));
  expect(response.status).toBe(200);
  const wmsCall=calls.mock.calls.find(([url])=>new URL(String(url)).pathname==='/WMS');
  const url=new URL(String(wmsCall![0]));
  expect(url.searchParams.get('LAYERS')).toBe('PLOT_LIST');
  expect(url.searchParams.get('STYLES')).toBe('PLOT_SELECTION');
  expect(url.searchParams.get('plot_id')).toBe(plotId);
  expect(url.hostname).toBe('gisbhunaksha.punjab.gov.in');
 });
});
