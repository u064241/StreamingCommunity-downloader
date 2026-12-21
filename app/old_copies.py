"""Remove copies of earlier versions in other folders, at every start.

The setup does this on install (build.ps1, [Code]: CollectCandidates,
OldCopyRefusal, RemoveOldCopy). The in-app update replaces only the EXE and
never runs the setup, so users who update in-app would keep old copies and
stale uninstall keys forever. This module repeats the same clean-up from the
running app (frozen Windows builds, portable or installed mode only), in a
background thread started by the lifespan; errors are only logged.

Candidates: installs.json, the legacy ``StreamingCommunityDownloader-Portable-*``
uninstall keys (InstallLocation), and the Start menu / desktop shortcuts whose
target is the app EXE. The folder the app runs from is never a candidate.

A candidate is removed only when every check of ``refusal`` passes - the
same list as OldCopyRefusal - and, in addition (the app, unlike the setup,
runs without being asked to):

* its recorded version is not the same or newer than the running one;
* it is not the folder of the setup key ``{AppId}_is1`` (it has its own
  uninstaller and Installed-apps entry);
* it is not on a mapped network drive.

Removal: the EXE first. If it cannot be deleted (a running copy keeps it
locked) nothing else in the folder is touched. Otherwise the folder is
deleted recursively; links and junctions are removed as links and never
entered. Then its installs.json entry, the orphan legacy keys and the
shortcuts that point into it go.
"""
import json
import logging
import os
from pathlib import Path
import stat
import struct
import sys
import threading

from app import __version__, distribution

logger = logging.getLogger(__name__)

EXE = "StreamingCommunityDownloader.exe"
SHORTCUT_GROUP = "StreamingCommunity Downloader"
DESKTOP_SHORTCUT = "StreamingCommunity Downloader.lnk"
USER_DATA = ("data.json", "panel.db", "schedule.json", "tmdb.json", "videos")
REPARSE = 0x400  # FILE_ATTRIBUTE_REPARSE_POINT
MODES = {"portable", "installed"}


# ---- paths -------------------------------------------------------------------

def norm(folder) -> str:
    """Absolute, without quotes or trailing separator; '' when not usable."""
    text = str(folder or "").strip()
    if len(text) >= 2 and text[0] == text[-1] == '"':
        text = text[1:-1].strip()
    if not text or not os.path.isabs(text):
        return ""
    text = os.path.normpath(text)
    if len(text) > 3:
        text = text.rstrip("\\/")
    return text


def same(a, b) -> bool:
    a, b = norm(a), norm(b)
    return bool(a) and os.path.normcase(a) == os.path.normcase(b)


def within(child, parent) -> bool:
    """True when ``child`` is ``parent`` or lies below it."""
    child, parent = norm(child), norm(parent)
    if not child or not parent:
        return False
    child = os.path.normcase(child).rstrip("\\/") + os.sep
    parent = os.path.normcase(parent).rstrip("\\/") + os.sep
    return child.startswith(parent)


def _is_reparse(path) -> bool:
    try:
        attributes = os.lstat(path)
    except OSError:
        return False
    return stat.S_ISLNK(attributes.st_mode) or bool(getattr(attributes, "st_file_attributes", 0) & REPARSE)


def _network_drive(folder: str) -> bool:
    if folder.startswith(("\\\\", "//")):
        return True
    if os.name != "nt":
        return False
    try:
        import ctypes
        kernel = ctypes.WinDLL("kernel32")
        kernel.GetDriveTypeW.argtypes = [ctypes.c_wchar_p]
        return kernel.GetDriveTypeW(os.path.splitdrive(folder)[0] + "\\") == 4  # DRIVE_REMOTE
    except (OSError, AttributeError):
        return False


def _known_folder(guid: str) -> Path | None:
    if os.name != "nt":
        return None
    try:
        import ctypes
        import uuid
        from ctypes import wintypes

        class GUID(ctypes.Structure):
            _fields_ = [("data", ctypes.c_byte * 16)]

        value = GUID()
        ctypes.memmove(ctypes.byref(value), uuid.UUID(guid).bytes_le, 16)
        shell = ctypes.WinDLL("shell32")
        shell.SHGetKnownFolderPath.argtypes = [ctypes.POINTER(GUID), wintypes.DWORD, wintypes.HANDLE,
                                               ctypes.POINTER(ctypes.c_wchar_p)]
        out = ctypes.c_wchar_p()
        if shell.SHGetKnownFolderPath(ctypes.byref(value), 0, None, ctypes.byref(out)) != 0:
            return None
        try:
            return Path(out.value) if out.value else None
        finally:
            ctypes.WinDLL("ole32").CoTaskMemFree(out)
    except (OSError, AttributeError, ValueError):
        return None


