import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';

const pilotId = '565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const original = new URL('../supabase/migrations/20261120082150_private_nanoharni_emergency_geojson_village_map.sql', import.meta.url);
const corrected = new URL('../supabase/migrations/20261125013828_correct_emergency_backup_map_area.sql', import.meta.url);

it('uses the stored map area in the private backup for both projections', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema gis;
      -- PostGIS serializes the polygon in production. This fixture tests field
      -- selection and keeps geographic input distinct from native input.
      create function gis.st_asgeojson(jsonb, int) returns text
        language sql immutable as 'select $1::text';
      create table public.villages (
        id uuid primary key, name_raw text, gis_code text, attribution text,
        use_notice text, map_status text, published boolean
      );
      create table public.parcel_village_reconciliation (
        village_id uuid, inventoried_features int, stored_features int,
        valid_geometries int, ready_for_source_review boolean
      );
      create table public.parcels (
        village_id uuid, source_plot_id text, plot_no_raw text, area_raw text,
        map_area_raw text, source_checked_at timestamptz, native_geometry jsonb,
        geographic_geometry jsonb
      );
      insert into public.villages values
        ('${pilotId}', 'Fixture', '0808904533628011', 'BhuNaksha', null, 'raster_verified', true);
      insert into public.parcel_village_reconciliation values ('${pilotId}', 2, 2, 2, true);
      insert into public.parcels values
        ('${pilotId}', 'plot-1', '2//11', '12', '12.75', now(),
         '{"type":"Polygon","coordinates":[[[1,1],[2,1],[2,2],[1,1]]]}',
         '{"type":"Polygon","coordinates":[[[75,31],[76,31],[76,32],[75,31]]]}'),
        ('${pilotId}', 'plot-2', '2//12', '45', null, now(),
         '{"type":"Polygon","coordinates":[[[1,1],[2,1],[2,2],[1,1]]]}',
         '{"type":"Polygon","coordinates":[[[75,31],[76,31],[76,32],[75,31]]]}');
    `);
    await db.exec(await readFile(original, 'utf8'));
    await db.exec(await readFile(corrected, 'utf8'));

    for (const projection of ['geographic', 'native']) {
      const result = await db.query(
        'select public.kisaan_emergency_map($1, $2) as backup', [pilotId, projection],
      );
      expect(result.rows[0]).toMatchObject({
        backup: {
          features: [
            { properties: { sourcePlotId: 'plot-1', khasra: '2//11', mapAreaRaw: '12.75' } },
            { properties: { sourcePlotId: 'plot-2', khasra: '2//12', mapAreaRaw: null } },
          ],
          metadata: { projection, featureCount: 2, ownershipIncluded: false },
        },
      });
    }
    expect((await db.query(`
      select
        has_function_privilege('anon', 'public.kisaan_emergency_map(uuid,text)', 'execute') as anon,
        has_function_privilege('authenticated', 'public.kisaan_emergency_map(uuid,text)', 'execute') as authenticated,
        has_function_privilege('service_role', 'public.kisaan_emergency_map(uuid,text)', 'execute') as service_role
    `)).rows).toEqual([{ anon: false, authenticated: false, service_role: true }]);
  } finally {
    await db.close();
  }
});
