# District-first complete core-data import — Gurdaspur reference pilot

Updated 2026-11-18. **The user chose Gurdaspur (08) as the first production district.** Earlier Jalandhar/Muzaffar Pur investigations remain useful reference evidence, but **Jalandhar is not the active district**.

## Product acceptance contract

Work one district at a time, one village at a time. Retain all existing source plot IDs and polygons. For each village, acquire and account for: (1) source plot identity and **original** khasra label, including duplicates and blanks; (2) original WKT polygon and transformed viewing geometry; (3) source-reported area with source units/limitations; (4) original Karam measurements where reliably exposed by BhuNaksha; and (5) available owner text, family relationships, shares and khewat. PNIU and other optional metadata are enrichment. Source IDs are not the same as khasra numbers. No GPS/survey-grade or authoritative title claim.

**A missing source ownership response is permitted**. Classify `owner_source_empty` distinctly from HTTP/server/parsing errors; both yield a user-facing 'Ownership data not available' without asserting unowned land. Source may add ownership later. Do not fabricate original Karam dimensions from computed geometry.

Village acceptance has separate gates: valid source inventory/geometry, ownership retrieval classified, measurement source form verified or a documented exception, and source unit provenance. District acceptance additionally requires reconciliation with a separate official village register, not merely matching the BhuNaksha hierarchy count. No automatic next district without review.

## First controlled reference: Nanoharni (ਨਾਨੋਹਾਰਨੀ), Gurdaspur

- GIS code `0808904533628011`, original district code `08`, village UUID `565eb9e2-e822-4a13-826a-fdac55f6a2d5`.
- Already saved: **688/688 source features and valid polygons**; source areas 688; 652 nonempty khasra labels, 36 source-blank labels (preserved).
- Before the owner recheck: 515 parcels with owner details, 165 source-empty, eight upstream error strings.
- A deliberately bounded, authenticated retry of **eight** previously erroneous source features returned HTTP 200 with **eight genuinely empty source ownership fields**; owner classification is now **515 owner-available, 173 source-empty, zero outstanding errors for Nanoharni** (at the observed time). The old raw `info` error strings were safely replaced with the new source response, preserving polygon source fields, and the existing owner parser and audit trigger ran.
- Original source numeric Karam dimensions: **none imported** (`parcel_measurements` empty for this village). Source's `TABLE_LAYER_MASTER` list returned 27 layers and explicitly included `LENGTH_KRM` with `geometryType=MULTILINESTRING`. This proves the layer is listed, **not** a structured per-parcel numeric length retrieval contract. Requests resembling standard WMS GetCapabilities/GetFeatureInfo on this portal returned `image/png`, not a structured feature response. A rendered overlay can be assessed for display separately; don't treat this as surveyed numeric edge length.
- Source area values are present; the official area unit contract is not yet verified. `formatedArea` is the spelling supplied by the upstream service. Edge Function v8 maps it correctly to `formatted_area_raw` for new feature imports. **All 50,291 previously imported parcels have also had this dedicated formatted-area column backfilled from their preserved raw source JSON** without new BhuNaksha requests (migration `20261119010715`).

## Implemented production safeguards

- Supabase `district_core_import_plan` now has exactly one active district (`08`), with `advance_enabled=false`; historical Jalandhar plan remains inactive.
- Supabase `village_core_source_capabilities` records confirmed layer catalog evidence, and `village_core_import_audit` reconciles geometry, area and owner coverage distinctly from original measurements.
- `parcel_core_data_status` includes the source-blank khasra classification; the after-upsert `kisaan_parcel_sync_core_status` trigger updates category status on new writes for the active district.
- `kisaan_parcel_claim_next_village` is strictly limited to candidate villages in a currently active **and separately approved** district. Existing depth-five successful directory GIS-code gating and single-flight lease remain mandatory.
- Deployed Edge Function `import-bhunaksha-parcels` v8 refuses work outside the active district, uses the real upstream `formatedArea`, and **will not mark geometry-only success as complete core data or hand off**. Incomplete core data causes `review` with explicit reason.
- New private one-village source catalog probe and bounded owner-recheck function use the existing hashed cron token and fixed project/village IDs; neither has a scheduled Cron.
- **The existing parcel Cron is inactive and the old parcel worker is disabled**. Its config is now `max_requests_per_run=10`, `auto_advance=false` as an initial pilot safety limit. The 40-complete-parcels/minute figure remains a long-term engineering target, **not current throughput or provider-approved capacity**. The paused old worker still points to the historical incomplete Jalandhar village; this was not discarded or silently moved.
- The village directory Cron remains separately configured; 13,092 successfully resolved village codes were observed previously, but unresolved source directory entries are tracked separately.

## Remaining before enabling automated Gurdaspur progression

1. Confirm a reliable source approach for original Karam dimensions (structured numerical retrieval or explicitly source-backed on-map overlay), with verifiable mapping to parcel/edge when numerical. If only imagery exists, store this as evidence of overlay availability, with no fabricated per-edge data.
2. Make the old/main worker's next village a fresh Gurdaspur candidate **only after the reference village is accepted**, preserving its old Jalandhar checkpoint, and test the first ten full-data records at a safe request rate.
3. Introduce independent, bounded refresh for owner/source-empty fields as BhuNaksha expands coverage; do not treat blank ownership as proof that the parcel is unowned.
4. Validate the per-district official village master and source availability; reconcile source inventory/geometry to all known feature IDs and review unknown/failed/invalid records rather than skipping them.
5. Demonstrate a sustained 10 complete records/minute *including* measurement work before scaling toward 20, 25–30, and at most an engineered 40/min ceiling; obtain clarity about public bulk reuse terms and source throttling.

No public UI change, full import restart, migration rollback, production rate increase, or PR merge is part of this stage.
