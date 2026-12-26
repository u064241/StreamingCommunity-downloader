"""Every kind of download paused survives a restart, not only seasons and series.

Before, a film, a single episode or a RaiPlay video had no recipe: the pause was
not saved, the app waited for it instead of closing, and it was gone at restart.
The "restart" here is a second JobManager reading the same file.
"""
import json
import time

import pytest

from app import jobs as jobs_module
from app.jobs import JobManager
from app.paused_batches import PausedBatchStore
from app.routers import downloads

RAI = "https://www.raiplay.it/video/2026/01/film.html"
LANGS = {"audio_languages": ["eng"], "subtitle_languages": ["ita"]}

FILM = ("/api/download/film", {"id": 5, "title": "Film", "year": "2020", **LANGS})
EPISODE = ("/api/download/episode", {
    "tv_id": 9, "eps": [{"id": 1, "n": "1", "name": "Uno"}, {"id": 2, "n": "2", "name": "Due"}],
    "ep_index": 1, "token": "old-token", "tv_name": "Serie", "season": 3, **LANGS})
ANIME = ("/api/download/anime", {"anime_id": "7-x", "episode": {"id": 4, "number": 12},
                                 "anime_name": "Anime", **LANGS})
RAIPLAY = ("/api/download/raiplay", {"url": RAI, "title": "Rai", "scope": "episode",
                                     "season_number": 2, "episode_number": "4",
                                     "external_id": "programmi:rai"})


def _wait_for(predicate, timeout=3):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if predicate():
            return True
        time.sleep(0.01)
    return False


@pytest.fixture
def panel(client, monkeypatch, tmp_path):
    """The real endpoints and a real JobManager; only the downloads are fake."""
    from app.core import animeunity, film, raiplay, tv
    from app.progress import DownloadCancelledError
    from app.providers.raiplay import RaiPlayProvider

    runs, managers = [], []

    class Panel:
        path = tmp_path / "paused.json"

        def start(self):
            jm = JobManager()
            managers.append(jm)
            monkeypatch.setattr(downloads, "job_manager", jm)
            monkeypatch.setattr(downloads, "_recipes", {})
            self.jm, self.store = jm, PausedBatchStore(self.path)
            downloads.set_paused_store(self.store)
            for entry in self.store.list_all():
                downloads._restore_batch(entry)
            return jm

        def stop(self):
            assert self.jm.shutdown(timeout=5)

        def job(self):
            (job,) = self.jm._jobs.values()
            return job

        def saved(self):
            return json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else []

    def fake(name):
        def download(*args, cancel_event=None, **kwargs):
            runs.append((name, args, kwargs))
            if len(runs) == 1:          # the first run goes on until stopped
                assert cancel_event.wait(5)
                raise DownloadCancelledError()
            return "ok"
        return download

    monkeypatch.setattr(downloads, "_paused_store", None)
    monkeypatch.setattr(film, "download_film", fake("film"))
    monkeypatch.setattr(tv, "download_episode", fake("episode"))
    monkeypatch.setattr(animeunity, "download_anime_episode", fake("anime"))
    monkeypatch.setattr(raiplay, "download", fake("raiplay"))
    monkeypatch.setattr(tv, "get_token", lambda tv_id, domain: "fresh-token")
    monkeypatch.setattr(RaiPlayProvider, "video_downloadable", lambda self, page: (True, None))
    monkeypatch.setattr(jobs_module, "_get_library_path", lambda kind: str(tmp_path / kind))
    panel = Panel()
    panel.runs, panel.client = runs, client
    panel.start()
    yield panel
    jobs_module.set_durable_pause_source(lambda: frozenset())
    for jm in managers:
        jm.shutdown(timeout=5)


def _start_and_pause(panel, request):
    url, body = request
    answer = panel.client.post(url, json=body)
    assert answer.status_code == 202, answer.text
    assert _wait_for(lambda: panel.runs)
    job = panel.job()
    path = f"batch/{job.batch_id}" if job.batch_id else job.job_id
    assert panel.client.post(f"/api/download/{path}/pause").status_code == 200
    assert _wait_for(lambda: job.parked is not None)
    return job


