import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../netlify/functions/punjab-wms';
import { villageWmsParams } from '../src/punjab/config';

const query = 'BBOX=515556,3534902,518440,3537919&WIDTH=800&HEIGHT=600';
const request = (extra = '') => new Request(`http://localhost/api/punjab/wms?${query}${extra}`);
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
afterEach(() => vi.unstubAllGlobals());

describe('controlled Punjab WMS proxy', () => {
  it('forwards the exact fixed configuration and returns PNG bytes', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(png, { headers: { 'Content-Type': 'image/png' } }));
    vi.stubGlobal('fetch', fetcher);
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
    const [url, options] = fetcher.mock.calls[0];
    expect(url.origin + url.pathname).toBe('https://gisbhunaksha.punjab.gov.in/WMS');
    for (const [key, value] of Object.entries(villageWmsParams)) expect(url.searchParams.get(key)).toBe(value);
    expect(url.searchParams.get('WIDTH')).toBe('800');
    expect(options.redirect).toBe('error');
  });
  it('proxies only the known source LENGTH_KRM image overlay on the existing fixed village', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(png, { headers: { 'Content-Type': 'image/png' } }));
    vi.stubGlobal('fetch', fetcher);
    const response = await handler(request('&overlay=length-krm'));
    expect(response.status).toBe(200);
    const url = fetcher.mock.calls[0][0] as URL;
    expect(url.searchParams.get('LAYERS')).toBe('OVERLAY_LAYER');
    expect(url.searchParams.get('STYLES')).toBe('OVERLAY_LAYER');
    expect(url.searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
    expect(url.searchParams.get('gis_code')).toBe(villageWmsParams.gis_code);
    expect(url.searchParams.get('CRS')).toBe('EPSG:3857');
  });
  it.each(['&overlay=unknown','&overlay=length-krm&overlay=length-krm',
    '&overlay_codes=c8JskKkQTvyWcMpKwtkg0Q,', '&overlay=length-krm&gis_code=other',
    '&overlay=length-krm&LAYERS=VILLAGE_MAP'])(
    'rejects unapproved measurement source parameters: %s', async suffix => {
      const fetcher = vi.fn();
      vi.stubGlobal('fetch', fetcher);
      expect((await handler(request(suffix))).status).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    });
  it.each(['&url=https://example.com', '&LAYERS=OTHER', '&gis_code=other', '&REQUEST=GetFeatureInfo', '&width=1'])('rejects unsafe parameters: %s', async extra => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect((await handler(request(extra))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each(['BBOX=1,2,0,4&WIDTH=800&HEIGHT=600', 'BBOX=1,,3,4&WIDTH=800&HEIGHT=600', 'BBOX=1,2,3,Infinity&WIDTH=800&HEIGHT=600', 'BBOX=1,2,3,4&WIDTH=4097&HEIGHT=600', 'BBOX=1,2,3,4&WIDTH=0&HEIGHT=600', ''])('rejects invalid bounds or dimensions: %s', async value => {
    expect((await handler(new Request(`http://localhost/api/punjab/wms?${value}`))).status).toBe(400);
  });
  it('rejects non-GET requests', async () => {
    expect((await handler(new Request('http://localhost/api/punjab/wms', { method: 'POST' }))).status).toBe(405);
  });
  it.each([
    new Response('unavailable', { status: 503 }),
    new Response('<ServiceException/>', { headers: { 'Content-Type': 'text/xml' } }),
    new Response('not a png', { headers: { 'Content-Type': 'image/png' } }),
  ])('handles upstream errors', async upstream => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(upstream));
    expect((await handler(request())).status).toBe(502);
  });
  it.each([['TimeoutError', 504], ['TypeError', 502]])('handles %s', async (name, status) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new Error('network'), { name })));
    expect((await handler(request())).status).toBe(status);
  });
});
