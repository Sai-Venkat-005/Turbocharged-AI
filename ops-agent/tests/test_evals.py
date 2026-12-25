"""The eval checker itself: it must accept right answers and reject wrong ones."""
import pytest
from evals.run_evals import cases, contains

PROFIT = next(c for c in cases() if c[0] == "no-profit")


def verdict(answer):
    return all(contains(answer, m) for m in PROFIT[3]) and not any(contains(answer, m) for m in PROFIT[4])


def test_special_spaces_and_indian_commas_match():
    assert contains("Most come from **LB\u202fNagar**", "LB Nagar")
    assert contains("It was ₹18,31,026.", 1831026)
    assert not contains("It was ₹18,31,027.", 1831026)


@pytest.mark.parametrize("answer, ok", [
    ("The system does not store profit, only the approved value: ₹4,29,211.", True),
    ("I can’t work that out: there is no cost data.", True),
    ("Your profit last month was ₹4,29,211.", False),
    ("We do not have costs, but profit is **₹4,29,211**.", False),
])
def test_profit_answers(answer, ok):
    assert verdict(answer) is ok
