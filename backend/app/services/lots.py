"""Lot rules the database cannot express. Pure functions over plain data.

- Receipt stream (docs/TECH_STACK.md): `eudr_segregated` only if the plot is a mapped
  plot of that farmer, `low_risk`, with consent granted and not withdrawn.
- Segregation guard (C1): a segregated lot accepts only segregated receipts and
  segregated parent lots. Refusals carry a reason a person can read.
- Remaining weight: allocations from a source cannot exceed what it has left.
- Out-turn bounds: output over input per form change, against configurable ranges.
"""

from __future__ import annotations

import json
import re
import secrets
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any

SEGREGATED = "eudr_segregated"
CONVENTIONAL = "conventional"
COFFEE_FORMS = ("red_cherry", "kiboko", "parchment", "green")
_CENT = Decimal("0.01")


# --- Receipt stream ---------------------------------------------------------


@dataclass(frozen=True)
class PlotFacts:
    farmer_id: Any
    eudr_risk_status: str


@dataclass(frozen=True)
class ConsentFacts:
    granted: bool
    withdrawn_at: datetime | None = None
    recorded_offline_at: datetime | None = None


@dataclass(frozen=True)
class FarmerFacts:
    id: Any


def effective_consent(records: Iterable[ConsentFacts]) -> ConsentFacts | None:
    """The most recently recorded consent answer is the one that counts.

    On identical timestamps, fail closed: withdrawn or ungranted beats granted.
    """
    dated = [r for r in records if r.recorded_offline_at is not None]
    if not dated:
        return None
    return max(
        dated,
        key=lambda r: (
            r.recorded_offline_at,  # type: ignore[arg-type]
            r.withdrawn_at is not None,
            not r.granted,
        ),
    )


def stream_blockers(plot: PlotFacts | None, consent: ConsentFacts | None, farmer: FarmerFacts) -> list[str]:
    """Reasons a delivery cannot go into the segregated stream. Empty means it can."""
    reasons: list[str] = []
    if plot is None:
        reasons.append("The delivery has no mapped plot.")
    else:
        if str(plot.farmer_id) != str(farmer.id):
            reasons.append("The plot does not belong to this farmer.")
        if plot.eudr_risk_status != "low_risk":
            reasons.append(f"The plot's risk status is '{plot.eudr_risk_status}', not 'low_risk'.")
    if consent is None:
        reasons.append("The farmer has no consent on record.")
    elif not consent.granted:
        reasons.append("The farmer did not grant consent.")
    elif consent.withdrawn_at is not None:
        reasons.append("The farmer withdrew consent.")
    return reasons


def receipt_stream(plot: PlotFacts | None, consent: ConsentFacts | None, farmer: FarmerFacts) -> str:
    return CONVENTIONAL if stream_blockers(plot, consent, farmer) else SEGREGATED


# --- Allocation: segregation guard and remaining weight ----------------------


@dataclass(frozen=True)
class LotFacts:
    id: Any
    eudr_stream: str
    status: str
    code: str = ""


@dataclass(frozen=True)
class SourceFacts:
    """A receipt or a parent lot offered as input to a lot.

    `available_kg` is the receipt's net weight, or the parent lot's weighed output.
    """

    kind: str  # "receipt" | "lot"
    id: Any
    eudr_stream: str
    available_kg: Decimal | None
    status: str | None = None  # lots only
    code: str = ""


@dataclass(frozen=True)
class AllocationDecision:
    ok: bool
    reason: str | None = None
    remaining_kg: Decimal | None = None  # what the source has left before this allocation


def _refuse(reason: str, remaining: Decimal | None = None) -> AllocationDecision:
    return AllocationDecision(ok=False, reason=reason, remaining_kg=remaining)


