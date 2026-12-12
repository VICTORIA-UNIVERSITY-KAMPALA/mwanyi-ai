from __future__ import annotations

import csv
import hashlib
import io
import json
import zipfile
from dataclasses import replace
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.services.eudr_pack import (
    STUB_WARNING,
    CustodyRow,
    PackFarmer,
    PackLot,
    PackPlot,
    PackRefused,
    build_evidence_pack,
)

ISSUED = datetime(2026, 12, 1, 9, 30, 0, tzinfo=UTC)
NATIONAL_ID = "CM90012345ABCD"
PHONE = "+256700000001"

LOT = PackLot(
    lot_code="EXP-001",
    stage="export_container",
    coffee_form="green",
    eudr_stream="eudr_segregated",
    status="closed",
    input_weight_kg=Decimal("1000"),
    output_weight_kg=Decimal("980.5"),
    org_name="Mbale Coffee",
)
POLYGON = {
    "type": "Polygon",
    "coordinates": [
        [[34.1234567, 1.0], [34.1244567, 1.0], [34.1244567, 1.001], [34.1234567, 1.001], [34.1234567, 1.0]]
    ],
}
PLOTS = [
    PackPlot(
        plot_id="plot-b",
        farmer_id="farmer-1",
        producer_name="Nambozo Grace",
        production_place="Hill plot",
        geometry=POLYGON,
        area_hectares=Decimal("1.2345"),
        risk_status="low_risk",
        screening_provider="whisp",
        screening_dataset_version="v3",
        screening_result="low_risk",
        screening_checked_at="2026-11-20T10:00:00+00:00",
    ),
    PackPlot(
        plot_id="plot-a",
        farmer_id="farmer-2",
        producer_name="Wamala John",
        production_place="Home garden",
        geometry={"type": "Point", "coordinates": [34.20000049, 1.10000051]},
        area_hectares=Decimal("0.8000"),
        risk_status="low_risk",
        screening_provider="whisp",
        screening_dataset_version="v3",
        screening_result="needs_review",
        screening_checked_at="2026-11-21T10:00:00+00:00",
        reviewed=True,
        review_note="Shade trees, checked on site.",
    ),
]
FARMERS = [
    PackFarmer(
        "farmer-1", "Nambozo Grace", "MAAIF-1", "customary", True, True, "v1", "2026-11-01T08:00:00+00:00"
    ),
    PackFarmer("farmer-2", "Wamala John", None, "owned", None, True, "v1", "2026-11-02T08:00:00+00:00"),
]
CUSTODY = [
    CustodyRow("receipt", "MBL-7K2Q", "COL-1", Decimal("600"), "kiboko", "eudr_segregated",
               "2026-11-25T07:00:00+00:00", "farmer-1", "plot-b"),
    CustodyRow("receipt", "MBL-9XYZ", "COL-1", Decimal("400"), "kiboko", "eudr_segregated",
               "2026-11-25T08:00:00+00:00", "farmer-2", "plot-a"),
    CustodyRow("lot_transfer", "COL-1", "EXP-001", Decimal("1000"), "kiboko", "eudr_segregated",
               "2026-11-28T08:00:00+00:00"),
]  # fmt: skip


def build(lot=LOT, plots=PLOTS, farmers=FARMERS, custody=CUSTODY):
    return build_evidence_pack(lot, plots, farmers, custody, ISSUED)


def unzip(pack) -> dict[str, bytes]:
    with zipfile.ZipFile(io.BytesIO(pack.zip_bytes)) as zf:
        assert zf.testzip() is None
        return {name: zf.read(name) for name in zf.namelist()}


def test_pack_contains_exactly_the_five_files():
    files = unzip(build())
    assert sorted(files) == [
        "chain_of_custody.csv",
        "legality.csv",
        "manifest.json",
        "plots.geojson",
        "screening_report.json",
    ]


def test_manifest_hashes_match_the_files():
    pack = build()
    files = unzip(pack)
    manifest = json.loads(files["manifest.json"])
    listed = {f["name"]: f for f in manifest["files"]}
    assert sorted(listed) == [
        "chain_of_custody.csv",
        "legality.csv",
        "plots.geojson",
        "screening_report.json",
    ]
    for name, entry in listed.items():
        assert entry["sha256"] == hashlib.sha256(files[name]).hexdigest()
        assert entry["bytes"] == len(files[name])
    assert pack.manifest_sha256 == hashlib.sha256(files["manifest.json"]).hexdigest()
    assert manifest == pack.manifest


