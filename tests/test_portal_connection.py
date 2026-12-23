import asyncio
from types import SimpleNamespace

import pytest

from app import portal_lifecycle as portal
from app.core import domain_recovery


@pytest.fixture(autouse=True)
def clean_portal(monkeypatch):
    monkeypatch.setattr(portal, "_clients", {})
    monkeypatch.setattr(portal, "_closed_clients", {})
    monkeypatch.setattr(portal, "_last_heartbeat", 0.0)
    monkeypatch.setattr(portal, "_last_close", 0.0)
    # Started long ago: the startup grace has its own tests below.
    monkeypatch.setattr(portal, "_started", -10_000.0)


def test_heartbeat_updates_last_seen(monkeypatch):
    monkeypatch.setattr(portal.time, "monotonic", lambda: 100.0)
    assert portal.last_seen() == 0.0
    portal.heartbeat("tab")
    assert portal.last_seen() == 100.0
    assert portal._clients["tab"] == (100.0, True)


def test_heartbeat_endpoint_records_visibility(client, monkeypatch):
    monkeypatch.setenv("SC_PANEL_PORTAL_TOKEN", "local-portal-token")
    headers = {"X-Portal-Token": "local-portal-token"}
    assert client.post("/api/portal/heartbeat", json={"client_id": "tab", "visible": False},
                       headers=headers).status_code == 204
    assert portal._clients["tab"][1] is False
    assert client.post("/api/portal/heartbeat", json={"client_id": "tab"},
                       headers={"X-Portal-Token": "wrong"}).status_code == 404


