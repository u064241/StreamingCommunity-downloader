"""The TMDB key and the English synopsis it buys.

What these pin:
- the key lives in its own file and only its last four characters are ever sent
  back to the browser;
- with no key, or with the panel in Italian, TMDB is never asked (no request,
  no change to the answer);
- the key never reaches a log line, even when requests puts the URL into its
  exception message;
- a refused key is not remembered, so fixing it works at once.
"""

import logging

import pytest
import requests

from app.auth.permissions import ALL_PERMISSIONS
from app.core import metadata, tmdb, tv
from app.routers import tv as tv_router
from tests.conftest import do_setup, make_user, session_for

V3_KEY = "0123456789abcdef0123456789abcdef"
V4_TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJ0bWRiIn0.c2lnbmF0dXJlMTIzNDU2"


@pytest.fixture(autouse=True)
def key_file(tmp_path, monkeypatch):
    path = tmp_path / "tmdb.json"
    monkeypatch.setattr(tmdb, "TMDB_KEY_FILE", path)
    monkeypatch.setattr(tmdb, "_BUILTIN_KEY", "")
    tmdb._cache.clear()
    metadata.clear_cache()
    yield path
    tmdb._cache.clear()


class _Response:
    def __init__(self, status=200, payload=None):
        self.status_code = status
        self._payload = payload if payload is not None else {"name": "Breaking English", "title": "Breaking English", "overview": "A chemistry teacher."}

    def json(self):
        return self._payload


@pytest.fixture
def tmdb_calls(monkeypatch):
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append({"url": url, "params": dict(params or {}), "headers": dict(headers or {})})
        return _Response()

    monkeypatch.setattr(tmdb.requests, "get", fake_get)
    return calls


@pytest.fixture
def admin(client, admin_credentials):
    do_setup(client, admin_credentials)
    user = make_user("boss", "jf-boss-id", int(ALL_PERMISSIONS))
    client.cookies.clear()
    return user, session_for(client, user.id)


def _csrf(admin):
    return {"X-CSRF-Token": admin[1]}


# ── The key ──────────────────────────────────────────────────────────────────

def test_no_key_by_default():
    assert tmdb.status() == {"configured": False, "source": "", "hint": ""}


def test_saving_a_key_shows_only_its_last_four_characters(key_file):
    status = tmdb.save_key(V3_KEY)
    assert status == {"configured": True, "source": "user", "hint": "cdef"}
    assert V3_KEY not in str(status)
    assert V3_KEY in key_file.read_text(encoding="utf-8")


BUILTIN_KEY = "fedcba9876543210fedcba9876543210"


def test_the_built_in_key_works_without_a_user_key(monkeypatch, key_file, tmdb_calls):
    monkeypatch.setattr(tmdb, "_BUILTIN_KEY", BUILTIN_KEY)
    assert tmdb.status() == {"configured": True, "source": "builtin", "hint": ""}
    assert tmdb.english_details("tv", 1396)["overview"] == "A chemistry teacher."
    assert tmdb_calls[0]["params"]["api_key"] == BUILTIN_KEY


def test_the_built_in_key_is_never_shown(monkeypatch, client, admin):
    monkeypatch.setattr(tmdb, "_BUILTIN_KEY", BUILTIN_KEY)
    for res in (client.get("/api/tmdb/key"), client.delete("/api/tmdb/key", headers=_csrf(admin))):
        assert res.status_code == 200
        assert BUILTIN_KEY not in res.text
        assert res.json()["source"] == "builtin"
        assert res.json()["hint"] == ""


def test_a_user_key_overrides_the_built_in_one_and_removing_it_restores_the_built_in(monkeypatch, key_file):
    monkeypatch.setattr(tmdb, "_BUILTIN_KEY", BUILTIN_KEY)
    tmdb.save_key(V3_KEY)
    assert tmdb.status() == {"configured": True, "source": "user", "hint": "cdef"}
    assert tmdb._read_key() == V3_KEY
    assert tmdb.clear_key() == {"configured": True, "source": "builtin", "hint": ""}


def test_a_malformed_key_is_refused(key_file):
    for bad in ("", "short", "has spaces in it 0123456789", "quote\"0123456789abcdef0123",
                "new\nline0123456789abcdef0123"):
        with pytest.raises(ValueError):
            tmdb.save_key(bad)
    assert not key_file.exists()


