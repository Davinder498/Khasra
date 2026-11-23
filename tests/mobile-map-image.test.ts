import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  imageCorners, imageWindowForBounds, imageWindowUrl,
  sensibleBounds, windowContainsEnough, shouldRefreshImageForCameraChange,
  imageWindowCoversBounds, needsDetailImage, detailImageAllowed, imageWindowKey,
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
  it('never refreshes the live image just because the map source updated',()=>{
    expect(shouldRefreshImageForCameraChange(false,false)).toBe(false);
    expect(shouldRefreshImageForCameraChange(true,false)).toBe(true); // real pinch or pan
    expect(shouldRefreshImageForCameraChange(false,true)).toBe(true); // Fit or selected parcel
    expect(shouldRefreshImageForCameraChange(true,true)).toBe(true);
  });
  it('never displays an old zoomed-in WMS rectangle as a tiny floating map',()=>{
    const village=[75.40,31.20,75.46,31.24] as const;
    const detail=imageWindowForBounds([75.419,31.212,75.425,31.219],.35)!;
    expect(needsDetailImage(village,[75.419,31.212,75.425,31.219])).toBe(true);
    expect(detailImageAllowed(detail,village)).toBe(true);
    expect(imageWindowCoversBounds(detail,[75.419,31.212,75.425,31.219],.015)).toBe(true);
    expect(imageWindowCoversBounds(detail,[75.41,31.205,75.44,31.235],.015)).toBe(false);
    // Zooming out to see the village must revert to the fixed overview.
    expect(needsDetailImage(village,[75.40,31.20,75.46,31.24])).toBe(false);
    expect(needsDetailImage(village,[75.39,31.19,75.47,31.25])).toBe(false);
  });
  it('retains source integrity and refuses off-village detail imagery',()=>{
    const village=[75.40,31.20,75.46,31.24] as const;
    expect(needsDetailImage(village,[75.48,31.25,75.49,31.26])).toBe(false);
    expect(detailImageAllowed(imageWindowForBounds([75.8,31.8,75.9,31.9])!,village)).toBe(false);
    expect(imageWindowCoversBounds(imageWindowForBounds(village)!,village)).toBe(true);
  });
  it('allocates a different native map source for each geographic image extent',()=>{
    const source=imageWindowForBounds([...village],.35)!;
    expect(imageWindowKey(source)).toBe(imageWindowKey(imageWindowForBounds([...village],.35)!));
    expect(imageWindowKey(source)).not.toBe(imageWindowKey(imageWindowForBounds([75.401,31.2,75.456,31.236],.35)!));
    expect(imageWindowKey(source)).not.toBe(imageWindowKey({...source,width:source.width-16}));
  });
  it('refreshes the viewport after enough zoom/pan without reloading every small movement',()=>{
    const image=imageWindowForBounds([...village],.16)!;
    expect(windowContainsEnough(image,[75.401,31.201,75.454,31.235])).toBe(true);
    expect(windowContainsEnough(image,[75.418,31.210,75.425,31.218])).toBe(false);
    expect(windowContainsEnough(image,[75.46,31.20,75.48,31.22])).toBe(false);
    expect(imageWindowForBounds([...village],.16)?.bounds[0]).toBeLessThan(village[0]);
  });
  it('downloads each detail WMS image once to a complete local file before native display',()=>{
    const source=readFileSync(new URL('../mobile/App.tsx',import.meta.url),'utf8');
    // The MapLibre source must load a complete local file, never a second
    // network request or a half-downloaded PNG.
    expect(source).toContain('File.downloadFileAsync(');
    expect(source).toContain('selectedDetailEntry!.baseUri');
    expect(source).toContain('downloadedAt:Date.now()');
    expect(source).not.toMatch(/\bImage\.prefetch\s*\(/);
    expect(source).toContain('onDidFinishRenderingFrameFully');
    expect(source).toContain('nativeImageRequest.current');
    expect(source).toContain("type:'image_requested'");
    expect(source).toContain("type:'detail_native_rendered'");
    expect(source).toContain('},180);');
  });

});
