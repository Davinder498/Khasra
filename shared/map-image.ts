import type { Bounds } from './villages';

// Punjab BhuNaksha WMS places text independently in each image request.
// A single geographic image for the visible map avoids repeated labels from
// adjacent per-XYZ WMS requests. This is viewing only, not a survey transform.
export interface LiveImageWindow {
  bounds: Bounds;
  width: number;
  height: number;
}

export function sensibleBounds(raw: unknown): Bounds | null {
  let value: unknown[] | null = null;
  if(Array.isArray(raw)&&raw.length===4)value=raw;
  else if(Array.isArray(raw)&&raw.length===2&&Array.isArray(raw[0])&&Array.isArray(raw[1]))
    value=[raw[0][0],raw[0][1],raw[1][0],raw[1][1]];
  if(!value||value.some(x=>typeof x!=='number'||!Number.isFinite(x)))return null;
  const [w,s,e,n]=value as number[];
  if(w>=e||s>=n||w<72||e>80||s<27||n>36)return null;
  return [w,s,e,n];
}
function mercatorY(latitude:number) {
  const rad=latitude*Math.PI/180;
  return Math.log(Math.tan(Math.PI/4+rad/2))*180/Math.PI;
}
export function imageWindowForBounds(raw: unknown, padding=0):LiveImageWindow | null {
  const b=sensibleBounds(raw);
  if(!b)return null;
  const lonSpan=b[2]-b[0],latSpan=b[3]-b[1];
  const output:Bounds=[
    b[0]-lonSpan*padding,b[1]-latSpan*padding,
    b[2]+lonSpan*padding,b[3]+latSpan*padding,
  ];
  if(!sensibleBounds(output))return null;
  const adjustedLat=Math.abs(mercatorY(output[3])-mercatorY(output[1]));
  const ratio=(output[2]-output[0])/adjustedLat;
  const maxSize=1024,minimum=256;
  const rounded=(number:number)=>Math.max(minimum,Math.min(maxSize,Math.round(number/16)*16));
  return {
    bounds:output,
    width:rounded(maxSize*Math.min(1,ratio)),
    height:rounded(maxSize*Math.min(1,1/ratio)),
  };
}
export function windowContainsEnough(window:LiveImageWindow,view:Bounds):boolean {
  const b=window.bounds;
  const ew=b[2]-b[0],ns=b[3]-b[1];
  const vw=view[2]-view[0],vh=view[3]-view[1];
  if(vw<=0||vh<=0)return false;
  // Keep imagery from becoming blurry after meaningful zoom changes.
  if(ew/vw>2.1||ns/vh>2.1)return false;
  return view[0]>=b[0]+ew*.035&&view[2]<=b[2]-ew*.035&&
    view[1]>=b[1]+ns*.035&&view[3]<=b[3]-ns*.035;
}
export function imageCorners(box:Bounds):[[number,number],[number,number],[number,number],[number,number]] {
  return [[box[0],box[3]],[box[2],box[3]],[box[2],box[1]],[box[0],box[1]]];
}
export function imageWindowUrl(id:string,window:LiveImageWindow,karam=false) {
  const [west,south,east,north]=window.bounds;
  const params=[
    ['village',id],['west',west.toFixed(8)],['south',south.toFixed(8)],
    ['east',east.toFixed(8)],['north',north.toFixed(8)],
    ['width',String(window.width)],['height',String(window.height)],
    ...(karam?[['overlay','length-krm']]:[]),
  ];
  return '/api/punjab/village-image?'+params.map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
}

/** Ignore region events emitted while map images/source layers change.
 * Only a finger gesture or an explicit map-camera action needs a new image. */
export function shouldRefreshImageForCameraChange(
  userInteraction: boolean,
  explicitCameraAction: boolean,
): boolean {
  return userInteraction || explicitCameraAction;
}

/** A detail image is only safe to display while it completely covers the
 * camera. In particular, never leave a tiny previous detail image visible
 * when a user zooms out beyond that image's geographic footprint. */
export function imageWindowCoversBounds(window: LiveImageWindow, raw: unknown, margin=0): boolean {
  const view=sensibleBounds(raw);
  if(!view)return false;
  const [w,s,e,n]=window.bounds;
  const x=(e-w)*margin,y=(n-s)*margin;
  return view[0]>=w+x&&view[1]>=s+y&&view[2]<=e-x&&view[3]<=n-y;
}

// MapLibre scales a world at 512 px per tile; the device trace of the Android
// map confirms it (a 392.73 dp viewport at MapLibre zoom 12.65 spans 0.04296°
// only with 512). A 256 assumption lifted the floor above the fit zoom and
// clamped the camera, which clipped the village on both sides.
const tilePixels = 512;
const zoomFloor = 12;
const zoomCeiling = 19;
/** The village must never shrink below this share of the device width. */
export const minVillageViewportFraction = 0.6;

