// Rebuild the bounded seed from checked-in evidence, without external requests.
import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const report = (await readFile(new URL('docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md', root), 'utf8')).replaceAll('\r\n', '\n');
const auditPath = 'docs/research/assets/m2b/request-audit.json';
const audit = JSON.parse(await readFile(new URL(auditPath, root), 'utf8'));
for (const event of audit.filter(e => e.endpoint === '/WMS')) {
  if (event.nontransparent < 100 || event.visualCheck !== 'cadastral lines and khasra labels visually confirmed') {
    throw new Error('Record visual inspection in the audit before publishing verified seed data.');
  }
}
function excerpt(heading) {
  const section = report.split(`#### ${heading}\n`)[1];
  if (!section) throw new Error(`Missing evidence: ${heading}`);
  return JSON.parse(section.split('```json\n')[1].split('\n```')[0]);
}
const samples = [
  ['M0-extent', ['08','089','045','336','28011'], ['ਗੁਰਦਾਸਪੁਰ','ਕਲਾਨੌਰ','ਭੰਡਾਲ','ਭੰਡਾਲ','ਨਾਨੋਹਾਰਨੀ'], true],
  ['01-extent', ['01','001','010','090','30352'], ['ਜਲੰਧਰ','ਜਲੰਧਰ-1','ਪਤਾਰਾ','ਢਿਲਵਾਂ','ਮੁਜਫਰ ਪੁਰ'], true],
  ['no-map-949176', ['01','001','010','090','949176'], ['ਜਲੰਧਰ','ਜਲੰਧਰ-1','ਪਤਾਰਾ','ਢਿਲਵਾਂ','..ਢਿਲਵਾਂ..'], false],
  ['no-map-30351', ['01','001','010','090','30351'], ['ਜਲੰਧਰ','ਜਲੰਧਰ-1','ਪਤਾਰਾ','ਢਿਲਵਾਂ','ਪੂਰਨਪੂਰ'], false],
  ['08-extent-retry', ['08','087','002','004','28292'], ['ਗੁਰਦਾਸਪੁਰ','ਗੁਰਦਾਸਪੁਰ','ਛਾਵਲਾ','ਜਗਤਪੁਰ ਖੁਰਦ','ਸੁੰਦਡ਼'], true],
  ['23-extent', ['23','217','025','205','39434'], ['ਮਲੇਰਕੋਟਲਾ','ਮਲੇਰ ਕੋਟਲਾ','ਮਲੇਰਕੋਟਲਾ','ਫਿਰੋਜਪੁਰ','..ਫਿਰੇਜਪੁਰ..'], true],
];
const observed = {
  'M0-extent': '2026-10-07T15:01:40.088Z', '01-extent': '2026-10-07T15:00:33.711Z',
  'no-map-949176': '2026-10-07T15:01:59.177Z', 'no-map-30351': '2026-10-07T15:01:56.633Z',
  '08-extent-retry': '2026-10-07T15:01:02.404Z', '23-extent': '2026-10-07T15:01:12.389Z',
};
const rows = samples.map(([heading, codes, names, flag]) => {
  const native = excerpt(heading);
  const geo = audit.find(e => e.endpoint.includes('getVVVVExtent') && e.extent.gisCode === native.gisCode);
  const tile = audit.find(e => e.endpoint === '/WMS' && e.params.gis_code === native.gisCode);
  const m0 = heading === 'M0-extent';
  return {
    district_code: codes[0], tehsil_code: codes[1], kanungo_code: codes[2], patwar_code: codes[3], village_code: codes[4],
    district_name_raw: names[0], tehsil_name_raw: names[1], kanungo_name_raw: names[2], patwar_name_raw: names[3], name_raw: names[4],
    gis_code: native.gisCode,
    native_bounds: native.xmin === null ? null : [native.xmin,native.ymin,native.xmax,native.ymax],
    geographic_bounds: m0 ? [75.17184189347017,31.956417233638447,75.18793049251077,31.97068918680263]
      : geo ? [geo.extent.xmin,geo.extent.ymin,geo.extent.xmax,geo.extent.ymax] : null,
    source_has_data: flag, source_observed_at: observed[heading],
    map_status: m0 || tile ? 'raster_verified' : native.xmin === null ? 'unavailable' : 'extent_verified',
    verified_at: tile?.observedAt ?? (m0 ? '2026-10-09T00:00:00Z' : observed[heading]),
    verification_method: tile ? 'WMS 1.1.1 EPSG:4326 XYZ tile decoded; alpha/dark metrics and visual cadastral inspection'
      : m0 ? 'M2A geographic extent and native raster inspection' : 'M1 native extent response; geographic rendering not verified',
    verification_evidence: tile ? { report: 'docs/research/M2B-REGISTRY-VALIDATION.md', extent: geo, tile }
      : { report: m0 ? 'docs/research/M2A-NATIVE-MAP-VALIDATION.md' : 'docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md', heading },
    source_evidence: { report: 'docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md', heading,
      hierarchy: { codes, names, hasData: flag }, nativeExtent: native },
    attribution: 'Punjab BhuNaksha · Director, Land Records, Punjab',
    use_notice: 'Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.',
    published: true,
  };
});
const columns = Object.keys(rows[0]);
const types = columns.map(c => `${c} ${['source_evidence','verification_evidence'].includes(c) ? 'jsonb'
  : c.endsWith('_bounds') ? 'double precision[]' : ['published','source_has_data'].includes(c) ? 'boolean'
  : c.endsWith('_at') ? 'timestamptz' : 'text'}`);
await writeFile(new URL('supabase/seed.sql', root), `-- Six evidenced villages only. Idempotent upsert preserves existing internal UUIDs.\nbegin;\ninsert into public.villages (${columns.join(', ')})\nselect ${columns.join(', ')} from jsonb_to_recordset($seed$${JSON.stringify(rows, null, 2)}$seed$::jsonb)\nas seed(${types.join(', ')})\non conflict (gis_code) do update set\n${columns.filter(c => c !== 'gis_code').map(c => `  ${c} = excluded.${c}`).join(',\n')};\ncommit;\n`);
const aliases = `\n-- Search spellings explicitly reviewed and approved by the project owner, 2026-10-17.\ninsert into public.village_aliases (village_id,name_raw,language,alias_type,provenance,reviewed_at,published)\nselect v.id,a.name,'pa-Latn','human_reviewed','Project owner explicitly approved this search alias on 2026-10-17; not an official English name','2026-10-17T00:00:00Z',true\nfrom (values ('0808904533628011','Nanoharni'),('0100101009030352','Muzaffar Pur')) as a(gis,name)\njoin public.villages v on v.gis_code=a.gis\non conflict (village_id,name_normalized,language) do update set\n  provenance=excluded.provenance,reviewed_at=excluded.reviewed_at,published=excluded.published;\n`;
const seedFile = new URL('supabase/seed.sql', root);
const seed = await readFile(seedFile, 'utf8');
await writeFile(seedFile, seed.replace('commit;\n', aliases + 'commit;\n'));
console.log(`Built seed with ${rows.length} villages and two owner-reviewed aliases.`);
