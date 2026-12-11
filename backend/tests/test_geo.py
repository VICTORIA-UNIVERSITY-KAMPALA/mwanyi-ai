from __future__ import annotations

import pytest
from pyproj import Geod

from app.services.geo import (
    geodesic_area_hectares,
    overlap_share,
    plots_overlap,
    validate_plot,
)

GEOD = Geod(ellps="WGS84")
LON, LAT = 32.5, 0.3  # central Uganda


def square(side_m: float, lon: float = LON, lat: float = LAT) -> dict:
    """A square with geodesically exact sides, south-west corner at (lon, lat)."""
    lon_e, lat_e, _ = GEOD.fwd(lon, lat, 90, side_m)
    lon_ne, lat_ne, _ = GEOD.fwd(lon_e, lat_e, 0, side_m)
    lon_n, lat_n, _ = GEOD.fwd(lon, lat, 0, side_m)
    ring = [[lon, lat], [lon_e, lat_e], [lon_ne, lat_ne], [lon_n, lat_n], [lon, lat]]
    return {"type": "Polygon", "coordinates": [ring]}


def point(lon: float = LON, lat: float = LAT) -> dict:
    return {"type": "Point", "coordinates": [lon, lat]}


# --- geometry type ----------------------------------------------------------


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "LineString", "coordinates": [[32.5, 0.3], [32.6, 0.3]]},
        {"type": "MultiPolygon", "coordinates": [square(100)["coordinates"]]},
        {"type": "GeometryCollection", "geometries": []},
        {"coordinates": [32.5, 0.3]},
        "POINT(32.5 0.3)",
        None,
    ],
)
def test_only_point_or_polygon(geometry):
    result = validate_plot(geometry, declared_area_ha=1)
    assert not result.ok
    assert result.errors == ["Plot geometry must be a Point or a Polygon."]


@pytest.mark.parametrize(
    "geometry",
    [
        {"type": "Point", "coordinates": []},
        {"type": "Point", "coordinates": ["east", "north"]},
        {"type": "Point", "coordinates": [float("nan"), 0.3]},
        {"type": "Polygon", "coordinates": []},
        {"type": "Polygon", "coordinates": [[[32.5, 0.3], [32.5]]]},
        {"type": "Polygon"},
    ],
)
def test_malformed_geometry(geometry):
    result = validate_plot(geometry, declared_area_ha=1)
    assert not result.ok
    assert result.errors == ["Plot geometry is malformed."]


def test_polygon_needs_three_distinct_corners():
    line = {"type": "Polygon", "coordinates": [[[32.5, 0.3], [32.501, 0.3], [32.5, 0.3]]]}
    result = validate_plot(line)
    assert not result.ok
    assert "three different corner points" in result.errors[0]


# --- validity and repair ----------------------------------------------------


def test_self_intersecting_polygon_is_rejected():
    bow_tie = {
        "type": "Polygon",
        "coordinates": [[[32.5, 0.3], [32.501, 0.301], [32.501, 0.3], [32.5, 0.301], [32.5, 0.3]]],
    }
    result = validate_plot(bow_tie)
    assert not result.ok
    assert "crosses itself" in result.errors[0]
    assert result.geometry is None


def test_small_closing_loop_is_repaired():
    # A walked square whose last leg overshoots the start and crosses the first edge:
    # a sliver far below one percent of the plot. Safe to drop.
    ring = [[32.5, 0.3], [32.501, 0.3], [32.501, 0.301], [32.5, 0.301], [32.50001, 0.29999], [32.5, 0.3]]
    result = validate_plot({"type": "Polygon", "coordinates": [ring]})
    assert result.ok, result.errors
    assert result.repaired
    assert "repaired" in " ".join(result.warnings)
    assert result.geom_type == "Polygon"
    assert result.area_hectares == pytest.approx(geodesic_area_hectares(result.geometry), abs=1e-4)
    assert validate_plot(result.geometry).repaired is False  # the output is clean


