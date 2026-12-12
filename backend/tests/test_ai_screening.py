from __future__ import annotations

import base64
import inspect
import json

import httpx
import pytest

from app.services import ai, screening
from app.services.ai import (
    ACTION_STEPS,
    REFER_MESSAGE,
    GeminiAI,
    StubAI,
    build_defect_prompt,
    build_diagnosis_prompt,
    filter_products,
    finalize_defect_scan,
    finalize_diagnosis,
    get_ai_engine,
    grade_disagreement,
)
from app.services.audit import scrub_detail
from app.services.screening import (
    StubScreener,
    WhispScreener,
    check_risk_review,
    get_screener,
    map_whisp_response,
    next_plot_status,
)

PHOTO = b"\xff\xd8 fake jpeg bytes"
RUST = {"condition": "coffee_leaf_rust", "severity": "moderate", "confidence": 0.9, "suggested_products": []}

# --- AI: schema validation --------------------------------------------------


def test_valid_defect_scan():
    raw = {
        "unripe_pct": 6,
        "black_pct": 2,
        "insect_damaged_pct": 1.5,
        "foreign_matter_pct": 0.5,
        "confidence": 0.8,
    }
    result = finalize_defect_scan(raw, "m")
    assert result.defects == {"unripe": 6, "black": 2, "insect_damaged": 1.5, "foreign_matter": 0.5}
    assert result.defect_pct == 10.0 and result.confidence == 0.8 and result.model == "m"
    assert "Advisory" in result.advisory


@pytest.mark.parametrize(
    "raw",
    [
        None,
        "not json",
        {},
        {"unripe_pct": 6, "black_pct": 2, "insect_damaged_pct": 1, "foreign_matter_pct": 1},  # no confidence
        {"unripe_pct": -1, "black_pct": 2, "insect_damaged_pct": 1, "foreign_matter_pct": 1, "confidence": 0.5},
        {"unripe_pct": 6, "black_pct": 2, "insect_damaged_pct": 1, "foreign_matter_pct": 1, "confidence": 1.5},
        {"unripe_pct": 60, "black_pct": 30, "insect_damaged_pct": 20, "foreign_matter_pct": 1, "confidence": 0.5},
        {"unripe_pct": 6, "black_pct": 2, "insect_damaged_pct": 1, "foreign_matter_pct": 1, "confidence": 0.5,
         "new_grade": "premium"},
    ],
)  # fmt: skip
def test_invalid_defect_scan_is_discarded(raw):
    assert finalize_defect_scan(raw, "m") is None


@pytest.mark.parametrize(
    "raw",
    [
        None,
        {"condition": "coffee_wilt", "severity": "low", "confidence": 0.9},
        {"condition": "coffee_leaf_rust", "severity": "severe", "confidence": 0.9},
        {"condition": "coffee_leaf_rust", "severity": "low", "confidence": 2},
        {"condition": "coffee_leaf_rust", "severity": "low"},
        {**RUST, "action_steps": ["Spray something"]},  # free text from the model is not accepted
    ],
)
def test_invalid_diagnosis_is_discarded(raw):
    assert finalize_diagnosis(raw, "m") is None


def test_contradictory_diagnosis_is_discarded_and_per_condition_products_scoped():
    assert finalize_diagnosis({"condition": "healthy", "severity": "high", "confidence": 0.9}, "m") is None
    assert (
        finalize_diagnosis({"condition": "coffee_leaf_rust", "severity": "none", "confidence": 0.9}, "m")
        is None
    )
    catalog = {"coffee_leaf_rust": ["Copper A"], "black_coffee_twig_borer": ["Neem Oil"]}
    res = finalize_diagnosis({**RUST, "suggested_products": ["Copper A", "Neem Oil"]}, "m", catalog)
    assert res is not None and res.products == ["Copper A"]
    assert "PPE" in res.recommendation_text


# --- AI: confidence threshold and products ----------------------------------


