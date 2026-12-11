from __future__ import annotations

from decimal import Decimal

import httpx
import pytest

from app.services.sms import (
    AfricasTalkingProvider,
    LogSmsProvider,
    ReceiptFacts,
    get_sms_provider,
    is_gsm7,
    mask_phone,
    parse_africastalking_response,
    plan_receipt_sms,
    sms_segment_count,
)
from app.services.templates import (
    Catalogue,
    Template,
    TemplateError,
    format_kg,
    format_ugx,
    load_templates_file,
    render_receipt_sms,
)

RECEIPT_EN = (
    "Mwanyi: {weight_kg} kg {coffee_form}, grade {grade}. UGX {amount_ugx}. Receipt {receipt_code}."
)
LABELS = {"en": {"red_cherry": "red cherry", "faq": "FAQ"}, "xx": {"red_cherry": "XX-CHERRY"}}


def catalogue(lg_reviewed: bool = False) -> Catalogue:
    return Catalogue(
        [
            Template("receipt", "en", RECEIPT_EN, True),
            Template(
                "receipt_no_amount", "en", "Mwanyi: {weight_kg} kg {coffee_form}. {receipt_code}.", True
            ),
            Template(
                "receipt",
                "lg",
                "LG {weight_kg} {coffee_form} {grade} {amount_ugx} {receipt_code}",
                lg_reviewed,
            ),
            Template(
                "receipt", "xx", "XX {coffee_form} {grade} {weight_kg} {amount_ugx} {receipt_code}", True
            ),
            Template("orphan", "lg", "no English version", True),
        ],
        LABELS,
    )


def receipt_sms(cat: Catalogue, language: str, amount: Decimal | None = Decimal("79200")):
    return render_receipt_sms(
        cat,
        language,
        receipt_code="MBL-7K2Q",
        net_weight_kg=Decimal("48"),
        coffee_form="red_cherry",
        clerk_grade="faq",
        total_paid_ugx=amount,
    )


# --- catalogue rules --------------------------------------------------------


def test_english_receipt_matches_the_documented_example():
    message = receipt_sms(catalogue(), "en")
    assert message.body == "Mwanyi: 48.0 kg red cherry, grade FAQ. UGX 79,200. Receipt MBL-7K2Q."
    assert message.language == "en" and not message.fell_back


def test_unreviewed_language_is_never_sent_and_falls_back_to_english():
    message = receipt_sms(catalogue(lg_reviewed=False), "lg")
    assert message.language == "en" and message.requested_language == "lg" and message.fell_back
    assert message.body.startswith("Mwanyi: 48.0 kg")
    assert "LG" not in message.body


def test_reviewed_language_is_used():
    message = receipt_sms(catalogue(lg_reviewed=True), "lg")
    assert message.language == "lg" and not message.fell_back
    assert message.body == "LG 48.0 red cherry FAQ 79,200 MBL-7K2Q"  # labels fall back to English


def test_missing_language_falls_back_to_english():
    message = receipt_sms(catalogue(), "sw")
    assert message.language == "en" and message.fell_back


def test_labels_follow_the_language_actually_used():
    assert "XX-CHERRY" in receipt_sms(catalogue(), "xx").body
    # 'lg' is unreviewed: the English text must carry English labels.
    assert "red cherry" in receipt_sms(catalogue(), "lg").body


def test_no_english_template_is_an_error():
    with pytest.raises(TemplateError):
        catalogue().render("missing", "en", {})
    # A reviewed non-English template is used even without an English one...
    assert catalogue().render("orphan", "lg", {}).body == "no English version"
    # ...but there is nothing to fall back to for another language.
    with pytest.raises(TemplateError):
        catalogue().render("orphan", "sw", {})


def test_missing_value_is_an_error_not_a_blank():
    with pytest.raises(TemplateError, match="amount_ugx"):
        catalogue().render(
            "receipt", "en", {"weight_kg": "1", "coffee_form": "x", "grade": "y", "receipt_code": "z"}
        )


def test_receipt_without_amount_uses_its_own_template():
    message = receipt_sms(catalogue(), "en", amount=None)
    assert message.key == "receipt_no_amount"
    assert "UGX" not in message.body and "MBL-7K2Q" in message.body


def test_number_formats():
    assert format_ugx(Decimal("79200.00")) == "79,200"
    assert format_ugx(1234567.4) == "1,234,567"
    assert format_kg(Decimal("48")) == "48.0"
    assert format_kg(Decimal("48.25")) == "48.2"


# --- the shipped data file --------------------------------------------------


def test_shipped_catalogue_file():
    data = load_templates_file()
    by_key = {(t["key"], t["language"]): t for t in data["templates"]}
    for key in ("receipt", "receipt_no_amount", "otp"):
        assert by_key[(key, "en")]["reviewed_by_native_speaker"] is True
        lg = by_key[(key, "lg")]
        # No invented Luganda: the body is the English placeholder, marked unreviewed.
        assert lg["reviewed_by_native_speaker"] is False
        assert lg["body"] == by_key[(key, "en")]["body"]
        assert "translator" in lg["note"]


