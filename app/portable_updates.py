"""Prepare a pinned fork release and launch the existing standalone helper.

In-app update for the portable and the installed (Setup) distribution. Only
the application EXE is replaced. Data and helper upgrades remain manual.
After a verified replacement the application is restarted.

Elevation: when the EXE folder is not writable by the current user (the
default Program Files install) the helper alone is started through UAC
(ShellExecuteExW, verb "runas", fixed argument list); the application never
runs elevated. An elevated helper cannot restart the application without
handing it the administrator token, so a second, non-elevated copy of the same
verified helper ("relaunch") waits for the result and restarts it.

Staging folders (sc-portable-update-* in the temp folder) are removed:
on any failure of prepare()/apply() at once; when a preparation expires by a
timer; after an apply the helper deletes the staged EXE and ready file and
writes a result file, and the restarted application removes the folder (the
helper running from it cannot delete itself). Stale folders of earlier runs
are swept at startup.

Package source: the release Setup, the only Windows package published. The
setup is downloaded, checked against update-manifest.json, run in its silent
extract mode (/SCUPDATEEXTRACT=1, see build.ps1) into a fresh temporary
folder, and the two extracted files are checked against the EXE and helper
hashes the same manifest records for that setup.

Trust model (accepted while the releases are unsigned): the SHA-256 values in
update-manifest.json, fetched over HTTPS from the pinned GitHub release, prove
the files are the ones published on GitHub. They do NOT prove who built them:
anyone able to publish a release on the repository can publish a matching
manifest. No Authenticode signature is required; verify_authenticode() stays
available in app.update_download for when the binaries are signed.
"""
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import quote

import requests

from app import app_exit, distribution, updates
from app.portable_update import _path
from app.update_download import UpdateDownloadError, download_verified, github_response

logger = logging.getLogger(__name__)

EXE = "StreamingCommunityDownloader.exe"
HELPER = "StreamingCommunityDownloader-Updater.exe"
MAX_BYTES = 2 * 1024**3
# Must match New-UpdateManifest and the [Code] section of build.ps1.
SETUP_EXTRACT = "inno-sc-update-extract-1"
# Fixed arguments: no shell, nothing caller-controlled except the /DIR folder,
# which is a fresh child of our own temporary directory. /CURRENTUSER keeps
# the setup in non-admin mode (no UAC, no HKLM); the extract mode writes no
# uninstaller, registry entry, marker or shortcut and refuses any other mode.
EXTRACT_ARGS = (
    "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/NOCANCEL", "/SP-",
    "/NOCLOSEAPPLICATIONS", "/NORESTARTAPPLICATIONS", "/CURRENTUSER", "/LANG=english",
    "/SCUPDATEEXTRACT=1",
)
# A ~120 MB setup normally extracts in seconds; antivirus scanning of the two
# PyInstaller executables can take much longer on slow machines.
EXTRACT_TIMEOUT = 10 * 60
STAGING_PREFIX = "sc-portable-update-"
# A folder without a result file is left alone for this long: it may belong
# to a preparation (30 min TTL) or an extraction still in progress.
STALE_AFTER = 60 * 60
MODES = frozenset({"portable", "installed"})
# The newest <exe>.previous-*.exe backup is kept this long after the update.
BACKUP_KEEP = 7 * 24 * 60 * 60
HELPER_TIMEOUT = 300
ERROR_CANCELLED = 1223
_lock = threading.Lock()
_prepared = None
_running = None
_offers: dict[str, bool] = {}
# Named mutex the setup and uninstaller check: exists from the start of a
# preparation until it fails or expires, or for good once the helper runs.
_marker = app_exit.UpdatingMarker()
PREPARED_TTL = 30 * 60
HELPER_READY_TIMEOUT = 120
# The restarter outlives the ready wait, the helper's own exit wait and the copy.
RELAUNCH_TIMEOUT = HELPER_READY_TIMEOUT + HELPER_TIMEOUT + 180


def _release_asset(release, name):
    matches = [a for a in release["assets"] if a["name"] == name]
    if len(matches) != 1:
        raise UpdateDownloadError("Asset release mancante o duplicato")
    asset = matches[0]
    prefix = f"https://github.com/{distribution.PRODUCT}/releases/download/{quote(release['tag'], safe='')}/"
    if asset["url"] != prefix + quote(name, safe=""):
        raise UpdateDownloadError("Asset estraneo alla release selezionata")
    return asset