def test_missing_heartbeat_stops_after_30_seconds(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.heartbeat("tab")
    clock[0] += 29
    assert not portal.should_stop_idle()
    clock[0] += 1
    assert portal.should_stop_idle()


def test_regular_heartbeats_keep_the_app_open(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    for _ in range(20):
        portal.heartbeat("tab")
        clock[0] += portal.HEARTBEAT_INTERVAL
        assert not portal.should_stop_idle()


def test_open_sse_stream_keeps_app_open_while_heartbeats_are_frozen(monkeypatch):
    # Frozen background tab: no heartbeat for an hour, but its SSE stream is still attached.
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.heartbeat("tab")
    clock[0] += 3600
    assert not portal.should_stop_idle(sse_clients=1)
    assert portal.should_stop_idle(sse_clients=0)  # stream gone: heartbeat rules apply again


def test_hidden_tab_gets_the_longer_timeout(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.heartbeat("tab", visible=False)
    clock[0] += 90  # Chrome throttles a hidden tab to about one timer a minute
    assert not portal.should_stop_idle()
    clock[0] += portal.HIDDEN_TIMEOUT
    assert portal.should_stop_idle()


def test_no_portal_ever_closes_after_the_cap(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.mark_started(1000.0)
    clock[0] += portal.NO_PORTAL_CAP - 1
    assert not portal.should_stop_idle()  # browser may still be opening
    clock[0] += 1
    assert portal.should_stop_idle()  # no tab ever opened: stop at the cap


def test_no_close_during_startup_grace(monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.mark_started(1000.0)
    portal.heartbeat("tab")
    clock[0] += 59
    assert not portal.should_stop_idle()  # heartbeat 59 s old, but still in the grace
    clock[0] += 1
    assert portal.should_stop_idle()


def test_close_waits_for_other_tabs_and_survives_reload(monkeypatch):
    clock = [100.0]
    monkeypatch.setattr(portal.time, "monotonic", lambda: clock[0])
    portal.heartbeat("tab1")
    portal.heartbeat("tab2")
    portal.close("tab1")
    clock[0] += 10
    assert not portal.should_stop_idle()
    portal.close("tab2")
    clock[0] += 9
    assert portal.should_stop_idle()
    portal.heartbeat("new-document")
    assert not portal.should_stop_idle()


def test_public_channel_reads_latest_plain_domain_and_skips_struck_out(monkeypatch):
    html = """<div class="tgme_widget_message_text">streamingcommunityz.old</div>
    <div class="tgme_widget_message_text"><s>streamingcommunityz.build</s>
    Nuovo: <code>streamingcommunityz.day</code></div>"""
    response = SimpleNamespace(text=html, raise_for_status=lambda: None)
    monkeypatch.setattr(domain_recovery.requests, "get", lambda *a, **kw: response)
    assert domain_recovery.fetch_telegram_candidates() == ["streamingcommunityz.day"]


def _run_watchdog(monkeypatch, busy_sequence):
    """Run the watchdog with fake sleep; return (exit calls, ticks seen)."""
    monkeypatch.setattr(portal, "should_stop_idle", lambda *a, **k: True)
    busy = iter(busy_sequence)
    monkeypatch.setattr(portal, "_busy", lambda: next(busy))
    exits, ticks = [], []
    async def tick(*a):
        ticks.append(len(exits))
    monkeypatch.setattr(asyncio, "sleep", tick)
    app = SimpleNamespace(state=SimpleNamespace(uvicorn_server=SimpleNamespace(should_exit=False)))
    asyncio.run(portal.stop_server_when_idle(app, exit_app=lambda a, reason: exits.append(reason)))
    return exits, ticks


def test_active_download_delays_close_until_it_ends(monkeypatch):
    exits, ticks = _run_watchdog(monkeypatch, ["download", "download", ""])
    assert ticks == [0, 0, 0]
    assert len(exits) == 1


def test_update_in_progress_delays_close(monkeypatch):
    exits, ticks = _run_watchdog(monkeypatch, ["update", ""])
    assert ticks == [0, 0]
    assert len(exits) == 1


def test_busy_reports_downloads_and_updates(monkeypatch):
    from app.jobs import job_manager
    from app import portable_updates
    monkeypatch.setattr(job_manager, "has_active_work", lambda: True)
    assert portal._busy() == "download"
    monkeypatch.setattr(job_manager, "has_active_work", lambda: False)
    monkeypatch.setattr(portable_updates, "_prepared", None)
    monkeypatch.setattr(portable_updates, "_running", None)
    assert portal._busy() == ""
    monkeypatch.setattr(portable_updates, "_prepared", {"token": "x"})
    assert portal._busy() == "update"


def test_request_exit_stops_server_then_forces(monkeypatch):
    import threading
    from app import app_exit
    monkeypatch.setattr(app_exit, "_exit_requested", False)
    forced = threading.Event()
    server = SimpleNamespace(should_exit=False)
    app = SimpleNamespace(state=SimpleNamespace(uvicorn_server=server))
    assert app_exit.request_exit(app, "test", force_after=0.05, hard_exit=lambda code: forced.set())
    assert server.should_exit
    assert forced.wait(2)
    assert not app_exit.request_exit(app, "again", force_after=0.05, hard_exit=lambda code: None)


def test_shutdown_event_name_matches_inno_hash():
    from app import app_exit
    # Inno: GetSHA256OfUnicodeString(Lowercase('C:\Abc\Déf')), checked with ISCC 7.
    assert app_exit.folder_key("C:\\Abc\\Déf\\") == (
        "2c1b66938b455a6e32bd7755cda3978ddd2796a0484b5b422af027c369a06cc3")


def test_close_beacon_requires_portal_token(client, monkeypatch):
    monkeypatch.setenv("SC_PANEL_PORTAL_TOKEN", "local-portal-token")
    portal.heartbeat("tab")
    assert client.post("/api/portal/close", json={"client_id": "tab", "token": "wrong"}).status_code == 404
    assert "tab" in portal._clients
    assert client.post("/api/portal/close", json={"client_id": "tab", "token": "local-portal-token"}).status_code == 204
    assert "tab" not in portal._clients


def test_late_heartbeat_cannot_resurrect_closed_tab(monkeypatch):
    clock=[100.0]
    monkeypatch.setattr(portal.time,"monotonic",lambda:clock[0])
    portal.heartbeat("closed")
    portal.close("closed")
    clock[0]+=2
    portal.heartbeat("closed")
    clock[0]+=7
    assert portal.should_stop_idle()


def test_close_before_initial_heartbeat_still_stops(monkeypatch):
    clock=[100.0]
    monkeypatch.setattr(portal.time,"monotonic",lambda:clock[0])
    portal.close("fast-close")
    portal.heartbeat("fast-close")
    clock[0]+=9
    assert portal.should_stop_idle()


def test_finished_job_worker_is_still_active_until_cleanup_returns():
    import threading
    from app.jobs import JobManager
    manager=JobManager()
    release=threading.Event()
    future=manager._submit_worker(lambda:release.wait(5))
    try:
        assert manager.has_active_work()
    finally:
        release.set()
        manager._executor.shutdown(wait=True)
    assert future.done()
    assert not manager.has_active_work()
