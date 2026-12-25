"""A RaiPlay video page is queued only when its own data declares no DRM."""
import json as _json

import pytest

from app.providers.contracts import ProviderError
from app.providers.raiplay import parser
from app.providers.raiplay.client import RaiPlayClient, RaiPlayUnavailable
from app.providers.raiplay.provider import RaiPlayProvider

PAGE = "https://www.raiplay.it/video/2026/01/episodio-1.html"


class FakeTransport:
    """Answers only the video JSON twin of PAGE; anything else is a test failure."""

    def __init__(self, payload=None, error=None):
        self.payload, self.error, self.calls = payload, error, []

    def __call__(self, method, url, *, json, headers, timeout):
        self.calls.append(url)
        if self.error:
            raise self.error
        assert url == "https://www.raiplay.it/video/2026/01/episodio-1.json", url

        class Response:
            status_code = 200

            def __init__(self, data):
                self.content = _json.dumps(data).encode("utf-8")

        return Response(self.payload)


def provider(transport):
    return RaiPlayProvider(client=RaiPlayClient(transport=transport, min_interval=0))


def test_video_without_drm_is_downloadable():
    transport = FakeTransport({"name": "Episodio 1", "rights_management": {"rights": {}}})
    assert provider(transport).video_downloadable(PAGE) == (True, None)
    assert transport.calls == ["https://www.raiplay.it/video/2026/01/episodio-1.json"]


def test_video_with_drm_declared_at_top_level_is_refused():
    transport = FakeTransport({"name": "Film", "drm": {"widevine": True}})
    downloadable, reason = provider(transport).video_downloadable(PAGE)
    assert downloadable is False
    assert "DRM" in reason


def test_video_with_drm_one_level_down_is_refused():
    assert parser.video_drm({"program_info": {"license_url": "https://lic.example"}}) is True


def test_unreadable_video_data_fails_closed_as_upstream_error():
    transport = FakeTransport(error=RaiPlayUnavailable("down"))
    with pytest.raises(ProviderError):
        provider(transport).video_downloadable(PAGE)


@pytest.mark.parametrize("path", ["/video/../programmi/x.json", "/programmi/x.json", "/video/x.html"])
def test_client_refuses_non_video_paths(path):
    client = RaiPlayClient(transport=FakeTransport({}), min_interval=0)
    with pytest.raises(ValueError):
        client.video(path)


# ── A programme's flag is not its videos' ────────────────────────────────────
#
# yt-dlp's own regression test ("checking program_info gives false positive for
# DRM"): a clear video under a programme whose rights_management declares DRM.

PROGRAMME_DRM = {"rights_management": {"rights": {"drm": {"Diretta": True, "VOD": True}}}}


class Routes:
    def __init__(self, routes):
        self.routes, self.calls = routes, []

    def __call__(self, method, url, **kwargs):
        path = url.removeprefix("https://www.raiplay.it")
        self.calls.append(path)

        class Response:
            status_code = 200 if path in self.routes else 404
            content = _json.dumps(self.routes.get(path, {})).encode("utf-8")

        return Response()


def _programme(info, blocks=(), name="Titolo"):
    return {"name": name, "first_item_path": "/video/2026/01/episodio-1.json",
            "program_info": {"name": name, **info}, "blocks": list(blocks)}


def _block(name, set_name, number):
    return {"type": "RaiPlay Multimedia Block", "name": name, "id": "PublishingBlock-1",
            "sets": [{"name": set_name, "id": "ContentSet-1", "episode_size": {"number": number},
                      "path_id": "/programmi/titolo/ContentSet-1.json"}]}


SEASON = {"items": [{"name": "Episodio 1", "season": "1", "episode": "1",
                     "weblink": "/video/2026/01/episodio-1.html"}]}


@pytest.fixture
def rai(client, monkeypatch):
    from app.jobs import job_manager
    from app.providers import ProviderRegistry, get_registry
    queued = []
    monkeypatch.setattr(job_manager, "submit_raiplay",
                        lambda url, title, **kw: queued.append((url, kw)) or f"rp-{len(queued)}")

    def install(routes):
        registry = ProviderRegistry()
        registry.register(provider(Routes(routes)))
        client.app.dependency_overrides[get_registry] = lambda: registry
        return client
    install.queued = queued
    yield install
    client.app.dependency_overrides.pop(get_registry, None)


def test_programme_flag_does_not_make_a_video_protected():
    assert parser.video_drm({"name": "Ep", "program_info": PROGRAMME_DRM}) is False
    assert parser.video_drm({**PROGRAMME_DRM, "program_info": {}}) is True


