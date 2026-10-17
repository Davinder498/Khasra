import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: PGlite;
const migrationUrl = new URL('../supabase/migrations/20261017192948_village_registry.sql', import.meta.url);
const seedUrl = new URL('../supabase/seed.sql', import.meta.url);
let migration: string, seed: string;

async function fresh() {
  const instance = new PGlite();
  await instance.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;');
  await instance.exec(migration);
  await instance.exec(seed);
  return instance;
}

beforeAll(async () => {
  migration = await readFile(migrationUrl, 'utf8'); seed = await readFile(seedUrl, 'utf8');
  db = await fresh();
}, 30_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => { await db.exec('begin'); });
afterEach(async () => { await db.exec('rollback'); });

describe('registry Postgres migration, seed, grants and RLS', () => {
  it('runs the same rollback-only SQL regression used against hosted Supabase', async () => {
    const other = await fresh();
    const output = await other.exec(await readFile(new URL('../supabase/tests/registry-rls.sql', import.meta.url), 'utf8'));
    expect(output.at(-1)?.rows).toEqual([{result:'Registry RLS and grants passed; fixtures rolled back'}]);
    expect((await other.query('select * from villages')).rows).toHaveLength(6);
    await other.close();
  }, 30_000);
  it('applies to a second clean database and preserves UUIDs on repeated seed', async () => {
    const other = await fresh();
    const before = await other.query('select id,gis_code from villages order by gis_code');
    await other.exec(seed);
    expect((await other.query('select id,gis_code from villages order by gis_code')).rows).toEqual(before.rows);
    expect(before.rows).toHaveLength(6);
    expect((await other.query('select * from village_aliases')).rows).toHaveLength(2);
    await other.close();
  }, 30_000);

  it('preserves leading zeroes, raw Punjabi punctuation, 16/17 digit codes and source flag conflicts', async () => {
    const rows = (await db.query<{gis_code:string;district_code:string;name_raw:string;source_has_data:boolean;map_status:string}>(
      'select * from villages order by gis_code')).rows;
    expect(rows.find(v => v.gis_code === '01001010090949176')).toMatchObject({ district_code: '01', name_raw: '..ਢਿਲਵਾਂ..', source_has_data: false, map_status: 'raster_verified' });
    expect(rows.find(v => v.gis_code === '0808904533628011')?.district_code).toBe('08');
  });

  it.each(['ਨਾਨੋਹਾਰਨੀ', 'nanOHARNI', 'nohar', 'Muzaffar', 'affar pur', 'ਢਿਲਵਾਂ', '01001010090949176'])(
    'searches raw Unicode, normalized names, reviewed alias prefix/substring and opaque code: %s', async q => {
      await db.exec('set local role anon');
      expect((await db.query('select * from public.search_villages($1)', [q])).rows).toHaveLength(1);
    });

  it('returns no results, Punjabi-only entries and scoped district/tehsil browsing', async () => {
    await db.exec('set local role anon');
    expect((await db.query("select * from search_villages('zzzzzz')")).rows).toEqual([]);
    expect((await db.query("select * from search_villages('ਸੁੰਦਡ਼')")).rows).toHaveLength(1);
    expect((await db.query('select * from browse_village_regions(null)')).rows).toHaveLength(3);
    expect((await db.query("select * from browse_village_regions('08')")).rows).toHaveLength(2);
    expect((await db.query("select * from search_villages(null,'08','089',20)")).rows).toHaveLength(1);
  });

  it('keeps synthetic duplicate names separate with deterministic ordering and a hard cap', async () => {
    await db.exec(`insert into villages (state_code,district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,
      district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,source_observed_at,source_evidence,attribution,use_notice,published)
      select '03',d,'001','001','001',i::text, lpad((900000000000000+i)::text,15,'0'),
        'Synthetic district '||d,'Synthetic tehsil','Synthetic kanungo','Synthetic patwar','SYNTHETIC repeated',now(),'{}','Test only','Test only',true
      from generate_series(1,30) i cross join (values ('90'),('91')) districts(d)
      where (i <= 15 and d='90') or (i > 15 and d='91');`);
    await db.exec('set local role anon');
    const first = (await db.query<{id:string;district_code:string}>("select * from search_villages('SYNTHETIC repeated')")).rows;
    expect(first).toHaveLength(20);
    expect(new Set(first.map(v => v.id)).size).toBe(20);
    expect(new Set(first.map(v => v.district_code)).size).toBe(2);
    expect((await db.query("select * from search_villages('SYNTHETIC repeated')")).rows).toEqual(first);
  });

  it.each(['anon','authenticated'])('exposes only published villages/aliases and grants no writes to %s', async role => {
    await db.exec("update villages set published=false where gis_code='0808904533628011'; update village_aliases set published=false where name_raw='Muzaffar Pur';");
    await db.exec(`set local role ${role}`);
    expect((await db.query('select * from villages')).rows).toHaveLength(5);
    expect((await db.query('select * from village_aliases')).rows).toHaveLength(0);
    expect((await db.query("select * from search_villages('Nanoharni')")).rows).toHaveLength(0);
    for (const table of ['villages','village_aliases']) {
      for (const privilege of ['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) {
        const result = await db.query<{allowed:boolean}>('select has_table_privilege($1,$2,$3) as allowed',[role,`public.${table}`,privilege]);
        expect(result.rows[0].allowed).toBe(false);
      }
    }
  });

  it.each(['anon','authenticated'])('rejects actual INSERT, UPDATE and DELETE as %s', async role => {
    await db.exec(`set local role ${role}`);
    for (const sql of ["insert into villages default values", "update villages set published=false", 'delete from villages',
      'insert into village_aliases default values','update village_aliases set published=false','delete from village_aliases']) {
      await db.exec('savepoint mutation');
      await expect(db.exec(sql)).rejects.toThrow(/permission denied/);
      await db.exec('rollback to savepoint mutation');
    }
  });

  it('enables RLS, uses invoker functions and removes PUBLIC execute grants', async () => {
    const tables = await db.query<{relrowsecurity:boolean}>("select relrowsecurity from pg_class where oid in ('villages'::regclass,'village_aliases'::regclass)");
    expect(tables.rows.every(t => t.relrowsecurity)).toBe(true);
    const funcs = await db.query<{prosecdef:boolean;public_execute:boolean}>(`select prosecdef,
      exists(select 1 from aclexplode(proacl) a where a.grantee=0 and a.privilege_type='EXECUTE') public_execute
      from pg_proc where pronamespace='public'::regnamespace and proname in ('registry_normalize','registry_valid_bounds','search_villages','browse_village_regions')`);
    expect(funcs.rows).toHaveLength(4);
    expect(funcs.rows.every(f => !f.prosecdef && !f.public_execute)).toBe(true);
  });

  it.each([
    "update villages set gis_code='123'", "update villages set district_code='8'",
    "update villages set geographic_bounds=array[200,30,201,31]::float8[]",
    "update villages set native_bounds=array[]::float8[]",
    "update villages set native_bounds=array[1,2,'NaN'::float8,4]",
    "update villages set geographic_bounds=array[75,32,74,33]::float8[]",
    "update villages set verified_at='2100-01-01'",
    "update villages set verification_method=null where map_status='raster_verified'",
    "update villages set geographic_bounds=null where map_status='raster_verified'",
    "update villages set gis_code='0808904533628011' where gis_code='0100101009030352'",
    "update villages set district_code='08',tehsil_code='089',kanungo_code='045',patwar_code='336',village_code='28011' where gis_code='0100101009030352'",
  ])('rejects invalid bounds, timestamps, codes, verification or duplicate identity: %s', async sql => {
    await expect(db.exec(sql)).rejects.toThrow();
  });

  it.each(["select * from search_villages('a')", "select * from search_villages('ok',null,null,21)",
    "select * from search_villages('ok',null,'001',20)", "select * from browse_village_regions('8')"])(
    'bounds direct RPC inputs: %s', async sql => { await expect(db.exec(sql)).rejects.toThrow(); });
});
