"""A paused batch survives a restart: its recipe is kept on disk while paused.

The jobs themselves are never written to disk (their stream token expires). On
startup the batch is rebuilt from its recipe - episodes enumerated again, a
fresh token - and submitted held in pause, so nothing starts before the user
resumes it.
"""

import json
import threading
import time

from app.jobs import JobManager
from app.paused_batches import PausedBatchStore
from app.routers import downloads


def _wait_for(predicate, timeout=3):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if predicate():
            return True
        time.sleep(0.01)
    return False


def test_store_keeps_paused_batches_across_instances(tmp_path):
    path = tmp_path / "paused.json"
    recipe = {"kind": "series", "label": "Serie", "user_id": None, "body": {"tv_id": 7}}
    store = PausedBatchStore(path)
    store.add("b1", recipe)
    store.add("b2", recipe)
    assert store.remove("b2") is True
    assert store.remove("b2") is False

    again = PausedBatchStore(path)
    assert [e["batch_id"] for e in again.list_all()] == ["b1"]
    assert again.list_all()[0]["recipe"] == recipe


def test_corrupt_store_is_set_aside_not_overwritten(tmp_path):
    path = tmp_path / "paused.json"
    path.write_text("{not a list", encoding="utf-8")
    store = PausedBatchStore(path)
    assert store.list_all() == []
    assert not path.exists()  # moved aside, so the next save cannot wipe it


def test_held_batch_submits_paused_and_runs_only_after_resume():
    jm = JobManager()
    jm.update_max_concurrent(3)
    ran = []

    def fake_download(name, **kwargs):
        ran.append(name)
        return "ok"

    try:
        jm.hold_batch("held")
        jobs = [jm._make_job(f"t{i}", "episode", batch_id="held") for i in range(2)]
        for i, job in enumerate(jobs):
            jm._submit_job(job, fake_download, f"t{i}")
        assert {j.status for j in jobs} == {"paused"}
        time.sleep(0.1)
        assert ran == []

        jm.release_batch_hold("held")
        assert jm.resume_batch("held") == 2
        assert _wait_for(lambda: all(j.status == "done" for j in jobs))
        assert sorted(ran) == ["t0", "t1"]
    finally:
        jm._executor.shutdown(wait=False)


def test_pause_is_persisted_only_when_a_recipe_is_known(tmp_path, monkeypatch):
    store = PausedBatchStore(tmp_path / "paused.json")
    monkeypatch.setattr(downloads, "_paused_store", store)
    recipe = {"kind": "season", "label": "S1", "user_id": None, "body": {"tv_id": 1}}

    assert downloads._persist_pause("unknown") is False
    downloads._remember_recipe("known", recipe)
    assert downloads._persist_pause("known") is True
    assert [e["batch_id"] for e in store.list_all()] == ["known"]

    downloads._forget_paused("known")
    assert store.list_all() == []


def test_restore_rebuilds_batch_held_paused(tmp_path, monkeypatch):
    store = PausedBatchStore(tmp_path / "paused.json")
    monkeypatch.setattr(downloads, "_paused_store", store)
    ran = []

    def fake_download(name, **kwargs):
        ran.append(name)
        return "ok"

    jm = downloads.job_manager

    def fake_season_submits(body, user_id, label):
        def make(index):
            def submit(batch_id):
                job = jm._make_job(f"ep{index}", "episode", batch_id=batch_id)
                return jm._submit_job(job, fake_download, f"ep{index}")
            return submit
        return [make(i) for i in range(2)], 0

    monkeypatch.setattr(downloads, "_season_submits", fake_season_submits)
    recipe = {"kind": "season", "label": "S2", "user_id": None,
              "body": {"source": "streamingcommunity", "tv_id": 9, "slug": "x",
                       "tv_name": "X", "season": 2, "year": None,
                       "audio_languages": ["ita"], "subtitle_languages": ["ita"],
                       "only_missing": False, "scheduled_at": None}}
    store.add("restored-batch", recipe)

    done = threading.Event()
    original = downloads._restore_batch

    def run_and_mark(entry):
        original(entry)
        done.set()

    monkeypatch.setattr(downloads, "_restore_batch", run_and_mark)
    downloads.restore_paused_batches(store)
    assert done.wait(timeout=3)

    jobs = [j for j in jm._jobs.values() if j.batch_id == "restored-batch"]
    try:
        assert len(jobs) == 2
        assert {j.status for j in jobs} == {"paused"}
        time.sleep(0.1)
        assert ran == []
        assert json.loads((tmp_path / "paused.json").read_text(encoding="utf-8"))
    finally:
        for j in jobs:
            j.cancel_event.set()
        jm.cancel_batch("restored-batch")
        jm._executor.shutdown(wait=False)
