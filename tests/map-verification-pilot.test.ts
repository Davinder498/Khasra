import { describe, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import {
  SourcePause, validateGeographicExtent, centerTile, inspectPng, probeVillage,
  PUNJAB_ORIGIN,
} from '../scripts/lib/probe-bhunaksha-map.mjs';

const village={label:'ਨਾਨੋਹਾਰਨੀ',tehsilCode:'089',villageCode:'28011',gisCode:'0808904533628011'};
const bounds=[75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263];
function fakePng(size,drawing=true) {
  const image=new PNG({width:size,height:size});
  for(let i=0;i<image.data.length;i+=4) {
    image.data[i]=255;image.data[i+1]=255;image.data[i+2]=255;image.data[i+3]=255;
  }
  if(drawing) for(let y=0;y<size;y++)for(let dx=0;dx<3;dx++){
    const i=(y*size+Math.floor(size/2)+dx)*4;image.data[i]=45;image.data[i+1]=45;image.data[i+2]=45;
  }
  return new Uint8Array(PNG.sync.write(image));
}
const geo=()=>Response.json({gisCode:village.gisCode,xmin:bounds[0],ymin:bounds[1],xmax:bounds[2],ymax:bounds[3]});
const png=(size,drawing=true)=>new Response(fakePng(size,drawing),{headers:{'Content-Type':'image/png'}});
describe('throttled Gurdaspur source map verification, no DB writes',()=>{
  it('accepts geographic bounds only when GIS identity and all values are valid',()=>{
    expect(validateGeographicExtent({gisCode:village.gisCode,xmin:bounds[0],ymin:bounds[1],xmax:bounds[2],ymax:bounds[3]},village.gisCode)).toEqual(bounds);
    expect(()=>validateGeographicExtent({gisCode:'other',xmin:75,ymin:31,xmax:76,ymax:32},village.gisCode)).toThrow(/invalid|mismatched/);
    expect(()=>validateGeographicExtent({gisCode:village.gisCode,xmin:75,ymin:null,xmax:76,ymax:32},village.gisCode)).toThrow();
  });
  it('computes a valid XYZ center tile for known Nanoharni bounds',()=>{
    const t=centerTile(bounds);
    expect(t).toMatchObject({z:16,x:46454,y:26621});
    expect(t.bounds[0]).toBeLessThan((bounds[0]+bounds[2])/2);
    expect(t.bounds[2]).toBeGreaterThan((bounds[0]+bounds[2])/2);
  });
  it('distinguishes a drawing-like source PNG from an all-white PNG',()=>{
    expect(inspectPng(fakePng(512,true),512).likelyDrawing).toBe(true);
    expect(inspectPng(fakePng(512,false),512).likelyDrawing).toBe(false);
    expect(()=>inspectPng(new Uint8Array([1,2,3]),512)).toThrow();
  });
  it('collects extent, whole map, and centered Android tile without publication',async()=>{
    const mock=vi.fn().mockResolvedValueOnce(geo()).mockResolvedValueOnce(png(512)).mockResolvedValueOnce(png(256));
    const sleep=vi.fn();
    const {result,fullBytes,tileBytes}=await probeVillage(village,{fetchImpl:mock,sleep});
    expect(result.status).toBe('visual_review_required');
    expect(result.geographicBounds).toEqual(bounds);
    expect(result.fullImage.likelyDrawing).toBe(true);
    expect(result.centerTile.likelyDrawing).toBe(true);
    expect(fullBytes).toBeInstanceOf(Uint8Array);
    expect(tileBytes).toBeInstanceOf(Uint8Array);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(mock).toHaveBeenCalledTimes(3);
    expect(String(mock.mock.calls[0][0])).toBe(PUNJAB_ORIGIN+'/rest/MapInfo/getVVVVExtentGeoref');
    expect(String(mock.mock.calls[1][0])).toContain('VERSION=1.1.1');
    expect(String(mock.mock.calls[2][0])).toContain('WIDTH=256');
    expect(JSON.stringify(result)).not.toContain('published');
  });
  it('does not mistake an HTTP 200 with missing extent for a usable map',async()=>{
    const mock=vi.fn().mockResolvedValueOnce(Response.json({gisCode:village.gisCode,xmin:null,ymin:null,xmax:null,ymax:null}));
    const {result}=await probeVillage(village,{fetchImpl:mock,sleep:vi.fn()});
    expect(result.status).toBe('no_valid_extent');
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it('does not qualify a map with a blank center tile',async()=>{
    const mock=vi.fn().mockResolvedValueOnce(geo()).mockResolvedValueOnce(png(512)).mockResolvedValueOnce(png(256,false));
    const {result}=await probeVillage(village,{fetchImpl:mock,sleep:vi.fn()});
    expect(result.status).toBe('pixel_review_required');
  });
  it.each([403,429])('halts immediately if Bhunaksha returns %s',async status=>{
    const mock=vi.fn().mockResolvedValueOnce(new Response('',{status}));
    await expect(probeVillage(village,{fetchImpl:mock,sleep:vi.fn()})).rejects.toBeInstanceOf(SourcePause);
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it('keeps a temporary source failure distinct from missing map',async()=>{
    const mock=vi.fn().mockRejectedValueOnce(Object.assign(new Error('timeout'),{name:'TimeoutError'}));
    const {result}=await probeVillage(village,{fetchImpl:mock,sleep:vi.fn()});
    expect(result.status).toBe('source_error');
    expect(result.reason).toContain('timeout');
  });
  it('rejects source paths for a different district before any request',async()=>{
    const fetchImpl=vi.fn();
    await expect(probeVillage({...village,gisCode:'0100101009030352'},{fetchImpl})).rejects.toThrow(/Gurdaspur/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