def test_confident_diagnosis_gets_fixed_action_steps():
    result = finalize_diagnosis(RUST, "m")
    assert result.condition == "coffee_leaf_rust" and not result.refer_to_agronomist
    assert result.action_steps == ACTION_STEPS["coffee_leaf_rust"]
    assert result.products == []
    assert "Advisory" in result.recommendation_text


@pytest.mark.parametrize(("confidence", "refer"), [(0.59, True), (0.6, False), (0.0, True), (1.0, False)])
def test_confidence_threshold(confidence, refer):
    result = finalize_diagnosis(
        {**RUST, "confidence": confidence, "suggested_products": ["Copper A"]}, "m", ["Copper A"]
    )
    assert result.refer_to_agronomist is refer
    if refer:
        assert result.action_steps == [REFER_MESSAGE] and result.products == []
    else:
        assert result.products == ["Copper A"]


def test_threshold_is_configurable():
    assert finalize_diagnosis({**RUST, "confidence": 0.7}, "m", threshold=0.8).refer_to_agronomist
    assert not finalize_diagnosis({**RUST, "confidence": 0.7}, "m", threshold=0.5).refer_to_agronomist


def test_unknown_condition_always_refers():
    raw = {"condition": "unknown", "severity": "none", "confidence": 0.99}
    assert finalize_diagnosis(raw, "m").action_steps == [REFER_MESSAGE]


def test_products_only_from_the_approved_list():
    raw = {**RUST, "suggested_products": ["copper a", "Mystery Killer 500", " Copper A ", "Neem Oil"]}
    assert finalize_diagnosis(raw, "m", ["Copper A", "Neem Oil"]).products == ["Copper A", "Neem Oil"]
    assert finalize_diagnosis(raw, "m", []).products == []  # no list yet: cultural measures only
    assert finalize_diagnosis(raw, "m").products == []


def test_healthy_plant_gets_no_products():
    raw = {"condition": "healthy", "severity": "none", "confidence": 0.9, "suggested_products": ["Copper A"]}
    assert finalize_diagnosis(raw, "m", ["Copper A"]).products == []


def test_filter_products():
    assert filter_products(["a", "B", "c"], ["A", "b"]) == ["A", "b"]
    assert filter_products(["a", "a"], ["A"]) == ["A"]
    assert filter_products(["a"], ["", "  "]) == []


def test_fixed_advice_names_no_chemical_products():
    text = " ".join(step for steps in ACTION_STEPS.values() for step in steps).lower()
    for word in ("fungicide", "pesticide", "insecticide", "copper", "spray", "chemical"):
        assert word not in text


# --- AI: no personal data in prompts ----------------------------------------


def test_engine_methods_take_no_personal_data():
    for engine in (StubAI, GeminiAI):
        assert list(inspect.signature(engine.scan_defects).parameters) == ["self", "image", "coffee_form"]
        assert list(inspect.signature(engine.diagnose_plant).parameters) == [
            "self", "image", "approved_products", "threshold",
        ]  # fmt: skip
    assert list(inspect.signature(build_defect_prompt).parameters) == ["coffee_form"]
    assert list(inspect.signature(build_diagnosis_prompt).parameters) == ["approved_products"]


def test_diagnosis_prompt_product_rule():
    assert "Do not name any chemical product" in build_diagnosis_prompt([])
    prompt = build_diagnosis_prompt(["Neem Oil", "Copper A"])
    assert "only from this approved list: Copper A, Neem Oil." in prompt


# --- AI: engines ------------------------------------------------------------


def test_stub_is_used_without_a_key_and_is_deterministic():
    engine = get_ai_engine("", "")
    assert isinstance(engine, StubAI)
    assert engine.scan_defects(PHOTO, "kiboko") == engine.scan_defects(PHOTO, "kiboko")
    assert engine.diagnose_plant(PHOTO) == engine.diagnose_plant(PHOTO)
    assert engine.scan_defects(PHOTO, "kiboko").model == "stub"
    for i in range(40):  # every stub answer passes the same validation as a real one
        photo = bytes([i]) * 8
        assert engine.scan_defects(photo, "kiboko") is not None
        diagnosis = engine.diagnose_plant(photo)
        assert diagnosis is not None and diagnosis.products == []
        assert diagnosis.refer_to_agronomist == (diagnosis.confidence < 0.6)