export interface ViewportPadding {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

function padValue(padding: number | ViewportPadding, side: keyof ViewportPadding): number {
  const value = typeof padding === 'number' ? padding : padding[side] ?? 0;
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Smallest zoom at which the village still fills a useful part of the screen.
 * Derived from the Web Mercator scale at the village latitude so small and
 * large villages, and narrow or wide screens, all keep a readable map.
 * `padding` only caps the target: the 60% target is measured against the full
 * viewport, but never against space hidden behind the map chrome. */
export function fitZoomForBounds(
  rawViewport: unknown,
  viewportWidthPx: number,
  viewportHeightPx: number,
  padding: number | ViewportPadding = 0,
): number {
  const viewport = sensibleBounds(rawViewport);
  if (!viewport) return zoomFloor;
  const lonSpan = viewport[2] - viewport[0];
  const mercatorSpan = Math.abs(mercatorY(viewport[3]) - mercatorY(viewport[1]));
  const usableWidth = Math.min(
    viewportWidthPx - padValue(padding, 'left') - padValue(padding, 'right'),
    viewportWidthPx,
  );
  const usableHeight = Math.min(
    viewportHeightPx - padValue(padding, 'top') - padValue(padding, 'bottom'),
    viewportHeightPx,
  );
  const targetWidth = Math.min(minVillageViewportFraction * viewportWidthPx, usableWidth);
  const targetHeight = Math.min(minVillageViewportFraction * viewportHeightPx, usableHeight);
  if (!(lonSpan > 0) || !(mercatorSpan > 0) ||
      !Number.isFinite(targetWidth) || !Number.isFinite(targetHeight) ||
      !(targetWidth > 0) || !(targetHeight > 0)) return zoomFloor;
  const byWidth = Math.log2(targetWidth * 360 / (lonSpan * tilePixels));
  const byHeight = Math.log2(targetHeight * 360 / (mercatorSpan * tilePixels));
  const zoom = Math.min(byWidth, byHeight);
  if (!Number.isFinite(zoom)) return zoomFloor;
  // Round up so the promised village share is never lost to truncation.
  const rounded = Math.ceil(zoom * 100) / 100;
  return Math.max(zoomFloor, Math.min(zoomCeiling, rounded));
}

export interface DetailCameraView {
  detail: LiveImageWindow | null;
  /** MapLibre has finished a native frame with this source attached. */
  detailRendered: boolean;
  /** Camera zoom the detail image was rendered for. */
  detailZoom: number | null;
  camera: unknown;
  cameraZoom: number | null;
  zoomTolerance?: number;
  margin?: number;
}

/** The sharper detail raster is only visible while it covers the live camera
 * and was built for the current zoom. Visibility is therefore derived from the
 * camera, never cached from a download or a single region event. */
export function detailImageVisible(view: DetailCameraView): boolean {
  const { detail, detailRendered, detailZoom, camera, cameraZoom } = view;
  if (!detail || !detailRendered || detailZoom === null || cameraZoom === null) return false;
  if (!Number.isFinite(detailZoom) || !Number.isFinite(cameraZoom)) return false;
  if (Math.abs(cameraZoom - detailZoom) > (view.zoomTolerance ?? 0.05)) return false;
  return imageWindowCoversBounds(detail, camera, view.margin ?? 0.015);
}

/** Whole-village imagery always provides the overview. Only request a sharper
 * one-image detail after the user has zoomed substantially into the village.
 * This prevents a viewport-size image becoming a postage stamp on zoom-out. */
export function needsDetailImage(villageRaw: unknown, viewRaw: unknown): boolean {
  const village=sensibleBounds(villageRaw),view=sensibleBounds(viewRaw);
  if(!village||!view)return false;
  const vw=village[2]-village[0],vh=village[3]-village[1];
  const ew=view[2]-view[0],eh=view[3]-view[1];
  const cx=(view[0]+view[2])/2,cy=(view[1]+view[3])/2;
  return (ew<vw*.65||eh<vh*.65)&&
    cx>=village[0]&&cx<=village[2]&&cy>=village[1]&&cy<=village[3];
}

/** Match server-enforced WMS geographic limits before trying to download;
 * a failed detail request must never replace the permanent overview image. */
export function detailImageAllowed(window: LiveImageWindow, villageRaw: unknown): boolean {
  const v=sensibleBounds(villageRaw),b=sensibleBounds(window.bounds);
  if(!v||!b||b[2]-b[0]>.7||b[3]-b[1]>.7)return false;
  return !(b[2]<=v[0]||b[0]>=v[2]||b[3]<=v[1]||b[1]>=v[3])&&
    b[0]>=v[0]-.2&&b[1]>=v[1]-.2&&b[2]<=v[2]+.2&&b[3]<=v[3]+.2;
}

/** A native ImageSource identity is one immutable image extent and resolution.
 * Never reuse the same native source when its BBOX changes while loading. */
export function imageWindowKey(window:LiveImageWindow):string {
  const value=[...window.bounds,window.width,window.height].join(',');
  let hash=2166136261;
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
  return (hash>>>0).toString(16).padStart(8,'0');
}