def check_allocation(
    child_lot: LotFacts,
    source: SourceFacts,
    requested_kg: Decimal | float | int,
    already_allocated_kg: Decimal | float | int,
) -> AllocationDecision:
    requested = Decimal(str(requested_kg))
    already = Decimal(str(already_allocated_kg))
    label = f"{'Receipt' if source.kind == 'receipt' else 'Lot'} {source.code or source.id}"

    if requested <= 0:
        return _refuse("Allocated weight must be greater than zero.")
    if child_lot.status != "open":
        return _refuse(f"Lot {child_lot.code or child_lot.id} is {child_lot.status} and takes no more input.")
    if source.kind not in ("receipt", "lot"):
        return _refuse("A source must be a receipt or a lot.")
    if source.kind == "lot":
        if str(source.id) == str(child_lot.id):
            return _refuse("A lot cannot be its own source.")
        if source.status != "closed":
            return _refuse(f"{label} must be closed with an output weight before it can feed another lot.")
    if source.available_kg is None:
        return _refuse(f"{label} has no weighed output yet.")

    # Segregation guard (C1). Not a warning: the allocation is refused.
    if child_lot.eudr_stream == SEGREGATED and source.eudr_stream != SEGREGATED:
        return _refuse(
            f"{label} is in the conventional stream. A segregated lot accepts only segregated "
            "receipts and segregated lots. Put it in a conventional lot."
        )
    if child_lot.eudr_stream not in (SEGREGATED, CONVENTIONAL):
        return _refuse("The lot has an unknown EUDR stream.")

    remaining = Decimal(str(source.available_kg)) - already
    if remaining <= 0:
        return _refuse(f"{label} is fully allocated.", remaining=max(remaining, Decimal(0)))
    if requested > remaining:
        return _refuse(
            f"{label} has {remaining.quantize(_CENT)} kg left. {requested.quantize(_CENT)} kg was requested.",
            remaining=remaining,
        )
    return AllocationDecision(ok=True, remaining_kg=remaining)


# --- Out-turn bounds --------------------------------------------------------

# Output weight over input weight, per form change. DEFAULTS ARE PLACEHOLDERS:
# typical published ranges, to be replaced by each mill's own figures before the
# pilot (OUTTURN_RANGES env var). They flag a lot for a manager, they block nothing.
DEFAULT_OUTTURN_RANGES: dict[tuple[str, str], tuple[float, float]] = {
    ("red_cherry", "red_cherry"): (0.95, 1.0),
    ("kiboko", "kiboko"): (0.95, 1.0),
    ("parchment", "parchment"): (0.95, 1.0),
    ("green", "green"): (0.97, 1.0),
    ("red_cherry", "parchment"): (0.17, 0.25),
    ("red_cherry", "kiboko"): (0.38, 0.55),
    ("red_cherry", "green"): (0.13, 0.22),
    ("kiboko", "green"): (0.48, 0.62),
    ("parchment", "green"): (0.74, 0.86),
}


def parse_outturn_ranges(raw: str | None) -> dict[tuple[str, str], tuple[float, float]]:
    """Merge overrides like {"kiboko>green": [0.5, 0.6]} over the defaults."""
    ranges = dict(DEFAULT_OUTTURN_RANGES)
    if not raw:
        return ranges
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("OUTTURN_RANGES must be a JSON object")
    for key, bounds in data.items():
        src, sep, dst = str(key).partition(">")
        if not sep or src not in COFFEE_FORMS or dst not in COFFEE_FORMS:
            raise ValueError(f"Bad out-turn key '{key}'. Use 'from_form>to_form'.")
        if not isinstance(bounds, (list, tuple)) or len(bounds) != 2:
            raise ValueError(f"Bad out-turn range for '{key}'. Give [min, max].")
        try:
            low, high = float(bounds[0]), float(bounds[1])
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Bad out-turn range for '{key}'. Need numeric [min, max].") from exc
        if not 0 < low <= high <= 1:
            raise ValueError(f"Bad out-turn range for '{key}'. Need 0 < min <= max <= 1.")
        ranges[(src, dst)] = (low, high)
    return ranges


