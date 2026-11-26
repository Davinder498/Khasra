# Lean emergency backup import contract

## Decision
Continue the existing village-directory and district-sequential parcel import. Import source facts that cannot be reconstructed; derive display data on demand. Do not add a raster or original LENGTH_KRM collection job for the calculated-measurement fallback. Original source labels remain a separate capability, not a requirement to calculate a boundary. Do not represent a calculated value as a recorded label.

| Category | Keep / derive |
| --- | --- |
| District, tehsil, kanungo, patwar, village GIS identity and names | Keep original directory facts |
| Exact source plot identity, Khasra label including blanks/repeats, inventory | Keep |
| Native polygon/WKT and source areas, including separate map area and formatted area | Keep |
| Geographic geometry | Keep existing derived spatial representation for indexing and map performance |
| Available ownership and shares, source-empty and failure distinctions | Keep private; no new publication rights |
| Source response, timestamps and audit/checkpoint evidence | Keep private; do not prune until all consumers and retention requirements have been verified |
| Calculated edge length, perimeter, centroid, map rendering and Karam | Derive from geometry; do not add duplicate persistent measurements or upstream calls |
| Map PNGs, satellite imagery, original label image archives, unrelated overlay layers | No new collection for this fallback; separately justify and authorize any archival pilot |
| PNIU and other enrichment | Defer new requests until core import is reconciled |

## Evidence and limitations
Two captured Bhunaksha source image comparisons match nine stored polygon segments (Muzaffar Pur and Dhilwan). A separate 670-parcel sample in 67 villages produced 3,717 calculated segments, of which 2,972 were within 0.01 Karam of an integer. This is not a direct source-label match for those 3,717 segments. Native coordinates appear consistent with metre-based UTM in sampled villages, not an independently surveyed statewide CRS validation. Use native segment distance divided by 1.6764 as a calculated standard Karam only. Retain noninteger results; do not force rounding to match the original source. Preserve multipart geometries, holes, intermediate vertices and shared-edge topology. Never imply that each geometric segment corresponds to one source label.

Run the private read-only `scripts/operations/calculated-karam-coverage.sql` to measure calculable segment coverage for base-audited Gurdaspur villages. It makes no upstream calls, writes no rows and returns aggregate counts only. A whole-number residual is a diagnostic, not accuracy or parity evidence.

## Gates
The current importer already calls inventory and parcel details only. No worker/schedule changes, source rate increases, raw-data deletion, district transitions or public publication are part of this change. Existing original-measurement and full-outage audit fields retain their original meaning. Before changing the full-backup completion rule, test the saved map with Bhunaksha blocked and verify calculated labels, deduplication, exact Khasra search, tap and parcel details; preserve the original-label distinction and publication restrictions. UI changes require a separate approved mockup.
