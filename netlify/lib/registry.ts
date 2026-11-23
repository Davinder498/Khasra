import { createClient } from '@supabase/supabase-js';
import { cleanBhunakshaName } from '../../shared/villages';
import type { Bounds, MapStatus, Village, VillageMap } from '../../shared/villages';
import { hasOnDemandRaster, onDemandBounds } from './punjab-on-demand';

// Source LENGTH_KRM raster has been directly pixel-checked for these GIS IDs.
// This is image-layer support, not verified numerical/survey measurements.
const karamSourceEvidence = new Set([
  '0808904533628011', // Nanoharni, Gurdaspur
  '0808700200428279', // Chuharpur, Gurdaspur
  '0201600602337507', // Sadhpur, Amritsar; source test 2026-11-22
]);
export function supportsOriginalKaram(gisCode: string): boolean {
  return karamSourceEvidence.has(gisCode);
}

export interface VillageRow {
  id: string; name_raw: string; village_code: string; gis_code: string;
  district_code: string; district_name_raw: string; tehsil_code: string; tehsil_name_raw: string;
  kanungo_code: string; kanungo_name_raw: string; patwar_code: string; patwar_name_raw: string;
  map_status: MapStatus; geographic_bounds: Bounds | null; verified_at: string | null;
  attribution: string; use_notice: string;
  village_aliases: { name_raw: string; language: string; alias_type: string; provenance: string }[];
}
const columns = 'id,name_raw,village_code,gis_code,district_code,district_name_raw,tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status,geographic_bounds,verified_at,attribution,use_notice,village_aliases(name_raw,language,alias_type,provenance)';
export const directoryColumns = 'id,name_raw,name_display,english_auto,village_code,district_code,district_name_raw,tehsil_code,tehsil_name_raw,kanungo_code,kanungo_name_raw,patwar_code,patwar_name_raw,map_status';
export interface DirectoryVillageRow {
  id: string; name_raw: string; name_display?: string; english_auto?: string; village_code: string; gis_code: string;
  district_code: string; district_name_raw: string; tehsil_code: string; tehsil_name_raw: string;
  kanungo_code: string; kanungo_name_raw: string; patwar_code: string; patwar_name_raw: string;
  map_status: MapStatus;
}
export function presentDirectoryVillage(row: DirectoryVillageRow): Village {
  const english=(row.english_auto??'').trim().replace(/\b[a-z]/g,c=>c.toUpperCase());
  const automaticAlias=/^[A-Za-z0-9 ,.'()\/-]+$/.test(english)&&/[A-Za-z]/.test(english)
    ? [{name:english,language:'pa-Latn',type:'machine_generated',
        provenance:'Automatic Bhunaksha transliteration; not an official English spelling'}]
    : [];
  return {id:row.id,name:row.name_display||cleanBhunakshaName(row.name_raw),code:row.village_code,
    district:{code:row.district_code,name:row.district_name_raw},
    tehsil:{code:row.tehsil_code,name:row.tehsil_name_raw},
    kanungo:{code:row.kanungo_code,name:row.kanungo_name_raw},
    patwar:{code:row.patwar_code,name:row.patwar_name_raw},
    aliases:automaticAlias,mapStatus:row.map_status};
}
export function unverifiedDirectoryMap(row: DirectoryVillageRow): VillageMap {
  return {village:presentDirectoryVillage(row),available:false,bounds:null,tilePath:null,
    measurementTilePath:null,backupMapPath:null,minZoom:12,maxZoom:19,
    attribution:'Punjab BhuNaksha directory',verifiedAt:null,
    notice:'Punjab BhuNaksha did not provide a usable live cadastral map for this village. It remains in the village directory.'};
}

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
    id: row.id, name: cleanBhunakshaName(row.name_raw), code: row.village_code,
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
  const available = row.map_status === 'raster_verified' && /^\d{15,17}$/.test(row.gis_code) && Array.isArray(bounds) && bounds.length === 4 &&
    bounds.every(Number.isFinite) && bounds[0] >= -180 && bounds[2] <= 180 &&
    bounds[1] > -85.05112878 && bounds[3] < 85.05112878 && bounds[0] < bounds[2] && bounds[1] < bounds[3];
  return {
    village: presentVillage(row), available, bounds: available ? bounds : null,
    tilePath: available ? `/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}` : null,
    // Exact live source overlays with pixel-checked source evidence.
    measurementTilePath: available && supportsOriginalKaram(row.gis_code)
      ? `/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}&overlay=length-krm`
      : null,
    // Saved backup remains closed at the API until source republication rights are approved.
    backupMapPath: available && row.gis_code === '0808904533628011'
      ? `/api/punjab/village-backup?village=${row.id}&projection=geographic` : null,
    minZoom: 12, maxZoom: 19, attribution: row.attribution, notice: row.use_notice, verifiedAt: row.verified_at,
  };
}

