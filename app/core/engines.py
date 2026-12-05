"""Status of the external engines: yt-dlp, aria2c and FFmpeg.

Feeds the Motori section of Impostazioni > Download and the update banner.
Read-only: nothing is installed here. GitHub is asked at most once per
``CACHE_SECONDS``; the update endpoints call ``invalidate`` so a finished
install is visible at once.

FFmpeg is judged by capability, not by version number: a banner appears only
when a graphics card of a vendor is present and the FFmpeg in use has no
working encoder for it (NVIDIA -> NVENC, AMD -> AMF). Intel is not covered
here: its QSV path is not part of the same check.
"""

import logging
import threading
import time

from app.core import aria2_update, ffmpeg_update, hardware_probe, ytdlp_update
from app.core.ffmpeg_path import get_ffmpeg_exe

logger = logging.getLogger(__name__)

CACHE_SECONDS = 6 * 60 * 60
_GPU_BACKENDS = (("nvidia", "nvenc"), ("radeon", "amf"), ("amd", "amf"))

_lock = threading.Lock()
_cached: dict | None = None
_cached_at = 0.0


def gpu_gaps(gpus: list | None, encoders: list | None) -> list[str]:
    """Backends the graphics cards support but the FFmpeg in use does not offer.

    Pure: the caller passes the probe's GPU and encoder rows.
    """
    present = set()
    for gpu in gpus or []:
        name = str((gpu or {}).get("name") or "").casefold()
        for needle, backend in _GPU_BACKENDS:
            if needle in name:
                present.add(backend)
    working = {row.get("backend") for row in encoders or [] if row.get("available")}
    return sorted(present - working)


def banner_keys(snap: dict) -> list[str]:
    """Which engines deserve the banner: a newer release, or an encoder gap."""
    keys = []
    if snap["ytdlp"].get("update_available"):
        keys.append("ytdlp")
    if snap["aria2"].get("update_available"):
        keys.append("aria2")
    if snap["ffmpeg"]["gpu_gaps"]:
        keys.append("ffmpeg")
    return keys


def _ffmpeg_gaps() -> list[str]:
    try:
        get_ffmpeg_exe()
    except RuntimeError:
        return []  # missing entirely: the first-run banner already says so
    hardware = hardware_probe.probe()
    return gpu_gaps(hardware.get("gpus"), hardware.get("encoders"))


def _tool_status(check) -> dict:
    try:
        status = check()
    except Exception as exc:  # an engine check must never break the page
        logger.warning("engine status failed: %s", exc)
        return {"present": False, "installed": None, "latest": None,
                "update_available": False, "can_update": False, "busy": False,
                "error": "Controllo non riuscito"}
    status.pop("path", None)  # local path: the panel does not need it
    return status


def _collect() -> dict:
    snap = {
        "ytdlp": _tool_status(ytdlp_update.status),
        "aria2": _tool_status(aria2_update.status),
        "ffmpeg": {"managed": None, "gpu_gaps": []},
    }
    try:
        snap["ffmpeg"]["managed"] = ffmpeg_update.status().get("managed")
        snap["ffmpeg"]["gpu_gaps"] = _ffmpeg_gaps()
    except Exception as exc:
        logger.warning("ffmpeg status failed: %s", exc)
    snap["banner"] = banner_keys(snap)
    snap["checked_at"] = time.time()
    return snap


def snapshot(refresh: bool = False) -> dict:
    """The engines' state; cached for ``CACHE_SECONDS`` unless ``refresh``."""
    global _cached, _cached_at
    with _lock:
        fresh = _cached is not None and time.monotonic() - _cached_at < CACHE_SECONDS
        if refresh or not fresh:
            _cached = _collect()
            _cached_at = time.monotonic()
        return _cached


def invalidate() -> None:
    """Forget the cached state: called after an engine is installed or updated."""
    global _cached
    with _lock:
        _cached = None
