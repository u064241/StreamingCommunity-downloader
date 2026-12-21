"""Windows "Installed apps" entry: one key, current version, no leftovers.

The setup writes the standard Inno Setup key ``{AppId}_is1``. Builds up to
2.8.12 also wrote one ``StreamingCommunityDownloader-Portable-<sha256>`` key
per folder (setup "portable" mode, or ``Register-Portable.ps1`` for the old
ZIP). The in-app update replaces only the EXE, so no key was ever told the new
version. At every start the app therefore:

* sets ``DisplayVersion`` of the key that points at its own folder;
* deletes ``StreamingCommunityDownloader-Portable-*`` keys whose folder no
  longer holds the EXE on a mounted drive (orphans), and the one for its own
  folder when the
  ``_is1`` key already covers it (duplicate).

Keys of other folders that still hold the EXE are left alone: deleting them
would leave a real copy without an uninstaller.
"""
import hashlib
import logging
import os
from pathlib import Path
import subprocess
import sys

from app import __version__, distribution

logger = logging.getLogger(__name__)

EXE = "StreamingCommunityDownloader.exe"
UNINSTALL_ROOT = r"Software\Microsoft\Windows\CurrentVersion\Uninstall"
APP_ID_KEY = "{4C51C76A-2F6D-4B0E-A0DD-39AC03C3F60C}_is1"
PORTABLE_PREFIX = "StreamingCommunityDownloader-Portable-"
DISPLAY_NAME = "StreamingCommunity Downloader"


def _access(flags: int) -> int:
    import winreg
    return flags | getattr(winreg, "KEY_WOW64_64KEY", 0)


def _uninstall_key(root: Path, base: str = UNINSTALL_ROOT) -> str:
    folder_id = hashlib.sha256(str(root).lower().encode("utf-16le")).hexdigest()
    return base + "\\" + PORTABLE_PREFIX + folder_id


def _registry_is_present(key_name: str) -> bool:
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_name, 0, _access(winreg.KEY_READ)):
            return True
    except OSError:
        return False


def _same_folder(location: str, root: Path) -> bool:
    if not location:
        return False
    return os.path.normcase(os.path.normpath(location.rstrip("\\/"))) == \
        os.path.normcase(os.path.normpath(str(root).rstrip("\\/")))


def _read(key, name: str) -> str:
    import winreg
    try:
        value, _ = winreg.QueryValueEx(key, name)
        return str(value or "")
    except OSError:
        return ""


def _set_version(key_name: str, version: str) -> None:
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_name, 0, _access(winreg.KEY_SET_VALUE)) as key:
        winreg.SetValueEx(key, "DisplayVersion", 0, winreg.REG_SZ, version)
        winreg.SetValueEx(key, "DisplayName", 0, winreg.REG_SZ, DISPLAY_NAME)


def _delete(key_name: str) -> None:
    import winreg
    # Uninstall entries have no subkeys; DeleteKeyEx keeps the 64-bit view.
    winreg.DeleteKeyEx(winreg.HKEY_CURRENT_USER, key_name, _access(0), 0)


def sync_uninstall_entries(root: Path, version: str, base: str = UNINSTALL_ROOT) -> list[str]:
    """Align the entries with ``root``/``version``; return the deleted key names."""
    import winreg
    removed: list[str] = []
    covered = False
    app_key = base + "\\" + APP_ID_KEY
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, app_key, 0, _access(winreg.KEY_READ)) as key:
            location = _read(key, "InstallLocation") or _read(key, "Inno Setup: App Path")
        if _same_folder(location, root):
            covered = True
            _set_version(app_key, version)
    except FileNotFoundError:
        pass

    try:
        parent = winreg.OpenKey(winreg.HKEY_CURRENT_USER, base, 0, _access(winreg.KEY_READ))
    except FileNotFoundError:
        return removed
    with parent:
        names, index = [], 0
        while True:
            try:
                names.append(winreg.EnumKey(parent, index))
            except OSError:
                break
            index += 1
    for name in names:
        if not name.startswith(PORTABLE_PREFIX):
            continue
        key_name = base + "\\" + name
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_name, 0, _access(winreg.KEY_READ)) as key:
            location = _read(key, "InstallLocation")
        here = _same_folder(location, root)
        # A folder on a drive that is not mounted now (USB stick) is not an orphan.
        orphan = not location or (Path(Path(location).anchor or location).exists()
                                  and not (Path(location) / EXE).is_file())
        if (orphan and not here) or (here and covered):
            _delete(key_name)
            removed.append(name)
        elif here:
            _set_version(key_name, version)
    return removed


def _register_direct(root: Path, version: str, script: Path) -> None:
    import winreg
    key_name = _uninstall_key(root)
    powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    command = f'"{powershell}" -NoProfile -ExecutionPolicy Bypass -File "{script}" -Uninstall'
    values = {
        "DisplayName": DISPLAY_NAME,
        "DisplayVersion": version,
        "Publisher": "u064241",
        "InstallLocation": str(root),
        "DisplayIcon": str(root / EXE),
        "UninstallString": command,
        "QuietUninstallString": command + " -Quiet",
    }
    with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, key_name, 0, _access(winreg.KEY_SET_VALUE)) as key:
        for name, value in values.items():
            winreg.SetValueEx(key, name, 0, winreg.REG_SZ, value)
        winreg.SetValueEx(key, "NoModify", 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(key, "NoRepair", 0, winreg.REG_DWORD, 1)


def _register_extracted_zip(root: Path) -> None:
    """Old portable ZIP (no setup uninstaller): register Register-Portable.ps1."""
    target = root / "Register-Portable.ps1"
    try:
        from app.portable_update import _path
        target = _path(target, exists=False)
        bundled = Path(sys._MEIPASS) / "portable" / "Register-Portable.ps1"
        content = bundled.read_bytes()
        if not target.exists() or target.read_bytes() != content:
            target.write_bytes(content)
        powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
        subprocess.run(
            [str(powershell), "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
             "-File", str(target), "-Version", __version__],
            check=True, capture_output=True, timeout=30,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        if not _registry_is_present(_uninstall_key(root)):
            raise RuntimeError("PowerShell registration completed without creating the uninstall key")
    except (OSError, KeyError, RuntimeError, subprocess.SubprocessError):
        try:
            _register_direct(root, __version__, target)
        except (OSError, KeyError, RuntimeError):
            logger.warning("Could not register the portable Windows uninstaller", exc_info=True)


def register_portable():
    mode = distribution.mode()
    if os.name != "nt" or mode not in {"portable", "installed"}:
        return
    root = Path(sys.executable).parent
    # A setup install has its own uninstaller and key; only the old ZIP needs one.
    if mode == "portable" and not (root / "unins000.exe").exists():
        _register_extracted_zip(root)
    try:
        removed = sync_uninstall_entries(root, __version__)
        if removed:
            logger.info("Removed stale Windows uninstall entries: %s", ", ".join(removed))
    except OSError:
        logger.warning("Could not update the Windows uninstall entry", exc_info=True)
    record_install(root, mode)


def record_install(root: Path, mode: str) -> None:
    """installs.json: the setup finds older copies in other folders from it."""
    from app import installs
    try:
        installs.record(root, __version__, mode)
    except OSError:
        logger.warning("Could not update %s", installs.FILE_NAME, exc_info=True)
