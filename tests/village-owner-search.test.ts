import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, expect, it, vi } from 'vitest';
import handler from '../netlify/functions/village-owners';

const village = '565eb9e2-e822-4a13-826a-fdac55f6a2d5';
const other = '565eb9e2-e822-4a13-826a-fdac55f6a2d6';
const migration = new URL('../supabase/migrations/20261125035033_village_owner_search.sql', import.meta.url);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it('matches the recorded family name across parcels in the selected village only', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.village_core_source_review(village_id uuid, source_inventory_and_owner_reconciled boolean);
      create table public.parcel_village_reconciliation(village_id uuid, ready_for_source_review boolean);
      create table public.parcels(id int primary key, village_id uuid, source_plot_id text,
        plot_no_raw text, record_status text default 'unverified', source_checked_at timestamptz default now());
      create table public.parcel_ownership_entries(parcel_id int, owner_full_name_raw text, owner_name_normalized text,
        owner_share_raw text, khewat_no_raw text);
      create function public.registry_normalize(text) returns text language sql immutable as 'select lower($1)';
      insert into public.village_core_source_review values ('${village}', true), ('${other}', false);
      insert into public.parcel_village_reconciliation values ('${village}', true), ('${other}', true);
      insert into public.parcels(id, village_id, source_plot_id, plot_no_raw) values
        (1, '${village}', 'plot-1', '2//11'), (2, '${village}', 'plot-2', '2//11'),
        (3, '${other}', 'plot-1', '2//11'), (4, '${village}', 'plot-3', '2//12');
      insert into public.parcel_ownership_entries values
        (1,'Testing Family One','testing family one','1/4','12'),
        (2,'Testing Family One','testing family one','1/5','13'),
        (3,'Testing Family One','testing family one','1/7','14'),
        (4,'Testing Family Two','testing family two','1/9','15');
    `);
    await db.exec(await readFile(migration, 'utf8'));
    const lookup = async (id: string, name: string | null, key: string | null, offset = 0) =>
      (await db.query<{ result: any }>(
        'select public.kisaan_village_owner_search($1,$2,$3,$4) as result', [id,name,key,offset],
      )).rows[0].result;
    const names = await lookup(village, 'Testing', null);
    expect(names.items.map((item: { fullName: string }) => item.fullName))
      .toEqual(['Testing Family One', 'Testing Family Two']);
    const parcels = await lookup(village, null, names.items[0].key);
    expect(parcels.items).toEqual([
      { plotId: 'plot-1', khasra: '2//11', records: [{ share: '1/4', khewat: '12' }] },
      { plotId: 'plot-2', khasra: '2//11', records: [{ share: '1/5', khewat: '13' }] },
    ]);
    expect(await lookup(other, null, names.items[0].key)).toEqual({ available: false });
    expect((await lookup(village, 'No match', null)).items).toEqual([]);

    await db.exec(`insert into public.parcel_ownership_entries
      select 1, 'More ' || i, 'more ' || i, '1/1', '1' from generate_series(1,31) i`);
    const first = await lookup(village, 'More', null);
    const last = await lookup(village, 'More', null, first.nextOffset);
    expect(first.items).toHaveLength(30);
    expect(last.items).toHaveLength(1);
    expect(last.nextOffset).toBeNull();
    expect((await db.query(`select has_function_privilege('anon','public.kisaan_village_owner_search(uuid,text,text,integer)','execute') as anon,
      has_function_privilege('authenticated','public.kisaan_village_owner_search(uuid,text,text,integer)','execute') as authenticated,
      has_function_privilege('service_role','public.kisaan_village_owner_search(uuid,text,text,integer)','execute') as service_role`
    )).rows).toEqual([{ anon: false, authenticated: false, service_role: true }]);
  } finally {
    await db.close();
  }
});

it('accepts a scoped name lookup and excludes private source fields from the response', async () => {
  vi.stubEnv('SUPABASE_URL','https://vyszgrzpkdjrdmhizqyr.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test-service-key');
  const fetcher = vi.fn().mockResolvedValue(Response.json({
    available: true, items: [{ key: 'a'.repeat(64), fullName: 'Testing Family', private: 'omitted' }],
    checkedAt: '2026-11-24', nextOffset: null,
  }));
  vi.stubGlobal('fetch', fetcher);
  const request = (data: unknown) => new Request('https://example.org/api/punjab/village-owners', {
    method: 'POST', body: JSON.stringify(data),
  });
  expect((await handler(request({ name: 'Testing' }))).status).toBe(400);
  const response = await handler(request({ village, name: ' Testing ' }));
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toMatchObject({ items: [{ key: 'a'.repeat(64), fullName: 'Testing Family' }] });
  expect(fetcher).toHaveBeenCalledOnce();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toMatchObject({ p_village_id: village, p_name: 'Testing' });
});