def test_removing_the_key_deletes_the_file(key_file):
    tmdb.save_key(V3_KEY)
    assert tmdb.clear_key() == {"configured": False, "source": "", "hint": ""}
    assert not key_file.exists()
    assert tmdb.clear_key() == {"configured": False, "source": "", "hint": ""}


def test_the_endpoint_never_sends_the_key_back(client, admin):
    res = client.put("/api/tmdb/key", headers=_csrf(admin), json={"api_key": V3_KEY})
    assert res.status_code == 200
    assert V3_KEY not in res.text
    assert res.json()["hint"] == "cdef"

    got = client.get("/api/tmdb/key")
    assert got.status_code == 200
    assert V3_KEY not in got.text


def test_a_malformed_key_is_a_400(client, admin):
    res = client.put("/api/tmdb/key", headers=_csrf(admin), json={"api_key": "no"})
    assert res.status_code == 400


def test_a_user_without_the_settings_permission_is_refused(client, monkeypatch):
    import dataclasses

    from app.auth import deps
    from app.auth.permissions import Permission

    restricted = dataclasses.replace(deps.LOCAL_USER, permissions=int(Permission.VIEW_LIBRARY))
    monkeypatch.setattr(deps, "LOCAL_USER", restricted)

    assert client.get("/api/tmdb/key").status_code == 403
    assert client.put("/api/tmdb/key", json={"api_key": V3_KEY}).status_code == 403
    assert client.delete("/api/tmdb/key").status_code == 403
    assert tmdb.status()["configured"] is False


# ── The English synopsis ─────────────────────────────────────────────────────

def test_without_a_key_tmdb_is_never_asked(tmdb_calls):
    assert tmdb.english_details("tv", 1396)["overview"] is None
    assert tmdb_calls == []


def test_a_v3_key_goes_in_the_query_string_in_english(tmdb_calls):
    tmdb.save_key(V3_KEY)
    assert tmdb.english_details("tv", 1396)["overview"] == "A chemistry teacher."
    call = tmdb_calls[0]
    assert call["url"] == "https://api.themoviedb.org/3/tv/1396"
    assert call["params"] == {"language": "en-US", "api_key": V3_KEY}
    assert "authorization" not in call["headers"]


def test_a_v4_token_goes_in_the_header(tmdb_calls):
    tmdb.save_key(V4_TOKEN)
    tmdb.english_details("movie", 603)["overview"]
    call = tmdb_calls[0]
    assert call["headers"]["authorization"] == f"Bearer {V4_TOKEN}"
    assert "api_key" not in call["params"]


def test_a_second_lookup_costs_nothing(tmdb_calls):
    tmdb.save_key(V3_KEY)
    tmdb.english_details("tv", 1396)["overview"]
    tmdb.english_details("tv", 1396)["overview"]
    assert len(tmdb_calls) == 1


def test_an_empty_overview_is_no_overview(monkeypatch):
    tmdb.save_key(V3_KEY)
    monkeypatch.setattr(tmdb.requests, "get", lambda *a, **k: _Response(payload={"overview": "  "}))
    assert tmdb.english_details("tv", 1)["overview"] is None


def test_a_refused_key_is_not_remembered(monkeypatch):
    tmdb.save_key(V3_KEY)
    answers = iter([_Response(status=401), _Response()])
    monkeypatch.setattr(tmdb.requests, "get", lambda *a, **k: next(answers))
    assert tmdb.english_details("tv", 1396)["overview"] is None
    assert tmdb.english_details("tv", 1396)["overview"] == "A chemistry teacher."


def test_a_network_error_gives_no_overview_and_no_key_in_the_log(monkeypatch, caplog):
    tmdb.save_key(V3_KEY)

    def boom(url, **kwargs):
        # requests puts the full URL, query string included, into its message.
        raise requests.ConnectionError(f"Max retries exceeded with url: {url}")

    monkeypatch.setattr(tmdb.requests, "get", boom)
    with caplog.at_level(logging.DEBUG):
        assert tmdb.english_details("tv", 1396)["overview"] is None
    assert V3_KEY not in caplog.text


def test_only_movies_and_series_are_looked_up(tmdb_calls):
    tmdb.save_key(V3_KEY)
    assert tmdb.english_details("anime", 1)["overview"] is None
    assert tmdb.english_details("tv", "not-a-number")["overview"] is None
    assert tmdb_calls == []


