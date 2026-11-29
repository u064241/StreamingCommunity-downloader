"""Templates carry no inline <script> blocks: the panel's CSP is script-src 'self'.

An inline block is silently refused by the browser, so the page loses whatever
it was meant to set up (the theme, the artwork generation) without an error.
"""
import re
from pathlib import Path

TEMPLATES = Path(__file__).resolve().parents[1] / "app" / "templates"
INLINE_SCRIPT = re.compile(r"<script\b(?![^>]*\bsrc=)[^>]*>", re.IGNORECASE)


def test_templates_have_no_inline_script_blocks():
    offenders = []
    for path in TEMPLATES.rglob("*.html"):
        for match in INLINE_SCRIPT.finditer(path.read_text(encoding="utf-8")):
            offenders.append(f"{path.name}: {match.group(0)}")
    assert offenders == []
