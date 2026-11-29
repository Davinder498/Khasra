// Detail-image handover for the live Android cadastral map.
// The base cadastral PNG is the map; the original Karam labels are an optional
// overlay. A slow, failed or stale overlay must never hold back or discard a
// valid base image.

export interface DetailImageFile {
  uri: string;
  exists: boolean;
  size: number | null;
}

export interface DetailRequestState {
  aborted: boolean;
  chosenVillageId: string | null;
  villageId: string;
  generation: number;
  currentGeneration: number;
}

/** A request is current only for the same village and camera generation. */
export function detailRequestIsCurrent(state: DetailRequestState): boolean {
  return !state.aborted &&
    state.chosenVillageId === state.villageId &&
    state.generation === state.currentGeneration;
}

/** Match the existing bounded PNG validation before handing a file to MapLibre. */
export function usableDetailImage(file: DetailImageFile | null | undefined): boolean {
  return Boolean(file && file.exists && file.size !== null &&
    file.size >= 24 && file.size <= 2_000_000);
}

export interface StagedDetailImages<T extends DetailImageFile> {
  base: T;
  karam: T | null;
}

export interface StageDetailOptions<T extends DetailImageFile> {
  isCurrent: () => boolean;
  attachKaram: () => boolean;
  onBase: (base: T) => void;
}

/**
 * Publish the base image as soon as it is usable, then await the optional
 * Karam overlay separately. The overlay is attached only if it is still
 * current and still enabled; otherwise it is returned as null so the caller
 * can delete the temporary file. A base rejection or invalid base propagates
 * so the caller can keep the village overview.
 */
export async function stageDetailImages<T extends DetailImageFile>(
  baseDownload: Promise<T>,
  karamDownload: Promise<T> | null,
  options: StageDetailOptions<T>,
): Promise<StagedDetailImages<T>> {
  // Attach a handler immediately so a failed base cannot leave the optional
  // download as an unhandled rejection.
  const karamSettled = karamDownload
    ? karamDownload.then(
        value => ({ ok: true as const, value }),
        () => ({ ok: false as const }),
      )
    : null;

  const base = await baseDownload;
  if (!usableDetailImage(base) || !options.isCurrent())
    throw new Error('Incomplete cadastral image.');

  options.onBase(base);

  if (!karamSettled) return { base, karam: null };

  const settled = await karamSettled;
  const karam = settled.ok && usableDetailImage(settled.value) &&
    options.isCurrent() && options.attachKaram()
    ? settled.value
    : null;
  return { base, karam };
}
