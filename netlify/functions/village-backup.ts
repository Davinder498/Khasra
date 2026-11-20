import type { Config } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { fail, query, villageId } from '../lib/http';

// Emergency map uses only stored, reconciled polygons. No Punjab BhuNaksha
// request is made here. NEVER return source_data, owner names, owner shares,
// contact details, or direct access to arbitrary private database tables.
const PILOT_VILLAGE = '565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const PROJECT = 'vyszgrzpkdjrdmhizqyr';

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let id: string;
  let projection: 'geographic' | 'native';
  try {
    const params = query(request, ['village', 'projection'], ['village']);
    id = villageId(params.get('village'));
    const requested = params.get('projection') ?? 'geographic';
    if (requested !== 'geographic' && requested !== 'native') throw new Error('Unsupported map projection');
    projection = requested;
  } catch {
    return fail(400, 'A valid village UUID and supported map projection are required.');
  }
  if (id !== PILOT_VILLAGE) return fail(404, 'No verified saved map is available for this village.');

  // Fail closed while Punjab source-data republication permissions are reviewed.
  // Set this only after the owner confirms the rights to display this backup.
  if (process.env.KISAAN_BACKUP_PUBLISH_APPROVED !== 'true') {
    return fail(503, 'The saved map is not yet available for public viewing.');
  }
  const url = process.env.SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !new RegExp(`^https://${PROJECT}\\.supabase\\.co/?import type { Config } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { fail, query, villageId } from '../lib/http';

// Emergency map uses only stored, reconciled polygons. No Punjab BhuNaksha
// request is made here. NEVER return source_data, owner names, owner shares,
// contact details, or direct access to arbitrary private database tables.
const PILOT_VILLAGE = '565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const PROJECT = 'vyszgrzpkdjrdmhizqyr';

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let id: string;
  let projection: 'geographic' | 'native';
  try {
    const params = query(request, ['village', 'projection'], ['village']);
    id = villageId(params.get('village'));
    const requested = params.get('projection') ?? 'geographic';
    if (requested !== 'geographic' && requested !== 'native') throw new Error('Unsupported map projection');
    projection = requested;
  } catch {
    return fail(400, 'A valid village UUID and supported map projection are required.');
  }
  if (id !== PILOT_VILLAGE) return fail(404, 'No verified saved map is available for this village.');

  // Fail closed while Punjab source-data republication permissions are reviewed.
  // Set this only after the owner confirms the rights to display this backup.
  if (process.env.KISAAN_BACKUP_PUBLISH_APPROVED !== 'true') {
    return fail(503, 'The saved map is not yet available for public viewing.');
  }
  const url = process.env.SUPABASE_URL;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  ).test(url) || !secret) {
    return fail(503, 'Saved map service is not configured.');
  }
  try {
    const db = createClient(url, secret, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetch(input, {
        ...init, redirect: 'error', signal: AbortSignal.timeout(15_000),
      }) },
    });
    const { data, error } = await db.rpc('kisaan_emergency_map', {
      p_village_id: id,
      p_projection: projection,
    });
    if (error || !data || data.type !== 'FeatureCollection' || !Array.isArray(data.features) ||
      !data.metadata || data.metadata.villageId !== id ||
      data.metadata.projection !== projection ||
      data.metadata.featureCount !== data.features.length ||
      data.features.length < 1 || data.features.length > 2000) {
      return fail(503, 'The saved cadastral map is temporarily unavailable.');
    }
    // Never accidentally expose a newly added sensitive field from the SQL RPC.
    const approvedFeatures = data.features.map((feature: any) => {
      if (!feature || feature.type !== 'Feature' || !feature.geometry ||
        !['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) {
        throw new Error('Unexpected saved parcel geometry.');
      }
      return {
        type: 'Feature',
        geometry: feature.geometry,
        properties: {
          sourcePlotId: String(feature.properties?.sourcePlotId ?? ''),
          khasra: typeof feature.properties?.khasra === 'string' ? feature.properties.khasra : null,
          mapAreaRaw: typeof feature.properties?.mapAreaRaw === 'string' ? feature.properties.mapAreaRaw : null,
        },
      };
    });
    const result = {
      type: 'FeatureCollection',
      features: approvedFeatures,
      metadata: {
        source: 'Kisaan saved copy of Punjab BhuNaksha',
        villageId: id,
        villageName: data.metadata.villageName,
        projection,
        oldestSourceCheck: data.metadata.oldestSourceCheck,
        latestSourceCheck: data.metadata.latestSourceCheck,
        originalKaramAnnotationsAvailable: false,
        ownershipIncluded: false,
        attribution: data.metadata.attribution,
        notice: 'Saved, potentially outdated cadastral map. Not a survey or legal land record. Original Karam annotations are not in this backup.',
      },
    };
    const body = JSON.stringify(result);
    if (body.length > 5_000_000) return fail(503, 'Saved map is too large for this pilot.');
    return new Response(body, {
      headers: { 'Content-Type': 'application/geo+json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch {
    return fail(503, 'The saved cadastral map is temporarily unavailable.');
  }
}
export const config: Config = {
  path: '/api/punjab/village-backup',
  rateLimit: { windowSize: 60, windowLimit: 30, aggregateBy: ['ip', 'domain'] },
};
