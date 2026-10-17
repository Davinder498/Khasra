import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../netlify/functions/punjab-mobile-tiles';

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const zoom = 16;
const x = Math.floor((75.18 + 180) / 360 * 2 ** zoom);
const y = Math.floor((1 - Math.asinh(Math.tan(31.963 * Math.PI / 180)) / Math.PI) / 2 * 2 ** zoom);
const request = (query = `z=${zoom}&x=${x}&y=${y}`) =>
  new Request(`http://localhost/api/punjab/mobile-tiles?${query}`);

afterEach(() => vi.unstubAllGlobals());

describe('fixed-village geographic tile adapter', () => {
  it('turns one XYZ tile into the verified longitude-latitude WMS 1.1.1 contract', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(png, { headers: { 'Content-Type': 'image/png' } }));
    vi.stubGlobal('fetch', fetcher);
    const response = await handler(request());
    expect(response.status).toBe(200);
    const url = fetcher.mock.calls[0][0] as URL;
    expect(url.origin + url.pathname).toBe('https://gisbhunaksha.punjab.gov.in/WMS');
    expect(url.searchParams.get('VERSION')).toBe('1.1.1');
    expect(url.searchParams.get('SRS')).toBe('EPSG:4326');
    expect(url.searchParams.get('gis_code')).toBe('0808904533628011');
    expect(url.searchParams.get('LAYERS')).toBe('VILLAGE_MAP');
    expect(url.searchParams.get('WIDTH')).toBe('256');
    const [west, south, east, north] = url.searchParams.get('BBOX')!.split(',').map(Number);
    expect(west).toBeLessThan(75.18);
    expect(east).toBeGreaterThan(75.18);
    expect(south).toBeLessThan(31.963);
    expect(north).toBeGreaterThan(31.963);
  });

  it.each([
    'z=16&x=1&y=1&gis_code=other', `z=16&x=${x}&y=${y}&LAYERS=OTHER`,
    `z=16&x=${x}&x=${x}&y=${y}`, 'z=foo&x=1&y=1', 'z=20&x=1&y=1',
  ])('rejects untrusted tile input: %s', async query => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect((await handler(request(query))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not forward a tile outside the fixed village', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect((await handler(request('z=16&x=0&y=0'))).status).toBe(404);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('handles upstream failure and invalid images', async () => {
    for (const upstream of [
      new Response('bad', { status: 503 }),
      new Response('<xml/>', { headers: { 'Content-Type': 'text/xml' } }),
      new Response('bad', { headers: { 'Content-Type': 'image/png' } }),
    ]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(upstream));
      expect((await handler(request())).status).toBe(502);
    }
  });
});
