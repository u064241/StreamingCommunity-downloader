# A film download is a batch of one, so its group carries Pausa/Annulla as a
# series does. stub_jobs binds the real submit_film signature, so a bad kwarg
# fails here.
from app import downloads_notify


def test_film_download_is_registered_as_a_batch_of_one(client, stub_jobs):
    response = client.post("/api/download/film", json={"id": 1, "title": "Movie"})
    assert response.status_code == 202
    body = response.json()
    assert body["job_id"] == "job-1"
    assert body["batch_id"]
    name, args, kwargs = stub_jobs[0]
    assert name == "submit_film"
    assert kwargs["batch_id"] == body["batch_id"]
    assert kwargs["batch_kind"] == "film" and kwargs["batch_label"] == "Movie"
    assert body["batch_id"] in downloads_notify._batches
