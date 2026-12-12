"""Plot geometry validation. Pure functions: plain GeoJSON dicts in, plain data out.

Rules (docs/FEATURES.md feature 1, docs/TECH_STACK.md schema v2):
- Point or Polygon only, WGS-84, inside a Uganda bounding box.
- Polygon required at 4 ha and above. A point carries a declared area below 4 ha.
- Coordinates rounded to six decimals (EU Information System file description).
- Capture accuracy: warn above 10 m, refuse above 20 m.
- Invalid polygons are repaired only where that is safe, otherwise refused.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import shapely
from pyproj import Geod
from shapely.geometry import Point, Polygon, shape
from shapely.geometry.polygon import orient

# lon_min, lat_min, lon_max, lat_max. A box, not the border: it catches swapped
# coordinates and wrong-country captures, not plots a few metres over the line.
UGANDA_BBOX = (29.5, -1.5, 35.1, 4.3)
POLYGON_REQUIRED_HA = 4.0
ACCURACY_WARN_M = 10.0
ACCURACY_REJECT_M = 20.0
COORD_DECIMALS = 6
MIN_AREA_HA = 0.0001  # NUMERIC(8,4) and CHECK (area_hectares > 0)
MAX_AREA_HA = 9999.9999
MAX_RINGS = 20
MAX_VERTICES = 2000
# A repair may drop slivers (GPS jitter where the walk closes) only if the main
# part keeps at least this share of the repaired area.
SAFE_REPAIR_MIN_SHARE = 0.99
DECLARED_AREA_TOLERANCE = 0.20

_GEOD = Geod(ellps="WGS84")


@dataclass
class PlotValidation:
    ok: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    geometry: dict[str, Any] | None = None  # cleaned GeoJSON, 6 decimals
    geom_type: str | None = None  # "Point" | "Polygon"
    area_hectares: float | None = None
    repaired: bool = False


def _position(raw: Any) -> tuple[float, float]:
    if not isinstance(raw, (list, tuple)) or len(raw) < 2:
        raise ValueError("position must be a [lon, lat] pair")
    lon, lat = float(raw[0]), float(raw[1])  # any Z value is dropped
    if not (math.isfinite(lon) and math.isfinite(lat)):
        raise ValueError("non-finite coordinate")
    return round(lon, COORD_DECIMALS), round(lat, COORD_DECIMALS)


def _ring(raw: Any) -> list[tuple[float, float]]:
    if not isinstance(raw, (list, tuple)):
        raise ValueError("ring must be a list of positions")
    if len(raw) > MAX_VERTICES:
        raise ValueError("too many vertices")
    out: list[tuple[float, float]] = []
    for pos in raw:
        p = _position(pos)
        if not out or out[-1] != p:
            out.append(p)
    if out and out[0] != out[-1]:
        out.append(out[0])
    return out


def _check_bounds(positions: list[tuple[float, float]], errors: list[str]) -> None:
    if any(not (-180 <= lon <= 180 and -90 <= lat <= 90) for lon, lat in positions):
        errors.append("Coordinates are outside WGS-84 bounds (longitude -180..180, latitude -90..90).")
        return
    lon_min, lat_min, lon_max, lat_max = UGANDA_BBOX
    if any(not (lon_min <= lon <= lon_max and lat_min <= lat <= lat_max) for lon, lat in positions):
        errors.append("Plot is outside Uganda.")


def _round_polygon(poly: Polygon) -> Polygon:
    shell = _ring(list(poly.exterior.coords))
    holes = [_ring(list(ring.coords)) for ring in poly.interiors]
    return Polygon(shell, [h for h in holes if len(h) >= 4])


def _polygon_parts(geom: Any) -> list[Polygon]:
    if isinstance(geom, Polygon):
        return [] if geom.is_empty else [geom]
    return [p for g in getattr(geom, "geoms", []) for p in _polygon_parts(g)]


def _repair(poly: Polygon) -> Polygon | None:
    """Return a valid polygon if the repair is safe, else None."""
    valid = shapely.make_valid(poly)
    parts = _polygon_parts(valid)
    if not parts:
        return None
    total = sum(p.area for p in parts)
    main = max(parts, key=lambda p: p.area)
    if total <= 0 or main.area / total < SAFE_REPAIR_MIN_SHARE:
        return None
    # Reject repairs where an exterior ring collapsed and an unrelated hole became the main part.
    shell_only = Polygon(poly.exterior)
    shell_parts = _polygon_parts(shapely.make_valid(shell_only))
    shell_area = sum(p.area for p in shell_parts)
    if shell_area > 0 and main.area > shell_area * 1.01:
        return None
    try:
        main = _round_polygon(main)
    except ValueError:
        # Repair can add intersection vertices beyond the ring limit.
        return None
    return main if main.is_valid and not main.is_empty else None


def geodesic_area_hectares(geometry: dict[str, Any]) -> float:
    """Geodesic area on the WGS-84 ellipsoid, in hectares. 0.0 for a Point."""
    geom = shape(geometry)
    if not isinstance(geom, Polygon):
        return 0.0
    area_m2, _perimeter = _GEOD.geometry_area_perimeter(geom)
    return abs(area_m2) / 10_000.0


def to_geojson(geom: Point | Polygon) -> dict[str, Any]:
    if isinstance(geom, Point):
        return {
            "type": "Point",
            "coordinates": [round(geom.x, COORD_DECIMALS), round(geom.y, COORD_DECIMALS)],
        }
    rings = [geom.exterior, *geom.interiors]
    return {
        "type": "Polygon",
        "coordinates": [
            [[round(x, COORD_DECIMALS), round(y, COORD_DECIMALS)] for x, y, *_ in ring.coords]
            for ring in rings
        ],
    }


def check_accuracy(accuracy_m: float | None) -> tuple[list[str], list[str]]:
    """Return (errors, warnings) for a GPS accuracy reading in metres."""
    errors: list[str] = []
    warnings: list[str] = []
    if accuracy_m is None:
        return errors, warnings
    if not math.isfinite(accuracy_m) or accuracy_m < 0:
        errors.append("GPS accuracy must be a positive number of metres.")
    elif accuracy_m > ACCURACY_REJECT_M:
        errors.append(
            f"GPS accuracy {accuracy_m:.1f} m is worse than {ACCURACY_REJECT_M:.0f} m. Capture it again."
        )
    elif accuracy_m > ACCURACY_WARN_M:
        warnings.append(f"GPS accuracy {accuracy_m:.1f} m is worse than {ACCURACY_WARN_M:.0f} m.")
    return errors, warnings


def validate_plot(
    geometry: Any,
    declared_area_ha: float | None = None,
    accuracy_m: float | None = None,
) -> PlotValidation:
    errors, warnings = check_accuracy(accuracy_m)

    def fail() -> PlotValidation:
        return PlotValidation(ok=False, errors=errors, warnings=warnings)

    if not isinstance(geometry, dict) or geometry.get("type") not in ("Point", "Polygon"):
        errors.append("Plot geometry must be a Point or a Polygon.")
        return fail()
    geom_type = geometry["type"]

    try:
        coords = geometry["coordinates"]
        if geom_type == "Point":
            point = _position(coords)
            positions = [point]
            rings: list[list[tuple[float, float]]] = []
        else:
            if not isinstance(coords, (list, tuple)) or not coords or len(coords) > MAX_RINGS:
                raise ValueError("bad rings")
            rings = [_ring(r) for r in coords]
            positions = [p for r in rings for p in r]
            if len(positions) > MAX_VERTICES:
                errors.append(f"Polygon has too many points (limit {MAX_VERTICES}).")
                return fail()
    except (TypeError, ValueError, KeyError, IndexError):
        errors.append("Plot geometry is malformed.")
        return fail()

    _check_bounds(positions, errors)
    if errors:
        return fail()

    if geom_type == "Point":
        if declared_area_ha is None or not math.isfinite(declared_area_ha) or declared_area_ha <= 0:
            errors.append("A point plot needs a declared area in hectares.")
            return fail()
        area = round(declared_area_ha, 4)
        if area >= POLYGON_REQUIRED_HA:
            errors.append(
                "A single point is allowed only below 4 ha. Walk the boundary to capture a polygon."
            )
            return fail()
        if area < MIN_AREA_HA:
            errors.append("Declared area is too small.")
            return fail()
        return PlotValidation(
            ok=True,
            warnings=warnings,
            geometry=to_geojson(Point(point)),
            geom_type="Point",
            area_hectares=area,
        )

    if len(rings[0]) < 4 or any(len(r) < 4 for r in rings[1:]):
        errors.append("A polygon needs at least three different corner points.")
        return fail()

    repaired = False
    poly = Polygon(rings[0], rings[1:])
    if not poly.is_valid or poly.is_empty:
        fixed = _repair(poly)
        if fixed is None:
            errors.append(
                "The plot boundary crosses itself and cannot be repaired safely. Walk the boundary again."
            )
            return fail()
        poly, repaired = fixed, True
        warnings.append("The plot boundary was repaired by the server.")
    poly = orient(poly, sign=1.0)  # exterior counter-clockwise (RFC 7946)

    cleaned = to_geojson(poly)
    area = round(geodesic_area_hectares(cleaned), 4)
    if area < MIN_AREA_HA:
        errors.append("The plot area is too small to be a plot.")
        return fail()
    if area > MAX_AREA_HA:
        errors.append("The plot area is too large.")
        return fail()
    if declared_area_ha is not None and math.isfinite(declared_area_ha) and declared_area_ha > 0:
        if abs(area - declared_area_ha) / declared_area_ha > DECLARED_AREA_TOLERANCE:
            warnings.append(
                f"Measured area {area:.2f} ha differs from the declared {declared_area_ha:.2f} ha."
            )
    return PlotValidation(
        ok=True,
        warnings=warnings,
        geometry=cleaned,
        geom_type="Polygon",
        area_hectares=area,
        repaired=repaired,
    )


def overlap_share(a: dict[str, Any], b: dict[str, Any]) -> float:
    """Share of the smaller plot covered by the other. 0.0 to 1.0.

    Polygon with polygon: intersection area over the smaller area.
    Point with polygon: 1.0 if the point lies in the polygon.
    Point with point: 1.0 if they are the same position at six decimals.
    """
    ga, gb = shape(a), shape(b)
    if isinstance(ga, Polygon) and isinstance(gb, Polygon):
        smaller = min(ga.area, gb.area)
        if smaller <= 0:
            return 0.0
        return min(1.0, ga.intersection(gb).area / smaller)
    if isinstance(ga, Point) and isinstance(gb, Point):
        same = round(ga.x, COORD_DECIMALS) == round(gb.x, COORD_DECIMALS) and round(
            ga.y, COORD_DECIMALS
        ) == round(gb.y, COORD_DECIMALS)
        return 1.0 if same else 0.0
    point, poly = (ga, gb) if isinstance(ga, Point) else (gb, ga)
    return 1.0 if poly.covers(point) else 0.0


def plots_overlap(a: dict[str, Any], b: dict[str, Any], min_share: float = 0.02) -> bool:
    """True when two plots overlap by more than `min_share` of the smaller one.

    The threshold keeps neighbours that share a walked boundary from being flagged.
    """
    return overlap_share(a, b) > min_share
