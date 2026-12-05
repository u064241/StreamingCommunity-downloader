"""Portable orchestration: no installed app, live network or real data."""
from contextlib import contextmanager
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
import subprocess

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app import distribution, portable_updates as service
from app.auth.permissions import Permission
from app.routers import updates as routes
from app.update_download import UpdateDownloadError


NEW_EXE, NEW_HELPER = b"new executable", b"new helper"
SETUP_BYTES = b"setup installer bytes"


def _rec(name, content):
    return dict(name=name, size=len(content), sha256=hashlib.sha256(content).hexdigest())


@pytest.fixture
def runtime(tmp_path, monkeypatch):
    exe = tmp_path / service.EXE
    helper = tmp_path / service.HELPER
    exe.write_bytes(b"old executable")
    helper.write_bytes(b"helper")
    monkeypatch.setattr(service, "_runtime", lambda: (exe, helper))
    monkeypatch.setattr(service, "_idle", lambda: None)
    monkeypatch.setattr(service, "_prepared", None)
    monkeypatch.setattr(service, "_running", None)
    monkeypatch.setattr(service, "_offers", {})
    yield exe
    state = service._prepared or (service._running[1] if service._running else None)
    if state:
        if state.get("timer"):
            state["timer"].cancel()
        state["folder"].cleanup()


@pytest.fixture
def release(runtime, tmp_path, monkeypatch):
    """A release publishing only the setup; its manifest records the payload."""
    name = service.setup_asset_name("9.0.0")
    prefix = f"https://github.com/{distribution.PRODUCT}/releases/download/v9.0.0/"
    record = _rec(name, SETUP_BYTES)
    record["portable_payload"] = dict(extract=service.SETUP_EXTRACT, files=[
        _rec(service.EXE, NEW_EXE), _rec(service.HELPER, NEW_HELPER)])
    manifest = dict(schema=1, variant="u064241", channel="stable", version="9.0.0",
                    repository=distribution.PRODUCT, assets=[record])
    data = dict(status="update_available", tag="v9.0.0", version="9.0.0", assets=[
        dict(name="update-manifest.json", url=prefix + "update-manifest.json", size=300),
        dict(name=name, url=prefix + name, size=record["size"])])
    monkeypatch.setattr(service.updates, "check", lambda **kw: data)

    @contextmanager
    def response(url):
        assert url == prefix + "update-manifest.json"
        yield SimpleNamespace(iter_content=lambda size: [json.dumps(manifest).encode()])

    monkeypatch.setattr(service, "github_response", response)
    downloads = []

    def download(url, digest, folder):
        downloads.append(url)
        assert digest == record["sha256"]
        target = Path(folder) / name
        target.write_bytes(SETUP_BYTES)
        return target
    monkeypatch.setattr(service, "download_verified", download)
    # What the real setup does in extract mode: create /DIR with both files.
    payload = {service.EXE: NEW_EXE, service.HELPER: NEW_HELPER}
    runs = []

    def run(args, **kwargs):
        runs.append((args, kwargs))
        destination = Path(args[-1].removeprefix("/DIR="))
        destination.mkdir()
        for file_name, content in payload.items():
            (destination / file_name).write_bytes(content)
        return SimpleNamespace(returncode=0)
    monkeypatch.setattr(service.subprocess, "run", run)
    return SimpleNamespace(data=data, manifest=manifest, record=record, payload=payload,
                           runs=runs, downloads=downloads, prefix=prefix)


def test_prepare_extracts_from_verified_setup_without_touching_app(runtime, release):
    result = service.prepare(17)
    assert len(result["token"]) > 20
    assert service._prepared["asset"].read_bytes() == NEW_EXE
    assert service._prepared["helper"].read_bytes() == NEW_HELPER
    assert service._prepared["sha256"] == hashlib.sha256(NEW_EXE).hexdigest()
    assert runtime.read_bytes() == b"old executable"
    assert release.downloads == [release.prefix + release.record["name"]]
    # Fixed argument list, no shell, staging folder inside our temp directory.
    (args, kwargs), = release.runs
    root = Path(service._prepared["folder"].name)
    assert args[0] == str(root / release.record["name"])
    assert tuple(args[1:-1]) == service.EXTRACT_ARGS
    assert args[-1] == f"/DIR={root / 'payload'}"
    assert kwargs["shell"] is False and kwargs["timeout"] == service.EXTRACT_TIMEOUT
    # The downloaded setup is removed once the payload is extracted.
    assert not (root / release.record["name"]).exists()


