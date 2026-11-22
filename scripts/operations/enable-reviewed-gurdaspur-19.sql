-- 2026-11-22: controlled promotion of the 19 NEW live-mapped Gurdaspur villages
-- after geographic GIS-code check, two PNG checks, and visual review of all 20.
-- Evidence: https://github.com/Davinder498/Khasra/actions/runs/45067777381
-- This does not approve survey accuracy, ownership, Karam dimensions or backup redistribution.
-- Nanoharni (existing verified control) is excluded from updates.
with evidence(gis_code,tehsil_code,village_code,west,south,east,north,full_png_sha256,source_checked_at) as (values
  ('0808700200428279','087','28279',75.51411809711,32.02437765782,75.52717928076,32.02907121073,'1226f6270df8722627c5d789f056ff68b98d9b4d0c1c191fb9acf9931530a481','2026-11-22T20:41:08.995Z'::timestamptz),
  ('0808700200428292','087','28292',75.50033977499,31.99890474064,75.52192073124,32.01026325805,'e23450febcb5e689d31e59eccdc653b87b6e4fc832e1b5fab6269ccd14f9b5ae','2026-11-22T20:41:15.216Z'::timestamptz),
  ('0808802017828437','088','28437',75.39240164367,31.87327040685,75.41465883598,31.88621832335,'2f2fc9743efc51a545cfedf73d5e502befea306447bb5d8ab3db1aedb604861e','2026-11-22T20:41:21.442Z'::timestamptz),
  ('0808802017928422','088','28422',75.42471471539,31.87365552563,75.44335448755,31.88966951515,'77de95f585fa0d593180a6e581bb6d4889a8428dc0637eea3907b7f2da905f20','2026-11-22T20:41:27.848Z'::timestamptz),
  ('0808903027427971','089','27971',75.09250353216,32.05322457406,75.10489644888,32.07040701602,'9c33840b04f59d103bab97c7ef39e8b03bdb8cb8be5323833541eefe95d36446','2026-11-22T20:41:34.176Z'::timestamptz),
  ('0809000401828178','090','28178',75.40235190548,32.07514247366,75.42368091437,32.09283417976,'499262a594e176def55cf61a3190abda641c11ed671132007eda59a58cb6d66e','2026-11-22T20:41:40.450Z'::timestamptz),
  ('0809000401828180','090','28180',75.41813100365,32.09173961936,75.43194961861,32.10475643599,'35084205f9e87ee5db16e460cd7f6702f3a058e7e068a661a0f006bbebf8e6bb','2026-11-22T20:41:46.781Z'::timestamptz),
  ('0809103329228326','091','28326',75.31372703409,31.86646244797,75.33292693701,31.87990382785,'67b4e7f535869a792a7de880d4215ee4c3bce19e6063931882c759e9fcb46a5f','2026-11-22T20:41:53.126Z'::timestamptz),
  ('0809103329228327','091','28327',75.30458981965,31.86480494468,75.31821307224,31.88192988555,'544c79d9c7956a5622361a5dd63abe1fdd75c90e69eb267193b132c5d53f4c1b','2026-11-22T20:41:59.522Z'::timestamptz),
  ('0809201411328041','092','28041',75.23606393411,31.96569417312,75.25891650303,31.9801444749,'89774f85918f25e9151a5f0d98978e9dfce5aeacab913cc67907a1f3e5165e98','2026-11-22T20:42:05.746Z'::timestamptz),
  ('0809201411428046','092','28046',75.26799225602,31.94016069834,75.277615227,31.95335282614,'cbc7488708facedd9b1f528f14a06cd8140e2811bcae9241d9e463a7b37ce0f3','2026-11-22T20:42:12.068Z'::timestamptz),
  ('0809600502828768','096','28768',75.13171550133,31.8673686122,75.15136057184,31.88664331798,'8754748c17907ebcae1a8ef7b51caaf278899a806f7d81ac61eeb4b5fdfaed19','2026-11-22T20:42:18.292Z'::timestamptz),
  ('0809600502828771','096','28771',75.11612239645,31.8622827214,75.12740972296,31.87012836004,'d4d12d879c1749e07bfd69de34ec9cf0db779c4a7575a6d5046d42f816f21b27','2026-11-22T20:42:24.691Z'::timestamptz),
  ('0809701512728663','097','28663',75.26377311755,31.72822763597,75.2885003024,31.7456589433,'f01bfc1a33c0602e9ca187f9a9bf7e970f235ca5fa78b7d062d6e85c8b3a7c86','2026-11-22T20:42:31.019Z'::timestamptz),
  ('0809701512828647','097','28647',75.25739190253,31.70027529149,75.26798251561,31.71204069164,'e6cfa56298b104935bddb7ed50f625ea5e4d4429903217aa7953ed845c3ecfbd','2026-11-22T20:42:37.448Z'::timestamptz),
  ('0809804036428802','098','28802',75.0491697886,31.82409864479,75.07876728206,31.84454035983,'cb784309aaae22a2154e78cf61b8bcd000ade36d522e6fa6e9e73847080377e2','2026-11-22T20:42:43.668Z'::timestamptz),
  ('0809901311228633','099','28633',75.31187731412,31.74603343739,75.34356152962,31.77842606526,'3152f28beb05725355bef298ff45c8738009de0e66954d0b6d2b3177273cb479','2026-11-22T20:42:50.041Z'::timestamptz),
  ('0810002724528902','100','28902',75.03870109868,31.91512511936,75.06264425565,31.93011452114,'fc29a74c51d845c36e7bd304283fc4b88ff26c4dd9a627539045192c8ca86039','2026-11-22T20:42:56.464Z'::timestamptz),
  ('0810200704927942','102','27942',75.30516975526,32.09020246621,75.32031254875,32.10001789486,'2d60dd7e0063bedd1a9b6a9df64dd1a6228ab404f6cc1cecda9870c4a915c6c4','2026-11-22T20:43:02.825Z'::timestamptz)
),
eligible as (
  select v.id,e.* from public.villages v join evidence e on v.gis_code=e.gis_code
  where v.state_code='03' and v.district_code='08'
    and v.tehsil_code=e.tehsil_code and v.village_code=e.village_code
    and v.source_has_data is true and v.native_bounds is not null
    and v.map_status in ('unverified','extent_verified')
    and v.geographic_bounds is null
    and e.west<e.east and e.south<e.north and e.west>73 and e.east<79
    and e.south>28 and e.north<35
),
updated as (
 update public.villages v set
   geographic_bounds=ARRAY[e.west,e.south,e.east,e.north]::double precision[],
   map_status='raster_verified',
   verified_at=clock_timestamp(),
   verification_method='Live Punjab BhuNaksha EPSG:4326 extent and 512px full map + 256px Android XYZ tile; inspected cadastral lines and khasra labels',
   verification_evidence=jsonb_build_object(
     'source','Punjab BhuNaksha',
     'pilotRun','https://github.com/Davinder498/Khasra/actions/runs/45067777381',
     'fullPngSha256',e.full_png_sha256,
     'extentCheckedAt',e.source_checked_at,
     'visualCheck','cadastral parcel lines and numeric labels viewed in downloaded sample PNG',
     'androidCenterTile','256px PNG pixel-checked',
     'visualReviewDate','2026-11-22',
     'coordinateDecimalPlaces',11,
     'surveyAccuracyVerified',false,
     'ownerDataVerified',false
   ),
   published=true
 from eligible e
 where v.id=e.id and (select count(*) from eligible)=19
 returning v.gis_code
)
select (select count(*) from evidence) as planned,
       (select count(*) from eligible) as eligible,
       (select count(*) from updated) as enabled;
