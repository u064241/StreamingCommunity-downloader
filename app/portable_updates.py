"""Prepare a pinned fork release and launch the existing standalone helper.

Only the application EXE is replaced. Data and helper upgrades remain manual.
After a verified replacement the external helper restarts the application.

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
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import quote

import requests

from app import distribution, updates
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
_lock = threading.Lock()
_prepared = None
_running = None
_offers: dict[str, bool] = {}
PREPARED_TTL = 30 * 60
HELPER_READY_TIMEOUT = 120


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
        if distribution.mode() != "portable":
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
    if distribution.mode() != "portable":
        raise UpdateDownloadError("Aggiornamento diretto consentito solo alla versione portable")
    exe = _path(sys.executable)
    helper = _path(exe.parent / HELPER)
    if exe.name != EXE:
        raise UpdateDownloadError("Eseguibile portable non riconosciuto")
    return exe, helper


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


def prepare(owner):
    global _prepared
    with _lock:
        if _running is not None:
            raise UpdateDownloadError("Aggiornamento già avviato; riavvia l'app per riprovare")
        _runtime()
        _idle()
        release = updates.check(force=True)
        if not _stable(release):
            raise UpdateDownloadError("Nessuna release stabile aggiornabile")
        asset, record = _manifest(release)
        folder = tempfile.TemporaryDirectory(prefix="sc-portable-update-",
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
                _prepared["folder"].cleanup()
            token = secrets.token_urlsafe(32)
            _prepared = dict(folder=folder, asset=target, helper=staged_helper,
                             sha256=digest, token=token,
                             owner=owner, expires=time.monotonic() + PREPARED_TTL)
            return {"token": token, "version": release["version"]}
        except BaseException:
            folder.cleanup()
            raise


def apply(owner, token, app=None):
    global _prepared, _running
    with _lock:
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
        backup = exe.with_name(f"{exe.stem}.previous-{secrets.token_hex(8)}.exe")
        ready = Path(state["folder"].name) / f"ready-{secrets.token_hex(8)}"
        # No shell, no caller-controlled paths. Helper waits on a pinned PID.
        process = subprocess.Popen([
            str(helper), "apply", "--pid", str(os.getpid()), "--exe", str(exe),
            "--asset", str(state["asset"]), "--backup", str(backup),
            "--sha256", state["sha256"], "--timeout", "300", "--ready-file", str(ready),
            "--restart",
        ], cwd=exe.parent, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        # The helper is a one-file PyInstaller executable and the staged app
        # is roughly 100 MB. Extraction, antivirus inspection and SHA256
        # verification can legitimately take longer than the old 15-second
        # window, especially on the first update.
        for _ in range(HELPER_READY_TIMEOUT * 10):
            if ready.is_file() or process.poll() is not None:
                break
            time.sleep(0.1)
        if not ready.is_file() or process.poll() is not None:
            # Only terminate our own helper, before it has received process exit.
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=5)
            raise UpdateDownloadError(
                "Helper non pronto entro 120 secondi: applicazione lasciata in esecuzione. "
                "Riprova dopo aver escluso la cartella portable dal controllo in tempo reale "
                "dell'antivirus, se applicabile."
            )
        _running = (process, state)  # retain staged files until application exit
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
