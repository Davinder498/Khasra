// Explicit, bounded diagnostic. Run manually; never crawls the village directory.
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';

const output = new URL('../docs/research/assets/m2b/', import.meta.url);
await mkdir(output, { recursive: true });
const audit = [];
for (const gisCode of ['0100101009030352', '01001010090949176']) {
  const params = { state: '03', giscode: gisCode, srs: '4326' };
  const response = await fetch('https://gisbhunaksha.punjab.gov.in/rest/MapInfo/getVVVVExtentGeoref', {
    method: 'POST', body: new URLSearchParams(params), redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Extent HTTP ${response.status}`);
  const extent = await response.json();
  const bounds = [extent.xmin, extent.ymin, extent.xmax, extent.ymax];
  if (extent.gisCode !== gisCode || bounds.some(v => typeof v !== 'number' || !Number.isFinite(v)) ||
      bounds[0] >= bounds[2] || bounds[1] >= bounds[3] || bounds[0] < -180 || bounds[2] > 180 || bounds[1] < -85 || bounds[3] > 85) {
    throw new Error('Invalid geographic extent.');
  }
  audit.push({ observedAt: new Date().toISOString(), endpoint: '/rest/MapInfo/getVVVVExtentGeoref', params, extent });
  await new Promise(resolve => setTimeout(resolve, 1500));
  const lon = (bounds[0] + bounds[2]) / 2, lat = (bounds[1] + bounds[3]) / 2;
  const z = 16, n = 2 ** z;
  const x = Math.floor((lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
  const latitude = row => Math.atan(Math.sinh(Math.PI * (1 - 2 * row / n))) * 180 / Math.PI;
  const bbox = [x / n * 360 - 180, latitude(y + 1), (x + 1) / n * 360 - 180, latitude(y)];
  const wms = { SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', FORMAT: 'image/png', TRANSPARENT: 'true',
    LAYERS: 'VILLAGE_MAP', STYLES: 'VILLAGE_MAP', state: '03', gis_code: gisCode, SRS: 'EPSG:4326',
    BBOX: bbox.join(','), WIDTH: '256', HEIGHT: '256' };
  const tile = await fetch(`https://gisbhunaksha.punjab.gov.in/WMS?${new URLSearchParams(wms)}`, {
    redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  if (!tile.ok || !tile.headers.get('content-type')?.startsWith('image/png')) throw new Error('Invalid WMS response.');
  const bytes = Buffer.from(await tile.arrayBuffer());
  const png = PNG.sync.read(bytes);
  let nontransparent = 0, dark = 0;
  for (let i = 0; i < png.data.length; i += 4) {
    if (png.data[i + 3]) { nontransparent++; if (Math.min(...png.data.subarray(i, i + 3)) < 80) dark++; }
  }
  const filename = `tile-${gisCode}.png`;
  await writeFile(new URL(filename, output), bytes);
  audit.push({ observedAt: new Date().toISOString(), endpoint: '/WMS', params: wms, xyz: { z, x, y },
    httpStatus: tile.status, bytes: bytes.length, width: png.width, height: png.height,
    nontransparent, dark, sha256: createHash('sha256').update(bytes).digest('hex'), filename,
    visualCheck: 'pending' });
  await writeFile(new URL('request-audit.json', output), JSON.stringify(audit, null, 2) + '\n');
  console.log({ gisCode, bounds, x, y, nontransparent, dark, filename });
  await new Promise(resolve => setTimeout(resolve, 1500));
}
