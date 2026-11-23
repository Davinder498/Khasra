// Client-independent contracts. Only Kisaan API routes belong in app requests.
// Display-only cleanup. Original source names and numbered cadastral sections
// remain intact in Supabase and in Bhunaksha.
export function cleanBhunakshaName(raw: string): string {
  return raw.normalize('NFC').replace(/imported[\s.\-]*$/i, '')
    .replace(/[.]{2,}/g, ' ')
    .replace(/^[\s.\-]+|[\s.\-]+$/g, '')
    .replace(/\s+/g, ' ').trim() || raw.trim();
}
export type Bounds = [number, number, number, number];
export type MapStatus = 'unverified' | 'extent_verified' | 'raster_verified' | 'unavailable';
export interface VillageAlias {
  name: string;
  language: string;
  type: string;
  provenance: string;
}
export interface Village {
  id: string;
  name: string;
  code: string;
  district: { code: string; name: string };
  tehsil: { code: string; name: string };
  kanungo: { code: string; name: string };
  patwar: { code: string; name: string };
  aliases: VillageAlias[];
  mapStatus: MapStatus;
}
export interface KaramAvailability {
  available: boolean;
  measurementTilePath: string | null;
}
export interface VillageMap {
  village: Village;
  available: boolean;
  bounds: Bounds | null;
  tilePath: string | null;
  /** Optional original BhuNaksha LENGTH_KRM image overlay. Not structured measurements. */
  measurementTilePath?: string | null;
  /** Complete saved polygon map, offered only on an approved source-verified pilot. */
  backupMapPath?: string | null;
  minZoom: number;
  maxZoom: number;
  attribution: string;
  notice: string;
  verifiedAt: string | null;
}
export const coverageNotice = 'Search the imported Punjab village directory. Select a village to check its live cadastral map from BhuNaksha. Some villages may not have a usable map.';
export interface VillageResults { villages: Village[]; limit: number; coverage: string }
export interface BrowseResults {
  level: 'district' | 'tehsil' | 'village';
  items: { code: string; name: string }[];
  villages: Village[];
  coverage: string;
  limit: number;
  page: number;
  total: number;
  hasMore: boolean;
}
