# Emergency backup parity — November 2026
The live Android source remains Punjab BhuNaksha. Private import and public emergency delivery are separate. Do not publish saved owner data or source images until dataset-specific reuse and privacy conditions are established.

## Completion contract
- Directory: preserve district, tehsil, kanungo, patwar, source village identities, and bounds.
- Base parcels: match the exact source inventory, preserve original IDs including repeated/blank khasra labels, original geometry, source areas, full raw parcel responses and source timestamps; distinguish source-empty ownership from failed retrieval.
- Maps: reconstruct base shapes and labels from saved geometry; exact source raster styling and original LENGTH_KRM annotations require an independently stored, georeferenced, source-authorized image or structured source representation. Never calculate substitute lengths and call them original. Plan a bounded pilot with pixel/readability checks at the supported zoom levels, tile/extent metadata, hashes, private storage and a storage/traffic budget before expansion.
- Offline-source delivery: keep the public gate closed until permitted; implement saved tap, exact khasra search, parcel details, ownership and highlight from the same snapshot, with clear last-checked dates; test with all BhuNaksha requests blocked. Owner-name cross-parcel search is not a current live capability.
- Refresh: retain last known usable snapshot; never replace it with a failed or partial fetch. Establish per-village reconciliation, refresh schedule, source backoff and unresolved exception reporting.

## Kohlian inventory diagnosis before the 2026-11-24 handoff

Kohlian initially returned a generic inventory error twice. The importer now reports structural reasons and retains the retry delay and three-attempt review gate. An empty list leaves source availability unresolved.

Run `scripts/operations/gurdaspur-backup-coverage.sql` privately against the dedicated Khasra database for the latest village-by-village progress.

## 2026-11-24 operator and imagery pilot
- Version 9 reported three empty source inventories for Kohlian, which also lacks source bounds and a positive directory availability flag. The one-time `scripts/operations/defer-kohlian-empty-inventory.sql` operator handoff preserves its unresolved review and starts Dalla. No automatic skipping, no completion claim, no source retry-limit change. Revisit the unresolved record before declaring district completeness.
- `scripts/operations/private-map-backup-pilot.mjs` is a fixed Nanoharni pilot, disabled unless dataset-specific archival permission is documented and approved. It makes four sequential WMS requests (overview + southwest detail, base + original Karam) at matching EPSG:4326 extents and 1024 px; stores original PNG bytes in a restricted private bucket, verifies SHA-256 readback, and records a non-current asset manifest with source time, bounds, dimensions and permission reference. No client routes, scheduling or public publishing. This is not statewide coverage, all-zoom coverage, visual readability or independent app fallback.
- Before a permitted run: confirm source archival rights, inspect storage RLS to ensure no client access, use dedicated Khasra service credentials in a secure operator environment, set KHASRA_MAP_ARCHIVE_APPROVED=yes and KHASRA_MAP_ARCHIVE_PERMISSION_REF to an actual documented authorization, then run `node scripts/operations/private-map-backup-pilot.mjs`. Do not set these flags merely to bypass the gate. On partial failure inspect private orphan files for the run before repeating. After success inspect both layers for alignment and readability at each window, then design complete detail coverage and refresh/storage limits. The public emergency API remains gated separately.

## Sequential importer invariant
Exactly one active district and at most one running village are enforced by unique database indexes. The existing singleton parcel control, run lease and reconciliation handoff remain in force: process the complete source inventory, audit identities, geometry, source areas and available/explicitly empty ownership, then claim the next eligible village in the active district. The base checkpoint is not full Karam/imagery parity. Unavailable or failed villages remain unresolved and cannot count as completed. The current scheduler is deliberately restricted to Gurdaspur; no district switch is authorized until the entire district is reconciled, including exceptions and missing required backup layers. A later district rollover must preserve these gates and never mark a partial district accepted.

## Bounded throughput increase (2026-11-24)
Applied migration 20261124033548 to the dedicated Khasra project: current batch cap, Cron gate, and subsequent village handoff default all changed from 10 to 15 parcel requests per minute. The importer still has a single active district, single running village, two concurrent detail requests, existing runtime limit and source cooldown. This is a configuration limit, not guaranteed throughput. Before the increase Dalla had 148/548 completed with zero failed and two temporary connection retries; there were no currently recorded 429/403 errors. Observe completed batches and source errors before further increases; reduce load if upstream throttling or errors rise. No public API or Android change.

## 2026-11-24 private district audit and Nanoharni area correction

The read-only coverage query produces one Gurdaspur snapshot with district totals, per-village gaps for work already started, and the active import. It distinguishes queue stage, reconciliation against source inventories, the saved checkpoint and original Karam coverage. Blank khasra numbers and empty ownership responses are counted separately from retrieval and identity failures. The report includes village names and GIS codes, with aggregate counts for parcel and ownership data.

The snapshot counted 1,203 directory villages and 3,803 source-reconciled parcels across eight villages. Six of the eight have a stored emergency checkpoint. Kohlian and Gunopur each have three empty inventory attempts and remain unresolved. Saidowal Khurd was importing. The district had no independently saved Karam layer and no original structured numeric edge measurements.

The Nanoharni backup includes 688 polygons. Its private database function now returns the stored `map_area_raw` field for the map-area label, matching the live parcel contract. The source also provides a separate `area_raw` field. The backup remains private while source reuse is reviewed.