def test_gemini_needs_a_model_id_from_config():
    assert isinstance(get_ai_engine("key", "some-model"), GeminiAI)
    with pytest.raises(RuntimeError):
        get_ai_engine("key", "")


def gemini(handler) -> GeminiAI:
    return GeminiAI("k", "vision-model", client=httpx.Client(transport=httpx.MockTransport(handler)))


def reply(payload) -> httpx.Response:
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]})


def test_gemini_sends_only_the_photo_and_the_prompt():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["body"] = json.loads(request.content)
        return reply({**RUST, "suggested_products": ["Copper A", "Unlisted"]})

    result = gemini(handler).diagnose_plant(PHOTO, ["Copper A"])
    assert result.products == ["Copper A"] and result.model == "vision-model"
    assert "/models/vision-model:generateContent" in seen["url"]
    parts = seen["body"]["contents"][0]["parts"]
    assert len(parts) == 2
    assert base64.b64decode(parts[0]["inline_data"]["data"]) == PHOTO
    assert parts[1]["text"] == build_diagnosis_prompt(["Copper A"])
    assert seen["body"]["generationConfig"]["responseMimeType"] == "application/json"


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: httpx.Response(500),
        lambda r: httpx.Response(200, json={"candidates": []}),
        lambda r: httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "not json"}]}}]}),
        lambda r: reply({"condition": "invented", "severity": "low", "confidence": 0.9}),
        lambda r: reply(["a", "list"]),
    ],
)
def test_gemini_failures_and_bad_output_give_no_result(handler):
    engine = gemini(handler)
    assert engine.diagnose_plant(PHOTO) is None
    assert engine.scan_defects(PHOTO, "kiboko") is None


def test_gemini_skips_thinking_parts_and_supports_copilot():
    def handler(request: httpx.Request) -> httpx.Response:
        if "text-model" in str(request.url):
            return httpx.Response(
                200,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {"thought": True, "text": "internal reasoning"},
                                    {"text": "Dry kiboko on raised beds to 14% moisture."},
                                ]
                            }
                        }
                    ]
                },
            )
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {"thought": True, "text": "thinking..."},
                                {"text": json.dumps(RUST)},
                            ]
                        }
                    }
                ]
            },
        )

    engine = GeminiAI(
        "k", "vision-model", "text-model", client=httpx.Client(transport=httpx.MockTransport(handler))
    )
    diag = engine.diagnose_plant(PHOTO)
    assert diag is not None and diag.condition == "coffee_leaf_rust"
    ans = engine.answer_question("How dry should kiboko be?", {"coffee_variety": "robusta"})
    assert ans is not None and "14%" in ans.answer and ans.model == "text-model"
    assert "Advisory" in ans.recommendation_text
    assert StubAI().answer_question("How do I dry kiboko?").model == "stub"
    assert StubAI().answer_question("   ") is None


# --- AI: advisory disagreement flag -----------------------------------------


@pytest.mark.parametrize(
    ("grade", "defect_pct", "confidence", "flag"),
    [
        ("premium", 20, 0.9, True),
        ("premium", 5, 0.9, False),
        ("premium", 20, 0.4, False),  # an unsure scan flags nothing
        ("faq", 25, 0.9, True),
        ("faq", 15, 0.9, False),
        ("substandard", 60, 0.9, False),
        ("ungraded", 60, 0.9, False),
        ("premium", None, None, False),  # not scanned yet
    ],
)
def test_grade_disagreement(grade, defect_pct, confidence, flag):
    assert grade_disagreement(grade, defect_pct, confidence) is flag


