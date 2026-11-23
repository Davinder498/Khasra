// Government cadastral and Karam WMS images contain labels drawn by the
// source at each zoom level. Fading two zoom-level images together creates
// ghost/double labels during map tile transitions. Draw one tile image at a
// time; do not change the source measurements or geometry.
export function cadastralRasterPaint(opacity=1) {
  return {
    'raster-opacity':opacity,
    'raster-fade-duration':0,
  } as const;
}
