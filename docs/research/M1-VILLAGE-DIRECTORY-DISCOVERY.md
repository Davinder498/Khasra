# M1 — Punjab Village Directory Discovery

Status: discovery completed, 2026-10-07. M2 is not started or authorized by this document.

## Findings and feasibility

Punjab's public REST service supplies the five-level hierarchy **District → Tehsil → Kanungo → Patwar → Village**, plus a village GIS code and native extent. A normalized directory is technically feasible behind a Kisaan-controlled adapter. Discovery covered three districts: `01` ਜਲੰਧਰ (Jalandhar), `08` ਗੁਰਦਾਸਪੁਰ (Gurdaspur), and `23` ਮਲੇਰਕੋਟਲਾ (Malerkotla). This is a contract sample, not a statewide coverage audit.

The key qualification is that **`hasmap=true` is not demonstrably a complete inventory of villages with spatial data**. In one small patwar list, village `949176` had `hasData:false` and was excluded by that filter, yet returned finite bounds and a GIS code. Conversely, village `30351` had `hasData:false` and null bounds. Neither an HTTP 200 nor a nonempty GIS code proves map availability. No WMS rendering was tested during M1, so finite extents are evidence of extent availability, not independently confirmed cadastral rendering.

No application files, database, search UI, parcel extraction, or M0 coordinate behavior were changed. Storage remains undecided.

## Sources and method

