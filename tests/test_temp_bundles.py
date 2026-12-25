"""Stale PyInstaller _MEI folders are removed at startup; a folder in use is not."""
import os

from app.core import temp_bundles


def _bundle(root, name):
    folder = root / name
    folder.mkdir()
    (folder / "python3.dll").write_bytes(b"x" * 10)
    return folder


def test_stale_folders_removed_current_and_others_kept(tmp_path):
    stale = _bundle(tmp_path, "_MEI1000")
    current = _bundle(tmp_path, "_MEI2000")
    other = _bundle(tmp_path, "unrelated")
    removed = temp_bundles.purge_stale_bundles(tmp_path, current=current)
    assert removed == 1
    assert not stale.exists()
    assert current.exists()
    assert other.exists()


def test_folder_in_use_is_skipped(tmp_path, monkeypatch):
    busy = _bundle(tmp_path, "_MEI3000")
    real_rename = os.rename

    def rename(src, dst):
        if str(src) == str(busy):
            raise PermissionError("in use")
        return real_rename(src, dst)

    monkeypatch.setattr(temp_bundles.os, "rename", rename)
    assert temp_bundles.purge_stale_bundles(tmp_path) == 0
    assert busy.exists()


def test_half_deleted_trash_is_finished(tmp_path):
    trash = _bundle(tmp_path, "_MEI-trash-_MEI4000")
    assert temp_bundles.purge_stale_bundles(tmp_path) == 1
    assert not trash.exists()


def test_background_purge_only_when_frozen(monkeypatch):
    started = []
    monkeypatch.delattr(temp_bundles.sys, "frozen", raising=False)
    monkeypatch.setattr(temp_bundles.threading, "Thread",
                        lambda **kw: started.append(kw) or type("T", (), {"start": lambda self: None})())
    temp_bundles.start_background_purge()
    assert started == []
