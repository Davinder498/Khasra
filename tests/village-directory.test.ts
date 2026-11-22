import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;');
  for (const file of [
    '20261017192948_village_registry.sql',
  ]) await db.exec(await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/seed.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261122035657_public_village_directory_search.sql',import.meta.url),'utf8'));
},30000);
afterAll(async()=>{await db?.close()});
beforeEach(async()=>{await db.exec('begin')});
afterEach(async()=>{await db.exec('rollback')});

const insertUnpublished=`insert into public.villages
 (state_code,district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,
 district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,
 source_observed_at,source_evidence,attribution,use_notice,published)
 values ('03','08','089','045','336','88888','0808904533688888',
 'ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','ਗੁਪਤ ਨਵਾਂ ਪਿੰਡ',
 now(),'{"internal":"PRIVATE_SOURCE"}','Punjab BhuNaksha','Provisional only',false)`;

describe('safe public village directory',()=>{
  it('sees unpublished villages in directory but not private registry or legacy published search',async()=>{
    await db.exec(insertUnpublished);
    await db.exec('set local role anon');
    const found=(await db.query<{id:string;name_raw:string;map_status:string}>(
      "select * from public.search_village_directory('ਗੁਪਤ ਨਵਾਂ')")).rows;
    expect(found).toHaveLength(1);
    expect(found[0].map_status).toBe('unverified');
    expect((await db.query("select * from public.search_villages('ਗੁਪਤ ਨਵਾਂ')")).rows).toHaveLength(0);
    expect((await db.query("select * from public.villages where id=$1",[found[0].id])).rows).toHaveLength(0);
    expect(Object.keys(found[0])).not.toContain('source_evidence');
    expect(Object.keys(found[0])).not.toContain('geographic_bounds');
    expect(Object.keys(found[0])).not.toContain('verification_evidence');
  });
  it('includes all seeded villages, 3 districts and newly imported district villages in browse',async()=>{
    await db.exec(insertUnpublished);
    await db.exec('set local role anon');
    expect((await db.query("select * from public.browse_village_directory()")).rows).toHaveLength(3);
    expect((await db.query("select * from public.search_village_directory('ਗੁਪਤ')")).rows).toHaveLength(1);
    expect((await db.query("select * from public.browse_village_directory('08')")).rows.length).toBeGreaterThan(0);
  });
  it('keeps verification state isolated from directory publication',async()=>{
    await db.exec("update public.villages set published=false where gis_code='0808904533628011'");
    await db.exec('set local role anon');
    const found=(await db.query<{map_status:string}>("select map_status from public.search_village_directory('ਨਾਨੋਹਾਰਨੀ')")).rows;
    expect(found).toHaveLength(1);
    expect(found[0].map_status).toBe('unverified');
    expect((await db.query("select * from public.villages where gis_code='0808904533628011'")).rows).toHaveLength(0);
  });
  it.each(['anon','authenticated'])('enforces read-only grants and RLS for %s',async role=>{
    await db.exec(`set local role ${role}`);
    for (const op of ['INSERT','UPDATE','DELETE','TRUNCATE']) {
      const result=await db.query<{allowed:boolean}>(
        'select has_table_privilege($1,$2,$3) as allowed',[role,'public.village_directory',op]);
      expect(result.rows[0].allowed).toBe(false);
    }
    await db.exec('savepoint mutation');
    await expect(db.exec("delete from public.village_directory")).rejects.toThrow(/permission denied/);
    await db.exec('rollback to savepoint mutation');
    expect((await db.query('select * from public.village_directory')).rows).toHaveLength(6);
    const privilege=await db.query<{public_allowed:boolean}>(`
      select has_function_privilege('public','public.kisaan_sync_village_directory()','EXECUTE') as public_allowed`);
    expect(privilege.rows[0].public_allowed).toBe(false);
  });
  it.each(["select * from search_village_directory('x')","select * from search_village_directory('abc',null,null,21)",
    "select * from search_village_directory('ok',null,'089',20)","select * from browse_village_directory('8')"])(
    'rejects unbounded or malformed RPC use: %s',async sql=>{await expect(db.exec(sql)).rejects.toThrow()});
});
