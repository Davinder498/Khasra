import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import {
  boundsFromScreenRect, clipRect, coverageOfExpected, inkBounds,
  isSettledScreenshot, projectBoundsOnScreen, rectArea,
} from '../scripts/lib/android-map-coverage.mjs';
import { inspectCoverage } from '../scripts/verify-android-map-coverage.mjs';

const village=[75.39968476441219,31.200501020635894,75.45145853627771,31.23184570544605];
const windowSize={width:412,height:732};
const viewport={x:0,y:120,width:412,height:560};
const scale=2;
// The village footprint inside the map area, inset like a real WMS render.
const contentDp={left:41,top:56,right:371,bottom:504};
// A camera zoomed into the central quarter of the village.
const zoomedIn=[75.4126,31.2083,75.4385,31.2240];

function logText({screenshots=['00-overview'], camera=village, zoomedCamera=village}={}) {
  const lines=[
    `ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'viewport',
      ...viewport,window_width:windowSize.width,window_height:windowSize.height})}`,
    `ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'village',
      bounds:village,viewport,window_width:windowSize.width,window_height:windowSize.height})}`,
  ];
  for(const name of screenshots){
    const cameraBounds=name==='00-overview'?camera:zoomedCamera;
    lines.push(`ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'camera',
      zoom:cameraBounds===village?13.27:15.2,userInteraction:true,
      bounds:cameraBounds,coverage:false,detail_shown:false})}`);
    lines.push(`KhasraZoomUITest: SETTLED ${name}`);
    lines.push(`KhasraZoomUITest: SCREENSHOT ${name}`);
  }
  return lines.join('\n');
}

/** Screenshot with the app background everywhere except the drawn raster. */
function screenshot(draw) {
  const image=new PNG({width:windowSize.width*scale,height:windowSize.height*scale});
  for(let i=0;i<image.data.length;i+=4){
    image.data[i]=249;image.data[i+1]=245;image.data[i+2]=232;image.data[i+3]=255;
  }
  draw?.(image);
  return PNG.sync.write(image);
}

function drawRaster(image, areaDp) {
  const left=Math.round(areaDp.left*scale), top=Math.round(areaDp.top*scale);
  const right=Math.round(areaDp.right*scale), bottom=Math.round(areaDp.bottom*scale);
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    if(x<0||y<0||x>=image.width||y>=image.height)continue;
    const i=(y*image.width+x)*4;
    image.data[i]=45;image.data[i+1]=45;image.data[i+2]=45;
  }
}

function absolute(dpBox) {
  return {left:viewport.x+dpBox.left,top:viewport.y+dpBox.top,
    right:viewport.x+dpBox.right,bottom:viewport.y+dpBox.bottom};
}

describe('Android village footprint projected from camera state',()=>{
  it('projects the village into the map viewport using Web Mercator',()=>{
    const rect=projectBoundsOnScreen(village,village,viewport.width,viewport.height);
    expect(rect.left).toBeCloseTo(0,6);
    expect(rect.right).toBeCloseTo(viewport.width,6);
    expect(rect.top).toBeCloseTo(0,6);
    expect(rect.bottom).toBeCloseTo(viewport.height,6);
    expect(projectBoundsOnScreen(village,[20,20,0,0],412,560)).toBeNull();
    expect(projectBoundsOnScreen(null,village,412,560)).toBeNull();
  });
  it('round-trips a screen rectangle through geographic bounds',()=>{
    const box={left:20,top:30,right:300,bottom:400};
    const bounds=boundsFromScreenRect(box,village,viewport.width,viewport.height);
    expect(bounds).not.toBeNull();
    const back=projectBoundsOnScreen(bounds,village,viewport.width,viewport.height);
    expect(back.left).toBeCloseTo(box.left,3);
    expect(back.right).toBeCloseTo(box.right,3);
    expect(back.top).toBeCloseTo(box.top,3);
    expect(back.bottom).toBeCloseTo(box.bottom,3);
  });
  it('clips rectangles and measures their area',()=>{
    expect(clipRect({left:-50,top:-20,right:500,bottom:900},
      {left:0,top:0,right:412,bottom:560})).toEqual({left:0,top:0,right:412,bottom:560});
    expect(clipRect({left:600,top:10,right:700,bottom:100},
      {left:0,top:0,right:412,bottom:560})).toBeNull();
    expect(rectArea({left:0,top:0,right:10,bottom:20})).toBe(200);
    expect(rectArea(null)).toBe(0);
  });
  it('finds the rendered raster footprint and reports area coverage',()=>{
    const image=PNG.sync.read(screenshot(png=>drawRaster(png,absolute(contentDp))));
    const box=inkBounds(image,{left:0,top:0,right:image.width,bottom:image.height});
    expect(box).toEqual({left:contentDp.left*scale,top:(viewport.y+contentDp.top)*scale,
      right:contentDp.right*scale,bottom:(viewport.y+contentDp.bottom)*scale});
    const result=coverageOfExpected(box,box);
    expect(result.coverage).toBe(1);
    expect(coverageOfExpected(box,{left:box.left,top:box.top,
      right:box.left+(box.right-box.left)/2,bottom:box.bottom}).coverage).toBeCloseTo(.5,2);
    expect(coverageOfExpected(box,null).coverage).toBe(0);
  });
  it('only treats settled screenshots as acceptance evidence',()=>{
    expect(isSettledScreenshot('in01-settled')).toBe(true);
    expect(isSettledScreenshot('pan-settled')).toBe(true);
    expect(isSettledScreenshot('fit-map')).toBe(true);
    expect(isSettledScreenshot('in01-immediate')).toBe(false);
    expect(isSettledScreenshot('00-overview')).toBe(false);
  });
});

