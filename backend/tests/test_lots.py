from __future__ import annotations

import random
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.services.lots import (
    CODE_ALPHABET,
    CONVENTIONAL,
    DEFAULT_OUTTURN_RANGES,
    SEGREGATED,
    ConsentFacts,
    FarmerFacts,
    LotFacts,
    PlotFacts,
    SourceFacts,
    check_allocation,
    check_outturn,
    effective_consent,
    generate_receipt_code,
    is_valid_receipt_code,
    next_free_code,
    org_prefix,
    parse_outturn_ranges,
    receipt_stream,
    stream_blockers,
)

FARMER = FarmerFacts(id="farmer-1")
GOOD_PLOT = PlotFacts(farmer_id="farmer-1", eudr_risk_status="low_risk")
GOOD_CONSENT = ConsentFacts(granted=True)
T0 = datetime(2026, 11, 1, tzinfo=UTC)

# --- receipt stream ---------------------------------------------------------


def test_segregated_needs_everything():
    assert receipt_stream(GOOD_PLOT, GOOD_CONSENT, FARMER) == SEGREGATED
    assert stream_blockers(GOOD_PLOT, GOOD_CONSENT, FARMER) == []


def test_unmapped_delivery_is_conventional():
    assert receipt_stream(None, GOOD_CONSENT, FARMER) == CONVENTIONAL
    assert stream_blockers(None, GOOD_CONSENT, FARMER) == ["The delivery has no mapped plot."]


@pytest.mark.parametrize("risk", ["not_screened", "needs_review", "high_risk", "error", ""])
def test_plot_that_is_not_low_risk_is_conventional(risk):
    plot = PlotFacts(farmer_id="farmer-1", eudr_risk_status=risk)
    assert receipt_stream(plot, GOOD_CONSENT, FARMER) == CONVENTIONAL
    assert "not 'low_risk'" in stream_blockers(plot, GOOD_CONSENT, FARMER)[0]


def test_another_farmers_plot_is_conventional():
    plot = PlotFacts(farmer_id="farmer-2", eudr_risk_status="low_risk")
    assert receipt_stream(plot, GOOD_CONSENT, FARMER) == CONVENTIONAL
    assert stream_blockers(plot, GOOD_CONSENT, FARMER) == ["The plot does not belong to this farmer."]


@pytest.mark.parametrize(
    ("consent", "reason"),
    [
        (None, "no consent on record"),
        (ConsentFacts(granted=False), "did not grant consent"),
        (ConsentFacts(granted=True, withdrawn_at=T0), "withdrew consent"),
    ],
)
def test_consent_missing_refused_or_withdrawn_is_conventional(consent, reason):
    assert receipt_stream(GOOD_PLOT, consent, FARMER) == CONVENTIONAL
    assert reason in stream_blockers(GOOD_PLOT, consent, FARMER)[0]


def test_every_blocker_is_reported():
    plot = PlotFacts(farmer_id="farmer-2", eudr_risk_status="high_risk")
    assert len(stream_blockers(plot, None, FARMER)) == 3


def test_farmer_ids_compare_across_types():
    import uuid

    fid = uuid.uuid4()
    assert receipt_stream(PlotFacts(str(fid), "low_risk"), GOOD_CONSENT, FarmerFacts(fid)) == SEGREGATED


def test_latest_consent_answer_counts():
    older = ConsentFacts(granted=True, recorded_offline_at=T0)
    newer = ConsentFacts(granted=False, recorded_offline_at=T0.replace(day=2))
    assert effective_consent([older, newer]) is newer
    assert effective_consent([newer, older]) is newer
    assert effective_consent([]) is None
    assert receipt_stream(GOOD_PLOT, effective_consent([older, newer]), FARMER) == CONVENTIONAL


# --- allocation: segregation guard ------------------------------------------


def lot(stream=SEGREGATED, status="open", lot_id="lot-1"):
    return LotFacts(id=lot_id, eudr_stream=stream, status=status, code="LOT-A")


def receipt(stream=SEGREGATED, net="100"):
    return SourceFacts("receipt", "r-1", stream, Decimal(net), code="MBL-7K2Q")


def parent(stream=SEGREGATED, output="500", status="closed", lot_id="lot-0"):
    return SourceFacts("lot", lot_id, stream, None if output is None else Decimal(output), status, "LOT-P")


def test_segregated_lot_accepts_segregated_receipt():
    decision = check_allocation(lot(), receipt(), 40, 0)
    assert decision.ok and decision.reason is None
    assert decision.remaining_kg == Decimal("100")


def test_segregated_lot_accepts_segregated_parent_lot():
    assert check_allocation(lot(), parent(), 500, 0).ok