def test_scan_result_has_no_grade_or_price_field():
    assert not {"grade", "clerk_grade", "price", "payout"} & set(ai.DefectScanResult.model_fields)


# --- screening --------------------------------------------------------------

GEOMETRY = {"type": "Point", "coordinates": [32.5, 0.3]}


def test_stub_screener_is_deterministic_and_labelled():
    stub = StubScreener()
    first = stub.screen("p1", GEOMETRY)
    assert first == stub.screen("p2", GEOMETRY)
    assert first.provider == "stub" and first.payload["stub"] is True
    results = {
        stub.screen("p", {"type": "Point", "coordinates": [32.5 + i / 1000, 0.3]}).result for i in range(200)
    }
    assert results == {"low_risk", "needs_review"}


def whisp_body(risk):
    return {"data": {"type": "FeatureCollection", "features": [{"properties": {"risk_pcrop": risk}}]}}


@pytest.mark.parametrize(
    ("risk", "result"),
    [("low", "low_risk"), ("LOW ", "low_risk"), ("high", "high_risk"), ("more_info_needed", "needs_review")],
)
def test_whisp_risk_mapping(risk, result):
    assert map_whisp_response(whisp_body(risk)).result == result


@pytest.mark.parametrize(
    "body",
    [None, {}, [], "ok", {"data": {}}, {"data": {"features": []}}, {"data": {"features": [{"properties": {}}]}},
     whisp_body(""), whisp_body("unknown"), whisp_body(None), whisp_body("lowish")],
)  # fmt: skip
def test_unexpected_whisp_response_is_error_never_low_risk(body):
    assert map_whisp_response(body).result == "error"


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: httpx.Response(500),
        lambda r: httpx.Response(401, json={"error": "bad key"}),
        lambda r: httpx.Response(200, content=b"<html>"),
        lambda r: httpx.Response(200, json={"unexpected": True}),
    ],
)
def test_whisp_failure_is_error_never_low_risk(handler):
    screener = WhispScreener("key", client=httpx.Client(transport=httpx.MockTransport(handler)))
    result = screener.screen("plot-1", GEOMETRY)
    assert result.result == "error" and result.provider == "whisp"


def test_whisp_network_error_is_error():
    def boom(request):
        raise httpx.ConnectError("down")

    screener = WhispScreener("key", client=httpx.Client(transport=httpx.MockTransport(boom)))
    assert screener.screen("plot-1", GEOMETRY).result == "error"


def test_whisp_request_carries_geometry_and_opaque_id_only():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        seen["key"] = request.headers["x-api-key"]
        return httpx.Response(200, json=whisp_body("low"))

    screener = WhispScreener("key", client=httpx.Client(transport=httpx.MockTransport(handler)))
    assert screener.screen("plot-1", GEOMETRY).result == "low_risk"
    feature = seen["body"]["features"][0]
    assert feature["geometry"] == GEOMETRY and feature["properties"] == {"external_id": "plot-1"}


# Response shapes from Whisp's published API document (https://whisp.openforis.org/api/openapi.json).
WHISP_QUEUED = {
    "code": "analysis_queued",
    "message": "Analysis queued, waiting for available worker...",
    "data": {"token": "abc123", "statusUrl": "/api/status/abc123", "featureCount": 1},
}


@pytest.mark.parametrize(("risk", "expected"), [("low", "low_risk"), ("high", "high_risk"), ("more_info_needed", "needs_review")])
def test_whisp_completed_response_keeps_the_dataset_version(risk, expected):
    properties = {
        "plotId": "1",
        "Area": 1.939,
        "Country": "GHA",
        "Unit": "ha",
        "In_waterbody": False,
        "GFC_TC_2020": 0.387,
        "Ind_01_treecover": "no",
        "Ind_02_commodities": "no",
        "Ind_03_disturbance_before_2020": "yes",
        "Ind_04_disturbance_after_2020": "yes",
        "risk_pcrop": risk,
        "whisp_processing_metadata": {
            "whisp_version": "3.0.0a14",
            "processing_timestamp_utc": "2026-06-11 01:59:15+0000",
        },
    }
    body = {
        "code": "analysis_completed",
        "message": "Analysis completed successfully",
        "data": {
            "type": "FeatureCollection",
            "features": [{"type": "Feature", "geometry": GEOMETRY, "properties": properties}],
        },
    }

    result = map_whisp_response(body)

    assert result.provider == "whisp"
    assert result.result == expected
    assert result.dataset_version == "3.0.0a14"
    assert result.payload == {"properties": properties}


