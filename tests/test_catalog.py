import pytest
import requests

from app.core import catalog, home, page
from tests.conftest import enable_open_mode


@pytest.fixture(autouse=True)
def clean_cache():
    catalog.clear_cache()
    yield
    catalog.clear_cache()


def title(n, **extra):
    return {"id": n, "name": f"Title {n}", "type": "movie", **extra}


def test_genre_mapping_paging_and_source_type(monkeypatch):
    calls = []
    def fetch(host, path, params=None):
        calls.append((host, path, params))
        if not path:
            return {"genres": [{"id": 4, "name": "Azione & avventura", "type": "movie"},
                               {"id": 5, "name": "Hidden", "hidden": 1}]}
        return {"label": "Azione", "titles": [title(n) for n in range(60)]}
    monkeypatch.setattr(page, "fetch_site_props", fetch)
    result = catalog.browse("source.test", "genre", genre_id=4, number=2, media_type="movie")
    assert calls[-1] == ("source.test", "/browse/genre", {"page": 2, "type": "movie", "g": "Azione & avventura"})
    assert result["has_more"] and result["page"] == 2
    assert len(catalog.genres("source.test")) == 1
    with pytest.raises(ValueError):
        catalog.browse("source.test", "genre", genre_id=5)


def test_has_more_uses_raw_count_before_normalization(monkeypatch):
    monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {"titles": [title(1)] + [{}] * 59})
    result = catalog.browse("source.test", "latest")
    assert len(result["items"]) == 1 and result["has_more"]
    assert not catalog.browse("source.test", "latest", number=50)["has_more"]


def test_upcoming_flags_survive_normalization(monkeypatch):
    monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {
        "label": "In arrivo", "titles": [title(1, coming_soon=True, upcoming_seasons=[{"number": 2}])]})
    result = catalog.browse("source.test", "upcoming")
    assert result["items"][0]["coming_soon"] is True
    assert result["items"][0]["upcoming_seasons"] == [{"number": 2}]
    assert not result["has_more"]


def test_cache_expiry_domain_and_home_invalidation(monkeypatch):
    calls = []
    clock = [0]
    monkeypatch.setattr(catalog.time, "monotonic", lambda: clock[0])
    def fetch(host, *a, **k):
        calls.append(host)
        return {"titles": []}
    monkeypatch.setattr(page, "fetch_site_props", fetch)
    catalog.browse("a.test", "upcoming")
    catalog.browse("a.test", "upcoming")
    catalog.browse("b.test", "upcoming")
    clock[0] = catalog.TTL * 1.2 + 1  # past the ±20% jitter
    catalog.browse("a.test", "upcoming")
    home.clear_cache("streamingcommunity")
    catalog.browse("a.test", "upcoming")
    assert calls == ["a.test", "b.test", "a.test", "a.test"]


@pytest.mark.parametrize("failure", [requests.Timeout(), RuntimeError("bad payload")])
def test_failed_fetch_is_retryable(monkeypatch, failure):
    def fail(*a, **k):
        raise failure
    monkeypatch.setattr(page, "fetch_site_props", fail)
    with pytest.raises(type(failure)):
        catalog.browse("a.test", "upcoming")
    monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {"titles": []})
    assert catalog.browse("a.test", "upcoming")["items"] == []


def test_malformed_payload_is_not_cached(monkeypatch):
    monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {"titles": {"invalid": []}})
    with pytest.raises(RuntimeError):
        catalog.browse("a.test", "latest")
    monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {"titles": []})
    assert catalog.browse("a.test", "latest")["items"] == []


@pytest.mark.parametrize("path", ["/api/browse", "/api/home/section"])
def test_catalog_endpoints_validate_and_use_configured_host(client, monkeypatch, path):
    enable_open_mode()
    from app.routers import home as router
    seen = []
    monkeypatch.setattr(router, "configured_domain", lambda: "trusted.test")
    monkeypatch.setattr(catalog, "browse", lambda host, *a, **k: seen.append(host) or {"items": []})
    assert client.get(path + "?section=upcoming&domain=evil.test").status_code == 200
    assert seen == ["trusted.test"]
    for query in ["section=invalid", "section=latest&page=0", "section=latest&page=51", "section=genre&genre_id=-1"]:
        assert client.get(path + "?" + query).status_code == 422
    monkeypatch.setattr(router, "configured_domain", lambda: "")
    assert client.get(path + "?section=upcoming").status_code == 409


def test_catalog_answers_the_local_user_and_writes_refuse_cross_site(client, monkeypatch, stub_jobs):
    """No accounts, so no privilege to lack: the catalogue answers the local
    user. What still protects the panel is the Origin / Sec-Fetch-Site guard,
    which refuses a write driven by another site's page.

    Replaces the old "requires search privilege" 403 test, which needed an
    account without permissions — something that no longer exists."""
    from app.routers import home as router

    monkeypatch.setattr(router, "configured_domain", lambda: "trusted.test")
    monkeypatch.setattr(catalog, "browse",
                        lambda host, *a, **k: {"items": [title(1)], "has_more": False, "page": 1})
    for path in ["/api/browse?section=upcoming", "/api/home/section?section=latest"]:
        response = client.get(path)
        assert response.status_code == 200, path
        assert response.json()["items"][0]["id"] == 1

    body = {"id": 1, "title": "Movie"}
    for headers in ({"Origin": "https://evil.example"},
                    {"Sec-Fetch-Site": "cross-site"},
                    {"Origin": "null"}):
        response = client.post("/api/download/film", json=body, headers=headers)
        assert response.status_code == 403, headers
    assert stub_jobs == []

    # The same write from the panel's own origin goes through: it is the
    # origin that was refused, not the endpoint.
    response = client.post("/api/download/film", json=body,
                           headers={"Origin": "http://testserver", "Sec-Fetch-Site": "same-origin"})
    assert response.status_code == 202
    assert len(stub_jobs) == 1


