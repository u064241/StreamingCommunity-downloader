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


def test_epoch_placeholder_is_no_date_for_series():
    # The source sends 1970-01-01 for a series with no air date: no 1970 year.
    item = page.normalize_title({"id": 4, "name": "Serie", "type": "tv",
                                 "last_air_date": "1970-01-01", "seasons_count": 2})
    assert item["last_air_date"] is None
    assert item["release_date"] is None


def test_epoch_placeholder_is_no_date_for_film():
    item = page.normalize_title({"id": 5, "name": "Film", "type": "movie",
                                 "release_date": "1970-01-01", "last_air_date": "1970-01-01"})
    assert item["release_date"] is None
    assert item["last_air_date"] is None


def test_real_old_film_year_is_kept():
    # A real film from 1970 has its own day: only the epoch placeholder goes.
    item = page.normalize_title({"id": 6, "name": "Film", "type": "movie",
                                 "release_date": "1970-03-12"})
    assert item["release_date"] == "1970-03-12"


def test_epoch_placeholder_row_is_flagged_for_the_year_fill():
    # I Pinguini di Madagascar: only 1970-01-01 sent, so the row is flagged.
    item = page.normalize_title({"id": 7, "name": "I Pinguini di Madagascar", "type": "tv",
                                 "last_air_date": "1970-01-01", "seasons_count": 3})
    assert item["date_placeholder"] is True
    real = page.normalize_title({"id": 8, "name": "Serie", "type": "tv",
                                 "last_air_date": "2015-06-01"})
    assert real["date_placeholder"] is False
    none = page.normalize_title({"id": 9, "name": "Serie", "type": "tv"})
    assert none["date_placeholder"] is False


def test_film_with_a_future_day_is_coming_soon_even_unflagged():
    # No flag from the source: the card offered Riproduci, a 404 there.
    film = {"id": 10, "name": "Film", "type": "movie"}
    assert page.normalize_title({**film, "last_air_date": "2099-01-01"})["coming_soon"] is True
    assert page.normalize_title({**film, "release_date": "2099-01-01",
                                 "coming_soon": False})["coming_soon"] is True
    assert page.normalize_title({**film, "last_air_date": "2020-01-01"})["coming_soon"] is False
    assert page.normalize_title(film)["coming_soon"] is False
    # A series' last_air_date is its latest season's, not the title's.
    assert page.normalize_title({**film, "type": "tv",
                                 "last_air_date": "2099-01-01"})["coming_soon"] is False
