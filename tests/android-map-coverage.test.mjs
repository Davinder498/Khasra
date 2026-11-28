import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import {
  footprintShares, inkBounds, inkThreshold, isSettledScreenshot, mapRegion,
  mapTopChromeDp, mapBottomChromeDp, minimumAreaShare, minimumHeightShare,
  minimumWidthShare, parseMapTrace, satisfies,
} from '../scripts/lib/android-map-coverage.mjs';
import { inspectCoverage } from '../scripts/verify-android-map-coverage.mjs';

const windowSize={width:412,height:732};
const viewport={x:0,y:120,width:412,height:560};
const scale=2;
const region={left:viewport.x,top:viewport.y+mapTopChromeDp,
  right:viewport.x+viewport.width,
  bottom:viewport.y+viewport.height-mapBottomChromeDp};
const minimums={width:minimumWidthShare,height:minimumHeightShare,area:minimumAreaShare};

function logText(screenshots=['00-overview']) {
  const lines=[
    `ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'viewport',
      ...viewport,window_width:windowSize.width,window_height:windowSize.height})}`,
    `ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'village',
      bounds:[75.39968476441219,31.200501020635894,75.45145853627771,31.23184570544605],
      minimum_zoom:12,viewport,
      window_width:windowSize.width,window_height:windowSize.height})}`,
  ];
  for(const name of screenshots){
    lines.push(`ReactNativeJS: KHASRA_ZOOM_EVENT ${JSON.stringify({type:'camera',
      zoom:13.2,userInteraction:true,bounds:[75.41,31.21,75.44,31.23],
      coverage:true,detail_shown:false})}`);
    lines.push(`KhasraZoomUITest: SETTLED ${name}`);
    lines.push(`KhasraZoomUITest: SCREENSHOT ${name}`);
  }
  return lines.join('\n');
}

function screenshot(draw) {
  const image=new PNG({width:windowSize.width*scale,height:windowSize.height*scale});
  for(let i=0;i<image.data.length;i+=4){
    image.data[i]=249;image.data[i+1]=245;image.data[i+2]=232;image.data[i+3]=255;
  }
  draw?.(image);
  return PNG.sync.write(image);
}

/** Draw a raster over a rectangle measured as a share of the map region. */
function raster(share) {
  const width=region.right-region.left, height=region.bottom-region.top;
  return screenshot(image=>{
    const left=Math.round(region.left*scale);
    const top=Math.round(region.top*scale);
    const right=Math.round((region.left+width*share.width)*scale);
    const bottom=Math.round((region.top+height*share.height)*scale);
    for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
      if(x<0||y<0||x>=image.width||y>=image.height)continue;
      const i=(y*image.width+x)*4;
      image.data[i]=45;image.data[i+1]=45;image.data[i+2]=45;
    }
  });
}

