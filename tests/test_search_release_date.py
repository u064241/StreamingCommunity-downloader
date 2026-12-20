# A film's search row gives its day in last_air_date only: the card still shows
# it. A series keeps no release_date (its last_air_date is the latest season's).
from app.core import page


def test_film_without_release_date_takes_last_air_date():
    item = page.normalize_title({"id": 1, "name": "Film", "type": "movie",
                                 "last_air_date": "2026-12-23", "coming_soon": True})
    assert item["release_date"] == "2026-12-23"


def test_series_keeps_no_release_date_from_last_air_date():
    item = page.normalize_title({"id": 2, "name": "Serie", "type": "tv",
                                 "last_air_date": "2026-12-23"})
    assert item["release_date"] is None
    assert item["last_air_date"] == "2026-12-23"


def test_film_with_release_date_keeps_it():
    item = page.normalize_title({"id": 3, "name": "Film", "type": "movie",
                                 "release_date": "2027-01-05", "last_air_date": "2026-12-23"})
    assert item["release_date"] == "2027-01-05"
