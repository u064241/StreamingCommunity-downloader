import json
import logging
import threading
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup

from app.core import source_budget
from app.core.metadata import sane_date
from app.core.headers import get_headers

logger = logging.getLogger(__name__)

# The source answers sixty titles to a search page. This used to keep 21 of
# them for no reason anyone recorded, which is most of a search thrown away.
_RESULT_CAP = 60


def _data_page(html: str) -> dict:
    """The Inertia payload rendered into ``<div id="app" data-page="...">``.

    The same JSON the site's XHR API answers, read out of the server-rendered
    page instead — so no asset version, no X-Inertia headers, no session cookie
    and no XSRF token to keep in step with the site.

    BeautifulSoup decodes the attribute's HTML entities itself, which is why
    there is no ``html.unescape()`` here and must not be one: the payload is
    escaped exactly once, and a second pass would turn a plot's ``&amp;amp;``
    into ``&``.

    Raises LookupError when the page carries no payload — kept distinct from
    the ValueError a malformed one raises, because ``get_domain_version``
    answers those two differently.
    """
    app_div = BeautifulSoup(html, "lxml").find("div", {"id": "app"})
    raw = app_div.get("data-page") if app_div else None
    if not raw:
        raise LookupError("the page carries no data-page payload")
    return json.loads(raw)


# The locale segment StreamingCommunity puts in front of its pages. Not every
# host has one: some clones answer 404 to /it/search and serve /search (#34).
_LOCALE = "/it"

# Which form each host answered to, remembered per host so a rotation starts
# fresh and nothing needs clearing. Only a 404 moves it, and in both
# directions, so a host that changes its layout is followed either way.
_locale_by_host: dict[str, str] = {}
_locale_lock = threading.Lock()


def locale(domain: str) -> str:
    """``/it``, or ``""`` for a host known to serve its pages without it."""
    with _locale_lock:
        return _locale_by_host.get(domain, _LOCALE)


def site_url(domain: str, path: str = "") -> str:
    """``https://{domain}/it{path}``, in the form this host answers to."""
    return f"https://{domain}{locale(domain)}{path}"


def _budgeted_get(url: str, **kwargs) -> requests.Response:
    """One GET to the source, paid for out of the hourly budget.

    Raises ``source_budget.SourceUnavailable`` without sending anything while
    the source is in backoff or the budget is spent. A 403, 429 or 503 answer
    starts (or extends) the backoff.
    """
    source_budget.acquire(urlparse(url).path or "/")
    try:
        response = requests.get(url, **kwargs)
    except Exception:
        # No answer at all (timeout, dropped connection, DNS): the most likely
        # sign of a rotated domain, so the error listeners hear about it too.
        source_budget.report_error(f"no answer {urlparse(url).path}")
        raise
    source_budget.observe(getattr(response, "status_code", None), urlparse(url).path)
    return response


def _props(response, host: str | None) -> dict:
    """The page's props, noting the site version it was rendered under."""
    payload = _data_page(response.text)
    source_budget.note_version(host, payload.get("version"))
    return payload.get("props") or {}


def get_localized(domain: str, path: str, **kwargs) -> requests.Response:
    """GET a page of the source, with or without the locale segment.

    The remembered form is tried first, so a host that works costs exactly the
    one request it always did. On a 404 the other form is tried once, and
    adopted only if it is not a 404 too: a title that genuinely does not exist
    answers 404 both ways, and must not flip the host.
    """
    current = locale(domain)
    response = _budgeted_get(f"https://{domain}{current}{path}", **kwargs)
    if getattr(response, "status_code", None) != 404:
        return response
    other = "" if current else _LOCALE
    retry = _budgeted_get(f"https://{domain}{other}{path}", **kwargs)
    if getattr(retry, "status_code", None) == 404:
        return response
    with _locale_lock:
        _locale_by_host[domain] = other
    logger.info("%s serves its pages %s the %s segment", domain,
                "with" if other else "without", _LOCALE)
    return retry


def fetch_page_props(url: str, *, params: dict | None = None, timeout: int = 10) -> dict:
    """The ``props`` of one server-rendered page.

    One request, no session: the payload is in the HTML the source hands to any
    visitor. Shared by the search and by the start page's shelves.
    """
    response = _budgeted_get(
        url, params=params, headers={"user-agent": get_headers()}, timeout=timeout,
    )
    response.raise_for_status()
    return _props(response, urlparse(url).hostname)


def fetch_site_props(domain: str, path: str = "", *, params: dict | None = None,
                     timeout: int = 10) -> dict:
    """``fetch_page_props`` for a page of the source, locale segment or not."""
    response = get_localized(
        domain, path, params=params, headers={"user-agent": get_headers()}, timeout=timeout,
    )
    response.raise_for_status()
    return _props(response, domain)