def test_no_signature_gate(runtime, release, monkeypatch):
    # Unsigned releases are accepted on SHA-256 alone: Authenticode is never run.
    from app import update_download
    monkeypatch.setattr(update_download, "verify_authenticode",
                        lambda *a, **kw: pytest.fail("signature check reached"))
    assert not hasattr(service, "EXPECTED_SIGNER_THUMBPRINTS")
    assert not hasattr(service, "signature_check_enabled")
    assert service.prepare(1)["version"] == "9.0.0"


@pytest.mark.parametrize("key,value", [("repository", "other/repo"), ("version", "8.0.0"),
    ("schema", 2), ("channel", "beta"), ("variant", "other")])
def test_foreign_manifest_rejected(runtime, release, key, value):
    release.manifest[key] = value
    with pytest.raises(UpdateDownloadError):
        service.prepare(1)
    assert service._prepared is None
    assert runtime.read_bytes() == b"old executable"


def test_asset_from_different_release_rejected(runtime, release):
    asset = release.data["assets"][1]
    asset["url"] = asset["url"].replace("v9.0.0", "v8.0.0")
    with pytest.raises(UpdateDownloadError, match="estraneo"):
        service.prepare(1)
    assert release.downloads == [] and release.runs == []


def test_asset_from_other_host_rejected(runtime, release):
    asset = release.data["assets"][1]
    asset["url"] = "https://evil.test/" + asset["name"]
    with pytest.raises(UpdateDownloadError, match="estraneo"):
        service.prepare(1)
    assert release.downloads == [] and release.runs == []


@pytest.mark.parametrize("field,value", [("size", -1), ("size", 3 * 1024**3), ("size", "21"),
                                         ("sha256", "bad")])
def test_invalid_asset_metadata_rejected(runtime, release, field, value):
    release.record[field] = value
    with pytest.raises(UpdateDownloadError):
        service.prepare(1)
    assert release.downloads == []


def test_size_mismatch_with_github_asset_rejected(runtime, release):
    release.data["assets"][1]["size"] += 1
    with pytest.raises(UpdateDownloadError, match="Dimensione"):
        service.prepare(1)
    assert release.downloads == []


def test_setup_checksum_failure_never_runs_setup(runtime, release, monkeypatch):
    def fail(*args):
        raise UpdateDownloadError("Checksum SHA-256 non corrispondente")
    monkeypatch.setattr(service, "download_verified", fail)
    with pytest.raises(UpdateDownloadError, match="Checksum"):
        service.prepare(1)
    assert service._prepared is None and release.runs == []


@pytest.mark.parametrize("name", [service.EXE, service.HELPER])
def test_extracted_hash_mismatch_refused(runtime, release, name):
    release.payload[name] = b"tampered"
    with pytest.raises(UpdateDownloadError, match="estratto"):
        service.prepare(1)
    assert service._prepared is None
    assert runtime.read_bytes() == b"old executable"


@pytest.mark.parametrize("name", [service.EXE, service.HELPER])
def test_extracted_same_size_different_content_refused(runtime, release, name):
    release.payload[name] = bytes(len(release.payload[name]))
    with pytest.raises(UpdateDownloadError, match="SHA256 file estratto"):
        service.prepare(1)
    assert service._prepared is None


def test_unexpected_extracted_files_refused(runtime, release):
    release.payload["unins000.exe"] = b"uninstaller"
    with pytest.raises(UpdateDownloadError, match="non riconosciuto"):
        service.prepare(1)
    assert service._prepared is None


