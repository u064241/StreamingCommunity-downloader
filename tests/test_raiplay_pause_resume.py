"""A paused RaiPlay download keeps yt-dlp's partial files; a cancel removes them."""
import contextlib
from pathlib import Path

import pytest

from app.core import raiplay, ytdlp_update
from app.progress import DownloadCancelledError

BASE_URL = "https://www.raiplay.it"


@pytest.fixture
def partial_engine(monkeypatch, tmp_path):
    """yt-dlp faked at _attempt: writes a partial file, then 'stops' as a pause or cancel does."""
    monkeypatch.setattr(ytdlp_update, "executable", lambda: str(tmp_path / "yt-dlp.exe"))
    monkeypatch.setattr(ytdlp_update, "require_executable", lambda: str(tmp_path / "yt-dlp.exe"))
    monkeypatch.setattr(ytdlp_update, "in_use", lambda: contextlib.nullcontext())
    monkeypatch.setattr("app.providers.raiplay.parser.video_page", lambda url: url)

    def attempt(exe, url, target_dir, stem, work_dir, progress_factory=None, cancel_event=None):
        Path(target_dir).mkdir(parents=True, exist_ok=True)
        (Path(target_dir) / f"{stem}.mp4.part").write_bytes(b"half downloaded")
        raise DownloadCancelledError()

    monkeypatch.setattr(raiplay, "_attempt", attempt)
    return tmp_path


def test_pause_keeps_partial_file(partial_engine):
    with pytest.raises(DownloadCancelledError):
        raiplay.download(BASE_URL + "/video/test.html", "Test", str(partial_engine),
                         keep_partials=lambda: True)
    assert (partial_engine / "Test.mp4.part").read_bytes() == b"half downloaded"


def test_cancel_removes_partial_file(partial_engine):
    with pytest.raises(DownloadCancelledError):
        raiplay.download(BASE_URL + "/video/test.html", "Test", str(partial_engine),
                         keep_partials=lambda: False)
    assert not (partial_engine / "Test.mp4.part").exists()


def test_no_keep_callable_removes_partial_file(partial_engine):
    with pytest.raises(DownloadCancelledError):
        raiplay.download(BASE_URL + "/video/test.html", "Test", str(partial_engine))
    assert not (partial_engine / "Test.mp4.part").exists()


def test_discard_job_partials_targets_season_episode_folder(tmp_path):
    folder = tmp_path / "Show" / "Season 02"
    folder.mkdir(parents=True)
    part = folder / "Show S02E03 - Titolo.mp4.part"
    part.write_bytes(b"x")
    removed = raiplay.discard_job_partials("Show", str(tmp_path), season=2,
                                           episode_number="3", episode_title="Titolo")
    assert not part.exists()
    assert removed