def get_domain_version(domain: str) -> str | None:
    """Verify domain is reachable and return site version string.

    Three answers, and the callers read them differently:
    ``RuntimeError`` is unreachable, ``None`` is a page that could not be
    parsed, ``""`` is a page with no version in it. ``domain_recovery.verify()``
    treats the last two as "not the source" while ``PUT /api/domain`` accepts
    them, because an administrator typing a host in is making a decision and a
    page we do not control is not.
    """
    # Inside the budget and the backoff, like every other page of the source:
    # the domain watcher used to knock on the home page every few minutes even
    # while the source was refusing us. During a pause (or with the budget
    # spent) nothing is sent and the last version this host served is the
    # answer; with none known, ``SourceUnavailable`` says "paused", which is
    # not "dead". A 403/429/503 starts the backoff and raises ``SourceRefused``
    # (also a SourceUnavailable): a refusal proves the host is there, so
    # callers must not read it as a dead domain.
    try:
        source_budget.acquire("/")
    except source_budget.SourceUnavailable:
        known = source_budget.version(domain)
        if known:
            return known
        raise
    site_url = f"https://{domain}"
    try:
        response = requests.get(site_url, headers={"user-agent": get_headers()}, timeout=10)
    except Exception as e:
        source_budget.report_error("no answer / (domain check)")
        raise RuntimeError(f"Cannot reach {domain}: {e}")
    status = getattr(response, "status_code", None)
    source_budget.observe(status, "/ (domain check)")
    if status in source_budget.PUSHBACK_STATUSES:
        raise source_budget.SourceRefused(status, source_budget.backoff_until())
    try:
        response.raise_for_status()
    except Exception as e:
        raise RuntimeError(f"Cannot reach {domain}: {e}")

    try:
        payload = _data_page(response.text)
        found = payload.get("version", "")
        _home_identity[domain] = looks_like_home(payload)
        source_budget.note_version(domain, found)
        return found
    except LookupError:
        _home_identity[domain] = False
        # A 200 with no payload in it (a parked page, a captive portal) is not
        # the source either: an answer the panel did not expect.
        source_budget.report_error("unexpected page / (domain check)")
        return ""
    except Exception as e:
        _home_identity[domain] = False
        source_budget.report_error("unexpected page / (domain check)")
        logger.warning("Cannot extract version from %s: %s", domain, e)
        return None


# The identity of the real site's start page, read from the payload
# ``get_domain_version`` already fetched (never a request of its own). Taken
# from what the panel already depends on, not invented: the Inertia component
# of the home page (tests/fixtures/sc_home_page.json: ``"component": "Home/Home"``)
# and its ``props.sliders`` carrying at least one of the machine names the
# start page is keyed on (``home._LABELS``: trending, latest, top10; the
# fixture has trending and top10). A page that merely answers as some Inertia
# app with a version string does not carry them.
# The real site reports the start page as "Home/Home" (checked 2026-11-19).
HOME_COMPONENTS = frozenset({"Home", "Home/Home"})
HOME_SLIDER_NAMES = frozenset({"trending", "latest", "top10"})

# host -> whether the last home page it served carried the identity.
_home_identity: dict[str, bool] = {}


def looks_like_home(payload) -> bool:
    """Whether an Inertia payload is the real site's start page. No I/O."""
    if not isinstance(payload, dict) or payload.get("component") not in HOME_COMPONENTS:
        return False
    props = payload.get("props")
    sliders = props.get("sliders") if isinstance(props, dict) else None
    if not isinstance(sliders, list):
        return False
    return any(isinstance(s, dict) and s.get("name") in HOME_SLIDER_NAMES for s in sliders)


def home_identity(host: str | None) -> bool | None:
    """Whether *host*'s last home page carried the identity; None if never read."""
    return _home_identity.get(host) if host else None


def _poster(images) -> str | None:
    for img in (images or []):
        if img.get("type") == "poster":
            return img.get("filename")
    return None


def _backdrop(images) -> str | None:
    """Return the source's wide artwork without an extra metadata request."""
    for kind in ("background", "cover"):
        for img in (images or []):
            if img.get("type") == kind and img.get("filename"):
                return img.get("filename")
    return None


def _genre_names(value) -> list[str]:
    """Genre names from a list of dicts or strings; anything else gives []."""
    if not isinstance(value, list):
        return []
    names = []
    for g in value:
        name = g.get("name") if isinstance(g, dict) else g
        if isinstance(name, str) and name.strip():
            names.append(name.strip())
    return names