def test_unclosed_ring_is_closed_and_duplicates_dropped():
    ring = square(100)["coordinates"][0]
    opened = [ring[0], ring[0], *ring[1:-1]]
    result = validate_plot({"type": "Polygon", "coordinates": [opened]})
    assert result.ok
    out = result.geometry["coordinates"][0]
    assert out[0] == out[-1]
    assert len(out) == 5


def test_clockwise_ring_is_reoriented():
    ring = square(100)["coordinates"][0]
    cw = validate_plot({"type": "Polygon", "coordinates": [ring[::-1]]})
    ccw = validate_plot({"type": "Polygon", "coordinates": [ring]})
    assert cw.ok and ccw.ok
    assert cw.area_hectares == ccw.area_hectares
    assert geodesic_area_signed(cw.geometry) > 0


def geodesic_area_signed(geometry: dict) -> float:
    lons, lats = zip(*geometry["coordinates"][0], strict=True)
    return GEOD.polygon_area_perimeter(lons, lats)[0]


# --- area -------------------------------------------------------------------


@pytest.mark.parametrize(("side_m", "hectares"), [(100, 1.0), (200, 4.0), (500, 25.0)])
def test_area_of_a_known_square(side_m, hectares):
    result = validate_plot(square(side_m))
    assert result.ok
    # Six-decimal rounding moves a corner by up to about 0.06 m.
    assert result.area_hectares == pytest.approx(hectares, rel=5e-3)


def test_declared_area_far_from_measured_warns():
    result = validate_plot(square(100), declared_area_ha=2.0)
    assert result.ok
    assert any("differs from the declared" in w for w in result.warnings)
    assert result.area_hectares == pytest.approx(1.0, rel=5e-3)  # the measured area wins


def test_tiny_polygon_is_rejected():
    result = validate_plot(square(0.5))
    assert not result.ok


# --- the 4 ha rule ----------------------------------------------------------


def test_point_below_4ha_is_accepted_with_declared_area():
    result = validate_plot(point(), declared_area_ha=3.99)
    assert result.ok
    assert result.geom_type == "Point"
    assert result.area_hectares == 3.99


@pytest.mark.parametrize("declared", [4.0, 4.01, 25])
def test_point_at_or_above_4ha_is_rejected(declared):
    result = validate_plot(point(), declared_area_ha=declared)
    assert not result.ok
    assert "only below 4 ha" in result.errors[0]


@pytest.mark.parametrize("declared", [None, 0, -1, float("nan")])
def test_point_needs_a_declared_area(declared):
    result = validate_plot(point(), declared_area_ha=declared)
    assert not result.ok
    assert "declared area" in result.errors[0]


def test_polygon_above_4ha_is_accepted():
    result = validate_plot(square(250))
    assert result.ok
    assert result.area_hectares > 4


# --- bounds -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("lon", "lat"),
    [
        (36.82, -1.29),  # Nairobi
        (30.06, -1.95),  # Kigali
        (0.3, 32.5),  # latitude and longitude swapped
        (-32.5, 0.3),
    ],
)
def test_outside_uganda(lon, lat):
    result = validate_plot(point(lon, lat), declared_area_ha=1)
    assert not result.ok
    assert result.errors == ["Plot is outside Uganda."]


def test_polygon_partly_outside_uganda():
    result = validate_plot(square(500, lon=35.099, lat=1.0))
    assert not result.ok
    assert result.errors == ["Plot is outside Uganda."]


@pytest.mark.parametrize(("lon", "lat"), [(181, 0.3), (32.5, 91), (-200, -100)])
def test_outside_wgs84_bounds(lon, lat):
    result = validate_plot(point(lon, lat), declared_area_ha=1)
    assert not result.ok
    assert "WGS-84" in result.errors[0]


# --- precision --------------------------------------------------------------


def test_coordinates_are_rounded_to_six_decimals():
    result = validate_plot(point(32.123456789, 0.987654321), declared_area_ha=1)
    assert result.geometry == {"type": "Point", "coordinates": [32.123457, 0.987654]}
    poly = validate_plot(square(100, lon=32.1234567891))
    for lon, lat in poly.geometry["coordinates"][0]:
        assert round(lon, 6) == lon and round(lat, 6) == lat