def test_manifest_describes_the_lot():
    manifest = build().manifest
    assert manifest["lot"]["lot_code"] == "EXP-001"
    assert manifest["lot"]["eudr_stream"] == "eudr_segregated"
    assert manifest["lot"]["output_weight_kg"] == "980.50"
    assert manifest["plot_count"] == 2
    assert manifest["issued_at"] == "2026-12-01T09:30:00+00:00"
    assert manifest["warnings"] == []


def test_pack_totals():
    pack = build()
    assert pack.plot_count == 2
    assert pack.total_weight_kg == Decimal("980.5")
    assert build(lot=replace(LOT, status="shipped")).plot_count == 2


def test_build_is_deterministic():
    assert build().zip_bytes == build().zip_bytes
    assert build().manifest_sha256 == build(plots=PLOTS[::-1], custody=CUSTODY[::-1]).manifest_sha256


def test_geojson_follows_the_eu_file_description():
    geojson = json.loads(unzip(build())["plots.geojson"])
    assert geojson["type"] == "FeatureCollection"
    assert len(geojson["features"]) == 2
    point = next(f for f in geojson["features"] if f["geometry"]["type"] == "Point")
    polygon = next(f for f in geojson["features"] if f["geometry"]["type"] == "Polygon")

    for feature in (point, polygon):
        assert feature["type"] == "Feature"
        assert feature["properties"]["ProducerCountry"] == "UG"
    assert point["properties"] == {
        "ProducerName": "Wamala John",
        "ProducerCountry": "UG",
        "ProductionPlace": "Home garden",
        "Area": 0.8,  # hectares, point plots only
    }
    assert polygon["properties"] == {
        "ProducerName": "Nambozo Grace",
        "ProducerCountry": "UG",
        "ProductionPlace": "Hill plot",
    }
    assert point["geometry"]["coordinates"] == [34.2, 1.100001]
    ring = polygon["geometry"]["coordinates"][0]
    assert ring[0] == [34.123457, 1.0] and ring[0] == ring[-1]
    for lon, lat in ring:
        assert round(lon, 6) == lon and round(lat, 6) == lat


def test_chain_of_custody_lists_every_receipt_and_transfer():
    rows = list(csv.DictReader(io.StringIO(unzip(build())["chain_of_custody.csv"].decode())))
    assert len(rows) == 3
    assert {r["source_code"] for r in rows} == {"MBL-7K2Q", "MBL-9XYZ", "COL-1"}
    receipt = next(r for r in rows if r["source_code"] == "MBL-7K2Q")
    assert receipt["kind"] == "receipt" and receipt["into_lot_code"] == "COL-1"
    assert receipt["weight_kg"] == "600.00" and receipt["plot_id"] == "plot-b"
    transfer = next(r for r in rows if r["kind"] == "lot_transfer")
    assert transfer["into_lot_code"] == "EXP-001" and transfer["weight_kg"] == "1000.00"
    assert all(r["eudr_stream"] == "eudr_segregated" for r in rows)


def test_screening_report_has_provider_version_and_result_per_plot():
    report = json.loads(unzip(build())["screening_report.json"])
    assert [p["plot_id"] for p in report["plots"]] == ["plot-a", "plot-b"]
    a = report["plots"][0]
    assert a["provider"] == "whisp" and a["dataset_version"] == "v3" and a["result"] == "needs_review"
    assert a["reviewed_by_person"] is True and a["review_note"] == "Shade trees, checked on site."
    assert "not a legal finding" in report["note"]
    assert report["warnings"] == []


def test_legality_csv_has_checklist_answers_per_farmer():
    rows = list(csv.DictReader(io.StringIO(unzip(build())["legality.csv"].decode())))
    assert [r["farmer_id"] for r in rows] == ["farmer-1", "farmer-2"]
    assert rows[0]["land_tenure"] == "customary"
    assert rows[0]["labour_declaration_no_forced_or_child_labour"] == "yes"
    assert rows[1]["labour_declaration_no_forced_or_child_labour"] == ""
    assert rows[0]["consent_granted"] == "yes" and rows[0]["consent_text_version"] == "v1"


