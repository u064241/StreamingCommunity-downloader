"""English synopses from TMDB, for the detail view when the panel is in English.

The site's synopses are Italian. TMDB has the English original, so with the
panel in English the plot comes from TMDB (``language=en-US``), looked up by the
``tmdb_id`` the title page already gives. Everything else still comes from the
site. Without a key, or when TMDB has no English text, the Italian plot stays.

There is a built-in key (app/core/_tmdb_builtin.py, git-ignored) so the English
synopses work out of the box. A key the user types in Impostazioni wins over it.
The user's key lives in its own small file
beside data.json, not in data.json: the settings endpoint sends that file to the
browser, and the key must not travel with it. It never goes into a log line: a
``requests`` error message carries the full URL, and the key is in the query
string for a v3 key, so only the exception's class name is logged.
"""

import json
import logging
import re
import threading
import time

import requests

from app.config import TMDB_KEY_FILE, atomic_write_text

logger = logging.getLogger(__name__)

API = "https://api.themoviedb.org/3"
TIMEOUT = 8
_TTL_HIT = 24 * 60 * 60
_TTL_MISS = 10 * 60
_MAX_ENTRIES = 512

# v3 keys are 32 hex characters; v4 read tokens are JWTs (dots, dashes, underscores).
_KEY_SHAPE = re.compile(r"^[A-Za-z0-9._\-]{20,300}$")

_cache: dict[tuple, tuple[float, dict]] = {}
_lock = threading.Lock()


try:  # The built-in key: app/core/_tmdb_builtin.py, git-ignored, never published.
    from app.core._tmdb_builtin import KEY as _BUILTIN_KEY
except ImportError:
    _BUILTIN_KEY = ""


def _user_key() -> str:
    try:
        data = json.loads(TMDB_KEY_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    value = data.get("api_key") if isinstance(data, dict) else None
    return value.strip() if isinstance(value, str) else ""


def _read_key() -> str:
    """The key in use: the user's own when set, otherwise the built-in one."""
    return _user_key() or (_BUILTIN_KEY or "").strip()


def status() -> dict:
    """What the settings page may show. The built-in key is never shown: no hint, no value."""
    user = _user_key()
    if user:
        return {"configured": True, "source": "user", "hint": user[-4:]}
    if (_BUILTIN_KEY or "").strip():
        return {"configured": True, "source": "builtin", "hint": ""}
    return {"configured": False, "source": "", "hint": ""}


def save_key(value: str) -> dict:
    key = (value or "").strip()
    if not _KEY_SHAPE.match(key):
        raise ValueError("Chiave TMDB non valida: incolla la API Key o il Read Access Token")
    atomic_write_text(TMDB_KEY_FILE, json.dumps({"api_key": key}))
    with _lock:
        _cache.clear()
    return status()


def clear_key() -> dict:
    try:
        TMDB_KEY_FILE.unlink()
    except FileNotFoundError:
        pass
    with _lock:
        _cache.clear()
    return status()


NOTHING: dict = {"title": None, "overview": None}


def _fresh(key: tuple, now: float) -> tuple[bool, dict]:
    with _lock:
        entry = _cache.get(key)
    if entry is None or now >= entry[0]:
        return False, NOTHING
    return True, entry[1]


def _store(key: tuple, value: dict, ttl: float) -> None:
    with _lock:
        if len(_cache) >= _MAX_ENTRIES:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (time.time() + ttl, value)


def _auth(api_key: str) -> tuple[dict, dict]:
    params = {"language": "en-US"}
    headers = {"accept": "application/json"}
    if api_key.startswith("eyJ"):
        headers["authorization"] = f"Bearer {api_key}"
    else:
        params["api_key"] = api_key
    return params, headers


def english_episode_plots(tmdb_id, season) -> dict:
    """English synopses of one season's episodes, keyed by episode number. One request per season."""
    try:
        tid = int(tmdb_id)
        number = int(season)
    except (TypeError, ValueError):
        return {}
    api_key = _read_key()
    if not api_key:
        return {}

    cache_key = ("season", tid, number)
    hit, value = _fresh(cache_key, time.time())
    if hit:
        return value["plots"]

    params, headers = _auth(api_key)
    try:
        response = requests.get(f"{API}/tv/{tid}/season/{number}", params=params,
                                headers=headers, timeout=TIMEOUT)
        if response.status_code == 401:
            logger.warning("TMDB refused the key (401): check it in Impostazioni")
            return {}
        if response.status_code != 200:
            _store(cache_key, {"plots": {}}, _TTL_MISS)
            return {}
        plots = {}
        for episode in response.json().get("episodes") or []:
            text = (episode.get("overview") or "").strip()
            episode_number = episode.get("episode_number")
            if text and isinstance(episode_number, int):
                plots[episode_number] = text
    except Exception as exc:  # network, timeout, bad JSON: the Italian text stays
        logger.info("TMDB season not fetched for %s/%s: %s", tid, number, type(exc).__name__)
        return {}
    _store(cache_key, {"plots": plots}, _TTL_HIT if plots else _TTL_MISS)
    return plots


def english_details(media_type: str, tmdb_id) -> dict:
    """The English title and synopsis of a title. Each is None when missing: no key, no id, no text, or TMDB unreachable."""
    if media_type not in ("movie", "tv"):
        return NOTHING
    try:
        tid = int(tmdb_id)
    except (TypeError, ValueError):
        return NOTHING
    api_key = _read_key()
    if not api_key:
        return NOTHING

    cache_key = (media_type, tid)
    hit, value = _fresh(cache_key, time.time())
    if hit:
        return value

    params = {"language": "en-US"}
    headers = {"accept": "application/json"}
    if api_key.startswith("eyJ"):
        headers["authorization"] = f"Bearer {api_key}"
    else:
        params["api_key"] = api_key
    try:
        response = requests.get(f"{API}/{media_type}/{tid}", params=params,
                                headers=headers, timeout=TIMEOUT)
        if response.status_code == 401:
            # A wrong key is not a missing synopsis: nothing is remembered, so a
            # corrected key works at once.
            logger.warning("TMDB refused the key (401): check it in Impostazioni")
            return NOTHING
        if response.status_code != 200:
            _store(cache_key, NOTHING, _TTL_MISS)
            return NOTHING
        payload = response.json()
        # A movie names its title "title", a series "name".
        title_field = "title" if media_type == "movie" else "name"
        value = {
            "title": (payload.get(title_field) or "").strip() or None,
            "overview": (payload.get("overview") or "").strip() or None,
        }
    except Exception as exc:  # network, timeout, bad JSON: the Italian text stays
        logger.info("TMDB details not fetched for %s/%s: %s", media_type, tid, type(exc).__name__)
        return NOTHING
    found = bool(value["title"] or value["overview"])
    _store(cache_key, value, _TTL_HIT if found else _TTL_MISS)
    return value