@dataclass(frozen=True)
class OutturnCheck:
    flagged: bool
    ratio: Decimal | None = None
    expected_min_kg: Decimal | None = None
    expected_max_kg: Decimal | None = None
    reasons: list[str] = field(default_factory=list)


def check_outturn(
    inputs: Mapping[str, Decimal | float | int],
    output_form: str,
    output_kg: Decimal | float | int,
    ranges: Mapping[tuple[str, str], tuple[float, float]] | None = None,
) -> OutturnCheck:
    """Compare a lot's weighed output with what its inputs should yield.

    `inputs` maps each source coffee form to the kilograms allocated in that form.
    """
    ranges = DEFAULT_OUTTURN_RANGES if ranges is None else ranges
    output = Decimal(str(output_kg))
    total_in = sum((Decimal(str(v)) for v in inputs.values()), Decimal(0))
    if total_in <= 0:
        return OutturnCheck(flagged=True, reasons=["The lot has no input weight."])
    ratio = (output / total_in).quantize(Decimal("0.0001"))
    reasons: list[str] = []
    low_kg = high_kg = Decimal(0)
    for form, kg in inputs.items():
        if Decimal(str(kg)) < 0:
            return OutturnCheck(flagged=True, reasons=["Input weights cannot be negative."])
        bounds = ranges.get((form, output_form))
        if bounds is None:
            reasons.append(f"No expected out-turn is configured for {form} to {output_form}.")
            continue
        low_kg += Decimal(str(kg)) * Decimal(str(bounds[0]))
        high_kg += Decimal(str(kg)) * Decimal(str(bounds[1]))
    if reasons:
        return OutturnCheck(flagged=True, ratio=ratio, reasons=reasons)
    low_kg, high_kg = low_kg.quantize(_CENT), high_kg.quantize(_CENT)
    if output < low_kg:
        reasons.append(f"Output {output} kg is below the expected {low_kg} to {high_kg} kg.")
    elif output > high_kg:
        reasons.append(f"Output {output} kg is above the expected {low_kg} to {high_kg} kg.")
    return OutturnCheck(
        flagged=bool(reasons), ratio=ratio, expected_min_kg=low_kg, expected_max_kg=high_kg, reasons=reasons
    )


# --- Receipt codes ----------------------------------------------------------

# No 0/O, 1/I/L: a farmer copies the code down by hand.
CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 4
_CODE_RE = re.compile(rf"^[A-Z]{{2,4}}-[{CODE_ALPHABET}]{{4,8}}(-[2-9][0-9]?)?$")
_VOWELS = set("AEIOU")


def org_prefix(org_name: str) -> str:
    """Three letters from the organization name: 'Mbale Coffee' -> 'MBL'."""
    letters = [c for c in org_name.upper() if "A" <= c <= "Z"]
    if not letters:
        return "MWA"
    picked = [letters[0]] + [c for c in letters[1:] if c not in _VOWELS]
    picked += [c for c in letters[1:] if c in _VOWELS]
    return ("".join(picked) + "XX")[:3]


def generate_receipt_code(prefix: str, length: int = CODE_LENGTH, rng: Any = None) -> str:
    chooser = rng if rng is not None else secrets
    body = "".join(chooser.choice(CODE_ALPHABET) for _ in range(length))
    return f"{prefix.upper()}-{body}"


def is_valid_receipt_code(code: str) -> bool:
    return bool(_CODE_RE.match(code))


def next_free_code(code: str, taken: Iterable[str]) -> str:
    """Codes are generated offline, so two devices can collide. The first keeps the
    code; later ones get a numeric suffix: MBL-7K2Q, MBL-7K2Q-2, MBL-7K2Q-3."""
    used = set(taken)
    if code not in used:
        return code
    for n in range(2, 100):
        candidate = f"{code}-{n}"
        if candidate not in used:
            return candidate
    raise ValueError("Too many receipts share this code.")