def test_segregated_lot_refuses_conventional_receipt_with_reason():
    decision = check_allocation(lot(), receipt(stream=CONVENTIONAL), 40, 0)
    assert not decision.ok
    assert "Receipt MBL-7K2Q is in the conventional stream" in decision.reason
    assert "segregated lot accepts only segregated" in decision.reason


def test_segregated_lot_refuses_conventional_parent_lot_with_reason():
    decision = check_allocation(lot(), parent(stream=CONVENTIONAL), 40, 0)
    assert not decision.ok
    assert "Lot LOT-P is in the conventional stream" in decision.reason


def test_segregated_lot_refuses_unknown_stream():
    assert not check_allocation(lot(), receipt(stream="mystery"), 40, 0).ok
    assert not check_allocation(lot(stream="mystery"), receipt(), 40, 0).ok


@pytest.mark.parametrize("source_stream", [SEGREGATED, CONVENTIONAL])
def test_conventional_lot_accepts_either_stream(source_stream):
    assert check_allocation(lot(stream=CONVENTIONAL), receipt(stream=source_stream), 40, 0).ok
    assert check_allocation(lot(stream=CONVENTIONAL), parent(stream=source_stream), 40, 0).ok


def test_guard_wins_even_when_weight_is_available():
    # The refusal is about the stream, not the weight.
    decision = check_allocation(lot(), receipt(stream=CONVENTIONAL, net="1000"), 1, 0)
    assert not decision.ok and "conventional stream" in decision.reason


# --- allocation: other refusals ---------------------------------------------


@pytest.mark.parametrize("status", ["closed", "shipped"])
def test_closed_lot_takes_no_input(status):
    decision = check_allocation(lot(status=status), receipt(), 10, 0)
    assert not decision.ok and f"is {status}" in decision.reason


@pytest.mark.parametrize("kg", [0, -5, Decimal("0.00")])
def test_weight_must_be_positive(kg):
    decision = check_allocation(lot(), receipt(), kg, 0)
    assert not decision.ok and "greater than zero" in decision.reason


def test_lot_cannot_feed_itself():
    decision = check_allocation(lot(lot_id="same"), parent(lot_id="same"), 10, 0)
    assert not decision.ok and "its own source" in decision.reason


@pytest.mark.parametrize("status", ["open", "shipped"])
def test_parent_lot_must_be_closed(status):
    decision = check_allocation(lot(), parent(status=status), 10, 0)
    assert not decision.ok and "must be closed" in decision.reason


def test_parent_lot_needs_an_output_weight():
    decision = check_allocation(lot(), parent(output=None), 10, 0)
    assert not decision.ok and "no weighed output" in decision.reason


def test_unknown_source_kind():
    decision = check_allocation(lot(), SourceFacts("bag", "x", SEGREGATED, Decimal(10)), 1, 0)
    assert not decision.ok and "receipt or a lot" in decision.reason


# --- allocation: remaining weight -------------------------------------------


def test_can_allocate_exactly_what_is_left():
    decision = check_allocation(lot(), receipt(net="100"), Decimal("60.50"), Decimal("39.50"))
    assert decision.ok and decision.remaining_kg == Decimal("60.50")


def test_cannot_allocate_more_than_is_left():
    decision = check_allocation(lot(), receipt(net="100"), Decimal("60.51"), Decimal("39.50"))
    assert not decision.ok
    assert decision.reason == "Receipt MBL-7K2Q has 60.50 kg left. 60.51 kg was requested."
    assert decision.remaining_kg == Decimal("60.50")


def test_fully_allocated_source():
    decision = check_allocation(lot(), receipt(net="100"), 1, 100)
    assert not decision.ok and "fully allocated" in decision.reason


def test_parent_lot_remaining_uses_output_weight():
    assert check_allocation(lot(), parent(output="500"), 200, 300).ok
    decision = check_allocation(lot(), parent(output="500"), 201, 300)
    assert not decision.ok and "200.00 kg left" in decision.reason


def test_floats_do_not_leak_rounding_errors():
    assert check_allocation(lot(), receipt(net="0.30"), 0.1, 0.2).ok


# --- out-turn bounds --------------------------------------------------------


def test_outturn_inside_range_is_not_flagged():
    check = check_outturn({"red_cherry": Decimal(1000)}, "parchment", Decimal(200))
    assert not check.flagged and check.reasons == []
    assert check.ratio == Decimal("0.2000")
    assert check.expected_min_kg == Decimal("170.00") and check.expected_max_kg == Decimal("250.00")


@pytest.mark.parametrize(("output", "word"), [(100, "below"), (400, "above")])
def test_outturn_outside_range_is_flagged(output, word):
    check = check_outturn({"red_cherry": 1000}, "parchment", output)
    assert check.flagged and word in check.reasons[0]


@pytest.mark.parametrize("pair", sorted(DEFAULT_OUTTURN_RANGES))
def test_range_edges_are_inclusive(pair):
    low, high = DEFAULT_OUTTURN_RANGES[pair]
    for ratio in (low, high):
        assert not check_outturn({pair[0]: 1000}, pair[1], Decimal(str(ratio)) * 1000).flagged