# ── "In arrivo" without the titles already out ────────────────────────────────

@pytest.fixture
def upcoming_api(client, monkeypatch):
    """The section as the panel gets it, from raw rows and raw title pages."""
    enable_open_mode()
    from app.core import metadata, tv
    from app.routers import home as router
    from app.routers import search as search_router
    for module in (router, search_router, metadata):
        monkeypatch.setattr(module, "configured_domain", lambda: "trusted.test")
    metadata.clear_cache()
    asked = []

    def ids(rows, pages=None, path="/api/home/section?section=upcoming"):
        def props(title_id, *a, **k):
            asked.append(int(title_id))
            answer = (pages or {}).get(int(title_id))
            if answer is None:
                raise RuntimeError("down")
            return answer
        monkeypatch.setattr(tv, "get_title_props", props)
        monkeypatch.setattr(page, "fetch_site_props", lambda *a, **k: {"titles": rows})
        items = client.get(path).json()["items"]
        ids.items = {i["id"]: i for i in items}
        return [i["id"] for i in items]
    ids.asked = asked
    yield ids
    metadata.clear_cache()


def _film(n, **extra):
    return title(n, slug=f"t-{n}", **extra)


def _series(n, **extra):
    return title(n, slug=f"t-{n}", **{"type": "tv", "seasons_count": 1, **extra})


def test_upcoming_section_drops_the_films_already_out(upcoming_api):
    out = {"type": "movie", "release_date": "2020-01-01", "scws_id": 5}
    rows = [_film(1, last_air_date="2020-01-01"),
            _film(2, last_air_date="2020-01-01", coming_soon=True),
            _film(3),   # no date on the row, the title page has it
            _film(4, last_air_date="2099-01-01")]
    pages = {1: out, 2: {**out, "coming_soon": True}, 3: out}
    assert upcoming_api(rows, pages) == [4]
    assert upcoming_api.items[4]["coming_soon"] is True
    assert 4 not in upcoming_api.asked


def test_upcoming_section_keeps_a_film_past_its_day_with_no_video(upcoming_api):
    # Jumanji: Open World: announced day past, watch page still a 404.
    page_ = {"type": "movie", "release_date": "2020-12-23", "scws_id": None}
    rows = [_film(1, last_air_date="2020-12-23", coming_soon=True), _film(2, last_air_date="2020-12-23")]
    assert upcoming_api(rows, {1: {**page_, "coming_soon": True}, 2: page_}) == [1, 2]


def test_upcoming_section_drops_the_series_already_out(upcoming_api):
    aired = {"number": 1, "episodes_count": 8, "release_date": "2020-01-01"}
    tv = {"type": "tv", "seasons_count": 1, "release_date": "2020-01-01", "seasons": [aired]}
    next_ = {"number": 2, "episodes_count": 0, "release_date": "2099-01-01"}
    rows = [_series(1),                                             # nothing awaited
            _series(2, coming_soon=True),                           # stale flag
            _series(3, upcoming_seasons=[{"number": 1}]),           # that season is out
            _series(4, upcoming_seasons=[{"number": 2}]),           # really awaited
            _series(5, upcoming_seasons=[{"number": 1}]),           # first season, not out
            _series(6, seasons_count=0)]
    pages = {2: {**tv, "coming_soon": True},
             3: {**tv, "upcoming_seasons": [{"number": 1}]},
             4: {**tv, "upcoming_seasons": [{"number": 2}], "seasons": [aired, next_]},
             5: {**tv, "release_date": None, "upcoming_seasons": [{"number": 1}],
                 "seasons": [{**next_, "number": 1}]},
             6: {"type": "tv", "seasons_count": 0, "release_date": "2099-02-01"}}
    assert upcoming_api(rows, pages) == [4, 5, 6]
    assert upcoming_api.items[4]["release_date"] == "2099-01-01"
    assert 1 not in upcoming_api.asked


def test_upcoming_section_survives_unreadable_title_pages(upcoming_api):
    rows = [_film(1, coming_soon=True), _film(2), _film(3, last_air_date="2020-01-01"),
            _series(4, upcoming_seasons=[{"number": 2}]), _series(5)]
    # The row's own word: a past day with no flag, or seasons with none
    # awaited, is not upcoming.
    assert upcoming_api(rows) == [1, 2, 4]


def test_upcoming_lookups_are_bounded_and_go_on_at_the_next_visit(upcoming_api):
    from app.routers.search import UPCOMING_DATE_LOOKUPS
    rows = [_film(n, coming_soon=True, last_air_date="2020-01-01") for n in range(1, 11)]
    pages = {n: {"type": "movie", "plot": "x", "coming_soon": True, "scws_id": n,
                 "release_date": "2020-01-01"} for n in range(1, 11)}
    assert upcoming_api(rows, pages) == [7, 8, 9, 10]
    assert len(upcoming_api.asked) == UPCOMING_DATE_LOOKUPS
    assert upcoming_api(rows, pages) == []
    assert sorted(upcoming_api.asked) == list(range(1, 11))


def test_a_film_found_out_leaves_in_arrivo_and_enters_the_archive(upcoming_api):
    rows = [_film(1, last_air_date="2020-01-01", coming_soon=True)]
    pages = {1: {"type": "movie", "coming_soon": True, "scws_id": 5, "release_date": "2020-01-01"}}
    assert upcoming_api(rows, pages) == []
    assert upcoming_api(rows, pages, path="/api/archive") == [1]
    assert upcoming_api.items[1]["coming_soon"] is False
    assert upcoming_api.asked == [1]
