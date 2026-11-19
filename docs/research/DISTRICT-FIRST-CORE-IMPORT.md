# District-first complete core-data import — initial Jalandhar reference

**Decision:** As of November 18, 2026, the objective is to process one district and one village at a time, **acquiring all available core parcel data for each village before approving advancement**. Core means: distinct parcel source ID and raw khasra label, source native polygon and geographic geometry, source area and its validated units, original BhuNaksha Karam dimensions, and ownership/revenue information (original Punjabi names, family linkages where supplied, raw shares and khewat). PNIU and other attributes are enrichment. Source provenance, failures and history are operational requirements.

**First district:** Jalandhar (`01`). **First reference village:** Muzaffar Pur (`0100101009030352`), already inventoried and geometry-imported. This tests complete data without re-fetching polygons that we already have.

## Live baseline verification

- 478 source features; 478 valid native/geographic polygons; 478 source-reported areas (units not independently verified).
- 455 features have a nonempty khasra label; **23 have blank labels**. These are still retained by unique source plot ID and are flagged for investigation, not called legal parcels.
- Ownership from BhuNaksha: 438 features with parsed owner blocks, 40 with empty source `info` (not evidence of government ownership), 0 error messages for this village at the time of audit.
- **Zero** source Karam-length measurement rows in `parcel_measurements` and **zero** confirmed source area unit validations.
- Original `LENGTH_KRM` is visible as a **rendered layer** in BhuNaksha, but no structured per-parcel dimension feed has been confirmed. Border Length / Border Length (Normalized) overlays are NOT substitutes for original Karam labels.
- Jalandhar directory count in Supabase is 1,019 village GIS codes, which is an *imported source count*, not certified against an independent village master.

## Implemented guardrails

The Supabase migration `district_core_data_reference_pilot` adds RLS-private `district_core_import_plan` and `parcel_core_data_status`. It audits all 478 already stored Muzaffar Pur features without restarting the old importer, and a private, invoker-based `district_core_import_audit` view reports category status and the `reference_core_ready` flag.

`district_core_import_plan.advance_enabled` is **false**. No district switch or parcel Cron restart was made. The existing parcel Cron and its importer control were already disabled and remain unchanged. This means the new full-data gate is **not yet wired to a source acquisition worker** and must not be misrepresented as end-to-end automation.

## Required acquisition proof before the village may advance

1. **Measurements:** Research the actual `LENGTH_KRM` layer data access. Determine whether structured original line/label attributes are retrievable with source geometry and unique keys; if only WMS imagery is accessible, retain the rendered overlay as *source imagery*, not fabricated numeric edge lengths. Do not assert numerical original dimensions without verified structure.
2. **Ownership:** Distinguish success, empty authoritative source response, transient upstream errors and ambiguous records. For source errors, investigate an officially accessible ROR/land-record endpoint, with access and reuse permissions. Preserve raw Punjabi owner and kinship text as supplied; do not assume a khewat share applies directly to a single parcel.
3. **Geometry/area:** Preserve original native WKT and source numeric area alongside transformed geometry; verify source units, coordinate/datum assumptions and valid polygons. Do not call source-internal coordinate agreement survey-grade.
4. **Identity:** Preserve duplicate and blank khasra labels under unique village-scoped source feature IDs. Investigate unnamed features; do not discard or misclassify them.
5. **Freshness/audit:** Record each source stage's last attempt, source hash/version, error and disposition; make retry queues idempotent to avoid redownloading valid geometry.
6. **District completeness:** Every village on the independently reconciled official master must be accounted for, and all required core fields acquired or their limitations explicitly reviewed. Source-unavailable and failed requests never silently equal complete.

## Advancing villages

When **a working source acquisition route is verified**, implement a single-village-at-a-time queue scoped to Jalandhar. For a village, ingest core geometry/identity once, asynchronously acquire/retry owner & original measurement data without re-fetching valid geometry, compute category-level reconciliation, then advance only after the core gate passes or a separately approved exception decision. Genuinely unavailable original source data must be documented and accepted before continuing. Complete Jalandhar and audit against a vetted official village list before activating another district.

**Do not restart the old polygon-only statewide Cron while rebuilding the pipeline.** Maintain the four-hour monitoring task, updated for the new stage design when it is deployed.
