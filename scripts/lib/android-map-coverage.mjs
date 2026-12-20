/** Project the village from the recorded Android camera state and measure how
 * much of it the rendered raster actually covers. Pure helpers: no device,
 * network or ownership data is needed. */
import { PNG } from 'pngjs';

export const minimumCoverage = 0.98;
/** Whole-village or detail WMS imagery draws parcel lines and labels. The app
 * background (#f9f5e8) is brighter than this, so a flat area means the source
 * drew nothing there. Matches inspectPng()'s ink test. */
export const inkThreshold = 230;
/** Rects are clipped away from the floating map toolbar and parcel panel. */
export const mapTopChromeDp = 55;
export const mapBottomChromeDp = 150;

function mercatorY(latitude) {
  const rad = latitude * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2)) * 180 / Math.PI;
}

function inverseMercatorY(value) {
  return (2 * Math.atan(Math.exp(value * Math.PI / 180)) - Math.PI / 2) * 180 / Math.PI;
}

function validBounds(value) {
  return Array.isArray(value) && value.length === 4 &&
    value.every(item => typeof item === 'number' && Number.isFinite(item)) &&
    value[0] < value[2] && value[1] < value[3];
}

/** Map a geographic rectangle to pixels of the camera viewport. The rect may
 * extend beyond the viewport when the camera is zoomed into the village. */
export function projectBoundsOnScreen(geoBounds, cameraBounds, widthPx, heightPx) {
  if (!validBounds(geoBounds) || !validBounds(cameraBounds) ||
      !(widthPx > 0) || !(heightPx > 0)) return null;
  const [west, south, east, north] = cameraBounds;
  const [vw, vs, ve, vn] = geoBounds;
  const northMercator = mercatorY(north), southMercator = mercatorY(south);
  if (!(east > west) || !(northMercator > southMercator)) return null;
  const x = lon => (lon - west) / (east - west) * widthPx;
  const y = lat => (northMercator - mercatorY(lat)) / (northMercator - southMercator) * heightPx;
  return { left: x(vw), top: y(vn), right: x(ve), bottom: y(vs) };
}

/** Inverse of projectBoundsOnScreen for the four screen edges. */
export function boundsFromScreenRect(screenRect, cameraBounds, widthPx, heightPx) {
  if (!screenRect || !validBounds(cameraBounds) || !(widthPx > 0) || !(heightPx > 0)) return null;
  const [west, south, east, north] = cameraBounds;
  const northMercator = mercatorY(north), southMercator = mercatorY(south);
  const lon = x => west + x / widthPx * (east - west);
  const mercator = y => northMercator - y / heightPx * (northMercator - southMercator);
  const bounds = [lon(screenRect.left), inverseMercatorY(mercator(screenRect.bottom)),
    lon(screenRect.right), inverseMercatorY(mercator(screenRect.top))];
  return validBounds(bounds) ? bounds : null;
}

export function clipRect(rect, bounds) {
  if (!rect || !bounds) return null;
  const clipped = {
    left: Math.max(rect.left, bounds.left),
    top: Math.max(rect.top, bounds.top),
    right: Math.min(rect.right, bounds.right),
    bottom: Math.min(rect.bottom, bounds.bottom),
  };
  if (!(clipped.right > clipped.left) || !(clipped.bottom > clipped.top)) return null;
  return clipped;
}

export function rectArea(rect) {
  if (!rect) return 0;
  const width = rect.right - rect.left, height = rect.bottom - rect.top;
  return width > 0 && height > 0 ? width * height : 0;
}

export function decodePng(bytes) {
  return PNG.sync.read(Buffer.from(bytes));
}

