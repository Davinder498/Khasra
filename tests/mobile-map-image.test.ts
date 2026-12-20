import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  imageCorners, imageWindowForBounds, imageWindowUrl,
  sensibleBounds, windowContainsEnough, shouldRefreshImageForCameraChange,
  imageWindowCoversBounds, needsDetailImage, detailImageAllowed, imageWindowKey,
  fitZoomForBounds, detailImageVisible, minVillageViewportFraction,
} from '../shared/map-image';

const village=[75.400,31.200,75.455,31.236] as const;
// Live Punjab BhuNaksha extent for Uggi-1 (Nakodar, Jalandhar).
const uggiOne=[75.39968476441219,31.200501020635894,75.45145853627771,31.23184570544605] as const;
const phone={width:412,height:732};
const mapPadding={top:24,right:24,bottom:50,left:24};
const mercatorY=(latitude:number)=>Math.log(Math.tan(Math.PI/4+latitude*Math.PI/360))*180/Math.PI;
// MapLibre draws a world at 512 px per tile; the Android device trace confirms
// it (392.73 dp at zoom 12.65 spans 0.04296 degrees only with 512).
const tilePixels=512;
/** Screen pixels the village occupies at a MapLibre zoom level. */
function villagePixels(bounds:readonly number[],zoom:number){
  return {
    width:(bounds[2]!-bounds[0]!)*tilePixels*Math.pow(2,zoom)/360,
    height:Math.abs(mercatorY(bounds[3]!)-mercatorY(bounds[1]!))*tilePixels*Math.pow(2,zoom)/360,
  };
}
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

describe('village-relative minimum zoom',()=>{
  it('keeps at least 60% of the viewport width for Uggi-1 on a 412 dp phone',()=>{
    const zoom=fitZoomForBounds([...uggiOne],phone.width,phone.height,mapPadding);
    const pixels=villagePixels(uggiOne,zoom);
    expect(zoom).toBeGreaterThanOrEqual(12);
    expect(zoom).toBeLessThanOrEqual(19);
    expect(pixels.width/phone.width).toBeGreaterThanOrEqual(minVillageViewportFraction-.001);
    // The 60% target for this village needs 11.71, so the 12 floor applies and
    // the village still fills about 73% of the phone width.
    expect(zoom).toBe(12);
    expect(pixels.width/phone.width).toBeGreaterThan(.7);
  });
  // This test recomputes the fit with the same tile constant as the
  // implementation, so on its own it cannot catch a reinstated 256 px world.
  // The 60% test above (expect(zoom).toBe(12) for 412 dp) is what pins 512.
  it('never raises the floor above the whole-village fit (Android device trace)',()=>{
    // Measured on the Uggi-1 emulator: 392.73 x 598.18 dp map area, the whole
    // village fit at MapLibre zoom 12.194. A floor above that would clamp the
    // camera and clip the village on both sides, which is a #31 symptom.
    const deviceFit=Number(
      (Math.log2((392.7272644042969-48)*360/((uggiOne[2]!-uggiOne[0]!)*tilePixels))).toFixed(3));
    const floor=fitZoomForBounds([...uggiOne],392.7272644042969,598.1817626953125,mapPadding);
    expect(deviceFit).toBeCloseTo(12.194,2);
    expect(floor).toBeLessThanOrEqual(deviceFit);
  });
  it('keeps small and large villages readable on narrow, wide and landscape screens',()=>{
    const screens=[[412,732],[732,412],[320,600],[600,320],[360,640]];
    const sizes=[
      ['small',[75.4000,31.2000,75.4060,31.2046]],
      ['large',[75.1000,31.0000,75.2600,31.1200]],
      ['wide',[75.4000,31.2000,75.4600,31.2100]],
      ['tall',[75.4000,31.2000,75.4100,31.2600]],
    ] as const;
    for(const [width,height] of screens){
      for(const [,bounds] of sizes){
        const zoom=fitZoomForBounds([...bounds],width,height,mapPadding);
        const pixels=villagePixels(bounds,zoom);
        expect(zoom).toBeGreaterThanOrEqual(12);
        expect(zoom).toBeLessThanOrEqual(19);
        // Padding may cap the target but never sinks the village below the
        // declared floor unless the viewport itself is tiny. A village that is
        // not screen-shaped fills the target on the axis that binds.
        const widthFloor=Math.min(minVillageViewportFraction*width,
          width-mapPadding.left-mapPadding.right);
        const heightFloor=Math.min(minVillageViewportFraction*height,
          height-mapPadding.top-mapPadding.bottom);
        const fill=Math.max(pixels.width/widthFloor,pixels.height/heightFloor);
        expect(fill).toBeGreaterThanOrEqual(1-.01);
      }
    }
  });
  it('clamps the floor and tolerates missing layout or invalid extents',()=>{
    expect(fitZoomForBounds([...village],412,732,mapPadding)).toBeLessThan(19);
    // A one-pixel-wide village would ask for far more than the camera allows.
    expect(fitZoomForBounds([75.4000,31.2000,75.4000001,31.2000001],412,732,mapPadding)).toBe(19);
    // A province-sized extent would ask for less than the map permits.
    expect(fitZoomForBounds([73.0,28.0,79.0,35.0],412,732,mapPadding)).toBe(12);
    expect(fitZoomForBounds([...uggiOne],0,0,mapPadding)).toBe(12);
    expect(fitZoomForBounds([0,0,20,20],412,732,mapPadding)).toBe(12);
    expect(fitZoomForBounds(null,412,732,mapPadding)).toBe(12);
  });
});