@pytest.mark.parametrize("failure", ["exit", "timeout", "oserror"])
def test_failed_extraction_refused_and_cleaned(runtime, release, monkeypatch, failure):
    created = []
    real_temporary = service.tempfile.TemporaryDirectory

    def temporary(*args, **kwargs):
        folder = real_temporary(*args, **kwargs)
        created.append(Path(folder.name))
        return folder
    monkeypatch.setattr(service.tempfile, "TemporaryDirectory", temporary)

    def run(args, **kwargs):
        if failure == "timeout":
            raise subprocess.TimeoutExpired(args, kwargs["timeout"])
        if failure == "oserror":
            raise OSError("blocked")
        return SimpleNamespace(returncode=1)
    monkeypatch.setattr(service.subprocess, "run", run)
    with pytest.raises(UpdateDownloadError, match="estrazione|Estrazione"):
        service.prepare(1)
    assert service._prepared is None
    assert created and not created[0].exists()


@pytest.mark.parametrize("change", ["owner", "token", "expired"])
def test_apply_requires_same_owner_valid_token_and_fresh_preparation(runtime, release, change):
    result = service.prepare(17)
    if change == "expired":
        service._prepared["expires"] = 0
    with pytest.raises(UpdateDownloadError):
        service.apply(18 if change == "owner" else 17,
                      "invalid" if change == "token" else result["token"])


def test_apply_waits_for_helper_ready_and_is_single_use(runtime, release, monkeypatch):
    prepared = service.prepare(17)
    def launch(args, **kwargs):
        assert kwargs["cwd"] == runtime.parent
        assert "shell" not in kwargs
        # The helper from the verified package, not the one beside the EXE.
        assert args[0] == str(service._prepared["helper"])
        assert Path(args[0]).read_bytes() == b"new helper"
        # Writable folder: the helper itself restarts the app, no UAC.
        assert args[1] == "apply" and args[-2:] == ["--cleanup", "--restart"]
        Path(args[args.index("--ready-file") + 1]).write_text("ready")
        return SimpleNamespace(poll=lambda: None)
    monkeypatch.setattr(service.subprocess, "Popen", launch)
    monkeypatch.setattr(service, "_shell_execute", lambda *a: pytest.fail("UAC used"))
    result = service.apply(17, prepared["token"])
    assert result["status"] == "restarting"
    assert runtime.read_bytes() == b"old executable"
    with pytest.raises(UpdateDownloadError):
        service.apply(17, prepared["token"])


def test_failed_helper_leaves_app_running_and_removes_staging(runtime, release, monkeypatch):
    prepared = service.prepare(17)
    root = Path(service._prepared["folder"].name)
    monkeypatch.setattr(service.subprocess, "Popen", lambda *a, **kw: SimpleNamespace(poll=lambda: 1))
    with pytest.raises(UpdateDownloadError, match="non pronto"):
        service.apply(17, prepared["token"])
    # A retry prepares again; nothing is left in the temp folder.
    assert service._prepared is None and not root.exists()
    assert runtime.read_bytes() == b"old executable"


@pytest.mark.parametrize("status", ["running", "queued", "paused", "scheduled"])
def test_pending_work_blocks_update(monkeypatch, status):
    from app.jobs import job_manager
    # Restore the actual read-only guard rather than modifying job state.
    monkeypatch.setattr(job_manager, "has_active_work", lambda: False)
    monkeypatch.setattr(job_manager, "list_jobs", lambda: [{"status": status}])
    with pytest.raises(UpdateDownloadError, match="lavori"):
        service._idle()


def test_source_unknown_refused(monkeypatch):
    for mode in ("source", "unknown"):
        monkeypatch.setattr(distribution, "mode", lambda: mode)
        with pytest.raises(UpdateDownloadError, match="solo"):
            service._runtime()


