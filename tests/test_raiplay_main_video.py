"""The main video of a programme is downloadable; its clips never stand in for it.

``program_puntata_clip.json`` is a real programme (answers of 2026-12-26, only
the needed fields): clips listed first, then a set with the one puntata.
"""
import json
from pathlib import Path

import pytest

from app.providers.raiplay.client import BASE_URL, RaiPlayClient
from app.providers.raiplay.provider import RaiPlayProvider

REAL = json.loads((Path(__file__).parent / "fixtures/raiplay/program_puntata_clip.json").read_text("utf-8"))
MULTI, CONTENT = "RaiPlay Multimedia Set", "RaiPlay Content Set"
CLIP = {"name": "Un clip", "forma": "Clip", "weblink": "/video/2026/01/clip.html"}
FULL = {"name": "Speciale Titolo", "forma": "Integrale", "weblink": "/video/2026/01/intero.html"}


def details(routes, slug="titolo"):
    calls = []

    def transport(method, url, **_):
        path = url.removeprefix(BASE_URL)
        calls.append(path)

        class Response:
            status_code = 200 if path in routes else 404
            content = json.dumps(routes.get(path, {})).encode()
        return Response()

    provider = RaiPlayProvider(client=RaiPlayClient(transport=transport, min_interval=0))
    return provider.details(f"programmi:{slug}"), calls


def block(name, number, *, set_name=None, kind=MULTI):
    key = (set_name or name).replace(" ", "")
    return {"type": "RaiPlay Multimedia Block", "name": name, "id": f"PublishingBlock-{key}",
            "sets": [{"name": set_name or name, "id": f"ContentSet-{key}", "type": kind,
                      "episode_size": {"number": number}, "path_id": f"/programmi/titolo/ContentSet-{key}.json"}]}


def programme(*blocks, layout="multi", name="Titolo"):
    return {"name": name, "first_item_path": "/video/2026/01/clip.json", "first_item_duration": "00:02:00",
            "program_info": {"name": name, "layout": layout}, "blocks": list(blocks)}


@pytest.mark.parametrize("feed", ["content_set", "episodes"])
def test_real_programme_with_clips_first(feed):
    prog = REAL["programme"]
    puntata = prog["blocks"][1]
    path = {"content_set": puntata["sets"][0]["path_id"],
            "episodes": f"/programmi/doccelebrationshow/{puntata['id']}/{puntata['sets'][0]['id']}/episodes.json"}[feed]
    card, _ = details({"/programmi/doccelebrationshow.json": prog, path: REAL[feed]}, "doccelebrationshow")
    assert card.downloadable and card.extra["download_scope"] == "single"
    assert card.extra["video_page_url"] == BASE_URL + REAL["content_set"]["items"][0]["weblink"]


@pytest.mark.parametrize("name,blocks,main", [
    ("Titolo", [block("Clip", 9, kind=CONTENT), block("Puntata", 1)], "Puntata"),
    ("Titolo", [block("Backstage", 1, kind=CONTENT), block("Extra", 3), block("Titolo", 1)], "Titolo"),
    ("Titolo", [block("Le esibizioni", 9, kind=CONTENT), block("Puntata", 1)], "Puntata"),
    ("Titolo", [block("Le esibizioni", 1, kind=CONTENT), block("Il concerto", 1)], "Ilconcerto"),
    ("Speciale Titolo", [block("Clip", 9, kind=CONTENT), block("Speciale Titolo", 1)], "SpecialeTitolo"),
], ids=["clip", "backstage-extra", "other-label", "set-type", "title-looks-like-extra"])
@pytest.mark.parametrize("layout", ["multi", "single"])
def test_main_set_wins_over_the_others(name, blocks, main, layout):
    card, calls = details({"/programmi/titolo.json": programme(*blocks, layout=layout, name=name),
                           f"/programmi/titolo/ContentSet-{main}.json": {"items": [FULL]}})
    assert card.downloadable, calls
    assert card.extra["video_page_url"] == BASE_URL + FULL["weblink"]


@pytest.mark.parametrize("payload", [{"items": [CLIP]}, {"items": []}, None,
                                     {"items": [FULL, {**FULL, "weblink": "/video/2026/01/altro.html"}]}],
                         ids=["clip", "empty", "unreadable", "two"])
@pytest.mark.parametrize("layout", ["multi", "single"])
def test_no_certain_main_video_is_refused(payload, layout, caplog):
    routes = {"/programmi/titolo.json": programme(block("Clip", 9), block("Puntata", 1), layout=layout)}
    if payload is not None:
        routes["/programmi/titolo/ContentSet-Puntata.json"] = payload
    card, _ = details(routes)
    assert not card.downloadable and "video_page_url" not in card.extra
    assert "main video not found" in caplog.text


@pytest.mark.parametrize("layout", ["multi", "single"])
def test_programme_with_only_clips_offers_no_video(layout):
    card, calls = details({"/programmi/titolo.json": programme(
        block("Clip", 1, kind=CONTENT), block("Backstage", 4, kind=CONTENT), layout=layout)})
    assert not card.downloadable and "solo clip" in card.download_disabled_reason
    assert "video_page_url" not in card.extra and "download_scope" not in card.extra
    assert not card.extra.get("season_paths")
    assert calls == ["/programmi/titolo.json"]


def test_plain_film_keeps_its_first_item_without_more_requests():
    card, calls = details({"/programmi/titolo.json": programme(block("Titolo", 1), layout="single")})
    assert card.downloadable and card.extra["video_page_url"] == BASE_URL + "/video/2026/01/clip.html"
    assert calls == ["/programmi/titolo.json"]


def test_series_with_seasons_and_clips_stays_a_series():
    card, calls = details({"/programmi/titolo.json": programme(
        block("Clip", 9, kind=CONTENT), block("Episodi", 8, set_name="Stagione 1"), block("Puntata", 1))})
    assert [s["number"] for s in card.extra["season_paths"]] == [1]
    assert "download_scope" not in card.extra and "video_page_url" not in card.extra
    assert calls == ["/programmi/titolo.json"]
