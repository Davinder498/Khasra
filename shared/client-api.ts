import type { Bounds, VillageMap } from './villages';
import type { SavedMapFeature } from './saved-map';

export interface LiveOwner {
  fullName: string;
  share: string | null;
  khewat: string | null;
  fieldArea: string | null;
  landType: string | null;
}

export interface LiveParcel {
  villageId: string;
  source: string;
  plotId: string;
  khasra: string;
  areaRaw: string | null;
  mapAreaRaw: string | null;
  estimatedMapAreaSqFt?: number | null;
  formattedAreaRaw: string | null;
  owners: LiveOwner[];
  ownershipAvailable: boolean;
  ownerShareScopeVerified: false;
  bounds: Bounds | null;
  checkedAt: string;
  notice: string;
}

const squareFootFormat = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 });

export function formatEstimatedMapArea(squareFeet: number | null | undefined): string | null {
  if (typeof squareFeet !== 'number' || !Number.isFinite(squareFeet) || squareFeet <= 0) return null;
  if (squareFeet < 1) return 'Less than 1 sq ft';
  return squareFootFormat.format(squareFeet) + ' sq ft';
}

export interface KhasraMatch { plotId: string; khasra: string }
export interface KhasraMatches { results: KhasraMatch[]; count: number; checkedAt: string }

export interface SavedVillageMap {
  type: 'FeatureCollection';
  features: SavedMapFeature[];
  calculatedLabels?: {
    type: 'FeatureCollection';
    features: { type: 'Feature'; geometry: { type: 'Point'; coordinates: number[] };
      properties: { label: string } }[];
  };
  metadata: { villageId: string; oldestSourceCheck: string | null; latestSourceCheck: string | null; notice: string };
}

export async function readApiAt<T>(base: string, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(base + path, { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Khasra is temporarily unavailable.');
  }
  return response.json();
}

export async function readSavedMapAt(base: string, map: VillageMap, signal: AbortSignal): Promise<SavedVillageMap> {
  if (!map.backupMapPath) throw new Error('No saved map is available.');
  const data = await readApiAt<SavedVillageMap>(base, map.backupMapPath + '&measurements=calculated', signal);
  if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) ||
      !data.features.length || data.features.length > 2000 ||
      data.metadata?.villageId !== map.village.id) {
    throw new Error('The saved map data is incomplete or mismatched.');
  }
  return data;
}

export function parcelHighlightPath(village: string, plotId: string) {
  return '/api/punjab/parcel-highlight?village=' + encodeURIComponent(village)
    + '&plotId=' + encodeURIComponent(plotId) + '&z={z}&x={x}&y={y}';
}
