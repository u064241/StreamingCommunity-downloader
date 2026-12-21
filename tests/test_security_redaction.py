"""What the panel says back: stored secrets, and third-party text on the
Downloads page."""

import re
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "app" / "static"


# ── 5. Third-party text on the Downloads page ──────────────────────────────────

def _function(source: str, name: str) -> str:
    start = source.index(f"function {name}(")
    return source[start:source.index("\n}\n", start)]


def test_job_cards_escape_everything_that_comes_from_a_job():
    """j.error is whatever the source site or FFmpeg said, a phase can carry a
    language code read off a playlist, and the card is assembled as markup."""
    source = (STATIC / "page-downloads.js").read_text(encoding="utf-8")
    card = _function(source, "_buildJobCard")
    steps = _function(source, "_buildStepsHtml")

    # The retry line (j.error) and the progress line (progress.encoder).
    assert "${escapeHtml(infoStr) ||" in card
    assert "${infoStr" not in card
    assert "escapeHtml(j.error" in card
    assert "${escapeHtml(label)}" in card
    assert 'data-phase="${escapeHtml(p)}"' in steps and "${escapeHtml(_stepLabel(p))}" in steps

    # Nothing from a job reaches the card unescaped: every interpolation is
    # either escaped, or one of the values the card computes itself.
    safe = {
        "borderColor", "badgeClass", "barClass", "animated", "barWidth", "infoTitle",
        "stepsHtml", "fireBtn", "dateLabel", "j.job_id",
        "engineHidden",  # a fixed ' hidden' or '' attribute, computed from the engine's presence
    }
    for expression in re.findall(r"\$\{([^{}]+)\}", card[card.index("return `<div"):]):
        expression = expression.strip()
        assert (
            expression in safe
            or expression.startswith("escapeHtml(")
            or expression.startswith(("isMovie?", "j.status===", "stopBtn ?"))
            or expression.startswith("stopBtn")
        ), expression


def test_escape_html_is_the_shared_helper():
    core = (STATIC / "core.js").read_text(encoding="utf-8")
    body = _function(core, "escapeHtml")
    for character in ("&amp;", "&lt;", "&gt;", "&quot;"):
        assert character in body
