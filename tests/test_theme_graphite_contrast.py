"""Contrasto WCAG dei pulsanti nel tema Grafite.

Il tema Grafite ha un accento chiaro (``--accent: #d2d8e2``). Ogni regola che
scrive testo bianco su ``var(--accent)`` diventa illeggibile (circa 1.4:1).
Il test ricostruisce la cascata dai file CSS reali, nell'ordine di base.html,
e misura il rapporto di contrasto di testo e sfondo dei controlli principali.

Semplificazioni dichiarate: si considerano solo le regole di primo livello
(i blocchi ``@media`` sono ignorati), ``opacity`` non viene applicata e uno
sfondo semitrasparente o assente viene composto su ``--bg-surface``.
"""
from __future__ import annotations

import re
from pathlib import Path

import pytest

CSS_DIR = Path(__file__).resolve().parents[1] / "app" / "static" / "css"
CSS_ORDER = ["tokens.css", "base.css", "components.css", "layout.css", "pages.css", "responsive.css"]
THEME = "graphite"
THEME_PREFIX = re.compile(r'^html\[data-theme="%s"\]\s+' % THEME)
MIN_RATIO = 4.5


def _norm(selector: str) -> str:
    return re.sub(r"\s+", " ", selector).strip()


def _top_level_rules(text: str):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    i, n = 0, len(text)
    while i < n:
        brace = text.find("{", i)
        if brace < 0:
            return
        head = text[i:brace].strip()
        if head.startswith("@"):
            depth, j = 1, brace + 1
            while j < n and depth:
                depth += {"{": 1, "}": -1}.get(text[j], 0)
                j += 1
            i = j
            continue
        end = text.find("}", brace)
        body = text[brace + 1:end]
        i = end + 1
        decls = []
        for part in body.split(";"):
            if ":" not in part:
                continue
            prop, value = part.split(":", 1)
            important = "!important" in value
            decls.append((prop.strip().lower(), value.replace("!important", "").strip(), important))
        yield [_norm(s) for s in head.split(",")], decls


def _specificity(selector: str):
    ids = len(re.findall(r"#[\w-]+", selector))
    attrs = len(re.findall(r"\[[^\]]*\]", selector))
    sel = re.sub(r"\[[^\]]*\]", "", selector)
    classes = len(re.findall(r"\.[\w-]+", sel))
    pseudo = len([p for p in re.findall(r"(?<!:):([\w-]+)", sel) if p not in ("not", "has", "is")])
    elements = len(re.findall(r"(?:^|[\s>+~(])([a-zA-Z][\w-]*)", sel))
    return ids, classes + attrs + pseudo, elements


def _load():
    rules = []
    for order, name in enumerate(CSS_ORDER):
        for idx, (selectors, decls) in enumerate(_top_level_rules((CSS_DIR / name).read_text(encoding="utf-8"))):
            rules.append(((order, idx), selectors, decls))
    variables = {}
    for _, selectors, decls in rules:
        if ":root" in selectors or f'html[data-theme="{THEME}"]' in selectors:
            for prop, value, _imp in decls:
                if prop.startswith("--"):
                    variables[prop] = value
    return rules, variables


RULES, VARS = _load()


def _resolve(value: str) -> str:
    for _ in range(10):
        new = re.sub(r"var\((--[\w-]+)\)", lambda m: VARS.get(m.group(1), m.group(0)), value)
        if new == value:
            break
        value = new
    return value


def _computed(match: set[str], prop_names: tuple[str, ...]):
    best = None
    for pos, selectors, decls in RULES:
        for sel in selectors:
            plain = THEME_PREFIX.sub("", sel)
            if plain not in match:
                continue
            for prop, value, important in decls:
                if prop in prop_names:
                    key = (important, _specificity(sel), pos)
                    if best is None or key >= best[0]:
                        best = (key, value)
    return _resolve(best[1]) if best else None


def _rgb(text: str):
    m = re.search(r"rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)", text)
    if m:
        alpha = float(m.group(4)) if m.group(4) else 1.0
        return tuple(int(m.group(k)) for k in (1, 2, 3)), alpha
    m = re.search(r"#([0-9a-fA-F]{3,8})\b", text)
    if m:
        h = m.group(1)
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        return tuple(int(h[k:k + 2], 16) for k in (0, 2, 4)), 1.0
    if "transparent" in text or text.strip() == "none":
        return (0, 0, 0), 0.0
    raise AssertionError(f"colore non interpretabile: {text!r}")


