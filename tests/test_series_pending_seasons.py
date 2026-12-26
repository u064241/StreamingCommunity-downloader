"""Series whose next season is only listed in ``seasons`` (no ``upcoming_seasons``).

Shapes taken from the real title pages (The Pitt, Ahsoka), read with the
opt-in dump on 2026-12-25. Today is fixed so the test does not drift.
"""
import pytest

from app.core import metadata


@pytest.fixture(autouse=True)
def today(monkeypatch):
    monkeypatch.setattr(metadata, "_today", lambda: "2026-12-25")


def _pitt():
    return {
        "type": "tv", "name": "The Pitt", "status": "Returning Series",
        "release_date": "2025-09-24", "last_air_date": "2027-01-07",
        "coming_soon": False, "scws_id": None, "seasons_count": 3,
        "seasons": [
            {"number": 1, "episodes_count": 15, "release_date": "2025-09-24", "name": "Stagione 1"},
            {"number": 2, "episodes_count": 15, "release_date": "2026-01-08", "name": "Stagione 2"},
            {"number": 3, "episodes_count": 0, "release_date": "2027-01-07", "name": "Stagione 3"},
        ],
    }


def _ahsoka():
    return {
        "type": "tv", "name": "Ahsoka", "status": "Returning Series",
        "release_date": "2023-08-22", "last_air_date": "2027-01-19",
        "coming_soon": False, "scws_id": None, "seasons_count": 2,
        "seasons": [
            {"number": 1, "episodes_count": 8, "release_date": None, "name": "Stagione 1"},
            {"number": 2, "episodes_count": 0, "release_date": "2027-01-19", "name": "Stagione 2"},
        ],
    }


def test_the_pitt_keeps_its_upcoming_season_with_the_real_day():
    fields = metadata._from_props(_pitt())

    assert fields["upcoming_seasons"] == [{"number": 3, "release_date": "2027-01-07"}]
    assert fields["release_date"] == "2027-01-07"
    assert fields["available"] is True


def test_ahsoka_keeps_its_upcoming_season_with_the_real_day():
    fields = metadata._from_props(_ahsoka())

    assert fields["upcoming_seasons"] == [{"number": 2, "release_date": "2027-01-19"}]
    assert fields["release_date"] == "2027-01-19"


def test_a_series_with_everything_out_has_no_upcoming_season():
    props = _pitt()
    props["seasons"][2] = {"number": 3, "episodes_count": 10, "release_date": "2026-12-01"}

    assert metadata._from_props(props)["upcoming_seasons"] == []


def test_a_season_already_out_is_not_pending_even_with_a_future_listing():
    props = _pitt()
    props["upcoming_seasons"] = [{"number": 2, "release_date": "2027-02-01"}]

    assert metadata._pending_seasons(props) == [{"number": 3, "release_date": "2027-01-07"}]
