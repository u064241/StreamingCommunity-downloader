# A coming-soon series gets its premiere date from its title page (cached,
# budgeted by metadata); aired series and rows with a day ahead are left alone. A
# row flagged with no day ahead is checked: the source's flag outlives the release.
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
    rows = [_row(), _row(id=2, type="movie", coming_soon=False), _row(id=3, coming_soon=False),
            _row(id=4, release_date="2099-05-05")]
    search_router._fill_upcoming_series_dates(rows)
    assert rows[0]["release_date"] == "2027-02-01"
    assert rows[1]["release_date"] is None
    assert rows[2]["release_date"] is None
    assert rows[3]["release_date"] == "2099-05-05"
    assert calls == [("tv", "1", "x")]


def test_lookups_are_bounded_per_search(monkeypatch):
    calls = []
    monkeypatch.setattr(search_router.metadata, "title_metadata",
                        lambda *a, **k: calls.append(a) or {"release_date": None})
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)
    rows = [_row(id=i) for i in range(20)]
    search_router._fill_upcoming_series_dates(rows, films=True)
    assert len(calls) == search_router.UPCOMING_DATE_LOOKUPS


def test_series_with_no_season_out_and_a_future_date_is_coming_soon(monkeypatch):
    monkeypatch.setattr(search_router.metadata, "title_metadata",
                        lambda *a, **k: {"release_date": "2099-01-06"})
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)
    rows = [_row(coming_soon=False, upcoming_seasons=[], seasons_count=0)]
    search_router._fill_upcoming_series_dates(rows)
    assert rows[0]["release_date"] == "2099-01-06"
    assert rows[0]["coming_soon"] is True


def test_series_with_a_past_date_and_no_season_out_is_not_coming_soon(monkeypatch):
    monkeypatch.setattr(search_router.metadata, "title_metadata",
                        lambda *a, **k: {"release_date": "2001-01-06"})
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)
    rows = [_row(coming_soon=False, upcoming_seasons=[], seasons_count=0)]
    search_router._fill_upcoming_series_dates(rows)
    assert rows[0]["coming_soon"] is False


def test_quiet_fill_for_rails_browse_and_archive_never_raises(monkeypatch):
    # Home rails, browse and archive reuse the fill; a lookup failure only
    # leaves the card without a date, it must not fail the page.
    def boom(*a, **k):
        raise RuntimeError("source down")

    monkeypatch.setattr(search_router.metadata, "title_metadata", boom)
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)
    rows = [_row()]
    search_router.fill_upcoming_quietly(rows)
    assert rows[0]["release_date"] is None


def _setup(monkeypatch, fake):
    monkeypatch.setattr(search_router.metadata, "title_metadata", fake)
    monkeypatch.setattr(search_router, "configured_domain", lambda: "d.test")
    monkeypatch.setattr(search_router.source_budget, "version", lambda host: None)


def test_placeholder_date_row_gets_the_premiere_year_from_its_title(monkeypatch):
    # I Pinguini di Madagascar: the source row has only 1970-01-01; the title
    # page's premiere gives 2008. Rows with a real date are never looked up.
    calls = []

    def fake(media_type, title_id, slug, version, *, source):
        calls.append((media_type, title_id))
        return {"year": "2008", "release_date": None}

    _setup(monkeypatch, fake)
    penguins = {"id": 5, "slug": "i-pinguini", "type": "tv", "release_date": None,
                "last_air_date": None, "date_placeholder": True}
    dup = dict(penguins)
    dated = {"id": 6, "slug": "x", "type": "tv", "last_air_date": "2015-01-01",
             "date_placeholder": False}
    rows = [penguins, dup, dated]
    search_router.fill_upcoming_quietly(rows)
    assert penguins["year"] == "2008" and dup["year"] == "2008"
    assert "year" not in dated
    assert calls == [("tv", "5")]


def test_placeholder_year_falls_back_to_the_release_day_and_rejects_epoch(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: {"year": None, "release_date": "2008-11-29"})
    row = {"id": 5, "slug": "s", "type": "tv", "date_placeholder": True}
    search_router.fill_placeholder_years([row])
    assert row["year"] == "2008"
    _setup(monkeypatch, lambda *a, **k: {"year": None, "release_date": None})
    row = {"id": 5, "slug": "s", "type": "tv", "date_placeholder": True}
    search_router.fill_placeholder_years([row])
    assert "year" not in row


