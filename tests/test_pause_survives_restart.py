"""A paused download survives an app restart with its staging folder and job id.

Before: startup purged TMP_DIR of every job folder, and the restored job got a
new id, so the resume started from zero and the old partials were gone.
"""
import json
import uuid

from app import jobs as jobs_module
from app.jobs import JobManager
from app.paused_batches import PausedBatchStore, paused_job_ids


def test_a_restored_job_keeps_the_id_it_was_paused_with():
    jm = JobManager()
    job = jm._make_job("Titolo", "film", job_id="0f8fad5b-d9cb-469f-a165-000000000001")
    assert job.job_id == "0f8fad5b-d9cb-469f-a165-000000000001"


def test_a_new_job_still_gets_a_fresh_id():
    jm = JobManager()
    a = jm._make_job("Titolo", "film")
    b = jm._make_job("Titolo", "film")
    assert a.job_id != b.job_id


def test_startup_purge_keeps_the_staging_of_paused_jobs(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_module, "TMP_DIR", tmp_path)
    paused_id = str(uuid.uuid4())
    stale_id = str(uuid.uuid4())
    (tmp_path / paused_id).mkdir()
    (tmp_path / paused_id / "0.ts").write_bytes(b"x")
    (tmp_path / stale_id).mkdir()
    jm = JobManager()
    jm.purge_stale_temp(frozenset({paused_id}))
    assert (tmp_path / paused_id / "0.ts").exists()
    assert not (tmp_path / stale_id).exists()


def test_paused_job_ids_read_from_the_saved_pauses(tmp_path):
    path = tmp_path / "paused_batches.json"
    entries = [{"batch_id": "b1", "recipe": {"kind": "jobs", "items": [
        {"type": "film", "job_id": "job-a"}, {"type": "episode", "job_id": "job-b"}, {"type": "film"}]}}]
    path.write_text(json.dumps(entries), encoding="utf-8")
    assert paused_job_ids(PausedBatchStore(path)) == frozenset({"job-a", "job-b"})
