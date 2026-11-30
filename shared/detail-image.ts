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
  try {
    const karam = await downloadKaram(karamFile);
    if (!completeDetailImage(karam)) throw new Error('Incomplete Karam labels.');
    if (!isCurrent() || !isKaramWanted()) { discard(karam); return 'base'; }
    onKaram(karam);
    return 'base-and-karam';
  } catch {
    // The optional layer is allowed to fail without touching the base image.
    discard(karamFile);
    return 'base';
  }
}
