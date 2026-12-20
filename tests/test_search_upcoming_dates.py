# A coming-soon series gets its premiere date from its title page (cached,
# budgeted by metadata); films, aired series and rows with a date are left alone.
from app.routers import search as search_router


def _row(**kw):
    base = {"id": 1, "slug": "x", "type": "tv", "coming_soon": True, "release_date": None}
    base.update(kw)
    return base


def test_coming_soon_series_gets_the_premiere_from_its_title(monkeypatch):
    calls = []

    def fake(media_type, title_id, slug, version, *, source):
        calls.append((media_type, title_id, slug))
        return {"release_date": "2027-02-01"}

    monkeypatch.setattr(search_router.metadata, "title_metadata", fake)
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: "v1")
    rows = [_row(), _row(id=2, type="movie"), _row(id=3, coming_soon=False),
            _row(id=4, release_date="2026-05-05")]
    search_router._fill_upcoming_series_dates(rows)
    assert rows[0]["release_date"] == "2027-02-01"
    assert rows[1]["release_date"] is None
    assert rows[2]["release_date"] is None
    assert rows[3]["release_date"] == "2026-05-05"
    assert calls == [("tv", "1", "x")]


def test_lookups_are_bounded_per_search(monkeypatch):
    calls = []
    monkeypatch.setattr(search_router.metadata, "title_metadata",
                        lambda *a, **k: calls.append(a) or {"release_date": None})
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)
    rows = [_row(id=i) for i in range(20)]
    search_router._fill_upcoming_series_dates(rows)
    assert len(calls) == search_router.UPCOMING_DATE_LOOKUPS
