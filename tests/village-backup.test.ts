import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import backup from '../netlify/functions/village-backup';

const id = '565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const path = `/api/punjab/village-backup?village=${id}`;
const stored = {
  type: 'FeatureCollection',
  features: [{
    type: 'Feature',
    geometry: { type: 'MultiPolygon', coordinates: [[[[75.1, 31.9],[75.2,31.9],[75.2,32],[75.1,31.9]]]] },
    properties: {
      sourcePlotId: 'opaque-id-1',
      khasra: '1//23',
      mapAreaRaw: '4046.86',
      ownerName: 'SHOULD NEVER REACH CLIENT',
      ownerShare: 'SHOULD NEVER REACH CLIENT',
      sourceData: { info: 'DO NOT EXPOSE' },
    },
  }],
  metadata: {
    villageId: id,
    villageName: 'ਨਾਨੋਹਾਰਨੀ',
    projection: 'geographic',
    featureCount: 1,
    oldestSourceCheck: '2026-11-02T00:00:00Z',
    latestSourceCheck: '2026-11-19T00:00:00Z',
    attribution: 'Punjab BhuNaksha',
  },
};
const request = (url = path) => new Request(`http://localhost${url}`);
let fetcher: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.stubEnv('KISAAN_BACKUP_PUBLISH_APPROVED', '');
  vi.stubEnv('SUPABASE_URL', 'https://vyszgrzpkdjrdmhizqyr.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_mocktest');
  fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(stored), {
    headers: { 'Content-Type': 'application/json' },
  }));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('closed-by-default saved cadastral map backup', () => {
  it('refuses public display without explicit source-republication approval', async () => {
    const response = await backup(request());
    expect(response.status).toBe(503);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([
    '/api/punjab/village-backup',
    '/api/punjab/village-backup?village=invalid',
    path+'&owner=true',
    path+'&projection=garbage',
    path+'&projection=geographic&projection=native',
    path+'&village='+id,
  ])('rejects malformed requests before database access: %s', async url => {
    expect((await backup(request(url))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('rejects POST and any unapproved village', async () => {
    expect((await backup(new Request('http://localhost'+path, {method:'POST'}))).status).toBe(405);
    const other = '/api/punjab/village-backup?village=7c395cd9-be96-4fd8-8c61-90e2cc5d6051';
    expect((await backup(request(other))).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('returns a restricted, source-dated, owner-free GeoJSON map if approval is explicitly enabled', async () => {
    vi.stubEnv('KISAAN_BACKUP_PUBLISH_APPROVED','true');
    const response = await backup(request());
    expect(response.status).toBe(200);
    const map = await response.json();
    expect(map.type).toBe('FeatureCollection');
    expect(map.calculatedBoundaries).toBeUndefined();
    expect(map.features).toHaveLength(1);
    expect(map.features[0].properties).toEqual({
      sourcePlotId:'opaque-id-1',khasra:'1//23',mapAreaRaw:'4046.86',
    });
    expect(map.metadata).toMatchObject({
      villageId:id,projection:'geographic',ownershipIncluded:false,originalKaramAnnotationsAvailable:false,
      latestSourceCheck:'2026-11-19T00:00:00Z',
    });
    expect(JSON.stringify(map)).not.toContain('SHOULD NEVER');
    expect(JSON.stringify(map)).not.toContain('DO NOT EXPOSE');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain('/rpc/kisaan_emergency_map');
    expect(JSON.parse(init.body)).toEqual({p_village_id:id,p_projection:'geographic'});
  });
  it('draws calculated labels only on an opted-in saved map, from the matching native RPC', async () => {
    vi.stubEnv('KISAAN_BACKUP_PUBLISH_APPROVED','true');
    const native = {
      ...stored, metadata: { ...stored.metadata, projection: 'native' },
      features: [{ ...stored.features[0], geometry: {
        type: 'Polygon', coordinates: [[[517000,3536000],[517001.6764,3536000],[517000,3536002],[517000,3536000]]],
      } }],
    };
    const reply = (value: unknown) => new Response(JSON.stringify(value), {headers:{'content-type':'application/json'}});
    fetcher.mockResolvedValueOnce(reply(stored)).mockResolvedValueOnce(reply(native));
    const result = await (await backup(request(path+'&measurements=calculated'))).json();
    expect(result.features[0].geometry).toEqual(stored.features[0].geometry);
    expect(result.calculatedLabels.features).toHaveLength(3);
    expect(result.calculatedLabels.features.map((f: {properties: {label: string}}) => f.properties.label)).toContain('≈ 1 KRM');
    expect(result.calculatedLabels.features[0].geometry.coordinates[0]).toBeCloseTo(75.18, 2);
    expect(result.metadata.originalKaramAnnotationsAvailable).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SHOULD NEVER');
    fetcher.mockResolvedValueOnce(reply(stored)).mockResolvedValueOnce(reply(stored));
    const mismatched = await (await backup(request(path+'&measurements=calculated'))).json();
    expect(mismatched.calculatedLabels).toBeUndefined();
    expect(mismatched.features).toHaveLength(1);
  });
  it('supports native coordinate output only when the database confirms native projection', async () => {
    vi.stubEnv('KISAAN_BACKUP_PUBLISH_APPROVED','true');
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({
      ...stored,metadata:{...stored.metadata,projection:'native'},
    }),{headers:{'content-type':'application/json'}}));
    const response = await backup(request(path+'&projection=native'));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.metadata.projection).toBe('native');
    expect(result.metadata.originalKaramAnnotationsAvailable).toBe(false);
    expect(result.calculatedBoundaries).toHaveLength(3);
    expect(result.calculatedBoundaries.every((edge: { karam: number }) => edge.karam > 0)).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('fails closed on wrong project, missing key, invalid map metadata and upstream errors', async () => {
    vi.stubEnv('KISAAN_BACKUP_PUBLISH_APPROVED','true');
    vi.stubEnv('SUPABASE_URL','https://someotherproject.supabase.co');
    expect((await backup(request())).status).toBe(503);
    vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','');
    expect((await backup(request())).status).toBe(503);
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','sb_secret_mocktest');
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({
      ...stored,metadata:{...stored.metadata,featureCount:2},
    }),{headers:{'content-type':'application/json'}}));
    expect((await backup(request())).status).toBe(503);
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify({message:'private DB failure'}),{
      status:500,headers:{'content-type':'application/json'},
    }));
    const response = await backup(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private DB failure');
  });
});
