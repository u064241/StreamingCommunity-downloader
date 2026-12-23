"""Close the desktop app when its portal is gone.

Each portal tab sends a heartbeat every HEARTBEAT_INTERVAL seconds with its
visibility. The app closes when no tab is left and nothing would be lost:

* fast path: the tab's close beacon (pagehide) - CLOSE_GRACE_SECONDS later,
  long enough for a reload to send its first heartbeat;
* main path: no heartbeat for HEARTBEAT_TIMEOUT seconds from a visible tab,
  or HIDDEN_TIMEOUT from a hidden one. Browsers throttle timers of background
  tabs (Chrome: about once a minute after five minutes hidden), so a hidden
  tab gets a longer timeout instead of being mistaken for a closed one.

Never before the first heartbeat (the user is still opening the browser) nor
in the first STARTUP_GRACE seconds; never while a download is active or an
update operation is in progress - the app waits for them and then closes.
"""
import logging
import threading
import time

logger = logging.getLogger(__name__)
_lock = threading.Lock()
# client_id -> (last heartbeat, visible)
_clients: dict[str, tuple[float, bool]] = {}
_last_heartbeat = 0.0
_last_close = 0.0
_closed_clients: dict[str, float] = {}
_started = time.monotonic()

HEARTBEAT_INTERVAL = 10.0  # frontend: app/static/portal-lifecycle.js
HEARTBEAT_TIMEOUT = 30.0
HIDDEN_TIMEOUT = 180.0
STARTUP_GRACE = 60.0
# Without any portal tab ever opened, the app stops after this many seconds.
NO_PORTAL_CAP = 300.0
# Seconds with no open portal tab, after a close beacon, before the app stops.
CLOSE_GRACE_SECONDS = 3.0


def mark_started(now: float | None = None) -> None:
    global _started
    _started = time.monotonic() if now is None else now


def heartbeat(client_id: str, visible: bool = True) -> None:
    global _last_heartbeat, _last_close
    now = time.monotonic()
    with _lock:
        if client_id in _closed_clients:
            return
        _clients[client_id] = (now, bool(visible))
        _last_heartbeat = now
        _last_close = 0.0


def close(client_id: str) -> None:
    global _last_close, _last_heartbeat
    now = time.monotonic()
    with _lock:
        _clients.pop(client_id, None)
        _closed_clients[client_id] = now
        if len(_closed_clients) > 1024:
            del _closed_clients[next(iter(_closed_clients))]
        _last_close = now
        if not _last_heartbeat:
            _last_heartbeat = now


def last_seen() -> float:
    with _lock:
        return _last_heartbeat


def should_stop_idle(timeout: float = HEARTBEAT_TIMEOUT, *,
                     hidden_timeout: float = HIDDEN_TIMEOUT,
                     startup_grace: float = STARTUP_GRACE,
                     now: float | None = None,
                     sse_clients: int = 0) -> bool:
    """Whether every portal tab is gone (downloads and updates not considered).

    An open SSE stream (/api/progress/stream) means a page is still attached.
    Browsers freeze background tabs, which stops heartbeats but keeps the
    connection open, so a live stream blocks the idle stop. The stream drops
    when the tab really closes, and then the heartbeat rules apply again.
    """
    now = time.monotonic() if now is None else now
    with _lock:
        if now - _started < startup_grace:
            return False
        if sse_clients > 0:
            return False
        if not _last_heartbeat:
            # No portal ever opened: stop after NO_PORTAL_CAP so the app does
            # not stay in memory forever when the browser never shows up.
            return now - _started >= NO_PORTAL_CAP
        for client_id, (seen, visible) in list(_clients.items()):
            if now - seen >= (timeout if visible else hidden_timeout):
                del _clients[client_id]  # silent tab: closed or frozen
        if _clients:
            return False
        if _last_close:
            return now - _last_close >= CLOSE_GRACE_SECONDS
        return True


def _busy() -> str:
    from app.jobs import job_manager
    from app import portable_updates
    # A closed portal must not destroy a download's event loop or an update.
    if job_manager.has_active_work():
        return "download"
    if portable_updates.update_in_progress():
        return "update"
    return ""


async def stop_server_when_idle(app, *, poll: float = 1.0, exit_app=None) -> None:
    import asyncio
    from app import app_exit
    from app.jobs import job_manager
    exit_app = exit_app or app_exit.request_exit
    waiting_for = ""
    while True:
        await asyncio.sleep(poll)
        if not should_stop_idle(sse_clients=job_manager.subscriber_count()):
            waiting_for = ""
            continue
        busy = _busy()
        if busy:
            if busy != waiting_for:
                logger.info("Portal closed; waiting for the %s to finish before closing", busy)
                waiting_for = busy
            continue
        exit_app(app, "portal closed, no active downloads or updates")
        return
