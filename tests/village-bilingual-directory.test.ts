import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {afterAll,beforeAll,afterEach,beforeEach,describe,expect,it} from 'vitest';
import {cleanBhunakshaName} from '../shared/villages';
import {presentDirectoryVillage} from '../netlify/lib/registry';
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon,authenticated;');
  await db.exec(await readFile(new URL('../supabase/migrations/20261017192948_village_registry.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/seed.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261122035657_public_village_directory_search.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261122212919_bhunaksha_bilingual_directory.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20261122213214_bhunaksha_phonetic_search.sql',import.meta.url),'utf8'));
},30000);
afterAll(async()=>await db?.close());
beforeEach(async()=>await db.exec('begin'));
afterEach(async()=>await db.exec('rollback'));

describe('Bhunaksha name cleanup and English village search',()=>{
  it.each([
    ['..ਢਿਲਵਾਂ..','ਢਿਲਵਾਂ'],
    ['ਚੁਹਡ਼ਪੁਰ-','ਚੁਹਡ਼ਪੁਰ'],
    ['..ਉੱਗੀ-1..','ਉੱਗੀ-1'],
    ['..ਉੱਗੀ-2..','ਉੱਗੀ-2'],
    ['..ਉਗਰਾਂ..2020-21','ਉਗਰਾਂ 2020-21'],
    ['..ਬੋਪਾਰਾਏimported..','ਬੋਪਾਰਾਏ'],
    ['ਕਲਾਨੋਰ ਨਾਰਥ','ਕਲਾਨੋਰ ਨਾਰਥ'],
  ])('removes formatting only: %s',async(raw,expected)=>{
    expect(cleanBhunakshaName(raw)).toBe(expected);
    const {rows}=await db.query<{label:string}>('select public.kisaan_clean_bhunaksha_name($1) as label',[raw]);
    expect(rows[0].label).toBe(expected);
  });
  it.each([
    ['ਨਾਨੋਹਾਰਨੀ','nanoharni'],
    ['ਗੁਰਦਾਸਪੁਰ','gurdaspur'],
    ['ਕਲਾਨੌਰ','kalanaur'],
    ['ਚੁਹਡ਼ਪੁਰ','chuharpur'],
  ])('generates an English search spelling for %s',async(raw,expected)=>{
    const {rows}=await db.query<{latin:string}>('select public.kisaan_romanize_gurmukhi($1) as latin',[raw]);
    expect(rows[0].latin).toBe(expected);
  });
  it('backfills a known village and permits public English search without exposing raw source',async()=>{
    const row=(await db.query<{name_raw:string;name_display:string;english_auto:string}>(
      "select v.name_raw,d.name_display,d.english_auto from public.villages v join public.village_directory d on d.id=v.id where v.gis_code='0808904533628011'")).rows[0];
    expect(row).toEqual({name_raw:'ਨਾਨੋਹਾਰਨੀ',name_display:'ਨਾਨੋਹਾਰਨੀ',english_auto:'nanoharni'});
    await db.exec('set local role anon');
    const {rows}=await db.query<Record<string,unknown>>("select * from public.search_village_directory('Nanoharni')");
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0])).not.toContain('source_evidence');
    expect(Object.keys(rows[0])).not.toContain('geographic_bounds');
  });
  it('handles two source map paths with same village code and different numbered names',async()=>{
    const cols="(district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,source_observed_at,source_evidence,attribution,use_notice,published)";
    const values=[
      "('08','089','045','336','88888','0808904533688888','ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','..ਉੱਗੀ-1..',now(),'{}','Punjab BhuNaksha','test',false)",
      "('08','089','045','337','88888','0808904533788888','ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','..ਉੱਗੀ-2..',now(),'{}','Punjab BhuNaksha','test',false)",
    ].join(',');
    await db.exec('insert into public.villages '+cols+' values '+values);
    await db.exec('set local role anon');
    const {rows}=await db.query<{name_display:string;english_auto:string;gis_code:string}>(
      "select name_display,english_auto,gis_code from public.search_village_directory('uggi')");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map(x=>x.gis_code)).size).toBe(2);
    expect(rows.map(x=>x.name_display).sort()).toEqual(['ਉੱਗੀ-1','ਉੱਗੀ-2']);
    expect(rows.every(x=>/-[12]$/.test(x.english_auto))).toBe(true);
  });
  it('matches extra written a vowels and preserves private source and map gates',async()=>{
    const sql="insert into public.villages (district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,source_observed_at,source_evidence,attribution,use_notice,published) values ('08','089','045','336','88889','0808904533688889','ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','..ਜਗਤਪੁਰ ਕਲਾਂ..',now(),'{\"secret\":\"not public\"}','Punjab BhuNaksha','test',false)";
    await db.exec(sql);
    await db.exec('set local role anon');
    const {rows}=await db.query<Record<string,unknown>>("select * from public.search_village_directory('Jagatpur Kalan')");
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0])).not.toContain('source_evidence');
    expect((await db.query("select * from public.villages where name_raw like '%ਜਗਤਪੁਰ%'")).rows).toHaveLength(0);
    await db.exec('savepoint deny');
    await expect(db.exec("update public.village_directory set name_raw='fake'")).rejects.toThrow();
    await db.exec('rollback to savepoint deny');
  });
  it('finds familiar English spellings despite Punjabi vowel and v/w differences',async()=>{
    await db.exec("insert into public.villages (district_code,tehsil_code,kanungo_code,patwar_code,village_code,gis_code,district_name_raw,tehsil_name_raw,kanungo_name_raw,patwar_name_raw,name_raw,source_observed_at,source_evidence,attribution,use_notice,published) values ('08','089','045','336','88887','0808904533688887','ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','..ਕਲਾਨੋਰ ਨਾਰਥ..',now(),'{}','Punjab BhuNaksha','test',false)");
    await db.exec('set local role anon');
    const north=(await db.query<{name_display:string;english_auto:string}>(
      "select name_display,english_auto from public.search_village_directory('Kalanaur North')")).rows;
    expect(north).toHaveLength(1);
    expect(north[0].name_display).toBe('ਕਲਾਨੋਰ ਨਾਰਥ');
    const dhilwan=(await db.query<{name_display:string}>(
      "select name_display from public.search_village_directory('Dhilwan')")).rows;
    expect(dhilwan).toHaveLength(1);
    expect(dhilwan[0].name_display).toBe('ਢਿਲਵਾਂ');
  });
  it('marks English spelling as machine-generated in public API village results',()=>{
    const village=presentDirectoryVillage({
      id:'8cd8fe16-884c-48c4-a345-4debe0b2a232',name_raw:'..ਉੱਗੀ-1..',
      name_display:'ਉੱਗੀ-1',english_auto:'uggi-1',village_code:'29880',gis_code:'0100702120429880',
      district_code:'01',district_name_raw:'ਜਲੰਧਰ',tehsil_code:'007',tehsil_name_raw:'ਨਕੋਦਰ',
      kanungo_code:'021',kanungo_name_raw:'x',patwar_code:'204',patwar_name_raw:'x',
      map_status:'unverified'
    });
    expect(village.name).toBe('ਉੱਗੀ-1');
    expect(village.aliases[0]).toMatchObject({name:'Uggi-1',type:'machine_generated'});
  });
});