- Live [Punjab BhuNaksha portal](https://gisbhunaksha.punjab.gov.in/) and its [frontend JavaScript](https://gisbhunaksha.punjab.gov.in/index.js), fetched on 2026-10-07.
- Direct HTTPS POST requests to the four REST endpoints below, beginning with `Levels/count`. Requests used `Content-Type: application/x-www-form-urlencoded`; parameter tables show decoded values, with commas URL-encoded by the Node request helper.
- No authentication, credentials, cookie replay, or special Origin/Referer headers were needed. A session cookie was issued by the initial count request but was not reused. Cookies and transport identifiers are omitted from this document.
- Sequential requests only, with a one-second pause after each Node request; 30-second request timeouts. No all-village crawl, WMS request, `getPlotInfo`, or other parcel request occurred. Only one selected branch per district was traversed, plus the previously known M0 village and bounded contract checks.
- Source code corroboration: `totalLevel()` calls count; `fetchLevels()` appends a comma after each selected code and maps response array index `l` to level `level + l + 1`; `selectedLevels()` joins all five codes with trailing commas; `loadMap()` calls the extent endpoint with `srs:"0"`; `getLevels()` uses lowercase `giscode` for reverse lookup.

These are observed deployment contracts, not a published API stability guarantee. This discovery did not establish import permission, rate limits, licensing, or an update SLA. The returned attribution describes the data as provisional, for viewing, and unsuitable for legal, administrative, or financial use. Clarify permitted directory reuse before an eventual statewide import.

## Endpoints and exact sequence

Base URL: `https://gisbhunaksha.punjab.gov.in/`. All four endpoints were tested with POST.

| Endpoint | Required parameters used | Response |
| --- | --- | --- |
| `rest/Levels/count` | `state=03` | JSON number `5`, not an object or string |
| `rest/Levels/ListsAfterLevel` | `state=03`, `level`, `codes`, `hasmap=true` (two bounded comparisons used `false`) | Array of arrays of level records |
| `rest/MapInfo/getVVVVExtentGeoref` | `state=03`, `gisLevels`, `srs=0` | Object with bounds, `scaleFactor`, HTML `attribution`, and `gisCode` |
| `rest/Levels/levelsFromGiscode` | `state=03`, lowercase `giscode` | Ordered array of five code strings |

The initial count response was HTTP 200, `application/json`, body exactly `5`, at approximately 14:59:28 UTC. It advertised `Cache-Control: no-cache, no-store, must-revalidate`; do not interpret this as an update interval.

### Hierarchy parameters

`level` is the number of already selected administrative levels, excluding state. `codes` contains only those ancestors in order; it never includes state `03`. Preserve leading zeroes and use strings. The frontend-compatible format has no spaces and includes a final comma.

| Obtain | `level` | `codes` example | Response positions |
| --- | --- | --- | --- |
| All advertised districts | `0` | empty string | districts, default-path tehsils, kanungos, patwars, villages |
| Tehsils of district `01` | `1` | `01,` | tehsils, default-path kanungos, patwars, villages |
| Kanungos of tehsil `001` | `2` | `01,001,` | kanungos, default-path patwars, villages |
| Patwars of kanungo `010` | `3` | `01,001,010,` | patwars, default-path villages |
| Villages of patwar `090` | `4` | `01,001,010,090,` | villages |

Every row also sends `state=03&hasmap=true`. An exact initial form body is `state=03&level=0&codes=&hasmap=true`. The first response contained 23 district records, followed by list lengths `12,4,10,3` for the first path in district `01`. This establishes all districts advertised by this filtered service at the observation time, not independently complete administrative coverage.

**Do not flatten the nested arrays.** For a request at level N, `response[0]` is the immediate child list. Subsequent lists followed the first returned child at each remaining level in all tested paths. They are not child lists for every record in `response[0]`. To select a different parent, issue another request with the exact selected prefix. An eventual importer should use immediate child lists, or reuse downstream lists only with their verified default-parent context.

One control request at level `4` with `codes=01,001,010,090` (no final comma) returned exactly the same parsed JSON as its comma-terminated counterpart. This shows tolerance for that specific case; use the frontend's trailing-comma form at every level. Whitespace, missing ancestors, state-prefixed codes, and other malformed variants were not tested. Level `5` is unnecessary for listing villages; the frontend stops hierarchy calls at the count.

### Record structure and names

Every sampled hierarchy record has exactly these keys and types:

```json
{
  "code": "01",
  "extraParm": null,
  "extraParms": { "hasData": true },
  "object": null,
  "toStringIsCode": false,
  "toStringIsValue": false,
  "value": "ਜਲੰਧਰ"
}
```

`code` is an opaque string. `value` is the source display name, in Punjabi/Gurmukhi in this sample. No English-name, transliteration, language-tag, alternate-name, GIS-code, or extent field appeared in these level records. `extraParm` (singular) is separate from `extraParms` (plural). `hasData` is a boolean nested inside the latter, not a top-level property. All sampled display flags were false; the frontend otherwise uses them to choose code-only, name-only, or combined labels.

All records returned with `hasmap=true` had `hasData:true`. The unfiltered Jalandhar list contained both booleans. No null record, null code/name, empty list, or `_` sentinel occurred in the sampled lists. The frontend explicitly recognizes a singleton record with `code:"_"` and hides that administrative selector. That is evidence of a supported frontend case, not proof that Punjab currently uses it. Preserve such a value if encountered and quarantine unrecognized shapes rather than dropping a hierarchy level silently.

Names contain significant source quirks: `..ਭੋਜੋਵਾਲ..`, `..ਫਿਰੇਜਪੁਰ..`, `..ਢਿਲਵਾਂ..`, `ਡੱਲਾ ` (trailing space), and `ਚੁਹਡ਼ਪੁਰ-`. Keep raw names intact; derive separately normalized Unicode/trimmed search names later. Do not silently strip punctuation or invent English official names. The six-digit village code `949176` disproves a universal five-digit village-code assumption.

## GIS code, extent, and availability

Pass all five selected codes, in order, as `gisLevels`, for example `01,001,010,090,30352,`, together with `state=03&srs=0`. The response supplies `gisCode`; hierarchy list items do not. In the tested samples, GIS codes equal concatenated hierarchy codes without state, but that is an observation, not a construction rule. Use the returned string. Both 15-character and 16-character GIS codes were observed; do not convert them to numbers or split them at assumed widths.

All extent responses had exactly `ymin`, `xmin`, `ymax`, `xmax`, `scaleFactor`, `attribution`, and `gisCode`. Bounds were JSON numbers or null; `scaleFactor` was numeric `1`. Attribution was HTML containing the complete coded/named hierarchy and the provisional-use notice, not an object or plain string without markup. Treat it as untrusted source HTML: preserve provenance, but sanitize or render as text when eventually displaying it. Exact response examples below retain the attribution inside JSON code fences.

The response does not identify a coordinate reference system. `srs=0` must not be translated into an asserted EPSG code. Store the extent as native/unverified coordinates with its request context. M0's EPSG:3857 request label is a compatibility behavior, not geographic validation. The M0 village's live extent differs from the configured viewer extent; no explanation (padding, historic data, or otherwise) was established, and neither its configured bounds nor its WMS behavior was changed.

### Availability handling

| Case | Observation | Proposed handling |
| --- | --- | --- |
| Listed with `hasData:true`, finite ordered bounds | Five sampled villages, including M0 | Candidate with usable native extent; keep rendering verification separate |
| Listed with `hasData:false`, all bounds null | `30351` ਪੂਰਨਪੂਰ | Record `no_extent`; exclude from loadable map candidates, retain source evidence |
| Listed with `hasData:false`, finite bounds | `949176` ..ਢਿਲਵਾਂ.. | Record a flag/extent conflict; do not discard or declare renderable without further validation |
| Synthetic invalid village `00000` | HTTP 200, fabricated-looking GIS code `0100101009000000`, null bounds, blank village attribution | Reject as an unlisted path; a returned GIS code is insufficient identity validation |
| Network/protocol failure | One connection closed before any response | Mark attempt failed/retryable, not map absent; retain last good observation |

Require four finite numeric bounds with `xmin < xmax` and `ymin < ymax`; explicitly reject null before numeric coercion. Distinguish a missing map from a failed request, malformed JSON, missing field, or contradictory metadata. Do not mark a village absent based solely on a transient error or a filtered listing. No full absence policy or WMS validation was implemented.

## Reliability and limits

All completed REST responses were HTTP 200 and `application/json`. One initial request for `gisLevels=08,087,002,004,28292,` failed at approximately 15:00:43 UTC with Node `UND_ERR_SOCKET` / “other side closed”, before an HTTP response was available. A single retry at 15:01:02 UTC succeeded. Root cause is unknown; it could involve connection reuse, network infrastructure, or upstream behavior. There were no observed HTTP 429/5xx responses, auth challenges, or JSON parse failures. The scripted successful requests took approximately 0.4–1.6 seconds each; this short sample is not an SLA or load test.

The service supplies no pagination token, total count, revision, last-modified timestamp, or stable-record identifier beyond codes in the observed JSON. Response ordering was not alphabetical or numeric in all cases. Repeated lists along the same prefixes agreed during this brief session. Long-term stability, deletions, administrative reorganizations, and statewide completeness remain untested.

## Proposed normalized village record (design only)

This shape separates source flags, extent validation, and rendering status. It is a domain proposal, not a database schema or implemented API. Identity is scoped by state and the entire hierarchy; names are not identifiers. A future internal stable ID may be needed if upstream paths change; do not assume this composite key is immutable across reorganizations.

```json
{
  "source": "punjab-bhunaksha",
  "stateCode": "03",
  "sourcePathKey": "03/01/001/010/090/30352",
  "hierarchy": {
    "district": { "code": "01", "nameRaw": "ਜਲੰਧਰ" },
    "tehsil": { "code": "001", "nameRaw": "ਜਲੰਧਰ-1" },
    "kanungo": { "code": "010", "nameRaw": "ਪਤਾਰਾ" },
    "patwar": { "code": "090", "nameRaw": "ਢਿਲਵਾਂ" },
    "village": { "code": "30352", "nameRaw": "ਮੁਜਫਰ ਪੁਰ" }
  },
  "nameLanguageObserved": "pa-Guru",
  "aliases": [],
  "gisCode": "0100101009030352",
  "sourceHasData": true,
  "extent": {
    "xmin": 562190.2474999996,
    "ymin": 3465895.3367,
    "xmax": 563120.5071,
    "ymax": 3467148.9275,
    "coordinateSystem": "native-unverified",
    "sourceSrsParameter": "0",
    "scaleFactor": 1
  },
  "extentStatus": "valid",
  "mapRenderStatus": "not_checked",
  "qualityFlags": [],
  "attributionHtmlRaw": "<preserve exact upstream attribution; omitted here for brevity>",
  "sourceObservedAt": "2026-10-07T15:00:33.711Z"
}
```

Allow a null extent/GIS code until discovery succeeds, preserve per-request observation time and errors, and retain raw snapshot provenance. `nameLanguageObserved` is Kisaan's observation, not an upstream field. Use separate hierarchy/extent observation timestamps and last-success metadata in an eventual implementation. Suggested extent states are `not_checked`, `valid`, `no_extent`, `invalid`, and `request_failed`; a metadata conflict belongs in `qualityFlags`. This needs no database decision in M1.

## Recommended eventual import strategy

1. Obtain a separate approved import scope and clarify the source's reuse/access constraints. Confirm an acceptable request budget and revisit the `hasData` conflict before promising complete map coverage.
2. Run discovery server-side in a Kisaan-owned adapter/job shared by all clients. Fetch level count and validate known labels/shape; halt for review if the hierarchy changes. Never embed direct Punjab calls in web or mobile clients.
3. Traverse prefixes, using `response[0]` as the immediate child list. Preserve codes verbatim and checkpoint each completed parent. Initially reproduce the public filtered directory; do not label it complete. To pursue completeness, separately approve a bounded unfiltered comparison at ancestors as well as villages, because filtering could hide entire branches. This sample tested unfiltered behavior only at village level.
4. Cache/reuse snapshots within the approved job, deduplicate by full path, and enrich village records with extent responses. Treat reverse GIS lookup as a validation sample, not an extra request required for every village. Avoid duplicate requests for already observed default paths when parent context is certain.
5. Start with concurrency one and a conservative delay, configurable to provider guidance. Use bounded retries with exponential backoff/jitter for timeouts, connection failures, 429, and eligible 5xx responses; honor `Retry-After`, stop on sustained failures, and checkpoint for resume. Schema errors require review, not endless retries.
6. Keep map eligibility evidence separate: listing flag, native extent validity, and any later small WMS rendering validation. Investigate flag/extent conflicts before including or excluding them from a production map directory. Never fetch parcels or ownership data as part of directory import.
7. Reconcile periodic snapshots with hashes and observation times, preserve previous good values on failed refresh, and review disappearances/reparenting before deletion. No upstream incremental feed was identified. Schedule and storage selection belong to a future approved milestone after volume and update needs are measured.

## Unresolved questions

- What exactly does `hasData` mean, and why is `949176` filtered out despite returning an extent? Does its cadastral WMS actually render, and are similar conflicts present elsewhere?
- Does filtering omit any entire district/tehsil/kanungo/patwar branch with usable map extents? The three sampled branches cannot answer statewide completeness.
- What native CRS/units and georeferencing quality apply to each village? Why does the M0 live extent differ from its configured proof extent?
- Are hierarchy codes and GIS codes stable under administrative changes? Can villages have multiple map sheets, GIS codes, or alternate current paths?
- Are `_` sentinels used anywhere in Punjab? How are empty branches, partial null bounds, and unavailable districts represented?
- Is there an official language/alias directory, revision feed, bulk administrative export, supported API contract, or source contact for integration?
- What reuse terms, attribution presentation, caching policy, refresh interval, and rate limits are appropriate for a Kisaan directory?

## Verification

Validation on 2026-10-07: `pnpm build` passed (TypeScript check and Vite production build); `pnpm test` passed (1 test file, 18 tests). Offline evidence checks confirmed all three GIS-code round trips and exact parsed-JSON equality for the trailing-comma control. `git diff --check` passed. The final changed-file set contains only this research document and the milestone/data-source documentation links; M0 application files are unchanged. M2 remains planned.

## Captured evidence

The following appendices preserve exact decoded request parameters and sanitized response examples. Transport cookies/identifiers are excluded; public administrative names/codes and response values are retained. Hierarchy examples explicitly retain the first record of each nested list (with separate full list counts); bounded full village lists and all sampled extent/reverse responses are included. No ellipsis represents an actual returned record.

### Request budget and audit

There were **29 REST attempts**: one count, one initial level-0 list, 26 logged successful follow-up calls, and one failed extent attempt. In addition, the portal HTML was fetched twice (web reader and command-line inspection), and its JavaScript once. No requests were parallelized. Follow-up successes span 2026-10-07T15:00:24.873Z through 2026-10-07T15:02:19.469Z.

| ID | UTC start | Endpoint after `rest/` | Exact decoded form parameters | HTTP | ms |
| --- | --- | --- | --- | --- | --- |
| 01-L1 | 2026-10-07T15:00:24.873Z | Levels/ListsAfterLevel | `state=03&level=1&codes=01,&hasmap=true` | 200 | 1306 |
| 01-L2 | 2026-10-07T15:00:27.189Z | Levels/ListsAfterLevel | `state=03&level=2&codes=01,001,&hasmap=true` | 200 | 1135 |
| 01-L3 | 2026-10-07T15:00:29.334Z | Levels/ListsAfterLevel | `state=03&level=3&codes=01,001,010,&hasmap=true` | 200 | 1103 |
| 01-L4 | 2026-10-07T15:00:31.446Z | Levels/ListsAfterLevel | `state=03&level=4&codes=01,001,010,090,&hasmap=true` | 200 | 1253 |
| 01-extent | 2026-10-07T15:00:33.711Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=01,001,010,090,30352,&srs=0` | 200 | 384 |
| 08-L1 | 2026-10-07T15:00:35.101Z | Levels/ListsAfterLevel | `state=03&level=1&codes=08,&hasmap=true` | 200 | 603 |
| 08-L2 | 2026-10-07T15:00:36.718Z | Levels/ListsAfterLevel | `state=03&level=2&codes=08,087,&hasmap=true` | 200 | 1066 |
| 08-L3 | 2026-10-07T15:00:38.789Z | Levels/ListsAfterLevel | `state=03&level=3&codes=08,087,002,&hasmap=true` | 200 | 1120 |
| 08-L4 | 2026-10-07T15:00:40.922Z | Levels/ListsAfterLevel | `state=03&level=4&codes=08,087,002,004,&hasmap=true` | 200 | 1021 |
| 08-extent-retry | 2026-10-07T15:01:02.404Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=08,087,002,004,28292,&srs=0` | 200 | 1222 |
| 23-L1 | 2026-10-07T15:01:04.642Z | Levels/ListsAfterLevel | `state=03&level=1&codes=23,&hasmap=true` | 200 | 977 |
| 23-L2 | 2026-10-07T15:01:06.625Z | Levels/ListsAfterLevel | `state=03&level=2&codes=23,217,&hasmap=true` | 200 | 957 |
| 23-L3 | 2026-10-07T15:01:08.584Z | Levels/ListsAfterLevel | `state=03&level=3&codes=23,217,025,&hasmap=true` | 200 | 935 |
| 23-L4 | 2026-10-07T15:01:10.533Z | Levels/ListsAfterLevel | `state=03&level=4&codes=23,217,025,205,&hasmap=true` | 200 | 849 |
| 23-extent | 2026-10-07T15:01:12.389Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=23,217,025,205,39434,&srs=0` | 200 | 983 |
| M0-reverse | 2026-10-07T15:01:14.377Z | Levels/levelsFromGiscode | `state=03&giscode=0808904533628011` | 200 | 754 |
| 01-reverse | 2026-10-07T15:01:16.149Z | Levels/levelsFromGiscode | `state=03&giscode=0100101009030352` | 200 | 761 |
| 01-L4-no-trailing | 2026-10-07T15:01:32.036Z | Levels/ListsAfterLevel | `state=03&level=4&codes=01,001,010,090&hasmap=true` | 200 | 1098 |
| 01-L4-unfiltered | 2026-10-07T15:01:34.150Z | Levels/ListsAfterLevel | `state=03&level=4&codes=01,001,010,090,&hasmap=false` | 200 | 1223 |
| 23-L4-unfiltered | 2026-10-07T15:01:36.391Z | Levels/ListsAfterLevel | `state=03&level=4&codes=23,217,025,205,&hasmap=false` | 200 | 874 |
| 01-second-extent | 2026-10-07T15:01:38.271Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=01,001,010,090,30349,&srs=0` | 200 | 807 |
| M0-extent | 2026-10-07T15:01:40.088Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=08,089,045,336,28011,&srs=0` | 200 | 920 |
| invalid-village-extent | 2026-10-07T15:01:42.019Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=01,001,010,090,00000,&srs=0` | 200 | 1417 |
| no-map-30351 | 2026-10-07T15:01:56.633Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=01,001,010,090,30351,&srs=0` | 200 | 1536 |
| no-map-949176 | 2026-10-07T15:01:59.177Z | MapInfo/getVVVVExtentGeoref | `state=03&gisLevels=01,001,010,090,949176,&srs=0` | 200 | 896 |
| six-digit-reverse | 2026-10-07T15:02:19.469Z | Levels/levelsFromGiscode | `state=03&giscode=01001010090949176` | 200 | 909 |

### Initial districts and nested response

Parameters: `state=03&level=0&codes=&hasmap=true`. Full district code/name inventory (each record has the common structure above and `hasData:true`):

| Code | Source value |
| --- | --- |
| `01` | ਜਲੰਧਰ |
| `02` | ਅੰਮ੍ਰਿਤਸਰ |
| `03` | ਬਰਨਾਲਾ |
| `04` | ਬਠਿੰਡਾ |
| `05` | ਫਰੀਦਕੋਟ |
| `06` | ਫਤਿਹਗੜ੍ਹ ਸਾਹਿਬ |
| `07` | ਫਿਰੋਜਪੁਰ |
| `08` | ਗੁਰਦਾਸਪੁਰ |
| `09` | ਹੁਸ਼ਿਆਰਪੁਰ |
| `10` | ਕਪੂਰਥਲਾ |
| `11` | ਲੁਧਿਆਣਾ |
| `12` | ਮਾਨਸਾ |
| `13` | ਮੋਗਾ |
| `14` | ਸ਼੍ਰੀ ਮੁਕਤਸਰ ਸਾਹਿਬ |
| `15` | ਸ਼ਹੀਦ ਭਗਤ ਸਿੰਘ ਨਗਰ |
| `16` | ਪਟਿਆਲਾ |
| `17` | ਰੂਪਨਗਰ |
| `18` | ਸੰਗਰੂਰ |
| `19` | ਐਸ. ਏ. ਐਸ. ਨਗਰ |
| `20` | ਤਰਨ ਤਾਰਨ |
| `21` | ਪਠਾਨਕੋਟ |
| `22` | ਫ਼ਾਜ਼ਿਲਕਾ |
| `23` | ਮਲੇਰਕੋਟਲਾ |

Nested response excerpt: first record of each of the five lists; full list lengths are `23,12,4,10,3`.

```json
[
  [
    {
      "code": "01",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਲੰਧਰ"
    }
  ],
  [
    {
      "code": "001",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਲੰਧਰ-1"
    }
  ],
  [
    {
      "code": "010",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਪਤਾਰਾ"
    }
  ],
  [
    {
      "code": "090",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਢਿਲਵਾਂ"
    }
  ],
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    }
  ]
]
```

### Three-district hierarchy responses

Each excerpt keeps the first record of **every** returned nested list, preserving the actual outer structure and all record fields. Counts describe the full responses, not the excerpts. Exact requests are in the audit table. The complete sampled village lists follow.

#### 01-L1

Full nested list lengths: `12,4,10,3`.

```json
[
  [
    {
      "code": "001",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਲੰਧਰ-1"
    }
  ],
  [
    {
      "code": "010",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਪਤਾਰਾ"
    }
  ],
  [
    {
      "code": "090",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਢਿਲਵਾਂ"
    }
  ],
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    }
  ]
]
```

#### 01-L2

Full nested list lengths: `4,10,3`.

```json
[
  [
    {
      "code": "010",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਪਤਾਰਾ"
    }
  ],
  [
    {
      "code": "090",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਢਿਲਵਾਂ"
    }
  ],
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    }
  ]
]
```

#### 01-L3

Full nested list lengths: `10,3`.

```json
[
  [
    {
      "code": "090",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਢਿਲਵਾਂ"
    }
  ],
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    }
  ]
]
```

#### 01-L4

Full nested list lengths: `3`.

```json
[
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    }
  ]
]
```

#### 08-L1

Full nested list lengths: `12,4,9,6`.

```json
[
  [
    {
      "code": "087",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਗੁਰਦਾਸਪੁਰ"
    }
  ],
  [
    {
      "code": "002",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਛਾਵਲਾ"
    }
  ],
  [
    {
      "code": "004",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਗਤਪੁਰ ਖੁਰਦ"
    }
  ],
  [
    {
      "code": "28292",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਸੁੰਦਡ਼"
    }
  ]
]
```

#### 08-L2

Full nested list lengths: `4,9,6`.

```json
[
  [
    {
      "code": "002",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਛਾਵਲਾ"
    }
  ],
  [
    {
      "code": "004",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਗਤਪੁਰ ਖੁਰਦ"
    }
  ],
  [
    {
      "code": "28292",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਸੁੰਦਡ਼"
    }
  ]
]
```

#### 08-L3

Full nested list lengths: `9,6`.

```json
[
  [
    {
      "code": "004",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਗਤਪੁਰ ਖੁਰਦ"
    }
  ],
  [
    {
      "code": "28292",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਸੁੰਦਡ਼"
    }
  ]
]
```

#### 08-L4

Full nested list lengths: `6`.

```json
[
  [
    {
      "code": "28292",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਸੁੰਦਡ਼"
    }
  ]
]
```

#### 23-L1

Full nested list lengths: `3,3,10,1`.

```json
[
  [
    {
      "code": "217",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮਲੇਰ ਕੋਟਲਾ"
    }
  ],
  [
    {
      "code": "025",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮਲੇਰਕੋਟਲਾ"
    }
  ],
  [
    {
      "code": "205",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਫਿਰੋਜਪੁਰ"
    }
  ],
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

#### 23-L2

Full nested list lengths: `3,10,1`.

```json
[
  [
    {
      "code": "025",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮਲੇਰਕੋਟਲਾ"
    }
  ],
  [
    {
      "code": "205",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਫਿਰੋਜਪੁਰ"
    }
  ],
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

#### 23-L3

Full nested list lengths: `10,1`.

```json
[
  [
    {
      "code": "205",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਫਿਰੋਜਪੁਰ"
    }
  ],
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

#### 23-L4

Full nested list lengths: `1`.

```json
[
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

### Full sampled village lists and filter controls

#### 01-L4

```json
[
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    },
    {
      "code": "30349",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਨੰਗਲਸ਼ਾਮਾ"
    },
    {
      "code": "30350",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਭੋਜੋਵਾਲ.."
    }
  ]
]
```

#### 08-L4

```json
[
  [
    {
      "code": "28292",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਸੁੰਦਡ਼"
    },
    {
      "code": "28293",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਜਗਤਪੁਰ ਖੁਰਦ"
    },
    {
      "code": "28280",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਰਸੂਲਪੁਰ"
    },
    {
      "code": "28288",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਡੱਲਾ "
    },
    {
      "code": "28289",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮਿਆਨੀ"
    },
    {
      "code": "28279",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਚੁਹਡ਼ਪੁਰ-"
    }
  ]
]
```

#### 23-L4

```json
[
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

#### 01-L4-unfiltered

```json
[
  [
    {
      "code": "30352",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਮੁਜਫਰ ਪੁਰ"
    },
    {
      "code": "949176",
      "extraParm": null,
      "extraParms": {
        "hasData": false
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਢਿਲਵਾਂ.."
    },
    {
      "code": "30351",
      "extraParm": null,
      "extraParms": {
        "hasData": false
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਪੂਰਨਪੂਰ"
    },
    {
      "code": "30349",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "ਨੰਗਲਸ਼ਾਮਾ"
    },
    {
      "code": "30350",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਭੋਜੋਵਾਲ.."
    }
  ]
]
```

#### 23-L4-unfiltered

```json
[
  [
    {
      "code": "39434",
      "extraParm": null,
      "extraParms": {
        "hasData": true
      },
      "object": null,
      "toStringIsCode": false,
      "toStringIsValue": false,
      "value": "..ਫਿਰੇਜਪੁਰ.."
    }
  ]
]
```

The `01-L4-no-trailing` response was identical to `01-L4` above (parsed JSON equality checked).

### Exact extent and attribution responses

All calls used `state=03&srs=0`; full `gisLevels` values are repeated with each response. Numeric precision is retained from parsed JSON. These are data excerpts, not HTML intended for rendering.

#### 01-extent

`gisLevels=01,001,010,090,30352,`

```json
{
  "ymin": 3465895.3367,
  "xmin": 562190.2474999996,
  "ymax": 3467148.9275,
  "xmax": 563120.5071,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30352 ਮੁਜਫਰ ਪੁਰ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0100101009030352"
}
```

#### 08-extent-retry

`gisLevels=08,087,002,004,28292,`

```json
{
  "ymin": 3540432.6740000006,
  "xmin": 547256.1190999998,
  "ymax": 3541687.8166000005,
  "xmax": 549299.0214,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 08 ਗੁਰਦਾਸਪੁਰ, Tehsil : 087 ਗੁਰਦਾਸਪੁਰ, Kanungo : 002 ਛਾਵਲਾ, Patwar : 004 ਜਗਤਪੁਰ ਖੁਰਦ, Village : 28292 ਸੁੰਦਡ਼<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0808700200428292"
}
```

#### 23-extent

`gisLevels=23,217,025,205,39434,`

```json
{
  "ymin": 3374833.24,
  "xmin": 569728.9199000001,
  "ymax": 3379320.1637999993,
  "xmax": 576160.2978999997,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 23 ਮਲੇਰਕੋਟਲਾ, Tehsil : 217 ਮਲੇਰ ਕੋਟਲਾ, Kanungo : 025 ਮਲੇਰਕੋਟਲਾ, Patwar : 205 ਫਿਰੋਜਪੁਰ, Village : 39434 ..ਫਿਰੇਜਪੁਰ..<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "2321702520539434"
}
```

#### 01-second-extent

`gisLevels=01,001,010,090,30349,`

```json
{
  "ymin": 3465096.2895,
  "xmin": 560217.3290999997,
  "ymax": 3466676.997199999,
  "xmax": 561325.7049000002,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30349 ਨੰਗਲਸ਼ਾਮਾ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0100101009030349"
}
```

#### M0-extent

`gisLevels=08,089,045,336,28011,`

```json
{
  "ymin": 3535620.153000001,
  "xmin": 516238.1860999996,
  "ymax": 3537200.9925999995,
  "xmax": 517758.7341,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 08 ਗੁਰਦਾਸਪੁਰ, Tehsil : 089 ਕਲਾਨੌਰ, Kanungo : 045 ਭੰਡਾਲ, Patwar : 336 ਭੰਡਾਲ, Village : 28011 ਨਾਨੋਹਾਰਨੀ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0808904533628011"
}
```

#### invalid-village-extent

`gisLevels=01,001,010,090,00000,`

```json
{
  "ymin": null,
  "xmin": null,
  "ymax": null,
  "xmax": null,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : <br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0100101009000000"
}
```

#### no-map-30351

`gisLevels=01,001,010,090,30351,`

```json
{
  "ymin": null,
  "xmin": null,
  "ymax": null,
  "xmax": null,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 30351 ਪੂਰਨਪੂਰ<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "0100101009030351"
}
```

#### no-map-949176

`gisLevels=01,001,010,090,949176,`

```json
{
  "ymin": 3463876.9931000005,
  "xmin": 560184.2679000003,
  "ymax": 3465427.971000001,
  "xmax": 562000.2258000001,
  "scaleFactor": 1,
  "attribution": "<br /><br /><br /><br /><span style=\"font-family:arial; color: #0000FF; font-size: 10.0px;\">District : 01 ਜਲੰਧਰ, Tehsil : 001 ਜਲੰਧਰ-1, Kanungo : 010 ਪਤਾਰਾ, Patwar : 090 ਢਿਲਵਾਂ, Village : 949176 ..ਢਿਲਵਾਂ..<br />The spatial data, maps, and related information displayed on this portal are provisional in nature and are intended solely for viewing purposes.This data, in its current form, shall not be used for any legal, administrative, or financial purposes.Director, Land Records, Punjab</span>",
  "gisCode": "01001010090949176"
}
```

### Reverse GIS-code verification

All requests used `state=03` and the lowercase `giscode` parameter. Each response exactly matches the hierarchy used in its corresponding successful extent request, including the six-digit village code. The M0 GIS code was already known from the working project; the other two were obtained from the extent service during this discovery.

`giscode=0808904533628011`:

```json
[
  "08",
  "089",
  "045",
  "336",
  "28011"
]
```

`giscode=0100101009030352`:

```json
[
  "01",
  "001",
  "010",
  "090",
  "30352"
]
```

`giscode=01001010090949176`:

```json
[
  "01",
  "001",
  "010",
  "090",
  "949176"
]
```