def test_explicit_marker_only(tmp_path, monkeypatch):
    import sys
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(sys, "executable", str(tmp_path / service.EXE))
    assert distribution.mode() == "unknown"
    marker = tmp_path / distribution.MARKER
    marker.write_text('{"schema":1,"repository":"wrong","mode":"portable"}')
    assert distribution.mode() == "unknown"
    for mode in ("portable", "installed"):
        marker.write_text(json.dumps(dict(schema=1, repository=distribution.PRODUCT, mode=mode)))
        assert distribution.mode() == mode
    marker.write_text("broken")
    assert distribution.mode() == "unknown"


@pytest.fixture
def local_api(monkeypatch):
    app = FastAPI()
    user = SimpleNamespace(id=17, has=lambda *a, **kw: Permission.MANAGE_SETTINGS in a,
                           username="test")
    @app.middleware("http")
    async def identify(request, call_next):
        request.state.user = user
        return await call_next(request)
    app.include_router(routes.router)
    monkeypatch.setattr(distribution, "mode", lambda: "portable")
    monkeypatch.setattr(service, "update_offer", lambda: True)
    return TestClient(app, base_url="http://127.0.0.1:8000", client=("127.0.0.1", 50000)), user


def test_local_api_prepare_apply_confirmation_and_owner(local_api, monkeypatch):
    client, _ = local_api
    status = client.get("/api/updates/portable").json()
    assert status["available"] is True
    token = status["token"]
    headers = {"Origin": "http://127.0.0.1:8000", "X-Portable-Update-Token": token}
    prepare = Mock(return_value={"token": "a" * 32})
    apply = Mock(return_value={"status": "waiting_for_exit"})
    monkeypatch.setattr(service, "prepare", prepare)
    monkeypatch.setattr(service, "apply", apply)
    assert client.post("/api/updates/portable/prepare", headers=headers).status_code == 200
    prepare.assert_called_once_with(17)
    assert client.post("/api/updates/portable/apply", headers=headers,
                       json={"token": "a" * 32}).status_code == 400
    apply.assert_not_called()
    assert client.post("/api/updates/portable/apply", headers=headers,
                       json={"token": "a" * 32, "confirmed": True}).status_code == 200
    # The route also hands over the app, so apply() can stop the server.
    apply.assert_called_once_with(17, "a" * 32, client.app)


@pytest.mark.parametrize("headers", [{}, {"Origin": "https://evil.test"},
    {"Origin": "null"}, {"Origin": "http://127.0.0.1:8000", "X-Portable-Update-Token": "wrong"}])
def test_open_mode_still_requires_origin_and_token(local_api, monkeypatch, headers):
    client, _ = local_api
    operation = Mock()
    monkeypatch.setattr(service, "prepare", operation)
    assert client.post("/api/updates/portable/prepare", headers=headers).status_code == 403
    operation.assert_not_called()


def test_manage_settings_checked_server_side(local_api):
    client, user = local_api
    user.has = lambda *a, **kw: False
    for path in ("/portable", "/portable/prepare", "/portable/apply"):
        response = client.request("GET" if path == "/portable" else "POST", "/api/updates" + path)
        assert response.status_code == 403


def test_remote_proxy_and_dns_rebinding_refused(local_api):
    client, _ = local_api
    assert client.get("/api/updates/portable", headers={"Host": "evil.test"}).status_code == 403
    assert client.get("/api/updates/portable", headers={"X-Forwarded-For": "127.0.0.1"}).status_code == 403
    remote = TestClient(client.app, base_url="http://127.0.0.1:8000", client=("192.0.2.1", 5555))
    assert remote.get("/api/updates/portable").status_code == 403


def test_redirect_destination_validated_before_request(monkeypatch):
    from app import update_download
    response = Mock(status_code=302, headers={"Location": "http://127.0.0.1/private"})
    get = Mock(return_value=response)
    monkeypatch.setattr(update_download.requests, "get", get)
    with pytest.raises(UpdateDownloadError):
        with update_download.github_response("https://github.com/a/b"):
            pytest.fail("Unsafe redirect accepted")
    assert get.call_count == 1
    response.close.assert_called_once()


