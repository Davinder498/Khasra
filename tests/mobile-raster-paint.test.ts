import { describe, expect, it } from 'vitest';
import { cadastralRasterPaint } from '../shared/raster-paint';

describe('Android source-drawn cadastral map labels',()=>{
  it('disables tile cross-fades so two WMS zoom images do not ghost labels',()=>{
    expect(cadastralRasterPaint()).toEqual({
      'raster-opacity':1,
      'raster-fade-duration':0,
      'raster-opacity-transition':{duration:0,delay:0},
    });
  });
  it('preserves selected parcel emphasis without fading map text',()=>{
    expect(cadastralRasterPaint(.9)).toEqual({
      'raster-opacity':.9,
      'raster-fade-duration':0,
      'raster-opacity-transition':{duration:0,delay:0},
    });
  });
});