def setup_asset_name(version):
    return f"StreamingCommunityDownloader-Setup-v{version}.exe"


def _file_record(record, name=None):
    if (not isinstance(record, dict) or not isinstance(record.get("name"), str)
            or (name is not None and record["name"] != name)
            or type(record.get("size")) is not int or not 0 < record["size"] <= MAX_BYTES
            or not isinstance(record.get("sha256"), str)
            or not re.fullmatch(r"[0-9a-fA-F]{64}", record["sha256"])):
        raise UpdateDownloadError("Dimensione o SHA256 non valido")
    return record


def setup_record(data, version):
    """The setup entry of an update-manifest.json written by build.ps1, with
    the size and SHA-256 of the EXE and helper it contains."""
    if (not isinstance(data, dict) or data.get("schema") != 1 or data.get("variant") != "u064241"
            or data.get("channel") != "stable" or data.get("repository") != distribution.PRODUCT
            or data.get("version") != version or not isinstance(data.get("assets"), list)):
        raise UpdateDownloadError("Manifest incompatibile con questa release")
    name = setup_asset_name(version)
    records = [a for a in data["assets"] if isinstance(a, dict) and a.get("name") == name]
    if len(records) != 1:
        raise UpdateDownloadError("Setup mancante o duplicato nel manifest")
    record = _file_record(records[0], name)
    payload = record.get("portable_payload")
    if not isinstance(payload, dict) or payload.get("extract") != SETUP_EXTRACT:
        # Releases built before the payload hashes existed (v2.8.2 and older).
        raise UpdateDownloadError(
            "Release senza hash dell'EXE portable: aggiorna manualmente dal setup")
    files = payload.get("files")
    if (not isinstance(files, list) or len(files) != 2
            or sorted(f.get("name", "") if isinstance(f, dict) else "" for f in files)
            != sorted([EXE, HELPER])):
        raise UpdateDownloadError("Contenuto portable del manifest non valido")
    for item in files:
        _file_record(item)
    return record


def _manifest(release):
    asset = _release_asset(release, "update-manifest.json")
    with github_response(asset["url"]) as response:
        payload = bytearray()
        for chunk in response.iter_content(65536):
            payload.extend(chunk)
            if len(payload) > 256 * 1024:
                raise UpdateDownloadError("Manifest troppo grande")
    record = setup_record(json.loads(payload.decode("utf-8-sig")), release["version"])
    asset = _release_asset(release, record["name"])
    if record["size"] != asset["size"]:
        raise UpdateDownloadError("Dimensione o SHA256 non valido")
    return asset, record


def _stable(release):
    return (release.get("status") == "update_available" and not release.get("draft")
            and not release.get("prerelease")
            and bool(re.fullmatch(r"\d+\.\d+\.\d+", release.get("version", ""))))


def update_offer() -> bool:
    """Whether prepare() has a release it can install, for the panel button.

    Uses the cached release check (no forced GitHub call) and reads the small
    manifest once per tag. A definite refusal is cached; network errors are not.
    """
    try:
        if distribution.mode() not in MODES:
            return False
        release = updates.check()
        if not _stable(release):
            return False
        tag = release["tag"]
        if tag not in _offers:
            try:
                _manifest(release)
                _offers[tag] = True
            except UpdateDownloadError:
                _offers[tag] = False
        return _offers[tag]
    except (requests.RequestException, OSError, ValueError, KeyError, TypeError) as exc:
        logger.warning("Portable update offer unavailable: %r", exc)
        return False


def _idle():
    from app.jobs import job_manager
    if job_manager.has_active_work() or any(
        job["status"] in {"running", "queued", "paused", "scheduled"}
        for job in job_manager.list_jobs()
    ):
        raise UpdateDownloadError("Completa o annulla i lavori prima di aggiornare")


def _runtime():
    if distribution.mode() not in MODES:
        raise UpdateDownloadError(
            "Aggiornamento diretto consentito solo alla versione portable o installata")
    exe = _path(sys.executable)
    helper = _path(exe.parent / HELPER)
    if exe.name != EXE:
        raise UpdateDownloadError("Eseguibile dell'app non riconosciuto")
    return exe, helper