@pytest.mark.parametrize("correct", [True, False])
def test_streamed_download_checks_sha256_and_cleans_partial(tmp_path, monkeypatch, correct):
    from app import update_download
    tmp_path = tmp_path / "update-staging"
    tmp_path.mkdir()
    response = Mock(status_code=200)
    response.iter_content.return_value = [b"downloaded", b" executable"]
    monkeypatch.setattr(update_download.requests, "get", Mock(return_value=response))
    digest = hashlib.sha256(b"downloaded executable").hexdigest() if correct else "0" * 64
    if correct:
        path = update_download.download_verified("https://github.com/a/b/new.zip", digest, tmp_path)
        assert path.read_bytes() == b"downloaded executable"
    else:
        with pytest.raises(UpdateDownloadError, match="Checksum"):
            update_download.download_verified("https://github.com/a/b/new.zip", digest, tmp_path)
        assert list(tmp_path.iterdir()) == []


def test_helper_ready_only_after_staging_before_process_exit(tmp_path, monkeypatch):
    from app import portable_update as helper
    exe, asset, backup = (tmp_path / name for name in ("app.exe", "new.exe", "old.exe"))
    exe.write_bytes(b"old")
    asset.write_bytes(b"new")
    ready = tmp_path / "ready"
    @contextmanager
    def process(pid, target):
        def wait(timeout):
            assert ready.read_text() == "ready"
            assert target.read_bytes() == b"old"
            assert list(tmp_path.glob(".portable-update-*.exe"))
        yield wait
    monkeypatch.setattr(helper, "_process", process)
    helper.replace_portable(pid=123, exe=exe, asset=asset, backup=backup,
        sha256=hashlib.sha256(b"new").hexdigest(), ready_file=ready)
    assert exe.read_bytes() == b"new"
    assert backup.read_bytes() == b"old"


# --- Installed (Program Files) mode, elevation and staging cleanup ---------

def test_installed_mode_allowed(tmp_path, monkeypatch):
    import sys
    exe = tmp_path / service.EXE
    exe.write_bytes(b"app")
    (tmp_path / service.HELPER).write_bytes(b"helper")
    monkeypatch.setattr(sys, "executable", str(exe))
    for mode in ("portable", "installed"):
        monkeypatch.setattr(distribution, "mode", lambda: mode)
        assert service._runtime()[0] == exe.resolve()
    other = tmp_path / "Other.exe"
    other.write_bytes(b"x")
    monkeypatch.setattr(sys, "executable", str(other))
    with pytest.raises(UpdateDownloadError, match="non riconosciuto"):
        service._runtime()


def test_writable_folder_needs_no_elevation(tmp_path):
    folder = tmp_path / "app"
    folder.mkdir()
    assert service._needs_elevation(folder) is False
    assert list(folder.iterdir()) == []  # probe removed


def test_unwritable_folder_needs_elevation(tmp_path, monkeypatch):
    def denied(**kwargs):
        raise PermissionError("Access is denied")
    monkeypatch.setattr(service.tempfile, "mkstemp", denied)
    assert service._needs_elevation(tmp_path) is True


@pytest.fixture
def elevated(runtime, release, monkeypatch):
    """apply() as in Program Files: UAC for the helper, non-elevated restarter."""
    monkeypatch.setattr(service, "_needs_elevation", lambda folder: True)
    calls = SimpleNamespace(shell=[], popen=[], terminated=[])

    def popen(args, **kwargs):
        calls.popen.append((args, kwargs))
        process = SimpleNamespace(poll=lambda: None, wait=lambda timeout=None: 0)
        process.terminate = lambda: calls.terminated.append(args[1])
        return process
    monkeypatch.setattr(service.subprocess, "Popen", popen)
    return calls