describe('detail raster visibility derived from the live camera',()=>{
  const detail=imageWindowForBounds([75.419,31.212,75.425,31.219],.35)!;
  const pose=15.4;
  it('shows the sharper image only while it covers the camera at its own scale',()=>{
    expect(detailImageVisible({detail,detailRendered:true,detailZoom:pose,
      camera:[75.419,31.212,75.425,31.219],cameraZoom:pose})).toBe(true);
    // A tiny pan inside the window stays covered.
    expect(detailImageVisible({detail,detailRendered:true,detailZoom:pose,
      camera:[75.4195,31.2125,75.4245,31.2185],cameraZoom:pose})).toBe(true);
    // A different camera zoom means the raster would be stretched.
    expect(detailImageVisible({detail,detailRendered:true,detailZoom:pose,
      camera:[75.419,31.212,75.425,31.219],cameraZoom:pose+.4})).toBe(false);
    // Nothing is shown before the native frame lands.
    expect(detailImageVisible({detail,detailRendered:false,detailZoom:pose,
      camera:[75.419,31.212,75.425,31.219],cameraZoom:pose})).toBe(false);
    expect(detailImageVisible({detail:null,detailRendered:true,detailZoom:pose,
      camera:[75.419,31.212,75.425,31.219],cameraZoom:pose})).toBe(false);
  });
  it('replays zooming out past the detail window and back in',()=>{
    const covered:[number,number,number,number]=[75.419,31.212,75.425,31.219];
    const zoomedOut:[number,number,number,number]=[75.395,31.195,75.455,31.240];
    const visible=(camera:[number,number,number,number],zoom:number)=>detailImageVisible({
      detail,detailRendered:true,detailZoom:pose,camera,cameraZoom:zoom});
    expect(visible(covered,pose)).toBe(true);
    // Zoom out past the sharper window: the overview must own the screen.
    expect(visible(zoomedOut,pose-.9)).toBe(false);
    expect(needsDetailImage(village,zoomedOut)).toBe(false);
    // Return to the same pose: the same image again satisfies the camera.
    expect(visible(covered,pose)).toBe(true);
  });
  it('never reports visibility without full camera coverage',()=>{
    const cameras:Array<[number,number,number,number]>=[
      [75.419,31.212,75.425,31.219],[75.395,31.195,75.455,31.240],
      [75.418,31.211,75.426,31.220],[75.40,31.20,75.46,31.24],
    ];
    for(const camera of cameras){
      for(const zoom of [13,14,15.4,16,17]){
        const shown=detailImageVisible({detail,detailRendered:true,detailZoom:pose,
          camera,cameraZoom:zoom});
        if(shown)expect(imageWindowCoversBounds(detail,camera,.015)).toBe(true);
      }
    }
  });
});

describe('Android detail visibility is computed from the live camera',()=>{
  const source=readFileSync(new URL('../mobile/App.tsx',import.meta.url),'utf8');
  it('no longer caches coverage in React state',()=>{
    expect(source).not.toContain('detailCovered');
    expect(source).toContain('detailImageVisible({');
    expect(source).toContain('const showDetail=!gestureActiveState&&detailImageVisible({');
  });
  it('clears the sharper raster when a finger gesture starts',()=>{
    expect(source).toContain('onRegionWillChange={e=>{');
    expect(source).toContain('gestureActive.current=true;');
    // A ref alone never re-rendered, so the layer opacities kept the old detail
    // image on screen after a zoom-out; the boundary must change React state.
    expect(source).toContain('setGestureActiveState(true);');
    expect(source).toContain('setGestureActiveState(false);');
  });
  it('keeps the camera stable and only sets a village-relative minimum zoom',()=>{
    expect(source).toContain('minZoom={minimumZoom} maxZoom={19}');
    expect(source).toContain('fitZoomForBounds(bounds,mapAreaSize.width,mapAreaSize.height,MIN_ZOOM_PADDING)');
    // No image response may move the camera.
    expect(source).not.toMatch(/setDetailWindow\([\s\S]{0,400}camera\.current\?\./);
    expect(source).toContain('initialViewState={initialCameraView}');
  });
  it('traces coverage and detail visibility for the Android gesture test',()=>{
    expect(source).toContain("type:showDetail?'detail_shown':'detail_hidden'");
    expect(source).toContain('coverage:showDetail');
    expect(source).toContain('coverage:covered');
    expect(source).toContain("type:'camera'");
    expect(source).toContain("type:'viewport'");
  });
});