def programs_folder() -> Path | None:
    found = _known_folder("A77F5D77-2E2B-44C3-A6A2-ABA601054A51")  # FOLDERID_Programs
    if found:
        return found
    appdata = os.environ.get("APPDATA")
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" if appdata else None


def desktop_folder() -> Path | None:
    found = _known_folder("B4BFCC3A-DB2C-424C-B029-7FE99A87C641")  # FOLDERID_Desktop
    if found:
        return found
    profile = os.environ.get("USERPROFILE")
    return Path(profile) / "Desktop" if profile else None


# ---- shortcuts ---------------------------------------------------------------

def shortcut_target(path) -> str:
    """Target path of a .lnk file (MS-SHLLINK LinkInfo); '' when unknown."""
    try:
        data = Path(path).read_bytes()
        if len(data) < 0x4C or struct.unpack_from("<I", data, 0)[0] != 0x4C:
            return ""
        flags = struct.unpack_from("<I", data, 0x14)[0]
        offset = 0x4C
        if flags & 0x1:  # HasLinkTargetIDList
            offset += 2 + struct.unpack_from("<H", data, offset)[0]
        if not flags & 0x2 or flags & 0x100:  # no LinkInfo / ForceNoLinkInfo
            return ""
        info = data[offset:offset + struct.unpack_from("<I", data, offset)[0]]
        header, info_flags = struct.unpack_from("<II", info, 4)
        if not info_flags & 0x1:  # VolumeIDAndLocalBasePath
            return ""
        base_offset, suffix_offset = struct.unpack_from("<I", info, 16)[0], struct.unpack_from("<I", info, 24)[0]

        def text(start, wide):
            if wide:
                end = start
                while info[end:end + 2] not in (b"\0\0", b""):
                    end += 2
                return info[start:end].decode("utf-16-le")
            end = info.index(b"\0", start)
            return info[start:end].decode("mbcs" if os.name == "nt" else "latin-1")

        if header >= 0x24:
            base_u, suffix_u = struct.unpack_from("<II", info, 28)
            base, suffix = text(base_u, True), (text(suffix_u, True) if suffix_u else "")
        else:
            base, suffix = text(base_offset, False), text(suffix_offset, False)
        return base + suffix
    except (OSError, struct.error, ValueError, UnicodeDecodeError, IndexError):
        return ""


def _app_shortcuts(programs: Path | None, desktop: Path | None) -> list[Path]:
    links = []
    if programs and programs.is_dir():
        for group in sorted(programs.glob(SHORTCUT_GROUP + "*")):
            if group.is_dir() and not _is_reparse(group):
                links.extend(sorted(group.glob("*.lnk")))
    if desktop and (desktop / DESKTOP_SHORTCUT).is_file():
        links.append(desktop / DESKTOP_SHORTCUT)
    return links


# ---- candidates --------------------------------------------------------------

def _legacy_keys(base: str) -> list[tuple[str, str, str]]:
    """(key name, InstallLocation, DisplayVersion) of the legacy portable keys."""
    from app import windows_registration as reg
    import winreg
    found = []
    try:
        parent = winreg.OpenKey(winreg.HKEY_CURRENT_USER, base, 0, reg._access(winreg.KEY_READ))
    except OSError:
        return found
    with parent:
        names, index = [], 0
        while True:
            try:
                names.append(winreg.EnumKey(parent, index))
            except OSError:
                break
            index += 1
    for name in names:
        if not name.startswith(reg.PORTABLE_PREFIX):
            continue
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base + "\\" + name, 0,
                                reg._access(winreg.KEY_READ)) as key:
                found.append((name, reg._read(key, "InstallLocation"), reg._read(key, "DisplayVersion")))
        except OSError:
            continue
    return found


def _setup_folder(base: str) -> str:
    from app import windows_registration as reg
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base + "\\" + reg.APP_ID_KEY, 0,
                            reg._access(winreg.KEY_READ)) as key:
            return reg._read(key, "InstallLocation") or reg._read(key, "Inno Setup: App Path")
    except OSError:
        return ""