describe('visual coverage regression for settled Android map screenshots',()=>{
  const baseline=()=>screenshot(image=>drawRaster(image,absolute(contentDp)));
  it('passes a settled map whose raster covers the projected village',()=>{
    const shots={'00-overview':baseline(),
      'in01-settled':screenshot(image=>drawRaster(image,absolute(contentDp)))};
    const result=inspectCoverage(logText({screenshots:['00-overview','in01-settled']}),
      name=>shots[name]);
    expect(result.errors).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.worstCoverage).toBeGreaterThanOrEqual(0.98);
  });
  it('passes a deeper zoom whose raster fills the visible map',()=>{
    const shots={'00-overview':baseline(),
      'in02-settled':screenshot(image=>drawRaster(image,{left:0,top:175,right:412,bottom:530}))};
    const result=inspectCoverage(logText({screenshots:['00-overview','in02-settled'],
      zoomedCamera:zoomedIn}),name=>shots[name]);
    expect(result.passed).toBe(true);
  });
  it('fails the postage-stamp raster that issue #31 reported',()=>{
    const stamp={left:150,top:300,right:250,bottom:390};
    const shots={'00-overview':baseline(),
      'in02-settled':screenshot(image=>drawRaster(image,absolute(stamp)))};
    const result=inspectCoverage(logText({screenshots:['00-overview','in02-settled'],
      zoomedCamera:zoomedIn}),name=>shots[name]);
    expect(result.passed).toBe(false);
    expect(result.errors.join(' ')).toContain('rendered raster covers');
    expect(result.worstCoverage).toBeLessThan(0.2);
  });
  it('fails a clipped raster whose edge sits inside the village rectangle',()=>{
    const clipped={left:0,top:175,right:246,bottom:530};
    const shots={'00-overview':baseline(),
      'in02-settled':screenshot(image=>drawRaster(image,clipped))};
    const result=inspectCoverage(logText({screenshots:['00-overview','in02-settled'],
      zoomedCamera:zoomedIn}),name=>shots[name]);
    expect(result.passed).toBe(false);
    expect(result.worstCoverage).toBeLessThan(0.98);
  });
  it('refuses to pass when the evidence is missing or incomplete',()=>{
    expect(inspectCoverage('',()=>Buffer.alloc(0)).passed).toBe(false);
    const blank=inspectCoverage(logText({screenshots:['00-overview','in01-settled']}),
      ()=>screenshot());
    expect(blank.passed).toBe(false);
    expect(blank.errors.join(' ')).toContain('no rendered cadastral raster');
    const missing=inspectCoverage(logText({screenshots:['00-overview','in01-settled']}),
      name=>{ if(name==='in01-settled')throw new Error('gone'); return baseline(); });
    expect(missing.passed).toBe(false);
    expect(missing.errors.join(' ')).toContain('screenshot is missing');
    const tiny=inspectCoverage(logText({screenshots:['00-overview','in01-settled']}),
      ()=>screenshot(image=>drawRaster(image,{left:200,top:340,right:230,bottom:370})));
    expect(tiny.passed).toBe(false);
  });
});
