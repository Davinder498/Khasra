#!/usr/bin/env python3
"""Offline BhuNaksha coordinate consistency check; NOT a ground survey.

Usage:
  python -m pip install pyproj
  python scripts/validate-bhunaksha-projection.py

Inputs: already-captured BhuNaksha M1/M1.2/M2A/M2B research evidence.
No web requests, ownership records, database writes, or app modifications.
"""
from pyproj import Geod, Transformer

transformer = Transformer.from_crs("EPSG:32643", "EPSG:4326", always_xy=True)
geod = Geod(ellps="WGS84")

# Sampled Jalandhar plot: village 30352, khasra 10//21.
plot_native_centre = (562596.0741, 3466430.1078)
plot_geo_centre = (75.65796359, 31.33061405)
plot_native_bbox = (562562.5461, 3466399.9326, 562629.6021, 3466460.283)
plot_geo_bbox = (75.65760929, 31.33034000, 75.65831789, 31.33088810)

# Native srs=0 vs geographic srs=4326 extents in separate BhuNaksha responses.
village_extents = {
    "Muzaffar Pur / 30352": (
        (562190.2475, 3465895.3367, 563120.5071, 3467148.9275),
        (75.65373549295542, 31.325800158692708, 75.66344794051291, 31.337084648664884),
    ),
    "Dhilwan / 949176": (
        (560184.2679, 3463876.9931, 562000.2258, 3465427.971),
        (75.632500963101, 31.30761724533574, 75.65157135943515, 31.32163675530372),
    ),
    "Nanoharni / 28011": (
        (516238.1861, 3535620.153, 517758.7341, 3537200.9926),
        (75.17184189347017, 31.956417233638447, 75.18793049251077, 31.97068918680263),
    ),
}


def distance_metres(a, b):
    return geod.inv(a[0], a[1], b[0], b[1])[2]


def transformed_bbox(native_bbox):
    xmin, ymin, xmax, ymax = native_bbox
    corners = [transformer.transform(x, y) for x in (xmin, xmax) for y in (ymin, ymax)]
    return (
        min(lon for lon, lat in corners),
        min(lat for lon, lat in corners),
        max(lon for lon, lat in corners),
        max(lat for lon, lat in corners),
    )


def extent_edge_diffs_m(a, b):
    lon_mid = (a[0] + a[2] + b[0] + b[2]) / 4
    lat_mid = (a[1] + a[3] + b[1] + b[3]) / 4
    return [
        distance_metres((a[0], lat_mid), (b[0], lat_mid)),
        distance_metres((lon_mid, a[1]), (lon_mid, b[1])),
        distance_metres((a[2], lat_mid), (b[2], lat_mid)),
        distance_metres((lon_mid, a[3]), (lon_mid, b[3])),
    ]


if __name__ == "__main__":
    centre = transformer.transform(*plot_native_centre)
    centre_diff = distance_metres(centre, plot_geo_centre)
    bbox_diff = max(extent_edge_diffs_m(transformed_bbox(plot_native_bbox), plot_geo_bbox))
    print(f"Parcel centre consistency: {centre_diff:.6f} m")
    print(f"Parcel bbox consistency:   {bbox_diff:.6f} m")
    assert centre_diff < 0.01 and bbox_diff < 0.01

    for name, (native, geographic) in village_extents.items():
        # Comparing independently produced coordinate-aligned bounding rectangles
        # is ONLY a broad plausibility check, not an alignment/ground-error metric.
        diff = max(extent_edge_diffs_m(transformed_bbox(native), geographic))
        print(f"{name} village envelope edge difference: {diff:.2f} m")
        assert diff < 25

    print("PASS: observed source outputs are consistent with EPSG:32643.")
    print("NOT PROVEN: full polygon overlay, all villages, survey/GPS accuracy.")