def _needs_elevation(folder: Path) -> bool:
    """Whether the current user cannot create files in the EXE folder.

    A real probe: os.access() ignores ACLs on Windows. The app's manifest is
    asInvoker, so UAC file virtualization never fakes a successful write.
    """
    try:
        fd, name = tempfile.mkstemp(prefix=".sc-update-probe-", dir=folder)
    except OSError:
        return True
    os.close(fd)
    try:
        os.unlink(name)
    except OSError:
        logger.warning("Write probe left in %s", folder)
    return False


def elevation_required() -> bool:
    """For the panel: an update would show the Windows UAC prompt."""
    try:
        exe, _ = _runtime()
        return _needs_elevation(exe.parent)
    except (UpdateDownloadError, OSError, RuntimeError):
        return False


class _ElevatedProcess:
    """Popen-like view of the helper started through UAC (its process handle)."""

    def __init__(self, handle, kernel):
        self._handle, self._kernel, self.returncode = handle, kernel, None

    def poll(self):
        if self.returncode is None and self._kernel.WaitForSingleObject(self._handle, 0) == 0:
            import ctypes
            from ctypes import wintypes
            code = wintypes.DWORD()
            self._kernel.GetExitCodeProcess(self._handle, ctypes.byref(code))
            self.returncode = code.value
        return self.returncode

    def terminate(self):
        # Usually denied across the elevation boundary; the helper then still
        # waits for this PID and gives up after its own timeout.
        self._kernel.TerminateProcess(self._handle, 1)

    def wait(self, timeout=None):
        self._kernel.WaitForSingleObject(self._handle, int((timeout or 0) * 1000))
        return self.poll()


def _win(name):
    import ctypes
    return ctypes.WinDLL(name, use_last_error=True)


def _shell_execute(file: str, parameters: str, directory: str):
    """Start `file` elevated through UAC: one consent prompt, no shell string.

    `parameters` is a list2cmdline() rendering of a fixed argument list built
    from verified paths (the helper parses it with the C runtime rules).
    Raises UpdateDownloadError when the user declines or the start fails.
    """
    import ctypes
    from ctypes import wintypes

    class SHELLEXECUTEINFOW(ctypes.Structure):
        _fields_ = [("cbSize", wintypes.DWORD), ("fMask", ctypes.c_ulong),
                    ("hwnd", wintypes.HWND), ("lpVerb", wintypes.LPCWSTR),
                    ("lpFile", wintypes.LPCWSTR), ("lpParameters", wintypes.LPCWSTR),
                    ("lpDirectory", wintypes.LPCWSTR), ("nShow", ctypes.c_int),
                    ("hInstApp", wintypes.HINSTANCE), ("lpIDList", ctypes.c_void_p),
                    ("lpClass", wintypes.LPCWSTR), ("hkeyClass", wintypes.HKEY),
                    ("dwHotKey", wintypes.DWORD), ("hIconOrMonitor", wintypes.HANDLE),
                    ("hProcess", wintypes.HANDLE)]

    shell32, kernel, user32, ole32 = _win("shell32"), _win("kernel32"), _win("user32"), _win("ole32")
    shell32.ShellExecuteExW.argtypes = [ctypes.POINTER(SHELLEXECUTEINFOW)]
    shell32.ShellExecuteExW.restype = wintypes.BOOL
    kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel.WaitForSingleObject.restype = wintypes.DWORD
    kernel.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    kernel.GetExitCodeProcess.restype = wintypes.BOOL
    kernel.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
    kernel.TerminateProcess.restype = wintypes.BOOL
    user32.GetForegroundWindow.restype = wintypes.HWND
    info = SHELLEXECUTEINFOW()
    info.cbSize = ctypes.sizeof(info)
    # NOCLOSEPROCESS | NOASYNC | FLAG_NO_UI (no error boxes; UAC still shows)
    info.fMask = 0x40 | 0x100 | 0x400
    # The browser in front owns the prompt, so it is not hidden behind it.
    info.hwnd = user32.GetForegroundWindow()
    info.lpVerb, info.lpFile = "runas", file
    info.lpParameters, info.lpDirectory = parameters, directory
    info.nShow = 0  # SW_HIDE: the helper is a console program
    # ShellExecuteEx may use COM; this request thread has no apartment yet.
    initialized = ole32.CoInitializeEx(None, 0x2 | 0x4) in (0, 1)
    try:
        ok = shell32.ShellExecuteExW(ctypes.byref(info))
        error = ctypes.get_last_error()
    finally:
        if initialized:
            ole32.CoUninitialize()
    if not ok or not info.hProcess:
        if error == ERROR_CANCELLED:
            raise UpdateDownloadError(
                "Autorizzazione amministratore (UAC) negata: nessun file modificato")
        logger.warning("Elevated helper could not start: error %s", error)
        raise UpdateDownloadError("Avvio dell'helper con privilegi di amministratore non riuscito")
    return _ElevatedProcess(info.hProcess, kernel)


