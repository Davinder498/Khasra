/** Measure the rendered cadastral footprint in settled Android screenshots.
 * Pure helpers: the evidence is only the test build's own screenshots, the
 * map-area layout and the public camera trace. No ownership data is needed. */
import { PNG } from 'pngjs';

/** The village must keep a usable share of the map at every settled state. */
export const minimumWidthShare = 0.45;
export const minimumHeightShare = 0.35;
export const minimumAreaShare = 0.3;
/** The overview baseline itself must be a whole-village raster. */
export const baselineWidthShare = 0.8;
export const baselineHeightShare = 0.6;
/** Whole-village or detail WMS imagery draws parcel lines, labels and the
 * village boundary. The app background (#f9f5e8) is brighter than this, so a
 * flat area means the source drew nothing there. Matches inspectPng(). */
export const inkThreshold = 230;
/** The floating map toolbar and parcel panel are never raster evidence. */
export const mapTopChromeDp = 55;
export const mapBottomChromeDp = 150;
export const baselineScreenshot = '00-overview';

const marker = /KHASRA_ZOOM_EVENT\s+(\{.*\})\s*$/;
const screenshotMarker = /KhasraZoomUITest\s*:\s*SCREENSHOT\s+([^\s]+)/;

function validBounds(value) {
  return Array.isArray(value) && value.length === 4 &&
    value.every(item => typeof item === 'number' && Number.isFinite(item)) &&
    value[0] < value[2] && value[1] < value[3];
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

/** Share of the map area the rendered raster footprint occupies. A tiny
 * footprint is the postage-stamp/blank-canvas state reported in issue #31. */
export function footprintShares(box, region) {
  if (!box || !region) return null;
  const width = region.right - region.left, height = region.bottom - region.top;
  if (!(width > 0) || !(height > 0)) return null;
  const shares = {
    width: (box.right - box.left) / width,
    height: (box.bottom - box.top) / height,
  };
  shares.area = shares.width * shares.height;
  return shares;
}

export function satisfies(shares, minimums) {
  return Boolean(shares) && shares.width >= minimums.width &&
    shares.height >= minimums.height && shares.area >= minimums.area;
}

/** Read only the public camera/viewport evidence emitted by the test build. */
export function parseMapTrace(lines) {
  const trace = { village: null, viewport: null, window: null, minimumZoom: null,
    cameras: [], screenshots: [] };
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
      if (Number.isFinite(event.minimum_zoom)) trace.minimumZoom = event.minimum_zoom;
      if (Number.isFinite(event.window_width)) trace.window = {
        width: event.window_width, height: event.window_height,
      };
    }
    if (event.type === 'viewport' && Number.isFinite(event.width)) {
      trace.viewport = event;
      if (Number.isFinite(event.minimum_zoom)) trace.minimumZoom = event.minimum_zoom;
      if (Number.isFinite(event.window_width)) trace.window = {
        width: event.window_width, height: event.window_height,
      };
    }
    if (event.type === 'camera' && validBounds(event.bounds) && Number.isFinite(event.zoom)) {
      trace.cameras.push({ index, zoom: event.zoom,
        userInteraction: event.userInteraction === true,
        minimumZoom: trace.minimumZoom, coverage: event.coverage === true });
    }
  }
  return trace;
}

/** Only a settled screenshot proves what the user sees after a gesture ends. */
export function isSettledScreenshot(name) {
  return name === 'fit-map' || name === 'karam-visible' || name.endsWith('-settled');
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
  const viewport = trace.viewport, window = trace.window;
  if (!viewport || !window || !(window.width > 0)) return null;
  return { name, viewport, window };
}
