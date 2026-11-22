# Gurdaspur live Bhunaksha map verification — 20-entry diagnostic pilot

**Authorized direction:** Android-first, source live maps. The original Bhunaksha village names and GIS codes from Khasra's imported directory remain unchanged. Goal: increase live map coverage after **reliable map verification**, not to redefine or merge villages.

**Current database snapshot (2026-11-22):** 13,092 Punjab Bhunaksha directory entries; Gurdaspur has 1,203 source entries and 2 published raster-verified map records, Nanoharni among them. A directory record with `hasData=true` or a GIS code **does not prove** there is a working geographic map.

## Pilot manifest and boundaries

`scripts/data/gurdaspur-map-pilot-20.json` lists **exactly 20 fixed Gurdaspur GIS codes** across 12 source tehsils. These were selected from Khasra's already imported `public.villages` table where `district_code='08'`, `source_has_data=true`, and `native_bounds IS NOT NULL`. The sample includes the working Nanoharni control and the known Chuharpur/Sundar source candidates. It does not select new villages dynamically or change the public directory.

`node scripts/pilot-verify-gurdaspur-maps.mjs --run` is an explicitly invoked, read-only **one-off** diagnostic. It performs:
1. One geographic extent POST for each village to a fixed Punjab Bhunaksha origin with `srs=4326`; compares the exact returned GIS code and finite, plausible Punjab lon/lat bounds.
2. If bounds are valid, one complete village WMS 1.1.1 EPSG:4326 PNG at 512×512 (longitude-first BBOX).
3. After spacing requests, one XYZ-centered Android-compatible WMS 1.1.1 PNG at z=16, 256×256.
4. Validates HTTP/content type, PNG IHDR dimensions and finite bounds; records nonwhite and dark pixel metrics, image hashes and diagnostic PNGs.
5. Records separate statuses for a missing extent, source/network errors, uncertain imagery and candidates needing **human visual map/labels review**.

**Safety:** maximum 20 fixed entries, 25-second request timeout, bounded 2 MB PNGs, 1.7 seconds between source requests plus 1.8 seconds after each entry; no parallelism or retries. Stop the whole pilot immediately on HTTP 403/429. No GIS code supplied by mobile users. No geographic coordinates are mathematically guessed from source native XY. No Supabase service-role key is required. Existing parcel/village importer jobs are left alone.

## Interpretation and publication gate

An HTTP 200, finite extent or nonwhite PNG is **not sufficient** to call the map verified or enable it publicly. PNG previews must be visually inspected for original cadastral lines/khasra labels belonging to the selected Bhunaksha source village. The centered tile can be blank for irregular village shapes; that is a review case, not automatic permanent failure. Failure to connect to Bhunaksha must remain a transient source error.

The `map-pilot-output/audit.json` JSON file and `*.png` diagnostic images are held in an internal GitHub Actions artifact. **Do not commit the source images to the product or add them to the public backup database**.

After images are inspected and verified, a separate controlled update in dedicated Khasra Supabase should:
- Recheck that the row GIS code, full hierarchy and geographic bounds exactly match the observed source data;
- Require evidence notes, source date/time, a sample image hash, visual reviewer name and confirmation;
- Set `villages.map_status='raster_verified'`, `geographic_bounds`, verification method/evidence, and `published=true` for that one village;
- Re-read `GET /api/villages/map?village=<uuid>` and test the actual Android source tile for that village.
Only after such per-village checks should the wider Gurdaspur batch proceed.

The existing live map endpoints and Android UI are **not modified** by the pilot itself. The private emergency parcel backup stays closed.

## Follow-on plan

If this 20-source trial is healthy, expand in small sequential batches with explicit source rate limits, persistent checks, independent image review, and daily stopping rules. Do not turn on a high-speed statewide crawl merely because initial samples work.

## Observed pilot outcome — 2026-11-22

GitHub Actions run [45067777381](https://github.com/Davinder498/Khasra/actions/runs/45067777381) completed successfully. Unit tests: 10 passed. All 20 of 20 live source extent checks returned finite, identity-matching lon/lat bounds; all 20 complete-village PNGs and center XYZ PNGs passed raster decoding/pixel tests. No 403/429 or early stop occurred.

The actual 20 full images were downloaded from the private GitHub Actions artifact `gurdaspur-live-map-pilot-evidence` and examined in four five-map contact sheets. Each displayed recognizable source cadastral lines and khasra-style numeric labels. **This is evidence of raster display, not legal/survey-grade map alignment, official ownership accuracy, or general Karam labels.** Verification hashes, observed time, and geographic bounds are recorded in the dedicated Khasra DB.

Controlled source-identity-checked UPDATE `scripts/operations/enable-reviewed-gurdaspur-19.sql` was executed against project `vyszgrzpkdjrdmhizqyr`; returned `planned=19, eligible=19, enabled=19`. Pre-existing Nanoharni verification was preserved, and Gurdaspur now has 20 published raster-verified source map paths; Punjab total 22. Separate directory trigger shows all 19 as `raster_verified`. No parcel importer, backup policy, village names, GIS codes or Android UI changed.

**Still required:** Verify actual public Netlify map/XYZ tile responses for representative new villages and check Android interactions on a physical phone. For larger rollouts, maintain bounded rate and human/robust image checks, preserving failures without claiming map absence.

### Hosted API confirmation (2026-11-22)

A separate one-time run [45068398552](https://github.com/Davinder498/Khasra/actions/runs/45068398552) confirmed that the deployed Khasra Netlify API returns `available:true`, geographically bounded metadata, and valid actual 256px live Punjab BhuNaksha PNG tiles for **Chuharpur**, **Sundar**, and the pre-existing **Nanoharni** control. All three returned HTTP 200 and source tiles with cadastral drawing pixels. The active app still requires phone-level village-selection and parcel-selection testing for new villages. Neither one-off GitHub workflow is retained in main; regular CI must not repeatedly request government WMS tiles.
