"""Outbound SMS behind a provider interface (T3).

`LogSmsProvider` is the development default. `AfricasTalkingProvider` talks to
Africa's Talking over httpx. Receipt SMS are idempotent per receipt: the pure
`plan_receipt_sms` returns nothing when one already exists, and the database has
a unique index on (related_receipt_id, template_key) behind it.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Protocol

import httpx

from app.services.templates import Catalogue, RenderedMessage, render_receipt_sms

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class SendResult:
    status: str  # "sent" | "failed"
    provider: str
    provider_message_id: str | None = None
    cost: str | None = None
    error: str | None = None


class SmsProvider(Protocol):
    name: str

    def send(self, to_phone_e164: str, body: str) -> SendResult: ...


def mask_phone(phone: str) -> str:
    return f"{phone[:4]}...{phone[-2:]}" if len(phone) > 6 else "..."


class LogSmsProvider:
    """Writes the message to the log instead of sending it. Development only:
    the body, which for an OTP is the code itself, appears in the log."""

    name = "log"

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    def send(self, to_phone_e164: str, body: str) -> SendResult:
        self.sent.append((to_phone_e164, body))
        log.info("SMS (log provider) to %s: %s", mask_phone(to_phone_e164), body)
        return SendResult(status="sent", provider=self.name, provider_message_id=f"log-{len(self.sent)}")


# UNVERIFIED: confirm against the Africa's Talking SMS API docs. Written from
# memory of the "bulk SMS" endpoint: URL, the `apiKey` header, the form fields
# and the response shape have not been checked against the live API.
AT_LIVE_URL = "https://api.africastalking.com/version1/messaging"
AT_SANDBOX_URL = "https://api.sandbox.africastalking.com/version1/messaging"
AT_SUCCESS_STATUS_CODES = {100, 101, 102}  # UNVERIFIED: processed, sent, queued


def parse_africastalking_response(body: Any) -> SendResult:
    """UNVERIFIED: confirm the response fields against the Africa's Talking docs."""
    try:
        recipient = body["SMSMessageData"]["Recipients"][0]
    except (KeyError, IndexError, TypeError):
        return SendResult(status="failed", provider="africastalking", error="unexpected_response")
    ok = recipient.get("statusCode") in AT_SUCCESS_STATUS_CODES
    return SendResult(
        status="sent" if ok else "failed",
        provider="africastalking",
        provider_message_id=recipient.get("messageId"),
        cost=recipient.get("cost"),
        error=None if ok else str(recipient.get("status")),
    )


class AfricasTalkingProvider:
    name = "africastalking"

    def __init__(
        self, api_key: str, username: str, sender_id: str = "", client: httpx.Client | None = None
    ) -> None:
        self._api_key = api_key
        self._username = username
        self._sender_id = sender_id
        self._client = client or httpx.Client(timeout=20.0)
        self._url = AT_SANDBOX_URL if username == "sandbox" else AT_LIVE_URL

    def send(self, to_phone_e164: str, body: str) -> SendResult:
        data = {"username": self._username, "to": to_phone_e164, "message": body}
        if self._sender_id:
            data["from"] = self._sender_id  # UNVERIFIED: field name for the sender ID
        try:
            response = self._client.post(
                self._url, data=data, headers={"apiKey": self._api_key, "Accept": "application/json"}
            )
            response.raise_for_status()
            return parse_africastalking_response(response.json())
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("SMS send failed to %s: %s", mask_phone(to_phone_e164), type(exc).__name__)
            return SendResult(status="failed", provider=self.name, error=type(exc).__name__)


def get_sms_provider(
    provider: str, api_key: str = "", username: str = "", sender_id: str = ""
) -> SmsProvider:
    if provider == "africastalking":
        if not api_key or not username:
            raise RuntimeError(
                "SMS_PROVIDER=africastalking needs AFRICASTALKING_API_KEY and AFRICASTALKING_USERNAME"
            )
        return AfricasTalkingProvider(api_key, username, sender_id)
    return LogSmsProvider()


@dataclass(frozen=True)
class ReceiptFacts:
    receipt_code: str
    net_weight_kg: Decimal
    coffee_form: str
    clerk_grade: str
    total_paid_ugx: Decimal | None


def plan_receipt_sms(
    receipt: ReceiptFacts,
    farmer_phone_e164: str | None,
    farmer_language: str,
    catalogue: Catalogue,
    already_queued: bool,
) -> RenderedMessage | None:
    """Decide the receipt SMS for a receipt. None means send nothing.

    One SMS per receipt, even when the sync is replayed. No phone, no SMS.
    """
    if already_queued or not farmer_phone_e164:
        return None
    return render_receipt_sms(
        catalogue,
        farmer_language,
        receipt_code=receipt.receipt_code,
        net_weight_kg=receipt.net_weight_kg,
        coffee_form=receipt.coffee_form,
        clerk_grade=receipt.clerk_grade,
        total_paid_ugx=receipt.total_paid_ugx,
    )