def test_unwritable_folder_starts_helper_through_uac_with_fixed_args(elevated, runtime, monkeypatch):
    prepared = service.prepare(17)
    state = service._prepared
    helper = str(state["helper"])

    def shell(file, parameters, directory):
        elevated.shell.append((file, parameters, directory))
        ready = parameters.split('--ready-file ')[1].split(' ')[0].strip('"')
        Path(ready).write_text("ready")
        return SimpleNamespace(poll=lambda: None)
    monkeypatch.setattr(service, "_shell_execute", shell)
    assert service.apply(17, prepared["token"])["status"] == "restarting"
    (file, parameters, directory), = elevated.shell
    assert file == helper and directory == str(runtime.parent)
    root = Path(state["folder"].name)
    import os
    expected = ["apply", "--pid", str(os.getpid()), "--exe", str(runtime),
                "--asset", str(state["asset"]), "--backup", parameters.split("--backup ")[1].split(" ")[0],
                "--sha256", state["sha256"], "--timeout", str(service.HELPER_TIMEOUT),
                "--ready-file", parameters.split("--ready-file ")[1].split(" ")[0],
                "--result-file", parameters.split("--result-file ")[1].split(" ")[0], "--cleanup"]
    assert parameters == subprocess.list2cmdline(expected)
    # The elevated helper never restarts the app: it would inherit admin rights.
    assert "--restart" not in parameters
    (restart_args, kwargs), = elevated.popen
    assert restart_args[:2] == [helper, "relaunch"] and "shell" not in kwargs
    assert restart_args[restart_args.index("--result-file") + 1] == expected[-2]
    assert Path(expected[-2]).parent == root
    assert runtime.read_bytes() == b"old executable"


@pytest.mark.skipif(__import__("os").name != "nt", reason="Windows command-line parsing")
def test_uac_parameters_round_trip_through_windows_parsing(tmp_path):
    import ctypes
    from ctypes import wintypes
    args = ["apply", "--exe", r"C:\Program Files\Streaming Community\App.exe",
            "--asset", r"C:\Users\A B\AppData\Local\Temp\sc-portable-update-x\payload\App.exe",
            "--sha256", "a" * 64, "--cleanup"]
    shell32 = ctypes.WinDLL("shell32")
    shell32.CommandLineToArgvW.restype = ctypes.POINTER(wintypes.LPWSTR)
    shell32.CommandLineToArgvW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int)]
    count = ctypes.c_int()
    argv = shell32.CommandLineToArgvW("helper.exe " + subprocess.list2cmdline(args), ctypes.byref(count))
    try:
        assert [argv[i] for i in range(1, count.value)] == args
    finally:
        ctypes.windll.kernel32.LocalFree(argv)


def test_uac_declined_leaves_app_untouched_and_removes_staging(elevated, runtime, monkeypatch):
    prepared = service.prepare(17)
    root = Path(service._prepared["folder"].name)

    def declined(*args):
        raise UpdateDownloadError("Autorizzazione amministratore (UAC) negata: nessun file modificato")
    monkeypatch.setattr(service, "_shell_execute", declined)
    with pytest.raises(UpdateDownloadError, match="UAC"):
        service.apply(17, prepared["token"])
    assert elevated.terminated == ["relaunch"]  # our own restarter only
    assert service._prepared is None and service._running is None
    assert not root.exists()
    assert runtime.read_bytes() == b"old executable"


def test_restarter_start_failure_prevents_uac_prompt(elevated, runtime, monkeypatch):
    prepared = service.prepare(17)
    root = Path(service._prepared["folder"].name)

    def broken(*args, **kwargs):
        raise OSError("blocked")
    monkeypatch.setattr(service.subprocess, "Popen", broken)
    monkeypatch.setattr(service, "_shell_execute", lambda *a: pytest.fail("UAC prompt shown"))
    with pytest.raises(OSError):
        service.apply(17, prepared["token"])
    assert service._prepared is None and not root.exists()


class _FakeDll:
    def __init__(self, **functions):
        for name, function in functions.items():
            setattr(self, name, function)


