import { describe, expect, it } from 'vitest';
import {
  imageCorners, imageWindowForBounds, imageWindowUrl,
  sensibleBounds, windowContainsEnough, shouldRefreshImageForCameraChange, imageWindowKey,
} from '../shared/map-image';

const village=[75.400,31.200,75.455,31.236] as const;
describe('single WMS image used for an Android camera viewport',()=>{
  it('keeps original coordinates and makes one image rather than WMS square tiles',()=>{
    const image=imageWindowForBounds([...village])!;
    expect(image).not.toBeNull();
    expect(image.width).toBeGreaterThanOrEqual(256);
    expect(image.height).toBeGreaterThanOrEqual(256);
    expect(image.width*image.height).toBeLessThanOrEqual(1024*1024);
    expect(imageCorners(image.bounds)).toEqual([
      [image.bounds[0],image.bounds[3]],[image.bounds[2],image.bounds[3]],
      [image.bounds[2],image.bounds[1]],[image.bounds[0],image.bounds[1]],
    ]);
    const path=imageWindowUrl('village-uuid',image);
    expect(path).toContain('/api/punjab/village-image?');
    expect(path).not.toContain('{x}');
    expect(path).not.toContain('{y}');
    expect(path).not.toContain('gis_code');
    expect(path).not.toContain('overlay=');
    expect(imageWindowUrl('village-uuid',image,true)).toContain('overlay=length-krm');
  });
  it('recognizes both native map extent formats and rejects bad geographic windows',()=>{
    expect(sensibleBounds([...village])).toEqual([...village]);
    expect(sensibleBounds([[75.40,31.20],[75.455,31.236]])).toEqual([...village]);
    for(const item of [
      [75,31,75,32],[75,33,76,32],[0,0,20,20],
      [NaN,31,76,32],[75,31,'NaN',32],
    ])expect(sensibleBounds(item)).toBeNull();
  });
  it('never reuses native source IDs across different image extents, dimensions or overlay modes',()=>{
    const first=imageWindowForBounds([...village],.35)!;
    const same=imageWindowForBounds([...village],.35)!;
    const moved=imageWindowForBounds([75.401,31.200,75.456,31.236],.35)!;
    const changedPixels={...first,width:first.width-16};
    expect(imageWindowKey(first)).toBe(imageWindowKey(same));
    expect(imageWindowKey(first)).not.toBe(imageWindowKey(moved));
    expect(imageWindowKey(first)).not.toBe(imageWindowKey(changedPixels));
    const sourceId='base-'+imageWindowKey(first);
    const sourceKey='base-'+imageWindowKey(first);
    expect(sourceId).toBe(sourceKey);
    expect(sourceId).not.toBe('karam-'+imageWindowKey(first));
  });
  it('never refreshes the live image just because the map source updated',()=>{
    expect(shouldRefreshImageForCameraChange(false,false)).toBe(false);
    expect(shouldRefreshImageForCameraChange(true,false)).toBe(true); // real pinch or pan
    expect(shouldRefreshImageForCameraChange(false,true)).toBe(true); // Fit or selected parcel
    expect(shouldRefreshImageForCameraChange(true,true)).toBe(true);
  });
  it('refreshes the viewport after enough zoom/pan without reloading every small movement',()=>{
    const image=imageWindowForBounds([...village],.16)!;
    expect(windowContainsEnough(image,[75.401,31.201,75.454,31.235])).toBe(true);
    expect(windowContainsEnough(image,[75.418,31.210,75.425,31.218])).toBe(false);
    expect(windowContainsEnough(image,[75.46,31.20,75.48,31.22])).toBe(false);
    expect(imageWindowForBounds([...village],.16)?.bounds[0]).toBeLessThan(village[0]);
  });
});
