# Emergency backup parity — November 2026
The live Android source remains Punjab BhuNaksha. Private import and public emergency delivery are separate. Do not publish saved owner data or source images until dataset-specific reuse and privacy conditions are established.

## Completion contract
- Directory: preserve district, tehsil, kanungo, patwar, source village identities, and bounds.
- Base parcels: match the exact source inventory, preserve original IDs including repeated/blank khasra labels, original geometry, source areas, full raw parcel responses and source timestamps; distinguish source-empty ownership from failed retrieval.
- Maps: reconstruct base shapes and labels from saved geometry; exact source raster styling and original LENGTH_KRM annotations require an independently stored, georeferenced, source-authorized image or structured source representation. Never calculate substitute lengths and call them original. Plan a bounded pilot with pixel/readability checks at the supported zoom levels, tile/extent metadata, hashes, private storage and a storage/traffic budget before expansion.
- Offline-source delivery: keep the public gate closed until permitted; implement saved tap, exact khasra search, parcel details, ownership and highlight from the same snapshot, with clear last-checked dates; test with all BhuNaksha requests blocked. Owner-name cross-parcel search is not a current live capability.
- Refresh: retain last known usable snapshot; never replace it with a failed or partial fetch. Establish per-village reconciliation, refresh schedule, source backoff and unresolved exception reporting.

## Current blockage
Kohlian returned the generic invalid inventory error twice; the current source shape is unknown. Keep the existing retry delay and three-attempt review gate. Do not mark an empty response as proof of no parcels, skip a blocked village, raise source request limits, or loosen source identity validation. This change makes diagnostics structural and stops exhausted workers cleanly; it does not claim the underlying source error has been resolved. After CI, deploy the two-file function bundle with the existing authentication configuration, verify the active district and lease, then diagnose the next authorized retry or reviewed re-run.

Run `scripts/operations/emergency-backup-coverage.sql` privately against the dedicated Khasra database. It reports counts only; no owner names or raw source payloads. A base checkpoint is not full emergency readiness. No changes to live Android, public access, source rate limits or storage are made here.