describe('rendered raster footprint',()=>{
  it('measures the share of the map area the raster occupies',()=>{
    const full=PNG.sync.read(raster({width:1,height:1}));
    const shares=footprintShares(inkBounds(full,{
      left:region.left*scale,top:region.top*scale,
      right:region.right*scale,bottom:region.bottom*scale,
    }),{left:region.left*scale,top:region.top*scale,
      right:region.right*scale,bottom:region.bottom*scale});
    expect(shares.width).toBeCloseTo(1,2);
    expect(shares.height).toBeCloseTo(1,2);
    expect(shares.area).toBeCloseTo(1,2);
    expect(footprintShares(null,{left:0,top:0,right:10,bottom:10})).toBeNull();
    expect(footprintShares({left:0,top:0,right:5,bottom:5},null)).toBeNull();
  });
  it('accepts a readable village and rejects a postage stamp',()=>{
    expect(satisfies({width:.75,height:.84,area:.63},minimums)).toBe(true);
    expect(satisfies({width:.2,height:.2,area:.04},minimums)).toBe(false);
    expect(satisfies({width:.5,height:.2,area:.1},minimums)).toBe(false);
    expect(satisfies(null,minimums)).toBe(false);
  });
  it('treats the app background as no raster',()=>{
    const blank=PNG.sync.read(screenshot());
    expect(inkBounds(blank,{left:0,top:0,right:blank.width,bottom:blank.height})).toBeNull();
    const image=PNG.sync.read(screenshot(png=>{
      const i=(10*png.width+10)*4;
      png.data[i]=inkThreshold;png.data[i+1]=inkThreshold;png.data[i+2]=inkThreshold;
    }));
    expect(inkBounds(image,{left:0,top:0,right:image.width,bottom:image.height})).toBeNull();
  });
  it('excludes the floating map toolbar and parcel panel',()=>{
    const trace=parseMapTrace(logText());
    expect(mapRegion(trace)).toEqual({left:0,top:viewport.y+mapTopChromeDp,
      right:412,bottom:viewport.y+viewport.height-mapBottomChromeDp});
    expect(mapRegion({viewport:null})).toBeNull();
  });
  it('reads the map area, window and village minimum zoom from the trace',()=>{
    const trace=parseMapTrace(logText());
    expect(trace.viewport).toMatchObject({width:412,height:560});
    expect(trace.window).toEqual({width:412,height:732});
    expect(trace.minimumZoom).toBe(12);
    expect(trace.cameras).toHaveLength(1);
    expect(trace.screenshots.map(shot=>shot.name)).toEqual(['00-overview']);
  });
  it('only treats settled screenshots as acceptance evidence',()=>{
    expect(isSettledScreenshot('in01-settled')).toBe(true);
    expect(isSettledScreenshot('fit-map')).toBe(true);
    expect(isSettledScreenshot('karam-visible')).toBe(true);
    expect(isSettledScreenshot('in01-immediate')).toBe(false);
    expect(isSettledScreenshot('00-overview')).toBe(false);
  });
});

describe('visual regression for settled Android map screenshots',()=>{
  const full=()=>raster({width:1,height:1});
  it('passes a settled map that keeps the village readable',()=>{
    const result=inspectCoverage(logText(['00-overview','in01-settled']),
      name=>name==='00-overview'?full():full());
    expect(result.errors).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.worstAreaShare).toBeGreaterThan(0.9);
    expect(result.baselineShares.width).toBeCloseTo(1,2);
  });
  it('passes the zoomed-out state measured on the Uggi-1 emulator',()=>{
    const shots={'00-overview':full(),'out02-settled':raster({width:.75,height:.84})};
    const result=inspectCoverage(logText(['00-overview','out02-settled']),name=>shots[name]);
    expect(result.passed).toBe(true);
    expect(result.screenshots[0].widthShare).toBeCloseTo(.75,2);
  });
  it('fails the postage-stamp raster that issue #31 reported',()=>{
    const shots={'00-overview':full(),'in01-settled':raster({width:.2,height:.2})};
    const result=inspectCoverage(logText(['00-overview','in01-settled']),name=>shots[name]);
    expect(result.passed).toBe(false);
    expect(result.errors.join(' ')).toContain('the rendered raster covers only');
    expect(result.worstAreaShare).toBeLessThan(0.1);
  });
  it('fails a settled map with no rendered raster at all',()=>{
    const shots={'00-overview':full(),'in01-settled':screenshot()};
    const result=inspectCoverage(logText(['00-overview','in01-settled']),name=>shots[name]);
    expect(result.passed).toBe(false);
    expect(result.errors.join(' ')).toContain('no rendered cadastral raster');
  });
  it('refuses to pass when the baseline or the evidence is missing',()=>{
    expect(inspectCoverage('',()=>Buffer.alloc(0)).passed).toBe(false);
    const noBaseline=inspectCoverage(logText(['in01-settled']),()=>full());
    expect(noBaseline.passed).toBe(false);
    expect(noBaseline.errors.join(' ')).toContain('No 00-overview baseline screenshot');
    const tinyBaseline=inspectCoverage(logText(['00-overview','in01-settled']),
      ()=>raster({width:.3,height:.2}));
    expect(tinyBaseline.passed).toBe(false);
    expect(tinyBaseline.errors.join(' ')).toContain('not a whole-village raster');
    const missing=inspectCoverage(logText(['00-overview','in01-settled']),
      name=>{ if(name==='in01-settled')throw new Error('gone'); return full(); });
    expect(missing.passed).toBe(false);
    expect(missing.errors.join(' ')).toContain('screenshot is missing');
  });
});
