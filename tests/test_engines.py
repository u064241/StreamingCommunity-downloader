"""Engines status and update banner (app/core/engines.py): no network, no installs."""
import pytest

from app.core import aria2_update, engines, ffmpeg_update, hardware_probe, ytdlp_update


def _tool(update_available=False, installed="1.0", latest="1.1"):
    return {"present": True, "path": "C:/secret/yt-dlp.exe", "installed": installed, "latest": latest,
            "update_available": update_available, "can_update": True, "busy": False, "error": None}


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    engines.invalidate()
    monkeypatch.setattr(engines, "get_ffmpeg_exe", lambda: "ffmpeg.exe")
    monkeypatch.setattr(ffmpeg_update, "status", lambda: {"managed": None, "path": "x"})
    monkeypatch.setattr(hardware_probe, "probe", lambda: {
        "gpus": [{"name": "NVIDIA GeForce GTX 1060"}],
        "encoders": [{"backend": "nvenc", "available": False}, {"backend": "cpu", "available": True}]})
    yield
    engines.invalidate()


def test_nvidia_card_without_working_nvenc_is_a_gap():
    assert engines.gpu_gaps([{"name": "NVIDIA GeForce RTX 4060"}],
                            [{"backend": "nvenc", "available": False}]) == ["nvenc"]


def test_amd_card_with_amf_working_is_no_gap():
    assert engines.gpu_gaps([{"name": "AMD Radeon RX 7600"}],
                            [{"backend": "amf", "available": True}]) == []


def test_intel_only_is_never_a_gap():
    assert engines.gpu_gaps([{"name": "Intel(R) UHD Graphics"}], []) == []


def test_no_gpu_no_gap():
    assert engines.gpu_gaps([], []) == []


def test_banner_names_only_newer_releases_and_gaps(monkeypatch):
    monkeypatch.setattr(ytdlp_update, "status", lambda: _tool(update_available=True))
    monkeypatch.setattr(aria2_update, "status", lambda: _tool(update_available=False))
    snap = engines.snapshot(refresh=True)
    assert snap["banner"] == ["ytdlp", "ffmpeg"]


def test_snapshot_hides_local_path_and_survives_a_failing_check(monkeypatch):
    monkeypatch.setattr(ytdlp_update, "status", lambda: _tool())

    def broken():
        raise OSError("GitHub unreachable at C:/Users/someone")

    monkeypatch.setattr(aria2_update, "status", broken)
    snap = engines.snapshot(refresh=True)
    assert "path" not in snap["ytdlp"]
    assert snap["aria2"]["error"] == "Controllo non riuscito"
    assert "someone" not in repr(snap)


def test_github_is_asked_once_until_invalidated(monkeypatch):
    calls = []

    def counting():
        calls.append(1)
        return _tool()

    monkeypatch.setattr(ytdlp_update, "status", counting)
    monkeypatch.setattr(aria2_update, "status", lambda: _tool())
    engines.snapshot(refresh=True)
    engines.snapshot()
    assert len(calls) == 1
    engines.invalidate()
    engines.snapshot()
    assert len(calls) == 2


def test_missing_ffmpeg_is_not_reported_as_a_gap(monkeypatch):
    def missing():
        raise RuntimeError("no ffmpeg")

    monkeypatch.setattr(engines, "get_ffmpeg_exe", missing)
    monkeypatch.setattr(ytdlp_update, "status", lambda: _tool())
    monkeypatch.setattr(aria2_update, "status", lambda: _tool())
    assert engines.snapshot(refresh=True)["ffmpeg"]["gpu_gaps"] == []
