"""installs.json (known install folders) and rotation of update backups."""
from datetime import datetime, timezone
import json
import os
from pathlib import Path

from app import installs, portable_updates

EXE = "StreamingCommunityDownloader.exe"
DAY = 24 * 60 * 60


def _copy(folder: Path, marker=True) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / EXE).write_bytes(b"exe")
    if marker:
        (folder / "sc-distribution.json").write_text('{"schema":1}', encoding="utf-8")
    return folder


def test_installs_file_lives_in_local_app_data():
    path = installs.installs_file({"LOCALAPPDATA": r"C:\Users\x\AppData\Local"})
    assert path == Path(r"C:\Users\x\AppData\Local") / "StreamingCommunityDownloader" / "installs.json"
    assert installs.installs_file({}) is None


def test_record_writes_current_folder(tmp_path):
    target = tmp_path / "data" / "installs.json"
    here = _copy(tmp_path / "Città app")
    now = datetime(2026, 12, 21, 10, 30, 5, 123, tzinfo=timezone.utc)
    installs.record(here, "2.8.13", "installed", path=target, now=now)
    raw = target.read_bytes()
    raw.decode("ascii")  # the setup parses it without a JSON library
    assert b"\r\n" in raw
    data = json.loads(raw)
    assert data == {"schema": 1, "installs": [{
        "path": str(here), "version": "2.8.13", "kind": "installed",
        "last_start": "2026-12-21T10:30:05Z"}]}
    # One object per line, keys in the order the setup expects.
    line = [l for l in raw.decode().splitlines() if '"path"' in l][0].strip()
    assert line.startswith('{"path": "') and line.endswith("}")
    assert line.index('"version"') < line.index('"kind"') < line.index('"last_start"')


def test_record_updates_own_entry_keeps_live_copies_drops_gone_ones(tmp_path):
    target = tmp_path / "installs.json"
    here = _copy(tmp_path / "app")
    live = _copy(tmp_path / "old-portable")
    no_marker = _copy(tmp_path / "no-marker", marker=False)
    gone = tmp_path / "gone"
    target.write_text(json.dumps({"schema": 1, "installs": [
        {"path": str(here).upper() + "\\", "version": "2.8.10", "kind": "portable", "last_start": "x"},
        {"path": str(live), "version": "2.8.9", "kind": "portable", "last_start": "y"},
        {"path": str(live) + "\\", "version": "2.8.9", "kind": "portable", "last_start": "dup"},
        {"path": str(no_marker), "version": "2.8.8"},
        {"path": str(gone), "version": "2.8.7"},
        {"version": "no path"}, "junk",
    ]}), encoding="utf-8")
    entries = installs.record(here, "2.8.13", "installed", path=target)
    assert [e["path"] for e in entries] == [str(here), str(live)]
    assert entries[0]["version"] == "2.8.13" and entries[0]["kind"] == "installed"
    assert entries[1] == {"path": str(live), "version": "2.8.9", "kind": "portable", "last_start": "y"}
    assert json.loads(target.read_text())["installs"] == entries
    assert not list(tmp_path.glob(".installs.json.*"))


def test_record_rebuilds_a_corrupt_file(tmp_path):
    target = tmp_path / "installs.json"
    target.write_text("{not json", encoding="utf-8")
    here = _copy(tmp_path / "app")
    assert [e["path"] for e in installs.record(here, "2.8.13", "portable", path=target)] == [str(here)]


def _backups(folder: Path, now: float, ages_days: dict[str, float]) -> None:
    for name, age in ages_days.items():
        path = folder / f"StreamingCommunityDownloader.previous-{name}.exe"
        path.write_bytes(b"old")
        os.utime(path, (now - age * DAY, now - age * DAY))


def test_prune_keeps_only_the_newest_backup_within_seven_days(tmp_path):
    now = 1_800_000_000.0
    exe = _copy(tmp_path) / EXE
    _backups(tmp_path, now, {"a": 1, "b": 3, "c": 20})
    (tmp_path / "Other.previous-1.exe").write_bytes(b"x")
    removed = portable_updates.prune_update_backups(exe, now=now)
    assert sorted(p.name for p in removed) == [
        "StreamingCommunityDownloader.previous-b.exe", "StreamingCommunityDownloader.previous-c.exe"]
    assert (tmp_path / "StreamingCommunityDownloader.previous-a.exe").exists()
    assert exe.exists() and (tmp_path / "Other.previous-1.exe").exists()


def test_prune_removes_every_failed_rollback_leftover_at_start(tmp_path):
    now = 1_800_000_000.0
    exe = _copy(tmp_path) / EXE
    _backups(tmp_path, now, {"a": 1})
    for name in ("StreamingCommunityDownloader.failed.exe", "StreamingCommunityDownloader.failed-1.exe"):
        path = tmp_path / name
        path.write_bytes(b"x")
        os.utime(path, (now, now))  # brand new: removed regardless of age
    (tmp_path / "Other.failed.exe").write_bytes(b"x")
    (tmp_path / "StreamingCommunityDownloader.failed-dir.exe").mkdir()
    removed = portable_updates.prune_update_backups(exe, now=now)
    assert sorted(p.name for p in removed) == [
        "StreamingCommunityDownloader.failed-1.exe", "StreamingCommunityDownloader.failed.exe"]
    assert (tmp_path / "StreamingCommunityDownloader.previous-a.exe").exists()
    assert (tmp_path / "Other.failed.exe").exists() and exe.exists()
    assert (tmp_path / "StreamingCommunityDownloader.failed-dir.exe").is_dir()


def test_prune_never_deletes_a_running_failed_exe(tmp_path):
    exe = tmp_path / "StreamingCommunityDownloader.failed.exe"
    exe.write_bytes(b"running")
    assert portable_updates.prune_update_backups(exe) == []
    assert exe.exists()


def test_prune_removes_the_last_backup_after_seven_days(tmp_path):
    now = 1_800_000_000.0
    exe = _copy(tmp_path) / EXE
    _backups(tmp_path, now, {"a": 6.9})
    assert portable_updates.prune_update_backups(exe, now=now) == []
    removed = portable_updates.prune_update_backups(exe, now=now + 0.2 * DAY)
    assert [p.name for p in removed] == ["StreamingCommunityDownloader.previous-a.exe"]
    assert exe.exists()
    assert portable_updates.prune_update_backups(exe, now=now) == []


def test_prune_never_touches_folders_or_the_running_exe(tmp_path):
    now = 1_800_000_000.0
    exe = tmp_path / "StreamingCommunityDownloader.previous-running.exe"
    exe.write_bytes(b"running")
    os.utime(exe, (now - 30 * DAY, now - 30 * DAY))
    (tmp_path / "StreamingCommunityDownloader.previous-dir.exe").mkdir()
    # The running EXE itself matches the pattern here: still never deleted.
    assert portable_updates.prune_update_backups(exe, now=now) == []
    assert exe.exists()
