# Muzaffar Pur source-feature import audit — 2026-11-02

**Scope:** One village only, BhuNaksha GIS code `0100101009030352`, dedicated Khasra Supabase project `vyszgrzpkdjrdmhizqyr`. Values are from live database queries, not an independent second source export. No ownership identities are included in this report.

## Import reconciliation

| Check | Verified result |
| --- | ---: |
| Source inventory feature IDs | 478 |
| Unique source IDs | 478 |
| Stored parcel records | 478 |
| Matching inventory identifiers | 478 |
| Valid native and geographic polygon records | 478 |
| Failed, unresolved, or queued feature records | 0 |
| Source features with empty khasra number | 23 |
| Unique nonempty khasra numbers | 431 |
| Nonempty khasra numbers occurring multiple times | 11 |
| Additional source features under repeated nonempty labels | 24 |
| Duplicate geometries under the same nonempty khasra label | 0 |
| Owner Name fields in raw source responses | 10,639 |
| Structured ownership entries | 10,639 |
| Feature-level mismatches between raw owner-name labels and structured entries | 0 |
| Features with empty raw owner info | 40 |
| Incomplete structured ownership field entries | 0 |
| Geographic features outside broad Punjab bounding range (73.5–77.2° E, 29–33.5° N) | 0 |

All structured source owner names, shares, khewat, land-type and field-area values match **trimmed** individual source-entry text. Verbatim strings differ because the parser trims surrounding whitespace. The complete original source response remains stored in `parcels.source_data`; this audit does not assert legal ownership, parcel-based share applicability, or survey-grade alignment.

The 23 unnamed features are **not** silently removed or inferred to be legal parcels. All 11 repeated nonempty khasra labels preserve their distinct source IDs and geometries. An empty ownership `info` field means source unavailable, **not government-owned**.

## Decision

Muzaffar Pur's **import is internally reconciled**, with `parcel_village_reconciliation.ready_for_source_review=true`. Keep it in `parcel_village_queue.status='review'` until a fresh independent source-level comparison or authorized human review; do **not** certify the data as an authoritative revenue record.

## Next controlled pilot

Select **Nanoharni** (`0808904533628011`), an existing published and raster-verified village, for a separate **10-feature details pilot**. The existing parcel Cron executes at two detail requests per five-minute dispatch; do not start a second Cron or automatically process all future candidates. The village GIS-code importer runs separately.

Check `parcel_import_inventory` and `parcels` for this new village; its own `getMapPlots` inventory count is not known until live retrieval. The pilot must stop for review after ten successful details or on a serious source/database failure. The shared service-role secret remains private.
