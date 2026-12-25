"""Move a file or folder to the Windows Recycle Bin (restorable), not delete it.

Uses SHFileOperationW from shell32 through ctypes: no extra dependency. Off
Windows there is no recycle bin here, and the caller must not assume one.
"""
from __future__ import annotations

import ctypes
import os
from ctypes import wintypes
from pathlib import Path

FO_DELETE = 0x0003
FOF_ALLOWUNDO = 0x0040      # keep it in the recycle bin, so it can be restored
FOF_NOCONFIRMATION = 0x0010
FOF_SILENT = 0x0004
FOF_NOERRORUI = 0x0400


class RecycleBinUnavailable(OSError):
    pass


class _SHFILEOPSTRUCTW(ctypes.Structure):
    _fields_ = [
        ("hwnd", wintypes.HWND),
        ("wFunc", wintypes.UINT),
        ("pFrom", wintypes.LPCWSTR),
        ("pTo", wintypes.LPCWSTR),
        ("fFlags", ctypes.c_uint16),
        ("fAnyOperationsAborted", wintypes.BOOL),
        ("hNameMappings", ctypes.c_void_p),
        ("lpszProgressTitle", wintypes.LPCWSTR),
    ]


def send_to_trash(path: str | os.PathLike) -> None:
    """Send *path* to the recycle bin. Raises OSError when it cannot."""
    if os.name != "nt":
        raise RecycleBinUnavailable("Cestino disponibile solo su Windows")
    target = str(Path(path))
    # pFrom is a double-NUL-terminated list: the buffer carries two NULs.
    source = ctypes.create_unicode_buffer(target + "\x00")
    op = _SHFILEOPSTRUCTW(
        None, FO_DELETE, ctypes.cast(source, wintypes.LPCWSTR), None,
        FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI,
        False, None, None)
    result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
    if result or op.fAnyOperationsAborted:
        raise OSError(f"Spostamento nel cestino non riuscito (codice {result})")
