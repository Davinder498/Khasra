-- Six evidenced villages only. Idempotent upsert preserves existing internal UUIDs.
begin;
insert into public.villages (district_code, tehsil_code, kanungo_code, patwar_code, village_code, district_name_raw, tehsil_name_raw, kanungo_name_raw, patwar_name_raw, name_raw, gis_code, native_bounds, geographic_bounds, source_has_data, source_observed_at, map_status, verified_at, verification_method, verification_evidence, source_evidence, attribution, use_notice, published)
select district_code, tehsil_code, kanungo_code, patwar_code, village_code, district_name_raw, tehsil_name_raw, kanungo_name_raw, patwar_name_raw, name_raw, gis_code, native_bounds, geographic_bounds, source_has_data, source_observed_at, map_status, verified_at, verification_method, verification_evidence, source_evidence, attribution, use_notice, published from jsonb_to_recordset($seed$[
  {
    "district_code": "08",
    "tehsil_code": "089",
    "kanungo_code": "045",
    "patwar_code": "336",
    "village_code": "28011",
    "district_name_raw": "ਗੁਰਦਾਸਪੁਰ",
    "tehsil_name_raw": "ਕਲਾਨੌਰ",
    "kanungo_name_raw": "ਭੰਡਾਲ",
    "patwar_name_raw": "ਭੰਡਾਲ",
    "name_raw": "ਨਾਨੋਹਾਰਨੀ",
    "gis_code": "0808904533628011",
    "native_bounds": [
      516238.1860999996,
      3535620.153000001,
      517758.7341,
      3537200.9925999995
    ],
    "geographic_bounds": [
      75.17184189347017,
      31.956417233638447,
      75.18793049251077,
      31.97068918680263
    ],
    "source_has_data": true,
    "source_observed_at": "2026-10-07T15:01:40.088Z",
    "map_status": "raster_verified",
    "verified_at": "2026-10-09T00:00:00Z",
    "verification_method": "M2A geographic extent and native raster inspection",
    "verification_evidence": {
      "report": "docs/research/M2A-NATIVE-MAP-VALIDATION.md",
      "heading": "M0-extent"
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "M0-extent",
      "hierarchy": {
        "codes": [
          "08",
          "089",
          "045",
          "336",
          "28011"
        ],
        "names": [
          "ਗੁਰਦਾਸਪੁਰ",
          "ਕਲਾਨੌਰ",
          "ਭੰਡਾਲ",
          "ਭੰਡਾਲ",
          "ਨਾਨੋਹਾਰਨੀ"
        ],
        "hasData": true
      },
      "nativeExtent": {
        "ymin": 3535620.153000001,
        "xmin": 516238.1860999996,
        "ymax": 3537200.9925999995,
        "xmax": 517758.7341,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 08 ਗੁਰਦਾਸਪੁਰ, Tehsil : 089 ਕਲਾਨੌਰ, Kanungo : 045 ਭੰਡਾਲ, Patwar : 336 ਭੰਡਾਲ, Village : 28011 ਨਾਨੋਹਾਰਨੀ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "0808904533628011"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  },
  {
    "district_code": "01",
    "tehsil_code": "001",
    "kanungo_code": "010",
    "patwar_code": "090",
    "village_code": "30352",
    "district_name_raw": "ਜਲੰਧਰ",
    "tehsil_name_raw": "ਜਲੰਧਰ-1",
    "kanungo_name_raw": "ਪਤਾਰਾ",
    "patwar_name_raw": "ਢਿਲਵਾਂ",
    "name_raw": "ਮੁਜਫਰ ਪੁਰ",
    "gis_code": "0100101009030352",
    "native_bounds": [
      562190.2474999996,
      3465895.3367,
      563120.5071,
      3467148.9275
    ],
    "geographic_bounds": [
      75.65373549295542,
      31.325800158692708,
      75.66344794051291,
      31.337084648664884
    ],
    "source_has_data": true,
    "source_observed_at": "2026-10-07T15:00:33.711Z",
    "map_status": "raster_verified",
    "verified_at": "2026-10-17T19:29:21.115Z",
    "verification_method": "WMS 1.1.1 EPSG:4326 XYZ tile decoded; alpha/dark metrics and visual cadastral inspection",
    "verification_evidence": {
      "report": "docs/research/M2B-REGISTRY-VALIDATION.md",
      "extent": {
        "observedAt": "2026-10-17T19:29:19.197Z",
        "endpoint": "/rest/MapInfo/getVVVVExtentGeoref",
        "params": {
          "state": "03",
          "giscode": "0100101009030352",
          "srs": "4326"
        },
        "extent": {
          "ymin": 31.325800158692708,
          "xmin": 75.65373549295542,
          "ymax": 31.337084648664884,
          "xmax": 75.66344794051291,
          "scaleFactor": 1,
          "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30352 ਮੁਜਫਰ ਪੁਰ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
          "gisCode": "0100101009030352"
        }
      },
      "tile": {
        "observedAt": "2026-10-17T19:29:21.115Z",
        "endpoint": "/WMS",
        "params": {
          "SERVICE": "WMS",
          "VERSION": "1.1.1",
          "REQUEST": "GetMap",
          "FORMAT": "image/png",
          "TRANSPARENT": "true",
          "LAYERS": "VILLAGE_MAP",
          "STYLES": "VILLAGE_MAP",
          "state": "03",
          "gis_code": "0100101009030352",
          "SRS": "EPSG:4326",
          "BBOX": "75.6573486328125,31.330178972184658,75.662841796875,31.334871033950602",
          "WIDTH": "256",
          "HEIGHT": "256"
        },
        "xyz": {
          "z": 16,
          "x": 46541,
          "y": 26756
        },
        "httpStatus": 200,
        "bytes": 5465,
        "width": 256,
        "height": 256,
        "nontransparent": 63112,
        "dark": 10077,
        "sha256": "7feed7e0aae5225a4c06d0f5ac6a920e712fdf34d1edfdbac211e6d537275848",
        "filename": "tile-0100101009030352.png",
        "visualCheck": "cadastral lines and khasra labels visually confirmed"
      }
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "01-extent",
      "hierarchy": {
        "codes": [
          "01",
          "001",
          "010",
          "090",
          "30352"
        ],
        "names": [
          "ਜਲੰਧਰ",
          "ਜਲੰਧਰ-1",
          "ਪਤਾਰਾ",
          "ਢਿਲਵਾਂ",
          "ਮੁਜਫਰ ਪੁਰ"
        ],
        "hasData": true
      },
      "nativeExtent": {
        "ymin": 3465895.3367,
        "xmin": 562190.2474999996,
        "ymax": 3467148.9275,
        "xmax": 563120.5071,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30352 ਮੁਜਫਰ ਪੁਰ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "0100101009030352"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  },
  {
    "district_code": "01",
    "tehsil_code": "001",
    "kanungo_code": "010",
    "patwar_code": "090",
    "village_code": "949176",
    "district_name_raw": "ਜਲੰਧਰ",
    "tehsil_name_raw": "ਜਲੰਧਰ-1",
    "kanungo_name_raw": "ਪਤਾਰਾ",
    "patwar_name_raw": "ਢਿਲਵਾਂ",
    "name_raw": "..ਢਿਲਵਾਂ..",
    "gis_code": "01001010090949176",
    "native_bounds": [
      560184.2679000003,
      3463876.9931000005,
      562000.2258000001,
      3465427.971000001
    ],
    "geographic_bounds": [
      75.632500963101,
      31.30761724533574,
      75.65157135943515,
      31.32163675530372
    ],
    "source_has_data": false,
    "source_observed_at": "2026-10-07T15:01:59.177Z",
    "map_status": "raster_verified",
    "verified_at": "2026-10-17T19:29:24.820Z",
    "verification_method": "WMS 1.1.1 EPSG:4326 XYZ tile decoded; alpha/dark metrics and visual cadastral inspection",
    "verification_evidence": {
      "report": "docs/research/M2B-REGISTRY-VALIDATION.md",
      "extent": {
        "observedAt": "2026-10-17T19:29:22.929Z",
        "endpoint": "/rest/MapInfo/getVVVVExtentGeoref",
        "params": {
          "state": "03",
          "giscode": "01001010090949176",
          "srs": "4326"
        },
        "extent": {
          "ymin": 31.30761724533574,
          "xmin": 75.632500963101,
          "ymax": 31.32163675530372,
          "xmax": 75.65157135943515,
          "scaleFactor": 1,
          "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 949176 ..ਢਿਲਵਾਂ..<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
          "gisCode": "01001010090949176"
        }
      },
      "tile": {
        "observedAt": "2026-10-17T19:29:24.820Z",
        "endpoint": "/WMS",
        "params": {
          "SERVICE": "WMS",
          "VERSION": "1.1.1",
          "REQUEST": "GetMap",
          "FORMAT": "image/png",
          "TRANSPARENT": "true",
          "LAYERS": "VILLAGE_MAP",
          "STYLES": "VILLAGE_MAP",
          "state": "03",
          "gis_code": "01001010090949176",
          "SRS": "EPSG:4326",
          "BBOX": "75.640869140625,31.311408386201624,75.6463623046875,31.31610138349563",
          "WIDTH": "256",
          "HEIGHT": "256"
        },
        "xyz": {
          "z": 16,
          "x": 46538,
          "y": 26760
        },
        "httpStatus": 200,
        "bytes": 6630,
        "width": 256,
        "height": 256,
        "nontransparent": 65532,
        "dark": 10901,
        "sha256": "4da84ed26dc81a692ff2d5c8b187948b7803cd8b8aad7cd6b4061a76bcc0c46a",
        "filename": "tile-01001010090949176.png",
        "visualCheck": "cadastral lines and khasra labels visually confirmed"
      }
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "no-map-949176",
      "hierarchy": {
        "codes": [
          "01",
          "001",
          "010",
          "090",
          "949176"
        ],
        "names": [
          "ਜਲੰਧਰ",
          "ਜਲੰਧਰ-1",
          "ਪਤਾਰਾ",
          "ਢਿਲਵਾਂ",
          "..ਢਿਲਵਾਂ.."
        ],
        "hasData": false
      },
      "nativeExtent": {
        "ymin": 3463876.9931000005,
        "xmin": 560184.2679000003,
        "ymax": 3465427.971000001,
        "xmax": 562000.2258000001,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 949176 ..ਢਿਲਵਾਂ..<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "01001010090949176"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  },
  {
    "district_code": "01",
    "tehsil_code": "001",
    "kanungo_code": "010",
    "patwar_code": "090",
    "village_code": "30351",
    "district_name_raw": "ਜਲੰਧਰ",
    "tehsil_name_raw": "ਜਲੰਧਰ-1",
    "kanungo_name_raw": "ਪਤਾਰਾ",
    "patwar_name_raw": "ਢਿਲਵਾਂ",
    "name_raw": "ਪੂਰਨਪੂਰ",
    "gis_code": "0100101009030351",
    "native_bounds": null,
    "geographic_bounds": null,
    "source_has_data": false,
    "source_observed_at": "2026-10-07T15:01:56.633Z",
    "map_status": "unavailable",
    "verified_at": "2026-10-07T15:01:56.633Z",
    "verification_method": "M1 native extent response; geographic rendering not verified",
    "verification_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "no-map-30351"
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "no-map-30351",
      "hierarchy": {
        "codes": [
          "01",
          "001",
          "010",
          "090",
          "30351"
        ],
        "names": [
          "ਜਲੰਧਰ",
          "ਜਲੰਧਰ-1",
          "ਪਤਾਰਾ",
          "ਢਿਲਵਾਂ",
          "ਪੂਰਨਪੂਰ"
        ],
        "hasData": false
      },
      "nativeExtent": {
        "ymin": null,
        "xmin": null,
        "ymax": null,
        "xmax": null,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30351 ਪੂਰਨਪੂਰ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "0100101009030351"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  },
  {
    "district_code": "08",
    "tehsil_code": "087",
    "kanungo_code": "002",
    "patwar_code": "004",
    "village_code": "28292",
    "district_name_raw": "ਗੁਰਦਾਸਪੁਰ",
    "tehsil_name_raw": "ਗੁਰਦਾਸਪੁਰ",
    "kanungo_name_raw": "ਛਾਵਲਾ",
    "patwar_name_raw": "ਜਗਤਪੁਰ ਖੁਰਦ",
    "name_raw": "ਸੁੰਦਡ਼",
    "gis_code": "0808700200428292",
    "native_bounds": [
      547256.1190999998,
      3540432.6740000006,
      549299.0214,
      3541687.8166000005
    ],
    "geographic_bounds": null,
    "source_has_data": true,
    "source_observed_at": "2026-10-07T15:01:02.404Z",
    "map_status": "extent_verified",
    "verified_at": "2026-10-07T15:01:02.404Z",
    "verification_method": "M1 native extent response; geographic rendering not verified",
    "verification_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "08-extent-retry"
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "08-extent-retry",
      "hierarchy": {
        "codes": [
          "08",
          "087",
          "002",
          "004",
          "28292"
        ],
        "names": [
          "ਗੁਰਦਾਸਪੁਰ",
          "ਗੁਰਦਾਸਪੁਰ",
          "ਛਾਵਲਾ",
          "ਜਗਤਪੁਰ ਖੁਰਦ",
          "ਸੁੰਦਡ਼"
        ],
        "hasData": true
      },
      "nativeExtent": {
        "ymin": 3540432.6740000006,
        "xmin": 547256.1190999998,
        "ymax": 3541687.8166000005,
        "xmax": 549299.0214,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 08 ਗੁਰਦਾਸਪੁਰ, Tehsil : 087 ਗੁਰਦਾਸਪੁਰ, Kanungo : 002 ਛਾਵਲਾ, Patwar : 004 ਜਗਤਪੁਰ ਖੁਰਦ, Village : 28292 ਸੁੰਦਡ਼<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "0808700200428292"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  },
  {
    "district_code": "23",
    "tehsil_code": "217",
    "kanungo_code": "025",
    "patwar_code": "205",
    "village_code": "39434",
    "district_name_raw": "ਮਲੇਰਕੋਟਲਾ",
    "tehsil_name_raw": "ਮਲੇਰ ਕੋਟਲਾ",
    "kanungo_name_raw": "ਮਲੇਰਕੋਟਲਾ",
    "patwar_name_raw": "ਫਿਰੋਜਪੁਰ",
    "name_raw": "..ਫਿਰੇਜਪੁਰ..",
    "gis_code": "2321702520539434",
    "native_bounds": [
      569728.9199000001,
      3374833.24,
      576160.2978999997,
      3379320.1637999993
    ],
    "geographic_bounds": null,
    "source_has_data": true,
    "source_observed_at": "2026-10-07T15:01:12.389Z",
    "map_status": "extent_verified",
    "verified_at": "2026-10-07T15:01:12.389Z",
    "verification_method": "M1 native extent response; geographic rendering not verified",
    "verification_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "23-extent"
    },
    "source_evidence": {
      "report": "docs/research/M1-VILLAGE-DIRECTORY-DISCOVERY.md",
      "heading": "23-extent",
      "hierarchy": {
        "codes": [
          "23",
          "217",
          "025",
          "205",
          "39434"
        ],
        "names": [
          "ਮਲੇਰਕੋਟਲਾ",
          "ਮਲੇਰ ਕੋਟਲਾ",
          "ਮਲੇਰਕੋਟਲਾ",
          "ਫਿਰੋਜਪੁਰ",
          "..ਫਿਰੇਜਪੁਰ.."
        ],
        "hasData": true
      },
      "nativeExtent": {
        "ymin": 3374833.24,
        "xmin": 569728.9199000001,
        "ymax": 3379320.1637999993,
        "xmax": 576160.2978999997,
        "scaleFactor": 1,
        "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 23 ਮਲੇਰਕੋਟਲਾ, Tehsil : 217 ਮਲੇਰ ਕੋਟਲਾ, Kanungo : 025 ਮਲੇਰਕੋਟਲਾ, Patwar : 205 ਫਿਰੋਜਪੁਰ, Village : 39434 ..ਫਿਰੇਜਪੁਰ..<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
        "gisCode": "2321702520539434"
      }
    },
    "attribution": "Punjab BhuNaksha · Director, Land Records, Punjab",
    "use_notice": "Provisional viewing data. Not for legal, administrative or financial use. Geographic display only; GPS and survey accuracy unverified.",
    "published": true
  }
]$seed$::jsonb)
as seed(district_code text, tehsil_code text, kanungo_code text, patwar_code text, village_code text, district_name_raw text, tehsil_name_raw text, kanungo_name_raw text, patwar_name_raw text, name_raw text, gis_code text, native_bounds double precision[], geographic_bounds double precision[], source_has_data boolean, source_observed_at timestamptz, map_status text, verified_at timestamptz, verification_method text, verification_evidence jsonb, source_evidence jsonb, attribution text, use_notice text, published boolean)
on conflict (gis_code) do update set
  district_code = excluded.district_code,
  tehsil_code = excluded.tehsil_code,
  kanungo_code = excluded.kanungo_code,
  patwar_code = excluded.patwar_code,
  village_code = excluded.village_code,
  district_name_raw = excluded.district_name_raw,
  tehsil_name_raw = excluded.tehsil_name_raw,
  kanungo_name_raw = excluded.kanungo_name_raw,
  patwar_name_raw = excluded.patwar_name_raw,
  name_raw = excluded.name_raw,
  native_bounds = excluded.native_bounds,
  geographic_bounds = excluded.geographic_bounds,
  source_has_data = excluded.source_has_data,
  source_observed_at = excluded.source_observed_at,
  map_status = excluded.map_status,
  verified_at = excluded.verified_at,
  verification_method = excluded.verification_method,
  verification_evidence = excluded.verification_evidence,
  source_evidence = excluded.source_evidence,
  attribution = excluded.attribution,
  use_notice = excluded.use_notice,
  published = excluded.published;

-- Search spellings explicitly reviewed and approved by the project owner, 2026-10-17.
insert into public.village_aliases (village_id,name_raw,language,alias_type,provenance,reviewed_at,published)
select v.id,a.name,'pa-Latn','human_reviewed','Project owner explicitly approved this search alias on 2026-10-17; not an official English name','2026-10-17T00:00:00Z',true
from (values ('0808904533628011','Nanoharni'),('0100101009030352','Muzaffar Pur')) as a(gis,name)
join public.villages v on v.gis_code=a.gis
on conflict (village_id,name_normalized,language) do update set
  provenance=excluded.provenance,reviewed_at=excluded.reviewed_at,published=excluded.published;
commit;