def test_shipped_catalogue_renders_and_sends_english_for_luganda():
    cat = Catalogue.from_file()
    message = receipt_sms(cat, "lg")
    assert message.language == "en"
    assert message.body == "Mwanyi Ai: 48.0 kg red cherry, grade FAQ. UGX 79,200. Receipt MBL-7K2Q."
    assert len(message.body) <= 160  # one SMS segment
    otp = cat.render("otp", "lg", {"code": "123456", "minutes": 5})
    assert "123456" in otp.body and otp.language == "en"


# --- SMS planning and providers ---------------------------------------------

FACTS = ReceiptFacts("MBL-7K2Q", Decimal("48"), "red_cherry", "faq", Decimal("79200"))


def test_receipt_sms_is_planned_once_per_receipt():
    first = plan_receipt_sms(FACTS, "+256700000001", "lg", catalogue(), already_queued=False)
    assert first is not None and first.language == "en"
    assert plan_receipt_sms(FACTS, "+256700000001", "lg", catalogue(), already_queued=True) is None


@pytest.mark.parametrize("phone", [None, ""])
def test_no_phone_no_sms(phone):
    assert plan_receipt_sms(FACTS, phone, "en", catalogue(), already_queued=False) is None


def test_receipt_facts_cannot_carry_personal_data():
    assert set(ReceiptFacts.__dataclass_fields__) == {
        "receipt_code", "net_weight_kg", "coffee_form", "clerk_grade", "total_paid_ugx",
    }  # fmt: skip


def test_log_provider_records_and_masks(caplog):
    provider = LogSmsProvider()
    with caplog.at_level("INFO"):
        result = provider.send("+256700000001", "hello")
    assert result.status == "sent" and result.provider == "log"
    assert provider.sent == [("+256700000001", "hello")]
    assert "+256700000001" not in caplog.text and mask_phone("+256700000001") in caplog.text


def test_provider_selection():
    assert isinstance(get_sms_provider("log"), LogSmsProvider)
    assert isinstance(get_sms_provider("anything-else"), LogSmsProvider)
    assert isinstance(get_sms_provider("africastalking", "key", "user"), AfricasTalkingProvider)
    with pytest.raises(RuntimeError):
        get_sms_provider("africastalking")


def test_africastalking_response_mapping():
    ok = {"SMSMessageData": {"Recipients": [{"statusCode": 101, "messageId": "ATX1", "cost": "UGX 35"}]}}
    result = parse_africastalking_response(ok)
    assert (result.status, result.provider_message_id, result.cost) == ("sent", "ATX1", "UGX 35")
    bad = {"SMSMessageData": {"Recipients": [{"statusCode": 403, "status": "InvalidPhoneNumber"}]}}
    assert parse_africastalking_response(bad).status == "failed"
    assert parse_africastalking_response({"SMSMessageData": {"Recipients": []}}).status == "failed"
    assert parse_africastalking_response("nonsense").status == "failed"


def test_africastalking_request_and_failure_handling():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["key"] = request.headers["apiKey"]
        seen["body"] = request.content.decode()
        return httpx.Response(
            201, json={"SMSMessageData": {"Recipients": [{"statusCode": 101, "messageId": "ATX9"}]}}
        )

    client = httpx.Client(transport=httpx.MockTransport(handler))
    provider = AfricasTalkingProvider("secret", "sandbox", "MWANYI", client=client)
    assert provider.send("+256700000001", "hi there").provider_message_id == "ATX9"
    assert "sandbox" in seen["url"] and seen["key"] == "secret"
    assert "username=sandbox" in seen["body"] and "from=MWANYI" in seen["body"]

    down = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500)))
    failed = AfricasTalkingProvider("secret", "live-user", client=down).send("+256700000001", "hi")
    assert failed.status == "failed" and failed.error == "HTTPStatusError"


def test_sms_prefix_guard_bounded_log_and_segment_counting():
    bounded = LogSmsProvider(max_history=4)
    for i in range(6):
        bounded.send(f"+25670000000{i}", "hello")
    assert len(bounded.sent) <= 4

    with pytest.raises(RuntimeError):
        get_sms_provider("log", strict=True)

    called = False

    def should_not_send(request: httpx.Request) -> httpx.Response:
        nonlocal called
        called = True
        return httpx.Response(201, json={})

    provider = AfricasTalkingProvider(
        "secret",
        "live-user",
        client=httpx.Client(transport=httpx.MockTransport(should_not_send)),
        allowed_prefixes=("+256",),
    )
    blocked = provider.send("+447700900001", "hi")
    assert blocked.status == "failed" and blocked.error == "destination_not_allowed" and not called

    empty = parse_africastalking_response({"SMSMessageData": {"Message": "InvalidSenderId", "Recipients": []}})
    assert empty.status == "failed" and empty.error == "InvalidSenderId"

    assert is_gsm7("Mwanyi Ai: 48.0 kg red cherry.")
    assert sms_segment_count("A" * 160) == 1
    assert sms_segment_count("A" * 161) == 2
    assert not is_gsm7("Omuŋaŋi")  # Luganda eng forces UCS-2 (70 chars/segment)
    assert sms_segment_count("ŋ" * 71) == 2