def test_mixed_input_forms_add_up():
    inputs = {"kiboko": 1000, "green": 100}  # 480..620 plus 97..100
    assert not check_outturn(inputs, "green", 650).flagged
    low = check_outturn(inputs, "green", 500)
    assert low.flagged and low.expected_min_kg == Decimal("577.00")


def test_unknown_form_change_is_flagged():
    check = check_outturn({"green": 100}, "red_cherry", 90)
    assert check.flagged and "No expected out-turn" in check.reasons[0]


def test_no_input_is_flagged():
    assert check_outturn({}, "green", 10).flagged


def test_ranges_are_configurable():
    ranges = parse_outturn_ranges('{"kiboko>green": [0.30, 0.40]}')
    assert ranges[("kiboko", "green")] == (0.30, 0.40)
    assert ranges[("parchment", "green")] == DEFAULT_OUTTURN_RANGES[("parchment", "green")]
    assert not check_outturn({"kiboko": 1000}, "green", 350, ranges).flagged
    assert check_outturn({"kiboko": 1000}, "green", 350).flagged  # outside the default
    assert parse_outturn_ranges("") == DEFAULT_OUTTURN_RANGES
    assert parse_outturn_ranges(None) == DEFAULT_OUTTURN_RANGES


@pytest.mark.parametrize(
    "raw",
    ['{"kiboko-green": [0.3, 0.4]}', '{"kiboko>tea": [0.3, 0.4]}', '{"kiboko>green": [0.5, 0.4]}',
     '{"kiboko>green": [0.5, 1.4]}', "[1, 2]"],
)  # fmt: skip
def test_bad_range_config_is_refused(raw):
    with pytest.raises(ValueError):
        parse_outturn_ranges(raw)


# --- receipt codes ----------------------------------------------------------


def test_receipt_code_format():
    code = generate_receipt_code("MBL")
    prefix, body = code.split("-")
    assert prefix == "MBL" and len(body) == 4
    assert set(body) <= set(CODE_ALPHABET)
    assert is_valid_receipt_code(code)
    assert is_valid_receipt_code("MBL-7K2Q")  # the example in USER_FLOWS.md


def test_alphabet_has_no_lookalikes():
    assert not set("01OIL") & set(CODE_ALPHABET)
    assert len(set(CODE_ALPHABET)) == len(CODE_ALPHABET) == 31
    assert CODE_ALPHABET == CODE_ALPHABET.upper()


def test_codes_are_deterministic_with_a_seeded_rng_and_vary_otherwise():
    assert generate_receipt_code("MBL", rng=random.Random(7)) == generate_receipt_code(
        "MBL", rng=random.Random(7)
    )
    assert len({generate_receipt_code("MBL") for _ in range(200)}) > 150
    assert all(is_valid_receipt_code(generate_receipt_code("kaf", length=6)) for _ in range(50))


@pytest.mark.parametrize(
    "code", ["MBL-7K2O", "MBL-7K21", "mbl-7K2Q", "MBL7K2Q", "MBL-7K", "M-7K2Q", "MBL-7K2Q-1", ""]
)
def test_invalid_codes(code):
    assert not is_valid_receipt_code(code)


@pytest.mark.parametrize(
    ("name", "prefix"),
    [("Mbale Coffee", "MBL"), ("Mwanyi", "MWN"), ("Io", "IOX"), ("", "MWA"), ("123", "MWA"), ("Ea", "EAX")],
)
def test_org_prefix(name, prefix):
    assert org_prefix(name) == prefix
    assert is_valid_receipt_code(generate_receipt_code(org_prefix(name)))


def test_colliding_offline_codes_get_a_suffix():
    assert next_free_code("MBL-7K2Q", []) == "MBL-7K2Q"
    assert next_free_code("MBL-7K2Q", ["MBL-7K2Q"]) == "MBL-7K2Q-2"
    assert next_free_code("MBL-7K2Q", ["MBL-7K2Q", "MBL-7K2Q-2"]) == "MBL-7K2Q-3"
    assert is_valid_receipt_code("MBL-7K2Q-2")


def test_consent_timestamp_tie_fails_closed_and_negative_inputs_flagged():
    granted = ConsentFacts(granted=True, recorded_offline_at=T0)
    withdrawn = ConsentFacts(granted=True, withdrawn_at=T0, recorded_offline_at=T0)
    assert effective_consent([granted, withdrawn]) is withdrawn
    assert effective_consent([withdrawn, granted]) is withdrawn

    assert check_outturn({"kiboko": -10}, "green", 5).flagged
    with pytest.raises(ValueError):
        parse_outturn_ranges('{"kiboko>green": [0.3, 0.4, 0.5]}')