def test_placeholder_year_lookups_are_bounded(monkeypatch):
    calls = []
    _setup(monkeypatch, lambda *a, **k: calls.append(a) or {})
    rows = [{"id": i, "slug": "s", "type": "tv", "date_placeholder": True} for i in range(20)]
    search_router.fill_placeholder_years(rows)
    assert len(calls) == search_router.PLACEHOLDER_YEAR_LOOKUPS


def test_film_with_placeholder_date_not_out_yet_is_coming_soon(monkeypatch):
    # Jumanji: Open World in the archive. The list row has no real date, so no
    # banner and an archive card that plays; the title page knows it is ahead.
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2099-12-23", "year": "2099"})
    row = {"id": 66827, "slug": "jumanji-open-world", "type": "movie", "release_date": None,
           "last_air_date": None, "date_placeholder": True, "coming_soon": False}
    search_router.fill_upcoming_quietly([row], films=True)
    assert row["release_date"] == "2099-12-23"
    assert row["coming_soon"] is True


def test_film_already_out_is_not_coming_soon(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2001-01-06"})
    row = {"id": 7, "slug": "x", "type": "movie", "release_date": None, "coming_soon": False}
    search_router._fill_upcoming_series_dates([row], films=True)
    assert row["release_date"] == "2001-01-06"
    assert row["coming_soon"] is False


def test_film_lookups_share_the_per_page_bound(monkeypatch):
    calls = []
    _setup(monkeypatch, lambda *a, **k: calls.append(a) or {})
    rows = [{"id": i, "slug": "s", "type": "movie", "release_date": None} for i in range(20)]
    search_router._fill_upcoming_series_dates(rows, films=True)
    assert len(calls) == search_router.UPCOMING_DATE_LOOKUPS


def test_films_are_not_looked_up_outside_the_archive(monkeypatch):
    calls = []
    _setup(monkeypatch, lambda *a, **k: calls.append(a) or {"release_date": "2099-01-01"})
    row = {"id": 9, "slug": "s", "type": "movie", "release_date": None, "coming_soon": False}
    search_router.fill_upcoming_quietly([row])
    assert calls == [] and row["coming_soon"] is False


def test_film_flagged_on_its_title_page_is_coming_soon_whatever_its_date(monkeypatch):
    # The announced day can pass with the film still not out on the source.
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2001-12-23", "coming_soon": True})
    row = {"id": 66827, "slug": "jumanji-open-world", "type": "movie", "release_date": None,
           "coming_soon": False}
    search_router._fill_upcoming_series_dates([row], films=True)
    assert row["coming_soon"] is True


# ── Flagged by the source, already out ────────────────────────────────────────

def test_a_flagged_film_already_out_loses_the_flag_on_any_page(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2020-01-06", "available": True,
                                         "coming_soon": False})
    rows = [_row(id=1, type="movie", release_date="2020-01-06"), _row(id=2, type="movie")]
    search_router.fill_upcoming_quietly(rows)
    assert [r["coming_soon"] for r in rows] == [False, False]


def test_a_flagged_film_with_no_video_yet_keeps_the_flag(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2020-01-06", "available": False,
                                         "coming_soon": True})
    row = _row(type="movie", release_date="2020-01-06")
    search_router.fill_upcoming_quietly([row])
    assert row["coming_soon"] is True


def test_a_series_whose_awaited_season_is_out_loses_the_banner(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: {"release_date": "2015-01-01", "available": True,
                                         "coming_soon": False, "upcoming_seasons": []})
    row = _row(coming_soon=False, seasons_count=2, upcoming_seasons=[{"number": 2}])
    search_router.fill_upcoming_quietly([row])
    assert row["upcoming_seasons"] == [] and row["coming_soon"] is False


def test_a_title_page_that_could_not_be_read_changes_nothing(monkeypatch):
    _setup(monkeypatch, lambda *a, **k: dict(search_router.metadata.EMPTY))
    rows = [_row(type="movie", release_date="2020-01-06"),
            _row(id=2, coming_soon=False, seasons_count=2, upcoming_seasons=[{"number": 2}])]
    before = [dict(r) for r in rows]
    search_router._fill_upcoming_series_dates(rows)
    assert rows == before


def test_pages_already_read_do_not_use_up_the_bound(monkeypatch):
    calls = []
    _setup(monkeypatch, lambda *a, **k: calls.append(a[1]) or {})
    monkeypatch.setattr(search_router.metadata, "is_cached", lambda t, i: i < 10)
    search_router._fill_upcoming_series_dates([_row(id=i) for i in range(30)])
    assert len(calls) == 10 + search_router.UPCOMING_DATE_LOOKUPS
