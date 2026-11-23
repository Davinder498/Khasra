import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import search from '../netlify/functions/villages';
import browse from '../netlify/functions/village-browse';
import metadata from '../netlify/functions/village-map';
import tiles from '../netlify/functions/village-tiles';
import type { VillageRow } from '../netlify/lib/registry';

const id = 'b9603bc2-c4ae-4c8f-a955-801b87124248';
const row: VillageRow = {
  id, name_raw: 'ਨਾਨੋਹਾਰਨੀ', village_code: '28011', gis_code: '0808904533628011',
  district_code: '08', district_name_raw: 'ਗੁਰਦਾਸਪੁਰ', tehsil_code: '089', tehsil_name_raw: 'ਕਲਾਨੌਰ',
  kanungo_code: '045', kanungo_name_raw: 'ਭੰਡਾਲ', patwar_code: '336', patwar_name_raw: 'ਭੰਡਾਲ',
  map_status: 'raster_verified', geographic_bounds: [75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263],
  verified_at: '2026-10-09T00:00:00Z', attribution: 'Punjab BhuNaksha', use_notice: 'Provisional viewing only; accuracy unverified.',
  village_aliases: [{ name_raw: 'Nanoharni', language: 'pa-Latn', alias_type: 'human_reviewed', provenance: 'Project owner reviewed' }],
};
const png = new Uint8Array([137,80,78,71,13,10,26,10,0]);
const request = (path: string) => new Request(`http://localhost${path}`);
const validTile = `/api/punjab/village-tiles?village=${id}&z=16&x=46454&y=26621`;
let fetcher: ReturnType<typeof vi.fn>;
function dbResponse(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }); }

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
  fetcher = vi.fn().mockImplementation(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/rpc/search_villages')) return dbResponse([row]);
    if (url.pathname.endsWith('/rpc/search_village_directory')) return dbResponse([{...row,map_status:'raster_verified'}]);
    if (url.pathname.endsWith('/rpc/browse_village_directory')) {
      const args=JSON.parse(String(init?.body??'{}'));
      return dbResponse(args.p_district==='08'
        ? [{code:'089',name:'ਕਲਾਨੌਰ'}]
        : [{code:'08',name:'ਗੁਰਦਾਸਪੁਰ'}]);
    }
    if (url.pathname.endsWith('/village_directory')) {
      if(url.searchParams.has('district_code')) {
        return new Response(JSON.stringify([{...row,map_status:'raster_verified'}]),{
          headers:{'content-type':'application/json','content-range':'0-0/1'},
        });
      }
      // The fast metadata path reads public directory before inspecting the
      // separately published map registry; default sample is published.
      return dbResponse(row);
    }
    if (url.hostname.endsWith('.supabase.co')) return dbResponse(row);
    return new Response(png, { headers: { 'content-type': 'image/png' } });
  });
  vi.stubGlobal('fetch',fetcher);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('registry API through pinned Supabase SDK', () => {
  it.each(['ਨਾਨੋਹਾਰਨੀ','Nanoharni','ਨਾਨੋ Nanoharni','0808904533628011'])(
    'accepts Unicode/alias/code search and binds RPC arguments: %s', async q => {
      const response = await search(request(`/api/villages?q=${encodeURIComponent(q)}`));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.villages[0]).toMatchObject({ id, name: 'ਨਾਨੋਹਾਰਨੀ', aliases: [{ name: 'Nanoharni' }], district: {code:'08'}, tehsil:{code:'089'} });
      expect(body.limit).toBe(20);
      expect(fetcher.mock.calls.some(([url])=>String(url).includes('search_village_directory'))).toBe(true);
      expect(body.coverage).toContain('imported Punjab village directory');
      const [url, init] = fetcher.mock.calls[0];
      expect(new URL(url).hostname).toBe('vyszgrzpkdjrdmhizqyr.supabase.co');
      expect(JSON.parse(init.body)).toEqual({p_query:q,p_district:null,p_tehsil:null,p_limit:20});
      expect(init.redirect).toBe('error'); expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(JSON.stringify(body)).not.toContain('gis_code');
      expect(JSON.stringify(body)).not.toContain('sb_publishable');
    });

  it.each(['','?q=a','?q=ok&q=again','?q=ok&limit=100','?q=%25','?q='+ 'a'.repeat(81)])('rejects malformed or abusive search: %s', async suffix => {
    expect((await search(request(`/api/villages${suffix}`))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('returns explicit empty results and a safe retryable database failure', async () => {
    fetcher.mockResolvedValueOnce(dbResponse([])).mockResolvedValueOnce(dbResponse([]));
    expect((await (await search(request('/api/villages?q=zz'))).json()).villages).toEqual([]);
    fetcher.mockResolvedValueOnce(dbResponse({message:'internal connection details'},500));
    const response = await search(request('/api/villages?q=zz'));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('internal connection details');
  });

  it('lists district villages immediately, with optional tehsil filter and paged results',async()=>{
    const districts=await (await browse(request('/api/villages/browse'))).json();
    expect(districts.level).toBe('district');
    expect(districts.items).toEqual([{code:'08',name:'ਗੁਰਦਾਸਪੁਰ'}]);
    const response=await browse(request('/api/villages/browse?district=08'));
    expect(response.status).toBe(200);
    const body=await response.json();
    expect(body).toMatchObject({level:'village',limit:50,page:0,total:1,hasMore:false,
      villages:[{name:'ਨਾਨੋਹਾਰਨੀ',code:'28011',tehsil:{code:'089'}}]});
    expect(body.items).toEqual([{code:'089',name:'ਕਲਾਨੌਰ'}]);
    const url=fetcher.mock.calls.map(([input])=>new URL(input)).find(u=>u.pathname.endsWith('/village_directory'));
    expect(url?.searchParams.get('district_code')).toBe('eq.08');
    expect(url?.searchParams.get('limit')).toBe('50');
    expect(url?.searchParams.get('offset')).toBe('0');
    const filtered=await browse(request('/api/villages/browse?district=08&tehsil=089&page=1'));
    expect(filtered.status).toBe(200);
    const filteredBody=await filtered.json();
    expect(filteredBody).toMatchObject({level:'village',page:1});
    const scoped=fetcher.mock.calls.map(([input])=>new URL(input)).filter(u=>u.pathname.endsWith('/village_directory')).at(-1);
    expect(scoped?.searchParams.get('tehsil_code')).toBe('eq.089');
    expect(scoped?.searchParams.get('offset')).toBe('50');
  });
  it('supports more than 20 Bhunaksha villages in a selected district',async()=>{
    const rows=Array.from({length:50},(_,i)=>({
      ...row,id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,
      name_raw:`Village ${i}`,map_status:'unverified',
    }));
    fetcher.mockImplementation(async (input:string|URL)=>{
      const url=new URL(input);
      if(url.pathname.endsWith('/rpc/browse_village_directory'))return dbResponse([{code:'089',name:'ਕਲਾਨੌਰ'}]);
      if(url.pathname.endsWith('/village_directory'))return new Response(JSON.stringify(rows),{
        headers:{'content-type':'application/json','content-range':'0-49/117'},
      });
      return dbResponse([]);
    });
    const body=await (await browse(request('/api/villages/browse?district=08'))).json();
    expect(body.villages).toHaveLength(50);
    expect(body.total).toBe(117);
    expect(body.hasMore).toBe(true);
  });

  it.each(['?tehsil=089','?district=8','?district=08&tehsil=89','?district=08&district=01','?state=03',
    '?page=1','?district=08&page=-1','?district=08&page=101','?district=08&page=01','?district=08&page=1&page=2'])(
    'rejects invalid browse queries: %s', async suffix => {
      expect((await browse(request(`/api/villages/browse${suffix}`))).status).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    });

  it('resolves metadata with a UUID, approved bounds, attribution and an internal route', async () => {
    const response = await metadata(request(`/api/villages/map?village=${id}`));
    const body = await response.json();
    expect(body.available).toBe(true); expect(body.bounds).toEqual(row.geographic_bounds);
    expect(body.tilePath).toBe(`/api/punjab/village-tiles?village=${id}&z={z}&x={x}&y={y}`);
    expect(body.measurementTilePath).toBe(`/api/punjab/village-tiles?village=${id}&z={z}&x={x}&y={y}&overlay=length-krm`);
    expect(body.backupMapPath).toBe(`/api/punjab/village-backup?village=${id}&projection=geographic`);
    expect(body.notice).toContain('accuracy unverified');
    const registryUrl = fetcher.mock.calls.map(([url])=>new URL(url))
      .find(url=>url.pathname.endsWith('/villages'));
    expect(registryUrl?.searchParams.get('id')).toBe(`eq.${id}`);
    expect(registryUrl?.searchParams.get('published')).toBe('eq.true');
    expect(fetcher.mock.calls[0][0]).toContain('/village_directory');
    expect(response.headers.get('Netlify-CDN-Cache-Control')).toContain('max-age=30');
    expect(JSON.stringify(body)).not.toContain('gisbhunaksha');
  });

  it.each(['unverified','extent_verified','unavailable'])('does not expose a loadable map for %s', async status => {
    fetcher.mockResolvedValueOnce(dbResponse({...row,map_status:status}))
      .mockResolvedValueOnce(dbResponse({gisCode:row.gis_code,xmin:null,ymin:null,xmax:null,ymax:null}));
    const body = await (await metadata(request(`/api/villages/map?village=${id}`))).json();
    expect(body).toMatchObject({available:false,bounds:null,tilePath:null,measurementTilePath:null,backupMapPath:null});
  });

  it('treats unknown/unpublished UUID as not found', async () => {
    fetcher.mockResolvedValueOnce(dbResponse(null));
    expect((await metadata(request(`/api/villages/map?village=${id}`))).status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('returns a clearly unverified map for an imported, unpublished village',async()=>{
    fetcher.mockResolvedValueOnce(dbResponse({
      id,gis_code:row.gis_code,name_raw:'ਗੈਰ-ਪ੍ਰਕਾਸ਼ਿਤ',village_code:'441',district_code:'08',
      district_name_raw:'ਗੁਰਦਾਸਪੁਰ',tehsil_code:'089',tehsil_name_raw:'ਕਲਾਨੌਰ',
      kanungo_code:'045',kanungo_name_raw:'ਭੰਡਾਲ',
      patwar_code:'336',patwar_name_raw:'ਭੰਡਾਲ',map_status:'unverified',
    })).mockResolvedValueOnce(dbResponse({
      gisCode:row.gis_code,xmin:null,ymin:null,xmax:null,ymax:null,
    }));
    const response=await metadata(request(`/api/villages/map?village=${id}`));
    expect(response.status).toBe(200);
    const payload=await response.json();
    expect(payload).toMatchObject({available:false,tilePath:null,bounds:null,measurementTilePath:null,backupMapPath:null});
    expect(payload.village.name).toBe('ਗੈਰ-ਪ੍ਰਕਾਸ਼ਿਤ');
    expect(JSON.stringify(payload)).not.toContain('source_evidence');
  });

  it.each(['','?village=0808904533628011','?village=nope',`?village=${id}&village=${id}`,`?village=${id}&gis_code=other`])(
    'rejects missing/invalid/overridden UUID metadata queries: %s', async suffix => {
      expect((await metadata(request(`/api/villages/map${suffix}`))).status).toBe(400); expect(fetcher).not.toHaveBeenCalled();
    });

  it('fails closed without config and rejects secret or legacy keys', async () => {
    for (const key of ['','sb_secret_example','eyJlegacy']) {
      vi.stubEnv('SUPABASE_PUBLISHABLE_KEY',key);
      expect((await search(request('/api/villages?q=ok'))).status).toBe(503);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('rejects non-GET on every endpoint', async () => {
    for (const handler of [search,browse,metadata,tiles]) expect((await handler(new Request('http://localhost',{method:'POST'}))).status).toBe(405);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

  it('deduplicates already published villages while preserving reviewed aliases',async()=>{
    const response=await search(request('/api/villages?q=Nanoharni'));
    expect(response.status).toBe(200);
    const body=await response.json();
    expect(body.villages).toHaveLength(1);
    expect(body.villages[0].aliases[0].name).toBe('Nanoharni');
  });

describe('selected-village tile security and upstream failures', () => {
  it('looks up the approved GIS code and fixes all WMS options server-side', async () => {
    const response = await tiles(request(validTile)); expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url,init] = fetcher.mock.calls[1];
    expect(url.origin+url.pathname).toBe('https://gisbhunaksha.punjab.gov.in/WMS');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({state:'03',gis_code:row.gis_code,VERSION:'1.1.1',SRS:'EPSG:4326',LAYERS:'VILLAGE_MAP',WIDTH:'256',HEIGHT:'256'});
    expect(init.redirect).toBe('error'); expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it.each(['z=11&x=1&y=1','z=20&x=1&y=1','z=-1&x=1&y=1','z=16&x=1.1&y=1','z=16&x=65536&y=1',
    'z=16&x=1e3&y=1','z=16&x=01&y=1','z=16&x=1&x=2&y=1','z=16&x=1&y=1&BBOX=1,2,3,4','z=16&x=1&y=1&url=https://bad.test'])(
    'rejects malformed XYZ and upstream override attempts: %s', async query => {
      expect((await tiles(request(`/api/punjab/village-tiles?village=${id}&${query}`))).status).toBe(400); expect(fetcher).not.toHaveBeenCalled();
    });
  it.each(['','village=nope&','village=0808904533628011&'])(
    'rejects invalid tile village identity: %s', async prefix => {
      expect((await tiles(request(`/api/punjab/village-tiles?${prefix}z=16&x=1&y=1`))).status).toBe(400); expect(fetcher).not.toHaveBeenCalled();
    });
  it('rejects unknown UUID without reaching Punjab', async () => {
    fetcher.mockResolvedValueOnce(dbResponse(null))
      .mockResolvedValueOnce(dbResponse(null)); // not in protected registry or public directory
    expect((await tiles(request(validTile))).status).toBe(404);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each([
    {...row,map_status:'extent_verified'}, {...row,map_status:'unavailable'}, {...row,geographic_bounds:null},
    {...row,geographic_bounds:[75,32,74,33]}, {...row,gis_code:'bad'},
  ])('rejects unverified/invalid village map records', async candidate => {
    fetcher.mockResolvedValueOnce(dbResponse(candidate))
      .mockResolvedValueOnce(dbResponse(null));
    expect((await tiles(request(validTile))).status).toBe(409);
    expect(fetcher).toHaveBeenCalledTimes(2); // no directory fallback in this fixture
  });
  it('returns source LENGTH_KRM as a separately selected raster tile without accepting layer IDs from clients', async () => {
    const response = await tiles(request(validTile + '&overlay=length-krm'));
    expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const url = new URL(fetcher.mock.calls[1][0]);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      LAYERS:'OVERLAY_LAYER',STYLES:'OVERLAY_LAYER',overlay_codes:'c8JskKkQTvyWcMpKwtkg0Q,',
      state:'03',gis_code:row.gis_code,SRS:'EPSG:4326',VERSION:'1.1.1'
    });
    expect(url.searchParams.get('BBOX')).not.toBeNull();
  });
  it.each(['&overlay=anything','&overlay=length-krm&overlay=length-krm',
    '&overlay_codes=c8JskKkQTvyWcMpKwtkg0Q,','&overlay=length-krm&gis_code=arbitrary'])(
    'rejects arbitrary and duplicated original-measurement layer requests: %s', async suffix => {
      expect((await tiles(request(validTile+suffix))).status).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    });
  it('keeps the UI overlay hidden until source-checked but pins direct WMS requests', async () => {
    const other = {...row,gis_code:'0100101009030352'};
    fetcher.mockResolvedValueOnce(dbResponse(other))
      .mockResolvedValueOnce(dbResponse(other));
    const map = await (await metadata(request(`/api/villages/map?village=${id}`))).json();
    expect(map.available).toBe(true);
    expect(map.measurementTilePath).toBeNull();
    fetcher.mockClear();
    fetcher.mockResolvedValueOnce(dbResponse(other));
    const response=await tiles(request(validTile+'&overlay=length-krm'));
    expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const fixed=new URL(fetcher.mock.calls[1][0]);
    expect(fixed.hostname).toBe('gisbhunaksha.punjab.gov.in');
    expect(fixed.searchParams.get('gis_code')).toBe(other.gis_code);
    expect(fixed.searchParams.get('LAYERS')).toBe('OVERLAY_LAYER');
    expect(fixed.searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
  });
  it('rejects a tile outside the selected bounds before Punjab fetch', async () => {
    expect((await tiles(request(`/api/punjab/village-tiles?village=${id}&z=16&x=0&y=0`))).status).toBe(404); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it.each([
    () => new Response('down',{status:503}), () => new Response('xml',{headers:{'content-type':'text/xml'}}),
    () => new Response('not PNG',{headers:{'content-type':'image/png'}}),
  ])('rejects invalid upstream responses', async upstream => {
    fetcher.mockResolvedValueOnce(dbResponse(row)).mockResolvedValueOnce(upstream()); expect((await tiles(request(validTile))).status).toBe(502);
  });
  it.each([['TimeoutError',504],['TypeError',502]])('handles upstream %s safely', async (name,status) => {
    fetcher.mockResolvedValueOnce(dbResponse(row)).mockRejectedValueOnce(Object.assign(new Error('sensitive upstream detail'),{name}));
    const response = await tiles(request(validTile)); expect(response.status).toBe(status); expect(await response.text()).not.toContain('sensitive');
  });
  it('returns 503 when registry lookup fails', async () => {
    fetcher.mockResolvedValueOnce(dbResponse({message:'db down'},500)); expect((await tiles(request(validTile))).status).toBe(503); expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
