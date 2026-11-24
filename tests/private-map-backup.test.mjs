import {describe,it,expect} from 'vitest';
import {PNG} from 'pngjs';
import {sourceUrl,windows,validatePng,fetchOriginal,SIZE} from '../scripts/operations/private-map-backup-contract.mjs';
const bounds=[75.1718418934702,31.9564172336384,75.1879304925108,31.9706891868026];
const picture=()=>{const p=new PNG({width:SIZE,height:SIZE});p.data.fill(0);for(let i=0;i<12;i++)p.data[i*4+3]=255;return PNG.sync.write(p);};
describe('private map archive pilot',()=>{
 it('uses matching fixed source windows for both original layers',()=>{
  for(const w of windows(bounds)){
   const a=sourceUrl('VILLAGE_MAP',w.bounds),b=sourceUrl('LENGTH_KRM',w.bounds);
   expect(a.hostname).toBe('gisbhunaksha.punjab.gov.in');
   expect(a.searchParams.get('BBOX')).toBe(b.searchParams.get('BBOX'));
   expect(b.searchParams.get('overlay_codes')).toBe('c8JskKkQTvyWcMpKwtkg0Q,');
   expect(a.searchParams.get('gis_code')).toBe('0808904533628011');
  }
  expect(()=>sourceUrl('other',bounds)).toThrow();
  expect(()=>windows([0,0,1,1])).toThrow();
 });
 it('checks PNG dimensions, pixels and integrity',()=>{
  expect(validatePng(picture()).drawnPixels).toBe(12);
  const blank=new PNG({width:SIZE,height:SIZE});blank.data.fill(0);
  expect(()=>validatePng(PNG.sync.write(blank))).toThrow('Blank');
  expect(()=>validatePng(PNG.sync.write(new PNG({width:16,height:16})))).toThrow('dimensions');
  expect(()=>validatePng(Buffer.from('not png'))).toThrow();
 });
 it('validates actual downloaded bytes and rejects upstream errors',async()=>{
  const bytes=picture();
  const ok=await fetchOriginal('VILLAGE_MAP',bounds,async()=>new Response(bytes,{headers:{'content-type':'image/png'}}));
  expect(ok.sha256).toMatch(/^[0-9a-f]{64}$/);
  await expect(fetchOriginal('LENGTH_KRM',bounds,async()=>new Response('',{status:429}))).rejects.toThrow('429');
  await expect(fetchOriginal('LENGTH_KRM',bounds,async()=>new Response('not png',{headers:{'content-type':'text/html'}}))).rejects.toThrow('not PNG');
 });
});