def collect(installs_path: Path | None, base: str, programs: Path | None,
            desktop: Path | None) -> dict[str, dict]:
    """Candidate folders, by normalised path: {"path", "version", "sources"}."""
    from app import installs
    found: dict[str, dict] = {}

    def add(folder, version, source):
        folder = norm(folder)
        if not folder:
            return
        item = found.setdefault(os.path.normcase(folder), {"path": folder, "version": "", "sources": []})
        item["sources"].append(source)
        if version and not item["version"]:
            item["version"] = str(version)

    if installs_path is not None:
        for entry in installs.load(installs_path):
            add(entry["path"], entry.get("version"), "installs.json")
    for _, location, version in _legacy_keys(base):
        add(location, version, "uninstall key")
    for link in _app_shortcuts(programs, desktop):
        target = shortcut_target(link)
        if target and Path(target).name.lower() == EXE.lower():
            add(os.path.dirname(target), "", "shortcut")
    return found


# ---- checks ------------------------------------------------------------------

def refusal(folder, app, environ=None) -> str:
    """'' when ``folder`` may be removed, otherwise the reason to keep it.

    Same list, same order as OldCopyRefusal in build.ps1.
    """
    env = os.environ if environ is None else environ
    folder = norm(folder)
    if not folder or not os.path.isdir(folder):
        return "folder not found"
    if within(folder, app) or within(app, folder):
        return "it is, contains or lies inside the running app folder"
    if _network_drive(folder):
        return "network path"
    if len(folder) <= 3 or same(folder, os.path.splitdrive(folder)[0] + "\\"):
        return "drive root"
    local = env.get("LOCALAPPDATA", "")
    settings = os.path.join(local, "StreamingCommunityDownloader") if local else ""
    if settings and (within(folder, settings) or within(settings, folder)):
        return "settings and database folder"
    system = env.get("SystemRoot", "")
    if system and within(folder, system):
        return "inside Windows"
    profile = env.get("USERPROFILE", "")
    guarded = [system, env.get("ProgramFiles", ""), env.get("ProgramFiles(x86)", ""),
               env.get("ProgramW6432", ""), env.get("ProgramData", ""), env.get("PUBLIC", ""), profile,
               local, os.path.join(local, "Programs") if local else "", env.get("APPDATA", "")]
    if profile:
        guarded += [os.path.join(profile, name) for name in ("Desktop", "Documents", "Downloads",
                                                               "Videos", "OneDrive")]
    for item in guarded:
        if item and within(item, folder):
            return f"system or user folder ({item})"
    # Stricter than the setup: no link or junction anywhere on the path.
    probe = Path(folder)
    for component in (probe, *probe.parents):
        if _is_reparse(component):
            return "link or junction"
    exe = probe / EXE
    if _is_reparse(exe) or not exe.is_file():
        return f"no {EXE}"
    try:
        marker = json.loads((probe / distribution.MARKER).read_text(encoding="utf-8-sig"))
        if not isinstance(marker, dict) or marker.get("repository") != distribution.PRODUCT:
            raise ValueError("other repository")
    except (OSError, ValueError):
        return f"no {distribution.MARKER} marker of this app"
    for name in USER_DATA:
        if (probe / name).exists() or _is_reparse(probe / name):
            return f"user data present ({name})"
    return ""


def _version(value: str) -> tuple[int, ...]:
    from app.updates import _version as parse
    return parse(value)


# ---- removal -----------------------------------------------------------------

def _unlink(path: str) -> bool:
    try:
        os.unlink(path)
        return True
    except PermissionError:
        if _is_reparse(path):
            return False
        try:  # read-only attribute
            os.chmod(path, stat.S_IWRITE)
            os.unlink(path)
            return True
        except OSError:
            return False
    except OSError:
        return False


def wipe_tree(folder: str, counts: dict) -> None:
    """Delete everything below ``folder``. Links/junctions are removed as links."""
    try:
        entries = list(os.scandir(folder))
    except OSError:
        counts["failed"] += 1
        logger.warning("Old copy: could not list %s", folder)
        return
    for entry in entries:
        path = entry.path
        try:
            link = _is_reparse(path)
            is_dir = entry.is_dir(follow_symlinks=False) or (link and os.path.isdir(path))
        except OSError:
            link, is_dir = False, False
        if is_dir:
            if not link:
                wipe_tree(path, counts)
            try:
                os.rmdir(path)  # a junction or directory link: only the link goes
                counts["dirs"] += 1
            except OSError:
                counts["failed"] += 1
                logger.warning("Old copy: could not delete %s", path)
        elif _unlink(path):
            counts["files"] += 1
        else:
            counts["failed"] += 1
            logger.warning("Old copy: could not delete %s", path)