def _blend(color, alpha, under):
    return tuple(round(c * alpha + u * (1 - alpha)) for c, u in zip(color, under))


def _lum(rgb):
    out = []
    for c in rgb:
        c = c / 255
        out.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]


def _ratio(a, b):
    hi, lo = sorted((_lum(a), _lum(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


# Ogni elemento è descritto dall'insieme di selettori che lo colpiscono.
TARGETS = {
    "btn-primary": {".btn", ".btn-primary"},
    "btn-primary:hover": {".btn", ".btn-primary", ".btn-primary:hover"},
    "btn-ghost-primary": {".btn", ".btn-ghost-primary"},
    "btn-ghost-primary:hover": {".btn", ".btn-ghost-primary", ".btn-ghost-primary:hover"},
    "btn-secondary": {".btn", ".btn-secondary"},
    "btn-secondary:hover": {".btn", ".btn-secondary", ".btn-secondary:hover"},
    "btn-outline-secondary": {".btn", ".btn-outline-secondary"},
    "btn-outline-primary": {".btn", ".btn-outline-primary"},
    "btn-outline-success": {".btn", ".btn-outline-success"},
    "btn-outline-warning": {".btn", ".btn-outline-warning"},
    "btn-outline-danger": {".btn", ".btn-outline-danger"},
    "btn-ghost-secondary": {".btn", ".btn-ghost-secondary"},
    "btn-success": {".btn", ".btn-success"},
    "btn-danger": {".btn", ".btn-danger"},
    "btn-warning": {".btn", ".btn-warning"},
    "source-btn": {".source-btn", ".source-btn:not(.active)"},
    "source-btn.active": {".source-btn", ".source-btn.active"},
    "queue-filter": {".queue-filter"},
    "queue-filter.active": {".queue-filter", ".queue-filter.active"},
    "nav-tab": {".nav-tabs .nav-link"},
    "nav-tab.active": {".nav-tabs .nav-link", ".nav-tabs .nav-link.active"},
    "th-tab.active": {".th-tab", ".th-tab.active"},
    "sidebar nav-link.active": {"aside.navbar .nav-link", "aside.navbar .nav-link.active"},
    "sidebar nav-link.active icon": {".nav-link-icon", "aside.navbar .nav-link.active .nav-link-icon"},
    "search button": {".sc-searchbar .sc-search-btn"},
    "season pill.active": {".th-season-pill", ".th-season-pill.active"},
    "perm-chip checked": {".perm-chip", ".perm-chip:has(input:checked)"},
    "th-track.on (chip)": {".th-track", ".th-track.on"},
    "notif-badge": {".notif-badge"},
}

# L'icona della voce attiva eredita lo sfondo della voce stessa.
BACKGROUND_FROM = {"sidebar nav-link.active icon": "sidebar nav-link.active"}


def _pair(name):
    surface, _ = _rgb(VARS["--bg-surface"])
    bg_name = BACKGROUND_FROM.get(name, name)
    bg_value = _computed(TARGETS[bg_name], ("background", "background-color"))
    if bg_value is None:
        bg = surface
    else:
        assert "gradient" not in bg_value, bg_value
        color, alpha = _rgb(bg_value)
        bg = _blend(color, alpha, surface)
    fg_value = _computed(TARGETS[name], ("color",))
    assert fg_value is not None, f"{name}: nessun colore del testo trovato"
    fg_color, fg_alpha = _rgb(fg_value)
    return _blend(fg_color, fg_alpha, bg), bg


def test_graphite_theme_variables_are_loaded():
    assert VARS["--accent"].lower() == "#d2d8e2"
    assert VARS["--bg-surface"].lower() == "#24272d"


@pytest.mark.parametrize("name", sorted(TARGETS))
def test_graphite_button_text_contrast(name):
    fg, bg = _pair(name)
    ratio = _ratio(fg, bg)
    assert ratio >= MIN_RATIO, f"{name}: testo {fg} su sfondo {bg} = {ratio:.2f}:1 (< {MIN_RATIO})"


def test_cascade_helper_sees_dark_theme_unchanged():
    """Controllo del motore: fuori da Grafite il primario resta quello di base."""
    value = None
    best = None
    for pos, selectors, decls in RULES:
        for sel in selectors:
            if sel not in {".btn", ".btn-primary"}:
                continue
            for prop, val, important in decls:
                if prop in ("background", "background-color"):
                    key = (important, _specificity(sel), pos)
                    if best is None or key >= best:
                        best, value = key, val
    assert "var(--accent)" in value
