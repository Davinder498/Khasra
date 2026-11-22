# Khasra revenue-village source reconciliation — 2026-11-22

**Status: research / staging only, not a certified revenue-village master. Do not deploy names, overwrite village IDs or merge Bhunaksha map paths based on this report.**

## Finding

The user's warning is correct: **revenue villages are not necessarily administrative villages**. The native Khasra app must use **District → Tehsil / sub-tehsil → revenue village** as the farmer-facing structure. The original Punjab Bhunaksha District → Tehsil → Kanungo → Patwar → fifth-level entry is a *source address*, not guaranteed to be an independent revenue-village identity. Do not treat LGD/gram-panchayat entities as the canonical cadastral land-record unit.

### Evidence, ranked

| Source | What it proves | What it does NOT prove |
|---|---|---|
| Punjab Land Records public cadastral selector, https://jamabandi.punjab.gov.in/CadastralMap.aspx | There is a government District → Tehsil → Village workflow for cadastral records; likely best operational reference | It does not expose an independently verified statewide downloadable, dated master in public HTML; options may load dynamically |
| District Administration Gurdaspur Kanungo / Patwari list (Sep 2022), https://gurdaspur.nic.in/list-of-patwaris-of-district-gurdaspur/ and https://cdn.s3waas.gov.in/s330bb3825e8f631cc6075c0f87bb4978c/uploads/2022/09/2022090527.pdf | Explicitly labels **Kalanaur North** and **Kalanaur South** as *Kanungo circles*; PDF also names similarly titled *Patwar circles* | A staffing/administrative-circles document is not a complete revenue-village master and does not describe how to join raster map sections |
| Office of Registrar General & Census Commissioner India, Census 2011 Gurdaspur, https://censusindia.gov.in/nada/index.php/catalog/40716/study-description | Historical village names, bracketed Hadbast-like numbers, and official six-digit 2011 location codes, including one **Kalanaur (103), 027986**, **Agwan (88), 027979**, **Nano Harni (120), 028011** | Historical codes cannot certify current revenue village status or tehsil boundaries |
| Punjab Government Gazette Dec 14, 2016, notification S.O.82/P.A.XVII/1887/S.5/C.A.XVI/1908/S.5/2016, copy currently found at https://punjabxp.com/wp-content/uploads/Forming-new-Sub-District-known-Sub-Division-Kalanaur.pdf | A *historical* gazette-text copy enumerates 116 village/Hadbast rows for the Kalanaur subdivision. Example: Kalanaur 103, Agwan 88, Nano Harni 120 | This is a **third-party mirror**; source PDF screenshot access was unreliable. Obtain the government-authenticated original and any amended Gazette notifications before using the list as an official 2026 master |
| Punjab government e-Gazette official entry, https://punjab.gov.in/egazette/ and https://dsa.punjab.gov.in/EGazette/finalreport | Official route to seek authenticated Gazette notifications and later boundary changes | No authenticated copy of that specific 2016 notification obtained in this audit |
| Khasra dedicated Supabase, `vyszgrzpkdjrdmhizqyr` | 13,092 Bhunaksha source-path records in 23 district groups; Gurdaspur 1,203 records / 1,200 distinct (district, tehsil, fifth-level village code) groups | Imported GIS paths and group counts are **not** a current revenue-village count |

Official Punjab Government PLRS contact: https://punjab.gov.in/government/departments/department-of-revenue-rehabilitation-disaster-management/ and https://jamabandi.punjab.gov.in/ContactUS.aspx.
Published district-government PLRS email reference: https://jalandhar.nic.in/service/land-records/ (sa.plrs.jal@gmail.com).
The current authenticated master has **not yet been obtained**.

## Kalanaur concrete reconciliation

- District: Gurdaspur, Tehsil/sub-tehsil: Kalanaur.
- Bhunaksha has **two** unverified GIS records with fifth-level source labels Kalanaur North and Kalanaur South. Both have source village code **27986**.
  - North: GIS path `0808903042927986` under Kanungo code 030 / Patwar 429.
  - South: GIS path `0808903942127986` under Kanungo code 039 / Patwar 421.
- Census 2011 has **one Kalanaur (103)**, census location code **027986**. This is an *identity clue*, not a 2026 count.
- The district government's Patwari directory labels North/South as Kanungo circles. It does **not** establish whether the source fifth-level labels should be grouped into a single current revenue-village geometry. Both source map bounds are unverified; do not merge or publish either map.

**Important source name inconsistency:** Census 2011 labels 027964 as **Shahur (78)**, and Bhunaksha village code 27964 has Punjabi label **ਸ਼ਹੂਰ**. The available third-party 2016 Gazette text appears to say **Shahpur (78)**. A *different* Census entry **Shahpur (119)** has code 028009 and Bhunaksha code 28009. This needs official source clarification. Do not merge by similar names or by Hadbast alone.

## Evidence-backed sample crosswalk

[Kalanaur cross-source sample](data/kalanaur-revenue-cross-source-sample-2026-11-22.csv): seven Bhunaksha map paths / six source village-code groups, with census location code, historic Hadbast and review statuses. None is represented as a **currently confirmed** revenue-village relationship.

The previously prepared [Gurdaspur working directory](data/gurdaspur-village-master-candidates.csv) contains 1,200 **provisional fifth-level code groups** with all original source references. The [Kalanaur source candidates](data/kalanaur-tehsil-village-candidates.csv) has 116 groups from 117 GIS paths. A numerical coincidence with the historic gazette's 116 records is **not** proof of row-for-row correspondence.

## The blocker and required government request

The public Jamabandi land-record selector confirms a village list exists, but a **current, authenticated, bulk revenue-village master with an effective date** was not retrievable during this audit. Do not silently substitute LGD or 2011 Census records.

Ask the Director Land Records / Punjab Land Records Society for an up-to-date dataset, preferably CSV/XLSX, for Gurdaspur and statewide:
- Current revenue-village unique identifiers, original Punjabi and approved English names
- District, tehsil/sub-tehsil (and effective dates), Hadbast number, any separate village master/CLR code
- Status: current, merged, split, renamed, abolished, newly formed, including Gazette order/date
- Cross-references to BhuNaksha GIS paths and map-section subdivisions (specifically Kalanaur 27986 North/South)
- As-of date, intended official source system, permitted data reuse and redistribution terms

Draft request: [request-revenue-village-master-email.md](request-revenue-village-master-email.md)

## Release criteria

1. Obtain authenticated current revenue master or documented per-village current revenue record from the authoritative Punjab Revenue system.
2. Normalize Punjabi spelling without deleting the original; distinguish source codes, Census codes, LGD codes and Hadbast numbers.
3. Reconcile parent district / tehsil first; match village only using adequate government IDs + names + status, not name equality alone.
4. Model one revenue village with **zero or more** Bhunaksha GIS map paths and explicit verification flags; unresolved matches remain unlinked, not guessed.
5. Preserve cadastral map-source verification as a **separate status**; no GPS/survey precision or legal ownership assertions.
6. Produce a one-screen mockup and user approval before redesigning Android search UI. Do not touch existing backup importer or private parcel tables.

No Khasra Supabase changes or mobile UI modifications were performed in this stage.
