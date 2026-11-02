# Statewide BhuNaksha parcel import — continuous queue

**Approved by the project owner 2026-11-01.** This document supersedes the earlier research-only restriction on bulk parcel acquisition. It does not authorize public legal-title claims, unverified GPS/survey-grade claims, or higher-than-tested Punjab source request rates.

## Two independent five-minute Supabase Cron jobs

- `kisaan-bhunaksha-village-pilot` discovers administrative hierarchy and independently resolves `public.bhunaksha_import_nodes` at `depth=5,status='done'` and adds villages into `public.villages`.
- `kisaan-muzaffarpur-parcel-pilot` (historic name retained to preserve the existing Cron job) calls `import-bhunaksha-parcels`. **It now imports continuously across villages** and consults `public.parcel_import_control` and `public.parcel_village_queue`. The current village is determined from the database, not the Cron job name.
- An eligible parcel village MUST already be in `public.villages`, and have a matching `public.bhunaksha_import_nodes` row where `depth=5`, `status='done'`, and `gis_code` matches exactly. The public-facing `published` or raster-verification flags are NOT parcel import eligibility criteria.
- Village entries inserted by the directory Cron are automatically added to the parcel queue as `candidate`. The queue selector ignores any village without a completed village-directory resolution, including a registry seed not yet resolved by that importer.

## State machine and crash recovery

1. While a village is `running`, its inventory is loaded from `getMapPlots`, preserving every unique source plot ID and exact `kide`, including duplicate and blank khasra numbers. The village remains active across Cron invocations until all feature details have been processed.
2. Each Cron invocation imports at most **two** `getPlotInfo` details (or one inventory request), preserving raw source data, native/geographic PostGIS polygons, owner text and the append-only source ID inventory/status. Existing records are upserted by `(village_id,source_plot_id)`.
3. Importer uses a three-minute single-flight lease on the singleton control row so overlapping deliveries cannot independently advance or write the same village. Lease is released on normal return and expires after a worker crash.
4. Once no inventory rows are queued, the importer verifies `parcel_village_reconciliation.ready_for_source_review`: expected inventory size equals stored features and done markers; no failed/unresolved rows; all polygons valid; no source identity mismatch. Only then is the queue state `complete`. This is **import completeness**, not governmental legal verification.
5. On the next scheduled dispatch following `complete` or `review`, a guarded SQL invoker RPC selects the next eligible `candidate` in GIS-code order. If the village Cron is still discovering new villages, the parcel worker remains enabled and waits for the next eligible village.
6. Individual failing source plots retry with a 10-minute delay, up to three attempts, then the **village** enters `review`. Inventory failures back off up to three times, then enter `review`. The worker advances to other eligible villages without marking problematic villages complete. Authentication errors, HTTP 403/429, and critical database permissions/errors pause the **entire parcel worker** and require intervention.
7. `parcel_village_queue` and `parcel_import_control` remain private with RLS; only the internal service role runs the authorized worker. An independent four-hour ChatGPT task checks both importers; it does not control or restart the jobs.

## Rollout & validation

- First full village **Muzaffar Pur** (`0100101009030352`): 478 source IDs and 478 valid polygons, 10,639 owner-text blocks reconciled, 23 features with blank khasra numbers and 11 repeated nonempty khasra labels. Marked queue `complete` for **import** only; actual title accuracy remains unverified.
- Second village **Nanoharni** (`0808904533628011`): 688 feature IDs inventoried. Continuous importer successfully crossed the former ten-feature pilot cap (12 records verified), without deleting prior progress.
- Tested read-only future-village selection: a village not yet resolved by the village importer is excluded. Direct early handoff while `phase='details'` and without an active lease returns no village.
- Source request rate remains conservative at two parcel details per 5 minutes, plus the independently scheduled village importer. Province-wide completion may take years at this rate; do **not** imply a completion date or increase source load without a separate capacity/access assessment.
- Every pending `review` or `blocked` village requires inspection; "all villages finished" must be evaluated as completed plus any remaining unresolved cases. The worker can keep discovering candidates indefinitely until the village importer has finished.
