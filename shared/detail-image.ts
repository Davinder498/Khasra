import { imageWindowKey, sensibleBounds, windowContainsEnough, type LiveImageWindow } from './map-image';

/** The subset of expo-file-system's File used by the detail download. */
export interface DetailImageFile {
  uri: string;
  exists: boolean;
  size: number | null;
  delete(): void;
}

export interface DetailImageDownloadOptions<F extends DetailImageFile> {
  baseFile: F;
  karamFile: F | null;
  downloadBase: (file: F) => Promise<F>;
  downloadKaram: ((file: F) => Promise<F>) | null;
  /** False once the village, request generation or camera has moved on. */
  isCurrent: () => boolean;
  /** False when the user has turned the optional Karam layer off. */
  isKaramWanted: () => boolean;
  onBase: (file: F) => void;
  onKaram: (file: F) => void;
  onError?: (error: unknown) => void;
}

export type DetailImageDownloadResult = 'base' | 'base-and-karam' | 'failed' | 'stale';

export function completeDetailImage(file: DetailImageFile): boolean {
  return file.exists && file.size !== null && file.size >= 24 && file.size <= 2_000_000;
}

function discard(file: DetailImageFile | null | undefined) {
  if (file?.exists) { try { file.delete(); } catch { /* OS cache may be gone. */ } }
}

/**
 * Download the base cadastral image first and report it as soon as it is a
 * complete local file. The optional Karam labels then download separately, so
 * a slow, failed or stale label request can never delay, replace or delete a
 * valid base image. The village overview stays visible until onBase runs.
 */
export async function downloadDetailImage<F extends DetailImageFile>(
  options: DetailImageDownloadOptions<F>,
): Promise<DetailImageDownloadResult> {
  const {
    baseFile, karamFile, downloadBase, downloadKaram,
    isCurrent, isKaramWanted, onBase, onKaram, onError,
  } = options;
  let base: F | null = null;
  try {
    base = await downloadBase(baseFile);
    if (!completeDetailImage(base)) throw new Error('Incomplete cadastral image.');
  } catch (error) {
    discard(base);
    discard(baseFile);
    onError?.(error);
    return 'failed';
  }
  if (!isCurrent()) { discard(base); return 'stale'; }
  onBase(base);
  if (!karamFile || !downloadKaram || !isKaramWanted()) return 'base';
  const outcome = await downloadDetailKaram({
    karamFile, downloadKaram, isCurrent, isKaramWanted, onKaram,
  });
  return outcome === 'karam' ? 'base-and-karam' : 'base';
}

export interface DetailKaramDownloadOptions<F extends DetailImageFile> {
  karamFile: F;
  downloadKaram: (file: F) => Promise<F>;
  isCurrent: () => boolean;
  isKaramWanted: () => boolean;
  onKaram: (file: F) => void;
}

export type DetailKaramDownloadResult = 'karam' | 'failed' | 'stale';

/** Download only the optional labels for an already mounted detail window.
 * The base image is never touched, and a stale or failed result is discarded. */
export async function downloadDetailKaram<F extends DetailImageFile>(
  options: DetailKaramDownloadOptions<F>,
): Promise<DetailKaramDownloadResult> {
  const { karamFile, downloadKaram, isCurrent, isKaramWanted, onKaram } = options;
  try {
    const karam = await downloadKaram(karamFile);
    if (!completeDetailImage(karam)) throw new Error('Incomplete Karam labels.');
    if (!isCurrent() || !isKaramWanted()) { discard(karam); return 'stale'; }
    onKaram(karam);
    return 'karam';
  } catch {
    discard(karamFile);
    return 'failed';
  }
}

export interface DetailKaramRequestView {
  showKaram: boolean;
  overlayAvailable: boolean;
  savedMap: boolean;
  rendered: boolean;
  detailId: string | null;
  detailKey: string | null;
  karamUri: string | null;
  attemptedKey: string | null;
}

/** One request key per mounted detail window and enable cycle. A failed
 * attempt stays recorded, so the effect cannot retry in a loop. */
export function detailKaramRequestKey(view: DetailKaramRequestView): string | null {
  if (!view.showKaram || !view.overlayAvailable || view.savedMap || !view.rendered) return null;
  if (!view.detailId || !view.detailKey || view.karamUri) return null;
  const key = view.detailId + '|' + view.detailKey;
  return key === view.attemptedKey ? null : key;
}

export interface DetailReuseView {
  detail: LiveImageWindow | null;
  view: unknown;
  detailRendered: boolean;
  detailZoom: number | null;
  cameraZoom: number | null;
  pendingRevealKey: string | null;
  zoomTolerance?: number;
}

export type DetailReuseDecision = 'rendered' | 'rearm' | 'new';

export interface DetailRevealIdentity {
  villageId: string;
  key: string;
}

/** A pending native frame may only reveal the detail window it was downloaded
 * for. A stale frame after a village or window change must stay hidden. */
export function detailRevealMatches(
  request: DetailRevealIdentity | null,
  mounted: DetailRevealIdentity | null,
): boolean {
  return Boolean(request && mounted &&
    request.villageId === mounted.villageId && request.key === mounted.key);
}

/** A mounted detail window that still covers the camera at its own zoom is
 * reusable. If its native reveal was interrupted, re-arm that reveal rather
 * than treating a not-yet-rendered raster as ready. */
export function detailReuseDecision(input: DetailReuseView): DetailReuseDecision {
  const { detail, detailRendered, detailZoom, cameraZoom, pendingRevealKey } = input;
  const visible = sensibleBounds(input.view);
  if (!detail || !visible || !windowContainsEnough(detail, visible)) return 'new';
  if (detailZoom === null || cameraZoom === null) return 'new';
  if (Math.abs(cameraZoom - detailZoom) > (input.zoomTolerance ?? 0.05)) return 'new';
  if (detailRendered) return 'rendered';
  if (pendingRevealKey === imageWindowKey(detail)) return 'rearm';
  return 'new';
}
