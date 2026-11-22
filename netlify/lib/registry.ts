import { createClient } from '@supabase/supabase-js';
import type { Bounds, MapStatus, Village, VillageMap } from '../../shared/villages';

export interface VillageRow {
  id: string; name_raw: string; village_code: string; gis_code: string;
  district_code: string; district_name_raw: string; tehsil_code: string; tehsil_name_raw: string;
  kanungo_code: string; kanungo_name_raw: string; patwar_code: string; patwar_name_raw: string;
  map_status: MapStatus; geographic_bounds: Bounds | null; verified_at: string | null;
  attribution: string; use_notice: string;
  village_aliases: { name_raw: string; language: string; alias_type: string; provenance: string }[];
}
const columns = 'id,name_raw,village_code,gis_code,district_code,district_name_raw,tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status,geographic_bounds,verified_at,attribution,use_notice,village_aliases(name_raw,language,alias_type,provenance)';

function client() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  // Deliberately reject legacy JWT and secret/service-role keys for public reads.
  if (!url || !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url) || !key?.startsWith('sb_publishable_')) {
    throw new Error('Village registry is not configured.');
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error', signal: AbortSignal.timeout(8_000) }) },
  });
}

export function presentVillage(row: VillageRow): Village {
  return {
    id: row.id, name: row.name_raw, code: row.village_code,
    district: { code: row.district_code, name: row.district_name_raw },
    tehsil: { code: row.tehsil_code, name: row.tehsil_name_raw },
    kanungo: { code: row.kanungo_code, name: row.kanungo_name_raw },
    patwar: { code: row.patwar_code, name: row.patwar_name_raw },
    aliases: (row.village_aliases ?? []).map(alias => ({
      name: alias.name_raw, language: alias.language, type: alias.alias_type, provenance: alias.provenance,
    })), mapStatus: row.map_status,
  };
}

export function presentMap(row: VillageRow): VillageMap {
  const bounds = row.geographic_bounds;
  const available = row.map_status === 'raster_verified' && Array.isArray(bounds) && bounds.length === 4 &&
    bounds.every(Number.isFinite) && bounds[0] >= -180 && bounds[2] <= 180 &&
    bounds[1] > -85.05112878 && bounds[3] < 85.05112878 && bounds[0] < bounds[2] && bounds[1] < bounds[3];
  return {
    village: presentVillage(row), available, bounds: available ? bounds : null,
    tilePath: available ? `/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}` : null,
    // Bounded, source-verified pilot only: Nanoharni LENGTH_KRM raster is nontransparent in WMS 1.1.1.
    measurementTilePath: available && row.gis_code === '0808904533628011'
      ? `/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}&overlay=length-krm`
      : null,
    // Saved backup remains closed at the API until source republication rights are approved.
    backupMapPath: available && row.gis_code === '0808904533628011'
      ? `/api/punjab/village-backup?village=${row.id}&projection=geographic` : null,
    minZoom: 12, maxZoom: 19, attribution: row.attribution, notice: row.use_notice, verifiedAt: row.verified_at,
  };
}

export async function searchVillages(q: string | null, district: string | null, tehsil: string | null) {
  const { data, error } = await client().rpc('search_villages', {
    p_query: q, p_district: district, p_tehsil: tehsil, p_limit: 20,
  }).select(columns);
  if (error) throw new Error('Village registry is temporarily unavailable.');
  return (data as unknown as VillageRow[]).map(presentVillage);
}

export async function browseVillages(district: string | null) {
  const { data, error } = await client().rpc('browse_village_regions', { p_district: district });
  if (error) throw new Error('Village registry is temporarily unavailable.');
  return data as { code: string; name: string }[];
}

export async function getVillage(id: string): Promise<VillageRow | null> {
  const { data, error } = await client().from('villages').select(columns).eq('id', id).eq('published', true).maybeSingle();
  if (error) throw new Error('Village registry is temporarily unavailable.');
  return data as unknown as VillageRow | null;
}