def test_whisp_queued_response_is_an_error_named_for_the_logs():
    result = map_whisp_response(WHISP_QUEUED)

    assert result.result == "error"
    assert result.payload["error"] == "analysis_queued"


def test_whisp_http_202_is_an_error_never_a_risk():
    screener = WhispScreener("key", client=httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(202, json=WHISP_QUEUED))))

    result = screener.screen("plot-1", GEOMETRY)

    assert result.result == "error"
    assert result.payload["error"] == "analysis_queued"


def test_screener_selection():
    assert isinstance(get_screener("stub"), StubScreener)
    assert isinstance(get_screener("whisp", "key"), WhispScreener)
    with pytest.raises(RuntimeError):
        get_screener("whisp", "")
    with pytest.raises(RuntimeError):
        get_screener("stub", strict=True)
    with pytest.raises(RuntimeError):
        get_screener("mystery", strict=True)


@pytest.mark.parametrize("current", ["not_screened", "low_risk", "needs_review", "high_risk"])
def test_error_result_never_changes_plot_status(current):
    assert next_plot_status(current, "error") == current
    assert next_plot_status(current, "garbage") == current


def test_screening_result_sets_status():
    assert next_plot_status("not_screened", "low_risk") == "low_risk"
    assert next_plot_status("low_risk", "high_risk") == "high_risk"
    assert next_plot_status("not_screened", "needs_review") == "needs_review"


def test_screening_does_not_overrule_a_human_decision():
    assert next_plot_status("high_risk", "low_risk", human_reviewed=True) == "high_risk"
    assert next_plot_status("low_risk", "needs_review", human_reviewed=True) == "low_risk"
    assert next_plot_status("not_screened", "low_risk", human_reviewed=True) == "low_risk"
    # Fresh high_risk alert against a previously cleared plot escalates to human review.
    assert next_plot_status("low_risk", "high_risk", human_reviewed=True) == "needs_review"


def test_risk_review_rules():
    note = "Checked against 2020 imagery on site."
    assert check_risk_review("needs_review", "low_risk", note) is None
    assert check_risk_review("needs_review", "high_risk", note) is None
    assert "needs_review" in check_risk_review("high_risk", "low_risk", note)
    assert "needs_review" in check_risk_review("not_screened", "low_risk", note)
    assert check_risk_review("needs_review", "needs_review", note) is not None
    assert "note" in check_risk_review("needs_review", "low_risk", "ok")
    assert "note" in check_risk_review("needs_review", "low_risk", None)


def test_results_match_the_database_check_constraint():
    assert screening.RESULTS == ("low_risk", "needs_review", "high_risk", "error")


# --- audit ------------------------------------------------------------------


def test_audit_detail_is_scrubbed():
    detail = {
        "fields": ["full_name"],
        "national_id": "CM123",
        "access_token": "tok",
        "phone_e164": "+256700000001",
        "nested": [{"token": "abc", "ok": 1}],
        "Code": "999",
        "tags": {"a"},
    }
    assert scrub_detail(detail) == {
        "fields": ["full_name"],
        "national_id": "[redacted]",
        "access_token": "[redacted]",
        "phone_e164": "[redacted]",
        "nested": [{"token": "[redacted]", "ok": 1}],
        "Code": "[redacted]",
        "tags": ["a"],
    }