def _fake_windows(monkeypatch, shell_execute):
    import ctypes
    calls = []
    dlls = dict(
        shell32=_FakeDll(ShellExecuteExW=shell_execute),
        kernel32=_FakeDll(WaitForSingleObject=lambda h, ms: 258, GetExitCodeProcess=lambda h, c: 1,
                          TerminateProcess=lambda h, c: 0),
        user32=_FakeDll(GetForegroundWindow=lambda: None),
        ole32=_FakeDll(CoInitializeEx=lambda r, f: calls.append("init") or 0,
                       CoUninitialize=lambda: calls.append("uninit")),
    )
    for dll in dlls.values():
        for name in vars(dll).copy():
            # ctypes attributes are assigned on the function objects.
            setattr(dll, name, _wrap(getattr(dll, name)))
    monkeypatch.setattr(service, "_win", lambda name: dlls[name])
    return calls, ctypes


def _wrap(function):
    def wrapper(*args):
        return function(*args)
    return wrapper


def test_shell_execute_uses_runas_and_reports_declined_uac(monkeypatch):
    import ctypes
    seen = []

    def shell_execute(pointer):
        info = pointer._obj
        seen.append((info.lpVerb, info.lpFile, info.lpParameters, info.lpDirectory,
                     info.nShow, info.fMask))
        ctypes.set_last_error(service.ERROR_CANCELLED)
        return 0
    calls, _ = _fake_windows(monkeypatch, shell_execute)
    with pytest.raises(UpdateDownloadError, match="UAC"):
        service._shell_execute(r"C:\T\helper.exe", '--exe "C:\\P F\\a.exe"', r"C:\P F")
    (verb, file, parameters, directory, show, mask), = seen
    assert (verb, file, directory, show) == ("runas", r"C:\T\helper.exe", r"C:\P F", 0)
    assert parameters == '--exe "C:\\P F\\a.exe"'
    assert mask & 0x40 and mask & 0x100  # process handle returned, synchronous
    assert calls == ["init", "uninit"]


def test_shell_execute_failure_other_than_decline(monkeypatch):
    import ctypes

    def shell_execute(pointer):
        ctypes.set_last_error(2)
        return 0
    _fake_windows(monkeypatch, shell_execute)
    with pytest.raises(UpdateDownloadError, match="amministratore non riuscito"):
        service._shell_execute("helper.exe", "", "C:\\")


def test_shell_execute_returns_process_handle(monkeypatch):
    def shell_execute(pointer):
        pointer._obj.hProcess = 1234
        return 1
    _fake_windows(monkeypatch, shell_execute)
    process = service._shell_execute("helper.exe", "", "C:\\")
    assert process.poll() is None  # WaitForSingleObject -> WAIT_TIMEOUT


def test_preparation_removed_when_it_expires_or_is_replaced(runtime, release):
    first = service.prepare(17)
    first_root = Path(service._prepared["folder"].name)
    service.prepare(17)
    assert not first_root.exists()  # replaced preparation removed at once
    state = service._prepared
    root = Path(state["folder"].name)
    service._expire(first["token"])  # stale timer of the replaced one: no effect
    assert root.exists()
    service._expire(state["token"])
    assert service._prepared is None and not root.exists()


def test_staging_sweep_removes_only_finished_or_stale_folders(tmp_path, monkeypatch):
    import os
    import time as clock
    now = clock.time()
    def folder(name, age=0, result=False):
        path = tmp_path / name
        (path / "payload").mkdir(parents=True)
        (path / "payload" / service.HELPER).write_bytes(b"helper")
        if result:
            (path / "result-1").write_text("ok")
        for item in (path / "payload" / service.HELPER, path / "payload", path):
            os.utime(item, (now - age, now - age))
        return path
    stale = folder("sc-portable-update-stale", age=2 * 3600)
    finished = folder("sc-portable-update-finished", result=True)
    fresh = folder("sc-portable-update-fresh", age=60)
    active = folder("sc-portable-update-active", age=2 * 3600)
    foreign = folder("other-stale", age=2 * 3600)
    monkeypatch.setattr(service, "_prepared", dict(folder=SimpleNamespace(name=str(active))))
    monkeypatch.setattr(service, "_running", None)
    removed = service.sweep_stale_staging(tmp_path, now=now)
    assert sorted(removed) == sorted([stale, finished])
    assert fresh.exists() and active.exists() and foreign.exists()


