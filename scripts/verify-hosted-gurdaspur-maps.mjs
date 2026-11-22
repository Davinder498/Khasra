// Probe representative newly enabled public Kisaan API maps and XYZ raster, safely.
// Read-only; does not bypass the public map verification gate.
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { centerTile, inspectPng, pause } from './lib/probe-bhunaksha-map.mjs';
const base='https://khasra.netlify.app';
const villages=[
  {label:'Chuharpur',id:'7c395cd9-be96-4fd8-8c61-90e2cc5d6051'},
  {label:'Sundar',id:'130893f9-f388-4533-8886-4d00da502c9b'},
  {label:'Nanoharni control',id:'565eb9e2-e822-4a13-826a-fdac55f6a2d5'},
];
const summary=[];
for(const village of villages){
  const response=await fetch(`${base}/api/villages/map?village=${village.id}`,{
    redirect:'error',signal:AbortSignal.timeout(20_000)});
  assert.equal(response.status,200,`${village.label}: metadata HTTP ${response.status}`);
  const map=await response.json();
  assert.equal(map.village.id,village.id);
  assert.equal(map.available,true,`${village.label}: not published/verified in hosted API`);
  assert.ok(Array.isArray(map.bounds)&&map.bounds.length===4);
  assert.ok(typeof map.tilePath==='string'&&map.tilePath.startsWith('/api/punjab/village-tiles?'));
  const xyz=centerTile(map.bounds);
  const path=map.tilePath.replace('{z}',String(xyz.z))
    .replace('{x}',String(xyz.x)).replace('{y}',String(xyz.y));
  const pngResponse=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(25_000)});
  assert.equal(pngResponse.status,200,`${village.label}: public tile HTTP ${pngResponse.status}`);
  assert.equal(pngResponse.headers.get('content-type')?.split(';')[0].trim().toLowerCase(),'image/png');
  const bytes=new Uint8Array(await pngResponse.arrayBuffer());
  const metrics=inspectPng(bytes,256);
  assert.ok(metrics.likelyDrawing,`${village.label}: tile has no recognizable drawing pixels`);
  summary.push({village:village.label,id:village.id,available:map.available,xyz,
    sourceNotice:map.notice.slice(0,120),tileMetrics:metrics});
  console.log(`HOSTED VERIFIED ${village.label}: HTTP 200 map & source raster, dark=${metrics.dark}`);
  await pause(1700);
}
console.log('HOSTED CHECK SUMMARY '+JSON.stringify({checked:summary.length,allPassed:true,summary}));