def _only_placeholder_dates(t: dict) -> bool:
    """True when the row carries dates and every one is the epoch placeholder."""
    sent = [t.get(k) for k in ("release_date", "last_air_date")
            if str(t.get(k) or "").strip()]
    return bool(sent) and all(sane_date(v) is None for v in sent)


def normalize_title(t: dict) -> dict | None:
    """One raw title into the shape the panel renders, or None if unusable.

    A row without an id or a name cannot be opened, requested or downloaded, so
    it is dropped rather than rendered as a card that does nothing. The start
    page reuses this, and one malformed row in a slider must not take the whole
    shelf with it.

    ``poster`` is a bare filename here: the frontend routes it through
    ``/api/image/{filename}``, where the host is resolved server-side. Only
    AnimeUnity emits an absolute URL.
    """
    # ``is None`` rather than falsiness: an id of 0 is a legal id, and dropping
    # it would silently lose a title.
    if t.get("id") is None or not str(t.get("name") or "").strip():
        return None
    return {
        "name": t["name"],
        "type": t.get("type"),
        "id": t["id"],
        "slug": t.get("slug", ""),
        # Names only, when the source sends them with the title: the hover
        # preview shows them, and nothing is fetched to get them.
        "genres": _genre_names(t.get("genres")),
        "score": t.get("score"),
        # A film's two dates are the same day (metadata._year): a film row
        # that sends only last_air_date still gets its day for the card.
        "release_date": sane_date(t.get("release_date"))
            or (sane_date(t.get("last_air_date")) if t.get("type") == "movie" else None),
        "last_air_date": sane_date(t.get("last_air_date")),
        # The source sent only the epoch placeholder (1970-01-01) as a date:
        # the card has no year until routers.search.fill_placeholder_years
        # reads the premiere off the title page.
        "date_placeholder": _only_placeholder_dates(t),
        "age": t.get("age"),
        "seasons_count": t.get("seasons_count", 0),
        "poster": _poster(t.get("images", [])),
        "backdrop": _backdrop(t.get("images", [])),
        "coming_soon": bool(t.get("coming_soon")),
        "upcoming_seasons": t.get("upcoming_seasons") or [],
    }


# A search answer ten minutes old is as good as a new one: titles are added a
# few times a day, and nobody repeats a query to see a minute's difference.
SEARCH_TTL = 10 * 60
_search_cache = source_budget.SourceCache("search", SEARCH_TTL, max_entries=256)


def _search_key(title_search: str, domain: str, page: int, media_type: str | None) -> tuple:
    return (domain, " ".join(title_search.split()).casefold(), page, media_type)


def search_info(title_search: str, domain: str, *, page: int = 1,
                media_type: str | None = None) -> dict | None:
    """When the cached answer to this search was fetched, and whether it is stale.

    Never does any I/O; None when nothing is cached.
    """
    entry = _search_cache.entry(_search_key(title_search, domain, page, media_type))
    if entry is None:
        return None
    return {"updated_at": entry.fetched_at,
            "fresh": _search_cache.is_fresh(entry, domain)}


def clear_search_cache() -> None:
    _search_cache.clear()


def search(title_search: str, domain: str, *, page: int = 1,
           media_type: str | None = None) -> list[dict]:
    """Search the source.

    ``page`` is 1-based and the source's pages are disjoint, sixty to a page.
    ``media_type`` keeps only "movie" or only "tv", and is applied **before**
    the cap: filtering afterwards would answer "no films" to a search whose
    films all sat at position 22.

    The source has no filter of its own, so this one is **per page** and the
    source groups its results by kind: measured, "the" answers sixty series and
    not one film on page 1, while its films sit on later pages. A filtered page
    coming back empty therefore means "none of that kind here", never "no more
    results" — which is why the panel keeps offering the next page while a
    filter is on.

    ``page`` and ``media_type`` are keyword-only so that ``domain`` stays the
    second positional argument and out of reach of a caller that fumbles the
    order — it is the one argument that must never come from a request.

    Answers are cached for ``SEARCH_TTL`` (with jitter) per query, page and
    type; past that, an expired answer is still served while the source is in
    backoff or the hourly budget is spent (see ``source_budget``).
    """
    def load():
        params = {"q": title_search}
        if page > 1:
            params["page"] = page

        props = fetch_site_props(domain, "/search", params=params)
        source_budget.note_fields("search", props)
        titles = props.get("titles") or []

        if media_type:
            titles = [t for t in titles if t.get("type") == media_type]

        return [t for t in (normalize_title(raw) for raw in titles[:_RESULT_CAP]) if t]

    results, _ = source_budget.get_or_load(
        _search_cache, _search_key(title_search, domain, page, media_type), load,
        host=domain, label="search")
    return list(results)