@pytest.mark.parametrize("own,status", [({}, 202), (PROGRAMME_DRM, 409)], ids=["clear", "protected"])
def test_episode_of_a_flagged_programme(rai, own, status, caplog):
    http = rai({"/video/2026/01/episodio-1.json": {"name": "Ep", "program_info": PROGRAMME_DRM, **own}})
    answer = http.post("/api/download/raiplay", json={"url": PAGE, "title": "Ep", "scope": "episode"})
    assert answer.status_code == status, answer.text
    assert len(rai.queued) == (status == 202)
    assert ("RaiPlay download refused" in caplog.text) == (status == 409)


@pytest.mark.parametrize("video,status", [({}, 202), (PROGRAMME_DRM, 409), (None, 409)],
                         ids=["clear", "protected", "unreadable"])
def test_film_of_a_flagged_programme_is_decided_by_its_video(rai, video, status):
    routes = {"/programmi/titolo.json": _programme({"layout": "single", **PROGRAMME_DRM})}
    if video is not None:
        routes["/video/2026/01/episodio-1.json"] = video
    http = rai(routes)
    card = http.get("/api/titles/raiplay/programmi:titolo").json()
    assert card["downloadable"] is (status == 202)
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": "film"})
    assert answer.status_code == status, answer.text


@pytest.mark.parametrize("video,status", [({}, 202), (PROGRAMME_DRM, 409)], ids=["clear", "protected"])
def test_series_of_a_flagged_programme_is_decided_by_an_episode(rai, video, status):
    http = rai({
        "/programmi/titolo.json": _programme({"layout": "multi", **PROGRAMME_DRM},
                                             [_block("Episodi", "Stagione 1", 1)]),
        "/programmi/titolo/PublishingBlock-1/ContentSet-1/episodes.json": SEASON,
        "/video/2026/01/episodio-1.json": video})
    assert http.get("/api/titles/raiplay/programmi:titolo").json()["downloadable"] is True
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": "series"})
    assert answer.status_code == status, answer.text
    assert len(rai.queued) == (status == 202)


PUNTATA_FEED = "/programmi/titolo/PublishingBlock-1/ContentSet-1/episodes.json"
PUNTATA_PAGE = "https://www.raiplay.it/video/2026/01/puntata.html"


def _feed(weblink):
    return {"items": [{"name": "Puntata", "weblink": weblink}]}


@pytest.mark.parametrize("scope", ["film", "series", "auto"])
def test_programme_made_of_one_video_is_downloaded_as_one(rai, scope):
    http = rai({"/programmi/titolo.json": _programme(
                    {"layout": "multi"}, [_block("Titolo", "Titolo", 1), _block("Extra", "Backstage", 4)]),
                PUNTATA_FEED: _feed("/video/2026/01/episodio-1.html")})
    card = http.get("/api/titles/raiplay/programmi:titolo").json()
    assert card["type"] == "tv" and card["download_scope"] == "single"
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": scope})
    assert answer.status_code == 202, answer.text
    assert [url for url, _ in rai.queued] == [PAGE]


def test_single_puntata_is_taken_from_main_set_not_from_a_clip_first(rai):
    # The programme's first item is a clip; the puntata is in the main set.
    programme = {**_programme({"layout": "multi"},
                              [_block("Puntata", "Puntata", 1), _block("Clip", "Clip", 9)]),
                 "first_item_path": "/video/2026/01/clip-1.json"}
    http = rai({"/programmi/titolo.json": programme, PUNTATA_FEED: _feed(PUNTATA_PAGE.removeprefix("https://www.raiplay.it"))})
    card = http.get("/api/titles/raiplay/programmi:titolo").json()
    assert card["download_scope"] == "single" and card["downloadable"] is True
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": "film"})
    assert answer.status_code == 202, answer.text
    assert [url for url, _ in rai.queued] == [PUNTATA_PAGE]


def test_single_puntata_with_unreadable_feed_is_refused_not_clip(rai):
    programme = {**_programme({"layout": "multi"}, [_block("Puntata", "Puntata", 1)]),
                 "first_item_path": "/video/2026/01/clip-1.json"}
    http = rai({"/programmi/titolo.json": programme})   # feed missing: 404
    card = http.get("/api/titles/raiplay/programmi:titolo").json()
    assert card["downloadable"] is False
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": "film"})
    assert answer.status_code == 409
    assert rai.queued == []


@pytest.mark.parametrize("number", [2, None])
def test_unknown_layout_with_more_videos_is_refused_not_guessed(rai, number):
    http = rai({"/programmi/titolo.json": _programme({"layout": "multi"}, [_block("Titolo", "Titolo", number)])})
    answer = http.post("/api/download/raiplay", json={
        "url": "https://www.raiplay.it/programmi/titolo", "title": "Titolo", "scope": "series"})
    assert answer.status_code == 409
    assert "stagione" in answer.json()["detail"]
