"""Remove the PyInstaller onefile extraction folders (``_MEI*``) left in the temp dir.

A onefile build unpacks itself into ``%TEMP%\\_MEIxxxxxx`` at every start and
removes it on a normal exit. A hard exit (os._exit after a forced close, a
crash, a killed process) skips that, so the folders pile up: every run leaves
one behind, tens of megabytes each.

At startup, a frozen copy removes the folders of earlier runs. A folder that a
running copy still uses cannot be renamed on Windows (its files are open), so
it is skipped. Nothing runs outside a frozen build: a development run never
touches the temp dir.
"""
from __future__ import annotations

import logging
import os
import shutil
import sys
import tempfile
import threading
from pathlib import Path

logger = logging.getLogger(__name__)

PREFIX = "_MEI"
_TRASH = "-trash-"


def stale_bundle_dirs(temp_root: str | os.PathLike | None = None,
                      current: str | os.PathLike | None = None) -> list[Path]:
    """The ``_MEI*`` folders under *temp_root* that are not *current*."""
    root = Path(temp_root or tempfile.gettempdir())
    own = Path(current).resolve() if current else None
    try:
        entries = list(root.iterdir())
    except OSError:
        return []
    found = []
    for path in entries:
        if not path.name.startswith(PREFIX):
            continue
        try:
            if not path.is_dir() or (own is not None and path.resolve() == own):
                continue
        except OSError:
            continue
        found.append(path)
    return found


def purge_stale_bundles(temp_root: str | os.PathLike | None = None,
                        current: str | os.PathLike | None = None) -> int:
    """Delete the stale ``_MEI*`` folders. Returns how many were removed."""
    removed = 0
    for path in stale_bundle_dirs(temp_root, current):
        if _TRASH in path.name:
            # Left half-deleted by an earlier run: finish the job, no renaming.
            shutil.rmtree(path, ignore_errors=True)
            if not path.exists():
                removed += 1
            continue
        # Renaming fails while a running copy holds one of its files open:
        # that folder is in use, so it is left alone.
        trash = path.with_name(f"{PREFIX}{_TRASH}{path.name}")
        try:
            os.rename(path, trash)
        except OSError:
            continue
        shutil.rmtree(trash, ignore_errors=True)
        if not trash.exists():
            removed += 1
    if removed:
        logger.info("Rimosse %d cartelle _MEI temporanee di avvii precedenti", removed)
    return removed


def start_background_purge() -> None:
    """Run the purge in a thread, only for a frozen (onefile) build."""
    if not getattr(sys, "frozen", False):
        return
    threading.Thread(target=purge_stale_bundles, kwargs={"current": getattr(sys, "_MEIPASS", None)},
                     name="temp-bundle-purge", daemon=True).start()
