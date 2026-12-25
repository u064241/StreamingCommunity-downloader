"""Delete goes to the Recycle Bin unless the caller asks for a permanent delete."""
from pathlib import Path

from app.routers import files


def test_default_sends_to_recycle_bin_and_keeps_file_on_disk(tmp_path, monkeypatch):
    sent = []
    monkeypatch.setattr(files, "send_to_trash", lambda p: sent.append(Path(p)))
    target = tmp_path / "film.mp4"
    target.write_bytes(b"x")
    files._delete_sync(target)
    assert sent == [target]
    assert target.exists()  # the recycle bin call is what removes it, not us


def test_permanent_removes_file_and_folder(tmp_path, monkeypatch):
    monkeypatch.setattr(files, "send_to_trash", lambda p: (_ for _ in ()).throw(AssertionError("no trash")))
    file = tmp_path / "film.mp4"
    file.write_bytes(b"x")
    folder = tmp_path / "Serie"
    folder.mkdir()
    (folder / "ep.mp4").write_bytes(b"y")
    files._delete_sync(file, permanent=True)
    files._delete_sync(folder, permanent=True)
    assert not file.exists() and not folder.exists()


def test_batch_passes_mode_through(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(files, "_safe_path_strict", lambda p: tmp_path / p)
    monkeypatch.setattr(files, "_delete_sync", lambda target, permanent=False: calls.append((target.name, permanent)))
    (tmp_path / "a.mp4").write_bytes(b"x")
    files._batch_delete_sync(["a.mp4"], True)
    files._batch_delete_sync(["a.mp4"])
    assert calls == [("a.mp4", True), ("a.mp4", False)]