/** Bounding box of source raster ink inside a screen region. */
export function inkBounds(image, region) {
  if (!image || !region) return null;
  const left = Math.max(0, Math.floor(region.left));
  const top = Math.max(0, Math.floor(region.top));
  const right = Math.min(image.width, Math.ceil(region.right));
  const bottom = Math.min(image.height, Math.ceil(region.bottom));
  let box = null;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const index = (y * image.width + x) * 4;
      if (Math.min(image.data[index], image.data[index + 1], image.data[index + 2]) < inkThreshold) {
        if (!box) box = { left: x, top: y, right: x + 1, bottom: y + 1 };
        else {
          if (x < box.left) box.left = x;
          if (x + 1 > box.right) box.right = x + 1;
          if (y < box.top) box.top = y;
          if (y + 1 > box.bottom) box.bottom = y + 1;
        }
      }
    }
  }
  return box;
}

/** Fraction of the expected village footprint that the observed raster covers.
 * Both rects are in screenshot pixels; the observed box is the rendered raster
 * footprint, so a tiny, shifted or clipped raster cannot reach 98%. */
export function coverageOfExpected(expected, observed) {
  const expectedArea = rectArea(expected);
  if (!expectedArea) return null;
  const overlap = rectArea(clipRect(observed, expected));
  return { coverage: overlap / expectedArea, overlap, expectedArea };
}

const marker = /KHASRA_ZOOM_EVENT\s+(\{.*\})\s*$/;
const screenshotMarker = /KhasraZoomUITest\s*:\s*SCREENSHOT\s+([^\s]+)/;

/** Read only the public camera/viewport evidence emitted by the test build. */
export function parseMapTrace(lines) {
  const trace = { village: null, viewport: null, window: null, cameras: [], screenshots: [] };
  let index = 0;
  for (const line of lines.split(/\r?\n/)) {
    index++;
    const screenshot = line.match(screenshotMarker);
    if (screenshot) {
      trace.screenshots.push({ name: screenshot[1], index });
      continue;
    }
    const value = line.match(marker);
    if (!value) continue;
    let event;
    try { event = JSON.parse(value[1]); } catch { continue; }
    if (event.type === 'village' && validBounds(event.bounds)) {
      trace.village = event.bounds;
      if (event.viewport) trace.viewport = event.viewport;
      if (Number.isFinite(event.window_width)) trace.window = {
        width: event.window_width, height: event.window_height,
      };
    }
    if (event.type === 'viewport' && Number.isFinite(event.width)) {
      trace.viewport = event;
      if (Number.isFinite(event.window_width)) trace.window = {
        width: event.window_width, height: event.window_height,
      };
    }
    if (event.type === 'camera' && validBounds(event.bounds) && Number.isFinite(event.zoom)) {
      trace.cameras.push({ index, bounds: event.bounds, zoom: event.zoom,
        coverage: event.coverage === true });
    }
  }
  return trace;
}

/** Only a settled screenshot proves what the user sees after a gesture ends. */
export function isSettledScreenshot(name) {
  return name === 'fit-map' || name === 'karam-visible' || name.endsWith('-settled');
}

export const baselineScreenshot = '00-overview';

export function lastCameraBefore(cameras, index) {
  let found = null;
  for (const camera of cameras) {
    if (camera.index <= index) found = camera;
    else break;
  }
  return found;
}

/** Map area in dp, excluding the floating toolbar and parcel panel bands. */
export function mapRegion(trace) {
  const viewport = trace.viewport;
  if (!viewport || !(viewport.width > 0) || !(viewport.height > 0)) return null;
  return {
    left: viewport.x, top: viewport.y + mapTopChromeDp,
    right: viewport.x + viewport.width,
    bottom: viewport.y + Math.max(mapTopChromeDp, viewport.height - mapBottomChromeDp),
  };
}

export function stateForScreenshot(trace, name) {
  const shot = trace.screenshots.find(item => item.name === name);
  if (!shot) return null;
  const camera = lastCameraBefore(trace.cameras, shot.index);
  const viewport = trace.viewport, window = trace.window;
  if (!camera || !viewport || !window || !(window.width > 0)) return null;
  return { name, camera: camera.bounds, zoom: camera.zoom, viewport, window };
}
