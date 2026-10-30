# BhuNaksha native-to-geographic coordinate validation — 2026-10-30

## Purpose and scope

Test whether EPSG:32643 (WGS 84 / UTM zone 43N) reproduces geographic values returned by the Punjab BhuNaksha services from the native XY readings. This is a **bounded, offline consistency investigation** using previously captured samples; **not** a full province-wide datum audit or independent GPS/survey verification. No live Punjab requests or production changes were made.

Source evidence:
- [M1.2 BhuNaksha parcel/PNIU analysis](M1.2-BHUNAKSHA-CAPABILITY-CATALOG.md)
- [M1 native village extents](M1-VILLAGE-DIRECTORY-DISCOVERY.md)
- [M1.1 map alignment](M1.1-MAP-AVAILABILITY-ALIGNMENT.md)
- [M2A geographic WMS verification](M2A-NATIVE-MAP-VALIDATION.md)
- [M2B geographic extent/WMS verification](M2B-REGISTRY-VALIDATION.md)

## Reproducible method

Run `python -m pip install pyproj` and `python scripts/validate-bhunaksha-projection.py`. The check uses PROJ/pyproj `Transformer.from_crs("EPSG:32643", "EPSG:4326", always_xy=True)` plus a WGS84 ellipsoidal geodesic for discrepancy metrics. It compares the saved source PNIU centre pair and plot bounding box. Separately, it transforms the corners of the observed native village extents and compares those transformed envelopes with BhuNaksha `srs=4326` village extents. Native projected bounding boxes and geographic bounding boxes are *not directly corresponding ground-control points*; changing CRS can rotate the bounding envelope.

## Observations

For village Muzaffar Pur (`30352`, GIS code `0100101009030352`), plot `10//21`:

| Field | Native/recorded | BhuNaksha geographic | Calculated EPSG:32643 → EPSG:4326 |
| --- | --- | --- | --- |
| Plot centre | `(562596.0741, 3466430.1078)` | `(75.65796359, 31.33061405)` | `(75.65796358865596, 31.33061405329907)` |
| Plot bounding box | `(562562.5461, 3466399.9326, 562629.6021, 3466460.283)` | `(75.65760929, 31.33034000, 75.65831789, 31.33088810)` | `(75.65760929396714, 31.330340000871256, 75.65831788536717, 31.33088810478632)` |

Centre difference against rounded BhuNaksha source: **0.000388 m**. Parcel envelope maximum geographic edge-coordinate discrepancy: **0.000531 m**. These tiny residuals indicate mathematical consistency of *BhuNaksha's own two outputs*, NOT millimetre-level real-world accuracy.

Village extent plausibility checks, maximum respective transformed-envelope edge discrepancy:

| Village | Max edge difference | Interpretation |
| --- | ---: | --- |
| Muzaffar Pur `30352` | ~6.98 m | Broadly consistent; envelope rotation/geometry bounds can account for differences |
| Dhilwan `949176` | ~7.01 m | Broadly consistent; envelope-based metric is not a ground-registration error |
| Nanoharni `28011` | ~2.03 m | Broadly consistent; envelope-based metric is not a ground-registration error |

The above envelope comparisons **do not establish** that the village cadastral vertices align to within 2–7 metres on a satellite image. The values are differences between geometrically different envelopes, not corresponding boundary points. Our previous evidence shows WMS 1.1.1 `SRS=EPSG:4326` already renders visible cadastral pixels in all three sample villages.

## Findings

1. **High-confidence source-internal consistency**: EPSG:32643 accurately reproduces BhuNaksha's PNIU centre and plot viewing-envelope for one Jalandhar parcel.
2. **Additional spatial plausibility**: native and geographic extent metadata for three villages are compatible with the same transformation.
3. **Not yet proven**: the *complete WKT parcel polygon* has not been directly compared vertex-by-vertex with a BhuNaksha geographic parcel highlight; sampling is insufficient to claim every Punjab village uses the same native CRS.
4. **Not yet proven**: independent positional accuracy on the ground, legal boundary location, georeferencing error, or smartphone/RTK-GNSS field alignment.
5. **Provider dependency**: live Punjab service requests were not possible in this execution environment; checks use repository-captured source evidence.

## Next validation gates (research only, not app feature approval)

1. Obtain a redacted real `getPlotInfo.the_geom` WKT and a corresponding BhuNaksha geographic map/plot-highlight response for the **same** parcel; transform all polygon vertices with EPSG:32643 and visually/numerically compare to official WMS overlay.
2. Capture multiple PNIU native→geographic point pairs from villages in differing districts (including the edges of Punjab), verify residuals and investigate any alternative CRS/datum.
3. If seeking on-ground accuracy, obtain **independently surveyed** common points (or verified RTK GNSS control) and compute actual horizontal residuals to cadastral points. Field corners and satellite features alone should not be assumed legal cadastral control.
4. Only after validation, add a tested coordinate-transform adapter and optional satellite/GPS overlay behind a separately approved milestone. Preserve the existing M0 native WMS and M2B native mapping behavior in the meantime.

## Product implication

For the Kisaan map, preserve Punjab BhuNaksha as the primary cadastral source. Native X/Y and geographic longitude/latitude can be coordinated through a projection; their numeric values do not need to match. Clearly label source-internal transformation agreement separately from actual ground accuracy. The current source's provisional-information disclaimer continues to apply.