def _extract(setup: Path, root: Path) -> Path:
    """Run the verified setup in extract mode; return the folder holding
    exactly the EXE and the helper."""
    destination = root / "payload"  # created by the setup: must not exist yet
    try:
        completed = subprocess.run(
            [str(setup), *EXTRACT_ARGS, f"/DIR={destination}"],
            cwd=root, timeout=EXTRACT_TIMEOUT, check=False, shell=False,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except subprocess.TimeoutExpired as exc:
        # Only the setup loader is killed; its child may still be writing to
        # the temporary folder, which prepare() then removes best-effort.
        raise UpdateDownloadError("Estrazione dal setup non completata entro 10 minuti") from exc
    except OSError as exc:
        logger.warning("Setup extraction could not start: %r", exc)
        raise UpdateDownloadError("Avvio dell'estrazione dal setup non riuscito") from exc
    if completed.returncode != 0:
        logger.warning("Setup extraction exit code %s", completed.returncode)
        raise UpdateDownloadError("Estrazione dal setup non riuscita")
    try:
        entries = list(os.scandir(destination))
    except OSError as exc:
        raise UpdateDownloadError("Estrazione dal setup non riuscita") from exc
    # Exactly the two expected regular files, nothing else is ever used.
    if (sorted(e.name for e in entries) != sorted([EXE, HELPER])
            or any(e.is_symlink() or not e.is_file(follow_symlinks=False) for e in entries)):
        raise UpdateDownloadError("Contenuto estratto dal setup non riconosciuto")
    return destination


def _verify(path: Path, record) -> None:
    if path.stat().st_size != record["size"]:
        raise UpdateDownloadError("Dimensione file estratto non corrispondente")
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    if digest != record["sha256"].lower():
        raise UpdateDownloadError("SHA256 file estratto non corrispondente")


def update_in_progress() -> bool:
    """Whether an update operation is under way: preparing, prepared, applied."""
    return _lock.locked() or _prepared is not None or _running is not None


def _refresh_marker():
    _marker.set(_prepared is not None or _running is not None)


def prepare(owner):
    with _lock:
        _marker.set(True)
        try:
            return _prepare_locked(owner)
        finally:
            _refresh_marker()


def _prepare_locked(owner):
    global _prepared
    if _running is not None:
        raise UpdateDownloadError("Aggiornamento già avviato; riavvia l'app per riprovare")
    _runtime()
    _idle()
    release = updates.check(force=True)
    if not _stable(release):
        raise UpdateDownloadError("Nessuna release stabile aggiornabile")
    asset, record = _manifest(release)
    folder = tempfile.TemporaryDirectory(prefix=STAGING_PREFIX,
                                         ignore_cleanup_errors=True)
    try:
        root = Path(folder.name)
        setup = download_verified(asset["url"], record["sha256"], root)
        if setup.name != record["name"] or setup.stat().st_size != record["size"]:
            raise UpdateDownloadError("Dimensione pacchetto non corrispondente")
        # The only thing ever executed from the download: the setup whose
        # SHA-256 matched the manifest, with the fixed EXTRACT_ARGS.
        staged = _extract(setup, root)
        setup.unlink()  # ~120 MB, no longer needed
        expected = {item["name"]: item for item in record["portable_payload"]["files"]}
        target = staged / EXE
        staged_helper = staged / HELPER
        # Both files are executed during apply(): the helper directly,
        # the application when the helper restarts it.
        for binary in (target, staged_helper):
            _verify(binary, expected[binary.name])
        digest = expected[EXE]["sha256"].lower()
        if _prepared:
            _discard(_prepared)
        token = secrets.token_urlsafe(32)
        # Never left to garbage collection: removed when it expires.
        timer = threading.Timer(PREPARED_TTL, _expire, args=(token,))
        timer.daemon = True
        _prepared = dict(folder=folder, asset=target, helper=staged_helper,
                         sha256=digest, token=token, timer=timer,
                         owner=owner, expires=time.monotonic() + PREPARED_TTL)
        timer.start()
        return {"token": token, "version": release["version"]}
    except BaseException:
        folder.cleanup()
        raise


def _discard(state):
    """Remove a preparation's staging folder now (best effort)."""
    timer = state.get("timer")
    if timer is not None:
        timer.cancel()
    state["folder"].cleanup()


def _expire(token):
    global _prepared
    with _lock:
        if _prepared and _prepared["token"] == token:
            _discard(_prepared)
            _prepared = None
            _refresh_marker()


def _stop(process):
    """Stop a helper we started, before it acted; ignore refusals."""
    try:
        if process is not None and process.poll() is None:
            process.terminate()
            process.wait(timeout=5)
    except (OSError, subprocess.SubprocessError):
        logger.warning("Update helper could not be stopped", exc_info=True)


def _newest_mtime(path: Path) -> float:
    newest = path.lstat().st_mtime
    for entry in os.scandir(path):
        try:
            newest = max(newest, entry.stat(follow_symlinks=False).st_mtime)
        except OSError:
            pass
    return newest


def sweep_stale_staging(root=None, now=None):
    """Remove staging folders of earlier runs; return the removed paths.

    Only direct children of the temp folder named sc-portable-update-*,
    real directories (no symlink/junction), not used by this process, and
    either finished (a helper wrote its result file) or older than
    STALE_AFTER. A folder whose helper is still running survives (its EXE is
    locked) and is retried later.
    """
    root = Path(root or tempfile.gettempdir())
    now = time.time() if now is None else now
    active = set()
    for state in (_prepared, _running[1] if _running else None):
        if state:
            active.add(os.path.normcase(os.path.abspath(state["folder"].name)))
    removed = []
    for entry in os.scandir(root):
        try:
            if (not entry.name.startswith(STAGING_PREFIX) or entry.is_symlink()
                    or not entry.is_dir(follow_symlinks=False)
                    or getattr(entry.stat(follow_symlinks=False), "st_file_attributes", 0) & 0x400
                    or os.path.normcase(os.path.abspath(entry.path)) in active):
                continue
            path = Path(entry.path)
            finished = any(path.glob("result-*"))
            if not finished and now - _newest_mtime(path) < STALE_AFTER:
                continue
            shutil.rmtree(path, ignore_errors=True)
            if not path.exists():
                removed.append(path)
        except OSError:
            logger.warning("Update staging folder not removed: %s", entry.path, exc_info=True)
    return removed


def prune_update_backups(exe, now=None):
    """Keep at most one ``<exe>.previous-*.exe`` backup, for BACKUP_KEEP.

    Each in-app update leaves a copy of the replaced EXE (~110 MB) beside the
    app, written when the update ran (its mtime). Called once the new version
    has started: only the newest backup is kept, and only while younger than
    BACKUP_KEEP. ``<exe>.failed*.exe`` (left by a rollback) are always
    removed. Regular files only (no links); the running EXE is never a
    candidate. Returns the removed paths.
    """
    exe = Path(exe)
    now = time.time() if now is None else now
    stem = Path(EXE).stem.lower()
    backups = []
    failed = []
    for entry in os.scandir(exe.parent):
        name = entry.name.lower()
        if (not name.endswith(".exe") or entry.is_symlink() or not entry.is_file(follow_symlinks=False)
                or os.path.normcase(entry.path) == os.path.normcase(str(exe))):
            continue
        if name.startswith(stem + ".failed"):
            failed.append(Path(entry.path))
        elif name.startswith(stem + ".previous-"):
            backups.append((entry.stat(follow_symlinks=False).st_mtime, Path(entry.path)))
    backups.sort(reverse=True)
    removed = []
    for index, (mtime, path) in enumerate(backups + [(None, p) for p in sorted(failed)]):
        if mtime is not None and index == 0 and now - mtime < BACKUP_KEEP:
            continue
        try:
            path.unlink()
            removed.append(path)
        except OSError:
            logger.warning("Update backup not removed: %s", path, exc_info=True)
    if removed:
        logger.info("Removed update backups: %s", ", ".join(p.name for p in removed))
    return removed


def start_staging_sweep(delays=(0, 15, 45)):
    """Startup sweep, repeated briefly while the previous helper exits."""
    if distribution.mode() not in MODES:
        return None

    def run():
        try:
            prune_update_backups(Path(sys.executable))
        except OSError:
            logger.warning("Update backup clean-up failed", exc_info=True)
        for delay in delays:
            time.sleep(delay)
            try:
                sweep_stale_staging()
            except OSError:
                logger.warning("Update staging sweep failed", exc_info=True)
    thread = threading.Thread(target=run, daemon=True, name="update-staging-sweep")
    thread.start()
    return thread


def apply(owner, token, app=None):
    with _lock:
        try:
            return _apply_locked(owner, token, app)
        finally:
            _refresh_marker()


def _apply_locked(owner, token, app):
    global _prepared, _running
    state = _prepared
    if (not state or state["owner"] != owner or state["expires"] < time.monotonic()
            or not secrets.compare_digest(token, state["token"])):
        raise UpdateDownloadError("Preparazione scaduta o non autorizzata")
    exe, helper = _runtime()
    # Use the helper from the verified release package. The helper beside
    # the running EXE may belong to the previous release and cannot update
    # itself while it is running.
    helper = state["helper"]
    _idle()
    root = Path(state["folder"].name)
    backup = exe.with_name(f"{exe.stem}.previous-{secrets.token_hex(8)}.exe")
    ready = root / f"ready-{secrets.token_hex(8)}"
    result = root / f"result-{secrets.token_hex(8)}"
    # No shell, no caller-controlled values. Helper waits on a pinned PID.
    args = ["apply", "--pid", str(os.getpid()), "--exe", str(exe),
            "--asset", str(state["asset"]), "--backup", str(backup),
            "--sha256", state["sha256"], "--timeout", str(HELPER_TIMEOUT),
            "--ready-file", str(ready), "--result-file", str(result), "--cleanup"]
    elevate = _needs_elevation(exe.parent)
    process = restarter = None
    try:
        if elevate:
            # Started first, non-elevated: if it cannot start, no UAC prompt.
            restarter = subprocess.Popen([
                str(helper), "relaunch", "--pid", str(os.getpid()), "--exe", str(exe),
                "--sha256", state["sha256"], "--result-file", str(result),
                "--timeout", str(RELAUNCH_TIMEOUT),
            ], cwd=exe.parent, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)
                | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0))
            process = _shell_execute(str(helper), subprocess.list2cmdline(args), str(exe.parent))
        else:
            process = subprocess.Popen([str(helper), *args, "--restart"], cwd=exe.parent,
                                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        # The helper is a one-file PyInstaller executable and the staged app
        # is roughly 100 MB. Extraction, antivirus inspection and SHA256
        # verification can legitimately take longer than the old 15-second
        # window, especially on the first update.
        for _ in range(HELPER_READY_TIMEOUT * 10):
            if ready.is_file() or process.poll() is not None:
                break
            time.sleep(0.1)
        if not ready.is_file() or process.poll() is not None:
            raise UpdateDownloadError(
                "Helper non pronto entro 120 secondi: applicazione lasciata in esecuzione. "
                "Riprova dopo aver escluso la cartella dell'app dal controllo in tempo reale "
                "dell'antivirus, se applicabile."
            )
    except BaseException:
        # Only our own helpers, before they received process exit. The
        # staging folder goes with them: a retry prepares again.
        _stop(process)
        _stop(restarter)
        _discard(state)
        _prepared = None
        raise
    timer = state.get("timer")
    if timer is not None:
        timer.cancel()
    _running = (process, state)  # the helper runs from the staging folder
    _prepared = None
    if app is not None:
        def stop_after_response():
            time.sleep(0.8)
            server = getattr(app.state, "uvicorn_server", None)
            if server is not None:
                server.should_exit = True
            # The standalone server normally returns from uvicorn.run()
            # immediately.  A frozen process can nevertheless retain a
            # thread or an event-loop resource, leaving the old EXE alive
            # while the helper waits.  Downloads were checked idle above,
            # so force the old process out after the graceful window.
            time.sleep(5)
            os._exit(0)
        threading.Thread(target=stop_after_response, daemon=True).start()
    return {"status": "restarting", "backup": backup.name,
            "message": "Aggiornamento installato. L'applicazione si sta riavviando automaticamente."}
