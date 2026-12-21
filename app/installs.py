"""List of the folders that hold a copy of the app: installs.json.

Written at every start of a frozen build (portable or installed) into
%LOCALAPPDATA%\\StreamingCommunityDownloader\\installs.json. The setup
(build.ps1, [Code]) reads it to find copies of earlier versions in other
folders and remove them; the uninstaller drops the entry of the folder it
removes. The app does the same clean-up at start (app/old_copies.py), for
users who update in-app and never run the setup again.

The setup parses the file without a JSON library, so the layout is fixed:
ASCII only (``ensure_ascii``), one install object per line, keys in the order
path, version, kind, last_start. Python reads it with ``json`` and accepts any
layout.

An entry is kept only while its folder still holds the EXE and the
distribution marker; entries of folders that are gone are dropped.
"""
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path

from app import distribution

logger = logging.getLogger(__name__)

EXE = "StreamingCommunityDownloader.exe"
FILE_NAME = "installs.json"
SCHEMA = 1


def installs_file(environ=None) -> Path | None:
    env = os.environ if environ is None else environ
    local = env.get("LOCALAPPDATA")
    if not local:
        return None
    return Path(local) / "StreamingCommunityDownloader" / FILE_NAME


def _key(folder) -> str:
    return os.path.normcase(os.path.normpath(str(folder).rstrip("\\/")))


def is_install(folder: Path) -> bool:
    return (folder / EXE).is_file() and (folder / distribution.MARKER).is_file()


def load(path: Path) -> list[dict]:
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return []
    except (OSError, ValueError):
        logger.warning("Unreadable %s; rebuilt", path, exc_info=True)
        return []
    items = data.get("installs") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return []
    return [item for item in items
            if isinstance(item, dict) and isinstance(item.get("path"), str) and item["path"].strip()]


def _render(entries: list[dict]) -> str:
    if not entries:
        return '{\n  "schema": %d,\n  "installs": []\n}\n' % SCHEMA
    lines = ",\n".join("    " + json.dumps(entry, ensure_ascii=True) for entry in entries)
    return '{\n  "schema": %d,\n  "installs": [\n%s\n  ]\n}\n' % (SCHEMA, lines)


def record(root: Path, version: str, kind: str, path: Path | None = None,
           now: datetime | None = None) -> list[dict]:
    """Set the entry of ``root``; drop entries of folders without the app."""
    path = path or installs_file()
    if path is None:
        return []
    now = now or datetime.now(timezone.utc)
    here = _key(root)
    entries, seen = [], {here}
    for item in load(path):
        key = _key(item["path"])
        if key in seen or not is_install(Path(item["path"])):
            continue
        seen.add(key)
        entries.append({
            "path": item["path"],
            "version": str(item.get("version") or ""),
            "kind": str(item.get("kind") or ""),
            "last_start": str(item.get("last_start") or ""),
        })
    entries.insert(0, {
        "path": str(root),
        "version": version,
        "kind": kind,
        "last_start": now.replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    })
    _write(path, entries)
    return entries


def _write(path: Path, entries: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    try:
        temporary.write_text(_render(entries), encoding="ascii", newline="\r\n")
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def drop(folder, path: Path | None = None) -> bool:
    """Remove the entry of ``folder`` (old copy deleted); True if one was found.

    Same outcome as DropInstallEntry in the setup: the file is deleted when
    its last entry goes.
    """
    path = path or installs_file()
    if path is None or not path.is_file():
        return False
    target = _key(folder)
    entries = load(path)
    kept = [item for item in entries if _key(item["path"]) != target]
    if len(kept) == len(entries):
        return False
    if kept:
        _write(path, [{
            "path": item["path"],
            "version": str(item.get("version") or ""),
            "kind": str(item.get("kind") or ""),
            "last_start": str(item.get("last_start") or ""),
        } for item in kept])
    else:
        path.unlink(missing_ok=True)
    return True