def remove_copy(folder: str) -> dict | None:
    """Delete the old copy; None when the EXE is in use (folder left intact)."""
    folder = norm(folder)
    if not folder or len(folder) <= 3 or same(folder, os.path.splitdrive(folder)[0] + "\\"):
        logger.info("Old copy kept (empty path or drive root): %s", folder)
        return None
    try:
        os.unlink(os.path.join(folder, EXE))
    except OSError:
        logger.info("Old copy kept (program file in use or not deletable): %s", folder)
        return None
    counts = {"files": 1, "dirs": 0, "failed": 0}
    wipe_tree(folder, counts)
    try:
        os.rmdir(folder)
        counts["removed"] = True
        logger.info("Old copy removed: %s (%d files, %d subfolders)", folder, counts["files"], counts["dirs"])
    except OSError:
        counts["removed"] = False
        logger.warning("Old copy partly removed: %s (%d files, %d subfolders removed, %d not deletable)",
                       folder, counts["files"], counts["dirs"], counts["failed"])
    return counts


def _drop_shortcuts(folder: str, programs: Path | None, desktop: Path | None) -> None:
    for link in _app_shortcuts(programs, desktop):
        target = shortcut_target(link)
        if target and within(os.path.dirname(target), folder):
            try:
                link.unlink()
                logger.info("Old copy: shortcut removed %s", link)
            except OSError:
                logger.warning("Old copy: shortcut not removed %s", link)
    if programs and programs.is_dir():
        for group in programs.glob(SHORTCUT_GROUP + "*"):
            try:
                if group.is_dir() and not _is_reparse(group) and not any(group.iterdir()):
                    group.rmdir()
            except OSError:
                pass


def clean(app, version: str = __version__, *, installs_path: Path | None = None,
          base: str | None = None, programs: Path | None = None, desktop: Path | None = None,
          environ=None) -> list[str]:
    """Remove the old copies that pass every check; return their folders."""
    from app import installs, windows_registration as reg
    base = base or reg.UNINSTALL_ROOT
    app = norm(app)
    current = _version(version)
    setup_folder = _setup_folder(base)
    removed = []
    for item in collect(installs_path, base, programs, desktop).values():
        folder = item["path"]
        if same(folder, app):
            continue
        reason = refusal(folder, app, environ)
        if not reason and item["version"] and current and _version(item["version"]) >= current:
            reason = f"same or newer version ({item['version']})"
        if not reason and setup_folder and same(folder, setup_folder):
            reason = "setup install with its own uninstaller"
        if reason:
            logger.info("Old copy kept (%s): %s [%s]", reason, folder, ", ".join(item["sources"]))
            continue
        if remove_copy(folder) is None:
            continue
        removed.append(folder)
        if installs_path is not None:
            try:
                installs.drop(folder, installs_path)
            except OSError:
                logger.warning("Could not update %s", installs.FILE_NAME, exc_info=True)
        _drop_shortcuts(folder, programs, desktop)
    if removed:
        try:
            keys = reg.sync_uninstall_entries(Path(app), version, base=base)
            if keys:
                logger.info("Removed stale Windows uninstall entries: %s", ", ".join(keys))
        except OSError:
            logger.warning("Could not update the Windows uninstall entries", exc_info=True)
    return removed


def start_cleanup():
    """Run ``clean`` once in a background thread (frozen Windows builds only)."""
    if os.name != "nt" or distribution.mode() not in MODES:
        return None

    def run():
        try:
            from app import installs
            clean(Path(sys.executable).parent, __version__, installs_path=installs.installs_file(),
                  programs=programs_folder(), desktop=desktop_folder())
        except Exception:  # noqa: BLE001 - never stop the app over a clean-up
            logger.warning("Old copy clean-up failed", exc_info=True)

    thread = threading.Thread(target=run, daemon=True, name="old-copy-cleanup")
    thread.start()
    return thread
