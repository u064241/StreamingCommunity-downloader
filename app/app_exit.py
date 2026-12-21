"""Leave the desktop app cleanly, and let the Windows setup ask for it.

Two Windows named objects, shared with the [Code] section of build.ps1:

* ``Local\\StreamingCommunityDownloaderShutdown-<key>``: a manual-reset event
  per install folder. The setup and the uninstaller set it to ask the copy in
  that folder to close (the gentle step, before they force its processes).
* ``Local\\StreamingCommunityDownloaderUpdating``: a mutex that exists while an
  in-app update operation is in progress (see app/portable_updates.py and the
  helper in app/portable_update.py). The uninstaller and the setup refuse to
  run while it exists.

<key> is the SHA-256 of the folder path as UTF-16-LE, ASCII letters lowered:
the same value as Inno Setup's GetSHA256OfUnicodeString(Lowercase(Folder)).
"""
import hashlib
import logging
import os
import sys
import threading
from pathlib import Path

logger = logging.getLogger(__name__)

EVENT_PREFIX = "Local\\StreamingCommunityDownloaderShutdown-"
UPDATING_MUTEX = "Local\\StreamingCommunityDownloaderUpdating"
# After Uvicorn was asked to stop. Closing with no active work takes about 1 s
# in the logs (the lifespan waits for downloads only when there are some; close
# is refused then). A process still alive after this is ended.
FORCE_EXIT_AFTER = 5.0

_exit_lock = threading.Lock()
_exit_requested = False


def _ascii_lower(text: str) -> str:
    # Pascal's Lowercase only maps A-Z; str.lower() would also map other letters.
    return "".join(chr(ord(c) + 32) if "A" <= c <= "Z" else c for c in text)


def _long_path(folder: str) -> str:
    if os.name != "nt":
        return folder
    try:
        import ctypes
        buffer = ctypes.create_unicode_buffer(32768)
        if ctypes.windll.kernel32.GetLongPathNameW(folder, buffer, len(buffer)):
            return buffer.value
    except (OSError, AttributeError):
        pass
    return folder


def folder_key(folder: str | Path) -> str:
    text = os.path.abspath(str(folder))
    if len(text) > 3:
        text = text.rstrip("\\/")
    return hashlib.sha256(_ascii_lower(text).encode("utf-16-le")).hexdigest()


def event_name(folder: str | Path, prefix: str = EVENT_PREFIX) -> str:
    return prefix + folder_key(folder)


def request_exit(app, reason: str, *, force_after: float = FORCE_EXIT_AFTER,
                 hard_exit=os._exit) -> bool:
    """Stop Uvicorn; end the process if it is still alive after force_after.

    Ending this (PyInstaller child) process also ends the one-file parent,
    which only waits for its child. Returns False when already requested.
    """
    global _exit_requested
    with _exit_lock:
        if _exit_requested:
            return False
        _exit_requested = True
    logger.info("Closing the application: %s", reason)
    server = getattr(getattr(app, "state", None), "uvicorn_server", None)
    if server is not None:
        server.should_exit = True

    def force():
        logger.warning("Application still running %.0f s after close; forcing exit", force_after)
        for stream in (sys.stdout, sys.stderr):
            try:
                stream.flush()
            except (AttributeError, OSError, ValueError):
                pass
        hard_exit(0)

    timer = threading.Timer(force_after, force)
    timer.daemon = True
    timer.start()
    _log_at_interpreter_exit()
    return True


def _log_at_interpreter_exit() -> None:
    # Runs after non-daemon threads have been joined and before logging shuts
    # down (atexit is LIFO and this is registered after logging's handler):
    # the last line tells how long the process lived after the close request.
    import atexit
    import time
    requested = time.monotonic()
    if getattr(_log_at_interpreter_exit, "done", False):
        return
    _log_at_interpreter_exit.done = True

    def last_line():
        logger.info("Process exiting %.1f s after the close request", time.monotonic() - requested)

    atexit.register(last_line)


def start_shutdown_listener(app, folder: str | Path | None = None):
    """Close the app when the setup sets this folder's shutdown event.

    Windows only; returns the listener thread, or None when not available.
    """
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
        kernel32.CreateEventW.restype = wintypes.HANDLE
        kernel32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        kernel32.WaitForSingleObject.restype = wintypes.DWORD
        if folder is None:
            folder = Path(sys.executable).parent
        name = event_name(_long_path(os.path.abspath(str(folder))))
        handle = kernel32.CreateEventW(None, True, False, name)
        if not handle:
            logger.warning("Shutdown event not available (error %s)", ctypes.get_last_error())
            return None
    except (OSError, AttributeError):
        logger.warning("Shutdown event not available", exc_info=True)
        return None

    def wait():
        # INFINITE; a daemon thread, so it never holds the process open.
        if kernel32.WaitForSingleObject(handle, 0xFFFFFFFF) == 0:
            request_exit(app, "close requested by setup or uninstaller")

    thread = threading.Thread(target=wait, daemon=True, name="setup-shutdown-listener")
    thread.start()
    return thread


class UpdatingMarker:
    """Hold the 'update in progress' named mutex while active (Windows only).

    The mutex is created unowned: only its existence matters, so any thread
    may create or close it. Elsewhere it is a no-op.
    """

    def __init__(self, name: str = UPDATING_MUTEX):
        self._name = name
        self._handle = None
        self._lock = threading.Lock()

    def set(self, active: bool) -> None:
        with self._lock:
            if active and self._handle is None:
                self._handle = _create_mutex(self._name)
            elif not active and self._handle is not None:
                _close_handle(self._handle)
                self._handle = None

    @property
    def active(self) -> bool:
        return self._handle is not None


def _create_mutex(name: str):
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
        kernel32.CreateMutexW.restype = wintypes.HANDLE
        return kernel32.CreateMutexW(None, False, name) or None
    except (OSError, AttributeError):
        logger.warning("Update marker not available", exc_info=True)
        return None


def _close_handle(handle) -> None:
    try:
        import ctypes
        ctypes.windll.kernel32.CloseHandle(handle)
    except (OSError, AttributeError):
        pass
