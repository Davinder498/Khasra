// Small, sequential integration check through the Kisaan API only.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { PNG } from 'pngjs';
const base = 'http://127.0.0.1:8888';
const audit = [];
async function json(path, expected = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(30_000) });
  const body = await response.json();
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(body)}`);
  audit.push({ observedAt: new Date().toISOString(), path, status: response.status, body });
  return body;
}
const m0 = (await json('/api/villages?q=Nanoharni')).villages[0];
assert.equal(m0.name, 'ਨਾਨੋਹਾਰਨੀ');
assert.equal((await json('/api/villages?q=' + encodeURIComponent('ਨਾਨੋਹਾਰਨੀ'))).villages[0].id, m0.id);
const second = (await json('/api/villages?q=Muzaffar')).villages[0];
const conflict = (await json('/api/villages?q=949176')).villages[0];
const unavailable = (await json('/api/villages?q=30351')).villages[0];
assert.deepEqual((await json('/api/villages?q=zzzzzz')).villages, []);
assert.equal((await json('/api/villages/browse')).items.length, 3);
assert.equal((await json('/api/villages/browse?district=08')).items.length, 2);
assert.equal((await json('/api/villages/browse?district=08&tehsil=089')).villages[0].id, m0.id);
const output = new URL('../docs/research/assets/m2b/', import.meta.url);
await mkdir(output, { recursive: true });
for (const village of [m0, second, conflict]) {
  const map = await json(`/api/villages/map?village=${village.id}`);
  assert.equal(map.available, true);
  const b = map.bounds, n = 2 ** 16, lon = (b[0] + b[2]) / 2, lat = (b[1] + b[3]) / 2;
  const x = Math.floor((lon + 180) / 360 * n);
  const y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
  const path = map.tilePath.replace('{z}', '16').replace('{x}', `${x}`).replace('{y}', `${y}`);
  const response = await fetch(base + path, { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200);
  const bytes = Buffer.from(await response.arrayBuffer());
  const png = PNG.sync.read(bytes);
  let nontransparent = 0;
  for (let i = 3; i < png.data.length; i += 4) if (png.data[i]) nontransparent++;
  assert.ok(nontransparent > 100);
  const filename = `api-tile-${village.code}.png`;
  await writeFile(new URL(filename, output), bytes);
  audit.push({ observedAt: new Date().toISOString(), path, status: response.status, bytes: bytes.length, nontransparent,
    sha256: createHash('sha256').update(bytes).digest('hex'), filename });
  await new Promise(resolve => setTimeout(resolve, 1500));
}
assert.equal((await json(`/api/villages/map?village=${unavailable.id}`)).available, false);
await json(`/api/punjab/village-tiles?village=${unavailable.id}&z=16&x=1&y=1`,409);
await json('/api/villages/map?village=565eb9e2-e822-4a13-826a-000000000000',404);
await json(`/api/punjab/village-tiles?village=${m0.id}&z=16&x=0&y=0`,404);
await json('/api/villages?q=ok&q=other',400);
await writeFile(new URL('api-audit.json', output), JSON.stringify(audit,null,2) + '\n');
console.log(`Passed ${audit.length} local API requests against dedicated Khasra Supabase and live WMS.`);
