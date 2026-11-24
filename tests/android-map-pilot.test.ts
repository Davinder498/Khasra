import {describe,expect,it} from 'vitest';
import {pilotImagePath,pilotVillage,pilotPlot,pilotFit} from '../src/punjab/android-map-pilot-contract';
const id='565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const wms='https://khasra.netlify.app/api/punjab/village-image?BBOX=75.17,31.95,75.19,31.98&WIDTH=1500&HEIGHT=900';
describe('Android OpenLayers pilot source contract',()=>{
 it('uses only the existing fixed village-image endpoint and bounded dimensions',()=>{
  const path=pilotImagePath(id,wms,false)!;
  const p=new URL(path,'https://khasra.netlify.app');
  expect(p.pathname).toBe('/api/punjab/village-image');
  expect(p.searchParams.get('village')).toBe(id);
  expect(p.searchParams.get('width')).toBe('1024');
  expect(p.searchParams.get('height')).toBe('614');
  expect(p.searchParams.get('overlay')).toBeNull();
  expect(pilotImagePath(id,wms,true)).toBe(path+'&overlay=length-krm');
 });
 it('rejects invalid identifiers, unsupported windows, nonfinite sizes',()=>{
  expect(pilotVillage('https://evil.test')).toBeNull();
  expect(pilotPlot('<script>')).toBeNull();
  expect(pilotFit([0,0,1,1])).toBeNull();
  expect(pilotImagePath(id,wms.replace('1500','NaN'),false)).toBeNull();
  expect(pilotImagePath(id,wms.replace('75.17','0'),false)).toBeNull();
  expect(pilotImagePath('bad',wms,false)).toBeNull();
 });
});