def test_pack_data_model_has_no_field_for_national_id_or_phone():
    # The builder cannot leak what it is never given.
    for cls in (PackPlot, PackFarmer, CustodyRow, PackLot):
        names = set(cls.__dataclass_fields__)
        assert not {n for n in names if "national" in n or "phone" in n}
    blob = b"".join(unzip(build()).values())
    assert NATIONAL_ID.encode() not in blob and PHONE.encode() not in blob


def test_stub_screening_is_labelled_as_not_evidence():
    plots = [replace(PLOTS[0], screening_provider="stub"), PLOTS[1]]
    files = unzip(build(plots=plots))
    assert json.loads(files["manifest.json"])["warnings"] == [STUB_WARNING]
    assert json.loads(files["screening_report.json"])["warnings"] == [STUB_WARNING]


# --- refusals ---------------------------------------------------------------


def test_refused_for_a_conventional_lot():
    with pytest.raises(PackRefused, match="conventional stream"):
        build(lot=replace(LOT, eudr_stream="conventional"))


def test_refused_for_an_open_lot():
    with pytest.raises(PackRefused, match="still open"):
        build(lot=replace(LOT, status="open"))


def test_refused_when_lineage_holds_a_conventional_input():
    custody = [*CUSTODY[:2], replace(CUSTODY[2], eudr_stream="conventional")]
    with pytest.raises(PackRefused, match="conventional inputs in its lineage: COL-1"):
        build(custody=custody)


@pytest.mark.parametrize("risk", ["not_screened", "needs_review", "high_risk"])
def test_refused_when_a_plot_is_no_longer_low_risk(risk):
    with pytest.raises(PackRefused, match="no longer 'low_risk': plot-a"):
        build(plots=[PLOTS[0], replace(PLOTS[1], risk_status=risk)])


def test_refused_without_plots_or_inputs():
    with pytest.raises(PackRefused, match="no mapped plots"):
        build(plots=[])
    with pytest.raises(PackRefused, match="no inputs"):
        build(custody=[])


def test_refused_when_a_receipt_has_no_plot():
    with pytest.raises(PackRefused, match="have no plot: MBL-7K2Q"):
        build(custody=[replace(CUSTODY[0], plot_id=""), *CUSTODY[1:]])


def test_refused_for_an_unsupported_geometry():
    bad = replace(PLOTS[0], geometry={"type": "LineString", "coordinates": [[34.1, 1.0], [34.2, 1.0]]})
    with pytest.raises(PackRefused, match="unsupported geometry"):
        build(plots=[bad, PLOTS[1]])


def test_refused_when_overlap_or_withdrawn_consent_or_stub_disallowed():
    with pytest.raises(PackRefused, match="unresolved overlaps"):
        build(plots=[replace(PLOTS[0], overlap_flag=True), PLOTS[1]])
    with pytest.raises(PackRefused, match="withdrawn or missing consent"):
        build(farmers=[replace(FARMERS[0], consent_granted=False), FARMERS[1]])
    stub_plots = [replace(PLOTS[0], screening_provider="stub"), PLOTS[1]]
    with pytest.raises(PackRefused, match="lack real deforestation screening evidence"):
        build_evidence_pack(LOT, stub_plots, FARMERS, CUSTODY, ISSUED, allow_stub_screening=False)


def test_csv_formula_injection_is_neutralized_and_art9_metadata_present():
    evil_farmers = [replace(FARMERS[0], full_name="=CMD|' /C calc'!A0"), FARMERS[1]]
    pack = build(
        lot=replace(LOT, country_code="UG", maaif_license_no="LIC-99"),
        farmers=evil_farmers,
    )
    files = unzip(pack)
    rows = list(csv.DictReader(io.StringIO(files["legality.csv"].decode())))
    assert rows[0]["producer_name"].startswith("'")
    assert pack.manifest["commodity_hs_code"] == "0901"
    assert pack.manifest["deforestation_cutoff_date"] == "2020-12-31"
    assert pack.manifest["country_code"] == "UG"
    assert pack.manifest["maaif_license_no"] == "LIC-99"
