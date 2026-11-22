# Revenue village identity and hierarchy audit — Punjab / Gurdaspur

Status: **Working data audit, not a published app village-master replacement.**
Prepared 2026-11-22 from live Khasra Supabase project `vyszgrzpkdjrdmhizqyr` and public source cross-checks.

## User-facing model

**District → Tehsil / sub-tehsil → Village**. Provide a statewide direct village-name search in parallel.
Kanungo and Patwar are revenue administration circles, not primary farmer-facing navigation levels.
In search results, always show the *village*, *tehsil/sub-tehsil*, and *district* together; repeated
village names must remain distinct when they refer to different revenue estates.

Punjab BhuNaksha's own source interface has 5 levels (District, Tehsil, Kanungo, Patwar, Village).
Punjab Land Records' cadastral-map interface uses District, Tehsil, Village:
- https://gisbhunaksha.punjab.gov.in/
- https://jamabandi.punjab.gov.in/CadastralMap.aspx

**Core identity:** compare the current official revenue-village master (Jamabandi/Revenue Dept.) with
the imported BhuNaksha village-code / hierarchy. Do NOT label the BhuNaksha `village_code` as a
Hadbast number; Kalanaur has BhuNaksha/Census code `27986` while the official historic name
is `Kalanaur (103)`, with Hadbast number 103.

### Exact Kalanaur finding

From the private Khasra source record (two different GIS paths, both map_status=unverified):

| Source fifth-level label | District | Tehsil | Kanungo | Patwar | Bhunaksha village code | GIS path |
| --- | --- | --- | --- | --- | --- | --- |
| ਕਲਾਨੋਰ ਨਾਰਥ | ਗੁਰਦਾਸਪੁਰ (08) | ਕਲਾਨੌਰ (089) | ਕਲਾਨੌਰ ਨਾਰਥ (030) | ਕਲਾਨੋਰ ਨਾਰਥ (429) | 27986 | 0808903042927986 |
| ਕਲਾਨੋਰ ਸਾਉਥ | ਗੁਰਦਾਸਪੁਰ (08) | ਕਲਾਨੌਰ (089) | ਕਲਾਨੌਰ ਸਾਉਥ (039) | ਕਲਾਨੌਰ ਸਾਊਥ (421) | 27986 | 0808903942127986 |

The source itself uses North/South as fifth-level labels, as well as Kanungo/Patwar labels.
Therefore, this is not merely our app reading the wrong database column.

India Census 2011 lists **one** village `Kalanaur (103)` under code `027986`, matching
the five-digit source code 27986:
https://censusindia.gov.in/nada/index.php/catalog/40716

**Proposed user display after current-official validation:** `ਕਲਾਨੌਰ / Kalanaur` under
Gurdaspur → Kalanaur, with two hidden source map pointers. Do not silently conflate
the pointers into one georeferenced map. Both have null map extents and cannot currently
be rendered as verified geographic cadastral maps.

## Measured source quality

At query time:
- Punjab: 13,092 imported BhuNaksha rows / GIS paths, 23 source districts.
- 12,828 distinct *(district, tehsil, village code)* keys — a **provisional grouping count**,
  not a certified official number of revenue villages.
- 206 code-sharing groups contain 264 additional GIS-path rows beyond one per group.
  These may be map subdivisions; review rather than deleting them.
- Gurdaspur district (08): 1,203 source rows, 1,200 distinct district/tehsil/village-code
  groups, 12 represented tehsil/sub-tehsil administrative categories.
- Kalanaur tehsil (089): 117 source rows, 116 distinct village-code groups.
- Three Gurdaspur code-sharing groups to review:

| Tehsil/sub-tehsil | Village code | Bhunaksha fifth-level labels | Map paths |
| --- | --- | --- | ---: |
| ਕਾਹਨੂੰਵਾਨ | 28377 | ਕਾਹਨੂੰਵਾਨ ਬਾਂਗਰ / ਕਾਹਨੂੰਵਾਨ ਬੇਟ | 2 |
| ਕਲਾਨੌਰ | 27986 | ਕਲਾਨੋਰ ਨਾਰਥ / ਕਲਾਨੋਰ ਸਾਉਥ | 2 |
| ਬਟਾਲਾ | 800149 | ਬਟਾਲਾ ਗਰਬੀ / ਬਟਾਲਾ ਸ਼ਰਕੀ | 2 |

Existing map verification remains independent: only **3** published/verified cadastral
maps at the checkpoint. 13,092 imported source names must NOT be described as
13,092 officially verified villages, or as 13,092 working maps. Further source
directory entries remain unresolved separately.

## Proposed data model (do not implement until identity review)

1. **Canonical revenue village:** unique stable ID, official name(s), district ID,
   tehsil/sub-tehsil ID, independently verified government identifier/code where available,
   historical alternative spelling, identity confidence/verification source and date.
2. **BhuNaksha source path(s):** original path and GIS code, kanungo, patwar and source
   fifth-level name, explicit link to one canonical village *only after validation*,
   geometry map status, last source check. A canonical village may have multiple map paths.
3. **Unmatched entries:** remain searchable only with a visible `identity needs review`
   state if safe; do not conflate, delete, or silently relabel conflicting identities.
4. **Source precedence:** current Punjab Revenue/Jamabandi village master for names and
   location hierarchy, current BhuNaksha for GIS paths and live maps; Census 2011 for
   historical cross-checks, not automatic proof of 2026 administrative boundaries.
5. **Farmer search:** `Search village name` globally; result `Village · Tehsil · District`;
   alternative `Choose district → choose tehsil/sub-tehsil → choose village`.
   Show map availability separately from identity status.

## Gurdaspur working candidate list

Source file: [gurdaspur-village-master-candidates.csv](data/gurdaspur-village-master-candidates.csv)
contains 1,200 provisional grouped records with their original names, source GIS references,
and identity-review flags. It is for **human/source verification**, not bulk publication.

An identity review must reconcile each village with the current official revenue
village master; do not simply deduplicate by a matching village code where maps
might be split into separate source coverage pieces.

## Explicitly unchanged

No app UI code was changed as part of this audit; the current public search remains as
previously deployed. No existing village, parcel, source GIS path, import queue, or
Supabase table was overwritten or deleted. No new Bhunaksha requests are needed for
this read-only audit.