export async function searchVillages(q: string | null, district: string | null, tehsil: string | null) {
  // Published sample lookup retains human-reviewed English aliases.
  // Directory lookup finds all imported villages without opening the private
  // upstream/source evidence or unverified map/parcel records to public reads.
  const db=client();
  const args={p_query:q,p_district:district,p_tehsil:tehsil,p_limit:20};
  const [sample,directory]=await Promise.all([
    db.rpc('search_villages',args).select(columns),
    db.rpc('search_village_directory',args).select(directoryColumns),
  ]);
  if (sample.error || directory.error) throw new Error('Village directory is temporarily unavailable.');
  const results=new Map<string,Village>();
  for(const row of sample.data as unknown as VillageRow[]) {
    const village=presentVillage(row);results.set(village.id,village);
  }
  for(const row of directory.data as unknown as DirectoryVillageRow[]) {
    const village=presentDirectoryVillage(row);
    const existing=results.get(village.id);
    if(existing){
      for(const alias of village.aliases){
        if(!existing.aliases.some(a=>a.name.toLowerCase()===alias.name.toLowerCase()))
          existing.aliases.push(alias);
      }
    }else results.set(village.id,village);
  }
  return [...results.values()].slice(0,20);
}

export async function browseVillages(district: string | null) {
  const { data, error } = await client().rpc('browse_village_directory', { p_district: district });
  if (error) throw new Error('Village directory is temporarily unavailable.');
  return data as { code: string; name: string }[];
}


// The browse screen lists original Bhunaksha fifth-level entries, filtered by
// their source district and optionally tehsil. Keep source identity unmodified.
export const VILLAGE_BROWSE_PAGE_SIZE = 50;
export async function listDistrictVillages(district: string, tehsil: string | null, page: number) {
  let request=client().from('village_directory')
    .select(directoryColumns,{count:'exact'})
    .eq('district_code',district);
  if(tehsil) request=request.eq('tehsil_code',tehsil);
  const start=page*VILLAGE_BROWSE_PAGE_SIZE;
  const {data,error,count}=await request
    .order('name_normalized',{ascending:true})
    .order('id',{ascending:true})
    .range(start,start+VILLAGE_BROWSE_PAGE_SIZE-1);
  if(error || count===null) throw new Error('Village directory is temporarily unavailable.');
  return {villages:(data as DirectoryVillageRow[]).map(presentDirectoryVillage),total:count};
}

export async function getDirectoryVillage(id: string): Promise<DirectoryVillageRow | null> {
  const { data,error }=await client().from('village_directory')
    .select(directoryColumns+',gis_code').eq('id',id).maybeSingle();
  if(error)throw new Error('Village directory is temporarily unavailable.');
  return data as unknown as DirectoryVillageRow | null;
}

// A source-backed preview is deliberately NOT a raster_verified map. It only
// proves Bhunaksha currently supplies plausible geographic bounds and a
// drawing-like cadastral image for the selected, directory-listed GIS identity.
export async function onDemandVillageMap(row: DirectoryVillageRow): Promise<VillageMap> {
  const unavailable=unverifiedDirectoryMap(row);
  const bounds=await onDemandBounds(row.gis_code);
  if(!bounds)return unavailable;
  if(!await hasOnDemandRaster(row.gis_code,bounds))return unavailable;
  return {
    ...unavailable,available:true,bounds,
    tilePath:`/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}`,
    measurementTilePath: supportsOriginalKaram(row.gis_code)
      ? `/api/punjab/village-tiles?village=${row.id}&z={z}&x={x}&y={y}&overlay=length-krm`
      : null,
    notice:'Live cadastral map supplied by Punjab BhuNaksha. Boundaries, area and ownership information are provisional and must be checked against official revenue records.',
  };
}

export async function getVillage(id: string): Promise<VillageRow | null> {
  const { data, error } = await client().from('villages').select(columns).eq('id', id).eq('published', true).maybeSingle();
  if (error) throw new Error('Village registry is temporarily unavailable.');
  return data as unknown as VillageRow | null;
}