def test_staging_sweep_only_for_frozen_distributions(monkeypatch):
    monkeypatch.setattr(distribution, "mode", lambda: "source")
    monkeypatch.setattr(service, "sweep_stale_staging", lambda *a: pytest.fail("swept"))
    assert service.start_staging_sweep() is None


def _helper_files(tmp_path):
    exe, backup = tmp_path / "app.exe", tmp_path / "old.exe"
    staging = tmp_path / "sc-portable-update-x"
    (staging / "payload").mkdir(parents=True)
    asset = staging / "payload" / "new.exe"
    exe.write_bytes(b"old")
    asset.write_bytes(b"new")
    return exe, asset, backup, staging


@pytest.mark.parametrize("correct", [True, False])
def test_helper_cleans_staged_files_and_writes_result(tmp_path, monkeypatch, correct):
    from app import portable_update as helper
    exe, asset, backup, staging = _helper_files(tmp_path)
    ready, result = staging / "ready-1", staging / "result-1"
    @contextmanager
    def process(pid, target):
        yield lambda timeout: None
    monkeypatch.setattr(helper, "_process", process)
    restarted = []
    monkeypatch.setattr(helper, "_restart", restarted.append)
    digest = hashlib.sha256(b"new" if correct else b"other").hexdigest()
    argv = ["apply", "--pid", "123", "--exe", str(exe), "--asset", str(asset),
            "--backup", str(backup), "--sha256", digest, "--ready-file", str(ready),
            "--result-file", str(result), "--cleanup", "--restart"]
    if correct:
        assert helper.main(argv) == 0
    else:
        with pytest.raises(SystemExit) as exit_info:
            helper.main(argv)
        assert exit_info.value.code == 1
    assert result.read_text() == ("ok" if correct else "failed")
    assert not asset.exists() and not ready.exists()
    assert exe.read_bytes() == (b"new" if correct else b"old")
    assert restarted == ([exe.resolve()] if correct else [])
    # The folder is now marked finished: the next sweep removes it.
    assert service.sweep_stale_staging(tmp_path) == [staging]


@pytest.mark.parametrize("outcome,current,restarts", [
    ("ok", b"new", True), ("failed", b"old", True), ("ok", b"tampered", False)])
def test_relaunch_restarts_non_elevated_after_result(tmp_path, monkeypatch, outcome, current, restarts):
    from app import portable_update as helper
    exe = tmp_path / "app.exe"
    exe.write_bytes(current)
    result = tmp_path / "result-1"
    result.write_text(outcome)
    waits = []
    @contextmanager
    def process(pid, target):
        yield waits.append
    monkeypatch.setattr(helper, "_process", process)
    restarted = []
    monkeypatch.setattr(helper, "_restart", restarted.append)
    call = lambda: helper.relaunch_after(pid=123, exe=exe, sha256=hashlib.sha256(b"new").hexdigest(),
                                         result_file=result, timeout=5)
    if restarts:
        assert call() == outcome
        assert restarted == [exe.resolve()] and waits == [60]
    else:
        with pytest.raises(helper.PortableUpdateError, match="mismatch"):
            call()
        assert restarted == []


def test_relaunch_without_result_never_restarts(tmp_path, monkeypatch):
    from app import portable_update as helper
    exe = tmp_path / "app.exe"
    exe.write_bytes(b"old")
    @contextmanager
    def process(pid, target):
        yield lambda timeout: pytest.fail("waited")
    monkeypatch.setattr(helper, "_process", process)
    monkeypatch.setattr(helper, "_restart", lambda exe: pytest.fail("restarted"))
    monkeypatch.setattr(helper.time, "sleep", lambda s: None)
    ticks = iter([0, 1, 100])
    monkeypatch.setattr(helper.time, "monotonic", lambda: next(ticks))
    with pytest.raises(helper.PortableUpdateError, match="No result"):
        helper.relaunch_after(pid=123, exe=exe, sha256="a" * 64,
                              result_file=tmp_path / "result-1", timeout=10)