@pytest.mark.parametrize("request_", [FILM, EPISODE, ANIME, RAIPLAY],
                         ids=["film", "episode", "anime", "raiplay"])
def test_pause_is_saved_lets_the_app_close_and_comes_back(panel, request_):
    old = _start_and_pause(panel, request_)
    text = panel.path.read_text(encoding="utf-8")
    assert "token" not in text and "example.test" not in text
    assert _wait_for(lambda: not panel.jm.has_active_work())

    panel.stop()                        # the shutdown cancels the job...
    assert len(panel.saved()) == 1      # ...and the pause stays on disk

    panel.start()
    new = panel.job()
    # Same id as before the restart: its staging folder is the resume's.
    assert new.status == "paused" and new.job_id == old.job_id
    assert (new.title, new.type, new.source, new.external_id, new.season, new.episode_number) == (
        old.title, old.type, old.source, old.external_id, old.season, old.episode_number)
    assert len(panel.runs) == 1
    assert _wait_for(lambda: not panel.jm.has_active_work())

    answer = panel.client.post(f"/api/download/batch/{new.batch_id}/resume")
    assert answer.status_code == 200
    assert _wait_for(lambda: new.status == "done")
    assert panel.saved() == []

    (name, first, kw1), (again, second, kw2) = panel.runs
    drop = ("temp_dir", "progress_factory", "keep_partials")  # a closure per job
    assert name == again
    assert {k: v for k, v in kw1.items() if k not in drop} == {k: v for k, v in kw2.items() if k not in drop}
    if name == "episode":
        assert second[1][second[2]] == first[1][first[2]]
        assert second[4] == "fresh-token"
    else:
        assert first == second


def test_restored_pause_survives_a_second_restart(panel):
    _start_and_pause(panel, FILM)
    for _ in range(2):
        panel.stop()
        panel.start()
        assert panel.job().status == "paused"
    assert len(panel.saved()) == 1


@pytest.mark.parametrize("request_", [FILM, EPISODE], ids=["film", "episode"])
def test_cancelled_paused_download_does_not_come_back(panel, request_):
    job = _start_and_pause(panel, request_)
    assert panel.client.delete(f"/api/download/{job.job_id}").status_code == 200
    assert panel.saved() == []


def test_cancel_all_forgets_the_saved_pauses(panel):
    _start_and_pause(panel, FILM)
    assert panel.client.post("/api/download/all/cancel").json() == {"cancelled": 1}
    assert panel.saved() == []


def test_lone_job_resumed_is_forgotten(panel):
    job = _start_and_pause(panel, EPISODE)
    assert panel.client.post(f"/api/download/{job.job_id}/resume").status_code == 200
    assert panel.saved() == []


def test_a_download_that_ends_as_the_pause_lands_is_not_saved(panel):
    job = _start_and_pause(panel, FILM)
    job.status = "done"
    panel.jm._notify_listeners(job)
    assert panel.saved() == []


def test_a_job_that_cannot_be_rebuilt_is_not_saved_and_holds_the_app_open(panel):
    job = _start_and_pause(panel, EPISODE)
    panel.store.remove(job.job_id)
    job.call = None
    assert downloads._persist_pause(job.job_id) is False
    assert panel.jm.has_active_work()


def test_unreachable_source_keeps_the_entry_for_the_next_start(panel, monkeypatch):
    from app.core import tv
    _start_and_pause(panel, EPISODE)
    panel.stop()

    def down(*_a):
        raise RuntimeError("source down")
    monkeypatch.setattr(tv, "get_token", down)
    panel.start()
    assert not panel.jm._jobs
    assert len(panel.saved()) == 1


def test_a_request_owned_job_is_left_to_the_request_queue(panel, monkeypatch):
    from app.requests import models
    monkeypatch.setattr(models, "get_by_job_id", lambda job_id: object())
    _start_and_pause(panel, EPISODE)
    assert panel.saved() == []