def test_altitude_is_dropped():
    result = validate_plot({"type": "Point", "coordinates": [32.5, 0.3, 1200.0]}, declared_area_ha=1)
    assert result.geometry["coordinates"] == [32.5, 0.3]


# --- GPS accuracy -----------------------------------------------------------


@pytest.mark.parametrize("accuracy", [None, 0, 3.5, 10.0])
def test_good_accuracy_is_silent(accuracy):
    result = validate_plot(square(100), accuracy_m=accuracy)
    assert result.ok and result.warnings == []


@pytest.mark.parametrize("accuracy", [10.1, 15, 20.0])
def test_accuracy_above_10m_warns(accuracy):
    result = validate_plot(square(100), accuracy_m=accuracy)
    assert result.ok
    assert len(result.warnings) == 1 and "worse than 10 m" in result.warnings[0]


@pytest.mark.parametrize("accuracy", [20.1, 50, 1000])
def test_accuracy_above_20m_is_rejected(accuracy):
    result = validate_plot(square(100), accuracy_m=accuracy)
    assert not result.ok
    assert "worse than 20 m" in result.errors[0]


def test_nonsense_accuracy_is_rejected():
    assert not validate_plot(square(100), accuracy_m=-1).ok
    assert not validate_plot(square(100), accuracy_m=float("inf")).ok


# --- overlap ----------------------------------------------------------------


def test_overlapping_polygons():
    a = validate_plot(square(100)).geometry
    b = validate_plot(square(100, lon=LON + 0.00045)).geometry  # shifted about half a side east
    assert 0.4 < overlap_share(a, b) < 0.6
    assert plots_overlap(a, b)
    assert plots_overlap(b, a)


def test_identical_polygons_overlap_fully():
    a = validate_plot(square(100)).geometry
    assert overlap_share(a, a) == pytest.approx(1.0)


def test_small_plot_inside_a_large_one():
    big = validate_plot(square(300)).geometry
    small = validate_plot(square(50, lon=LON + 0.001, lat=LAT + 0.001)).geometry
    assert overlap_share(big, small) == pytest.approx(1.0)


def test_neighbours_sharing_a_boundary_do_not_overlap():
    a = validate_plot(square(100)).geometry
    east_edge = a["coordinates"][0][1][0]
    b = validate_plot(square(100, lon=east_edge)).geometry
    assert overlap_share(a, b) < 0.02
    assert not plots_overlap(a, b)


def test_distant_polygons_do_not_overlap():
    a = validate_plot(square(100)).geometry
    b = validate_plot(square(100, lon=LON + 0.01)).geometry
    assert overlap_share(a, b) == 0
    assert not plots_overlap(a, b)


def test_point_inside_and_outside_a_polygon():
    poly = validate_plot(square(100)).geometry
    inside = point(LON + 0.0004, LAT + 0.0004)
    outside = point(LON + 0.01, LAT)
    assert plots_overlap(poly, inside) and plots_overlap(inside, poly)
    assert not plots_overlap(poly, outside)


def test_points_overlap_only_at_the_same_position():
    assert plots_overlap(point(), point())
    assert plots_overlap(point(32.5000001, 0.3), point(32.5, 0.3))  # same at six decimals
    assert not plots_overlap(point(), point(LON + 0.0001, LAT))


def test_point_rounding_up_to_4ha_is_rejected():
    result = validate_plot(point(), declared_area_ha=3.99999)
    assert not result.ok
    assert "only below 4 ha" in result.errors[0]


def test_polygon_vertex_cap_and_non_list_coords_and_nan_declared():
    huge_ring = [[LON + (i % 50) * 1e-5, LAT + (i // 50) * 1e-5] for i in range(2100)]
    huge_ring.append(huge_ring[0])
    assert not validate_plot({"type": "Polygon", "coordinates": [huge_ring]}).ok
    assert not validate_plot({"type": "Point", "coordinates": "32"}).ok
    # Non-finite declared_area_ha on a polygon is ignored rather than crashing.
    poly_nan = validate_plot(square(100), declared_area_ha=float("nan"))
    assert poly_nan.ok and poly_nan.warnings == []