# ── The metadata endpoint ────────────────────────────────────────────────────

@pytest.fixture
def title(monkeypatch):
    monkeypatch.setattr(metadata, "configured_domain", lambda: "example.test")
    monkeypatch.setattr(tv, "get_title_props", lambda *a, **k: {
        "name": "Scontrarsi", "plot": "Un professore di chimica.", "tmdb_id": 1396,
    })


def test_english_takes_the_english_title_and_synopsis(client, title, tmdb_calls):
    tmdb.save_key(V3_KEY)
    data = client.get("/api/metadata/tv/1?slug=s&version=v1&lang=en").json()
    assert data["plot"] == "A chemistry teacher."
    assert data["name"] == "Breaking English"


def test_a_movie_takes_its_english_title_from_the_title_field(monkeypatch):
    tmdb.save_key(V3_KEY)
    monkeypatch.setattr(tmdb.requests, "get", lambda *a, **k: _Response(
        payload={"title": "In a Holidaze", "name": "ignored", "overview": "A time loop."}))
    assert tmdb.english_details("movie", 9) == {"title": "In a Holidaze", "overview": "A time loop."}


def test_italian_never_asks_tmdb(client, title, tmdb_calls):
    tmdb.save_key(V3_KEY)
    data = client.get("/api/metadata/tv/1?slug=s&version=v1&lang=it").json()
    assert data["plot"] == "Un professore di chimica."
    assert data["name"] == "Scontrarsi"
    assert tmdb_calls == []


def test_english_without_a_key_keeps_the_italian_synopsis(client, title, tmdb_calls):
    data = client.get("/api/metadata/tv/1?slug=s&version=v1&lang=en").json()
    assert data["plot"] == "Un professore di chimica."
    assert tmdb_calls == []


def test_an_unknown_language_is_refused(client, title):
    assert client.get("/api/metadata/tv/1?slug=s&version=v1&lang=fr").status_code == 422


# ── The English captions of episodes ─────────────────────────────────────────

def test_a_season_costs_one_request_and_keeps_only_real_captions(monkeypatch):
    tmdb.save_key(V3_KEY)
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append(url)
        return _Response(payload={"episodes": [
            {"episode_number": 1, "overview": "The pilot."},
            {"episode_number": 2, "overview": "   "},
            {"episode_number": 3, "overview": None},
        ]})

    monkeypatch.setattr(tmdb.requests, "get", fake_get)
    assert tmdb.english_episode_plots(1396, 1) == {1: "The pilot."}
    assert tmdb.english_episode_plots(1396, 1) == {1: "The pilot."}
    assert calls == ["https://api.themoviedb.org/3/tv/1396/season/1"]


def test_english_episodes_take_their_captions_from_tmdb(client, monkeypatch, tmdb_calls):
    tmdb.save_key(V3_KEY)
    monkeypatch.setattr(metadata, "cached_tmdb_id", lambda *a, **k: 1396)
    monkeypatch.setattr(tv_router, "get_info_season", lambda *a, **k: [
        {"id": 10, "n": 1, "name": "Pilota", "plot": "Il pilota italiano.", "duration": 40, "still": None},
        {"id": 11, "n": 2, "name": "Due", "plot": "Italiano.", "duration": 40, "still": None},
    ])
    monkeypatch.setattr(tmdb.requests, "get", lambda *a, **k: _Response(payload={
        "episodes": [{"episode_number": 1, "overview": "The pilot."}]}))
    rows = client.get("/api/tv/1396/seasons/1/episodes?slug=s&version=v1&token=t&lang=en").json()
    assert rows[0]["plot"] == "The pilot."
    assert rows[1]["plot"] == "Italiano."


def test_italian_episodes_never_ask_tmdb(client, monkeypatch, tmdb_calls):
    tmdb.save_key(V3_KEY)
    monkeypatch.setattr(metadata, "cached_tmdb_id", lambda *a, **k: 1396)
    monkeypatch.setattr(tv_router, "get_info_season", lambda *a, **k: [
        {"id": 10, "n": 1, "name": "Pilota", "plot": "Il pilota italiano.", "duration": 40, "still": None},
    ])
    rows = client.get("/api/tv/1396/seasons/1/episodes?slug=s&version=v1&token=t&lang=it").json()
    assert rows[0]["plot"] == "Il pilota italiano."
    assert tmdb_calls == []
