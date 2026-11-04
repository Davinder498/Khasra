# Twelve-month parcel import capacity — November 4, 2026

## Objective and assumptions

The owner requested substantially faster statewide importing, targeting completion in 12 months while **only importing villages that the separate village-directory Cron has resolved**. The public Punjab government land-records page has historically described approximately 12,993 villages; the GIS importer will establish actual eligible coverage. A four-village sample suggests ~750–800 features per village, **not** a representative statewide count.

- Planning scenario: 13,000 villages × 800 features = 10.4 million features.
- Minimum sustained rate for 10.4m/365 days: ~19.8 completed details/minute. With 80% effective duty cycle, aim for ~25/minute while available.
- Ceiling 25 successful details per minute = 36,000/day or 13.14m/year, **not a guarantee**: village inventory calls, transitions, retries, backoff, outages and source availability lower actual output.
- At 80% utilization, 25/minute produces 28,800/day or ~10.5m/year. This leaves very little margin if the actual nationwide eligible total exceeds estimates.

## Verified Khasra configuration

- Village GIS-code Cron unchanged: `kisaan-bhunaksha-village-pilot`, every 5 minutes.
- Parcel Cron reused, same historical name `kisaan-muzaffarpur-parcel-pilot`, now every minute. Do not create a second competing parcel Cron.
- `public.parcel_import_control.max_requests_per_run=25`; DB hard check 1–25, Edge Function hard cap 25 in auto-advance mode.
- Edge function remains authenticated using existing private cron token and scoped to this Supabase project; `kisaan_parcel_acquire_run` protects overlapping runs.
- Each batch has max **two concurrent** Punjab BhuNaksha upstream calls, ~1-second interval between pairs, 12-second timeout per request, ~32-second budget for launching requests and a 45-second HTTP Cron timeout.
- HTTP 429 or temporary HTTP 500/502/503/504 triggers a 15-minute source cooldown; HTTP 401/403 or critical database errors pause importer rather than spamming retries.
- Inventory is persisted by `(village_id,source_plot_id)` to retain duplicates and blank `kide` labels. Completion needs successful reconciliation of all inventory IDs and valid stored polygons. Existing fully processed villages are not automatically imported again.

## Capacity ramp evidence

Before the upgrade the live importer had 10 records per 5 minutes; recent successful Cron responses consistently showed 10 imported details per dispatch. A deliberately paused-Cron 20-detail manual run returned HTTP 200 with 20 saved and its lease released. A 25-detail manual run of the upgraded worker returned HTTP 200 with 25 saved, unchanged successful guard state, and its lease released. Cron was then rescheduled to 1 minute.

This is **limited functional evidence**, not multi-day performance, provider capacity approval or evidence that 25/min can run for a year without throttling.

## Monitoring / acceptance

The existing ChatGPT health brief stays every four hours. Report actual completed features in the last 4/24 hours, HTTP 429/5xx, queue status, last source success, village eligibility, and whether pace will meet the goal. The rolling **24-hour** acceptance guide is 28,800 completed features/day (80% of 36,000), but do not label the first 24h after the switch as a failure due to pre-change low-rate hours. Do not invent an exact ETA without actual statewide feature inventory.

**Data rights/provider limits:** the public government mapping application does not establish authorized bulk-reuse terms or an official API service-level agreement. Pursue a Punjab revenue/GIS data-sharing arrangement and follow explicit provider terms. Never bypass source controls, rotate IPs to avoid limits, or increase concurrency without evidence.
