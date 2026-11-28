"""The "Guarda" button: the watch address is built locally, never fetched."""
import pytest
import requests

from app.routers import titles


@pytest.fixture(autouse=True)
def _no_network(monkeypatch):
    def refuse(*_a, **_k):
        raise AssertionError("Watch address must not touch the network")

    monkeypatch.setattr(requests, "request", refuse)
    monkeypatch.setattr(requests, "get", refuse)
    monkeypatch.setattr(titles, "configured_domain", lambda: "s.test")


def test_watch_url_uses_the_configured_domain_and_numeric_id(client):
    response = client.get("/api/titles/streamingcommunity/1994-matrix/watch-url")
    assert response.status_code == 200, response.text
    assert response.json() == {"url": "https://s.test/it/watch/1994"}


def test_an_episode_points_at_its_own_watch_page(client):
    response = client.get("/api/titles/streamingcommunity/500-serie/watch-url", params={"episode": "9001"})
    assert response.json() == {"url": "https://s.test/it/watch/500?e=9001"}


def test_a_bad_episode_id_is_refused(client):
    response = client.get("/api/titles/streamingcommunity/500-serie/watch-url", params={"episode": "x&evil=1"})
    assert response.status_code == 422


def test_plain_numeric_id_is_accepted(client):
    response = client.get("/api/titles/streamingcommunity/77/watch-url")
    assert response.json() == {"url": "https://s.test/it/watch/77"}


@pytest.mark.parametrize("path", [
    "/api/titles/streamingcommunity/matrix/watch-url",   # no numeric id
    "/api/titles/animeunity/1-anime/watch-url",          # no watch page there
    "/api/titles/raiplay/programmi%3Aserie/watch-url",   # no watch page there
])
def test_other_titles_or_sources_are_refused(client, path):
    assert client.get(path).status_code == 422
