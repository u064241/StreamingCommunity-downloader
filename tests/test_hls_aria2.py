"""aria2c segment prefetch helper (app/core/hls_aria2.py): no network, no real aria2c."""
import os

from app.core import hls_aria2

FAKE_KWARGS: list[dict] = []


def test_executable_is_none_when_neither_managed_nor_on_path(monkeypatch, tmp_path):
    monkeypatch.setattr(hls_aria2.aria2_update, "managed_path", lambda: tmp_path / "missing" / "aria2c.exe")
    monkeypatch.setattr(hls_aria2.aria2_update.shutil, "which", lambda name: None)
    assert hls_aria2.executable() is None


def test_connections_are_capped_by_source_and_ceiling():
    assert hls_aria2.connections_for(4) == 4
    assert hls_aria2.connections_for(999) == hls_aria2.MAX_CONNECTIONS
    assert hls_aria2.connections_for(0) == 1


def test_chunks_split_in_order():
    items = list(range(7))
    assert [list(c) for c in hls_aria2.chunks(items, 3)] == [[0, 1, 2], [3, 4, 5], [6]]


def test_command_carries_headers_and_user_agent_separately():
    cmd = hls_aria2._command("aria2c", "list.txt", "work", 8,
                             {"user-agent": "UA/1", "referer": "https://site/"})
    assert "--user-agent=UA/1" in cmd
    assert "--header=referer: https://site/" in cmd
    assert cmd[cmd.index("-j") + 1] == "8"
    assert "-x" in cmd and cmd[cmd.index("-x") + 1] == "1"


class _FakeProcess:
    """Stands in for aria2c: writes the listed files and a log with a 429 line."""

    def __init__(self, cmd, stdout=None, stderr=None, **kwargs):
        FAKE_KWARGS.append(kwargs)
        work_dir = cmd[cmd.index("-d") + 1]
        listing = cmd[cmd.index("-i") + 1]
        with open(listing, encoding="utf-8") as fh:
            for line in fh:
                if line.strip().startswith("out=seg"):
                    name = line.strip()[len("out="):]
                    with open(os.path.join(work_dir, name), "wb") as out:
                        out.write(b"x" * 16)
        stdout.write(b"[ERROR] HTTP 429 Too Many Requests\n")

    def poll(self):
        return 0

    def wait(self):
        return 0

    def kill(self):
        pass


def test_fetch_chunk_stores_files_and_reports_pushback(monkeypatch, tmp_path):
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", _FakeProcess)
    stored = []

    def store(index, path):
        with open(path, "rb") as fh:
            stored.append((index, fh.read()))

    pushback = hls_aria2.fetch_chunk("aria2c", [(0, "https://h/0.ts"), (1, "https://h/1.ts")],
                                     {"user-agent": "UA/1"}, 2, str(tmp_path / "w"), store)
    assert pushback is True
    assert [index for index, _ in stored] == [0, 1]
    assert all(data == b"x" * 16 for _, data in stored)
    assert not any(name.endswith(".bin") for name in os.listdir(tmp_path / "w"))


class _LiveProcess:
    """aria2c finishing one file per poll and announcing it, as its notice log does."""

    def __init__(self, cmd, stdout=None, stderr=None, **kwargs):
        FAKE_KWARGS.append(kwargs)
        self.work_dir = cmd[cmd.index("-d") + 1]
        self.names = []
        with open(cmd[cmd.index("-i") + 1], encoding="utf-8") as fh:
            for line in fh:
                if line.strip().startswith("out=seg"):
                    self.names.append(line.strip()[len("out="):])
        self.log = stdout
        self.polls = 0

    def poll(self):
        if self.polls < len(self.names):
            name = self.names[self.polls]
            with open(os.path.join(self.work_dir, name), "wb") as out:
                out.write(b"y" * 8)
            # The path carries a "503" folder name: not a pushback.
            self.log.write(f"11/26 02:05:03 [NOTICE] Download complete: "
                           f"C:/Film 503/tmp/aria2/{name}\r\n".encode())
            self.log.flush()
            self.polls += 1
            return None
        return 0

    def wait(self):
        return 0

    def kill(self):
        pass


def test_fetch_chunk_delivers_each_file_while_aria2c_runs(monkeypatch, tmp_path):
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", _LiveProcess)
    monkeypatch.setattr(hls_aria2.time, "sleep", lambda s: None)
    stored = []

    def store(index, path):
        with open(path, "rb") as fh:
            stored.append((index, fh.read()))

    items = [(i, f"https://h/{i}.ts") for i in range(3)]
    pushback = hls_aria2.fetch_chunk("aria2c", items, {}, 2, str(tmp_path / "w"), store)
    assert pushback is False
    # Each file exactly once, in the order aria2c finished them.
    assert [index for index, _ in stored] == [0, 1, 2]
    assert not any(name.endswith(".bin") for name in os.listdir(tmp_path / "w"))


def test_command_asks_for_completion_notices_without_colour():
    cmd = hls_aria2._command("aria2c", "list.txt", "work", 4, {})
    assert "--console-log-level=notice" in cmd
    assert "--enable-color=false" in cmd


def test_aria2c_runs_without_a_console_window(monkeypatch, tmp_path):
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", _FakeProcess)
    FAKE_KWARGS.clear()
    hls_aria2.fetch_chunk("aria2c", [(0, "https://h/0.ts")], {}, 1, str(tmp_path / "w"), lambda i, p: None)
    assert FAKE_KWARGS, "aria2c was not started"
    if os.name == "nt":
        assert FAKE_KWARGS[-1].get("creationflags") == hls_aria2.subprocess.CREATE_NO_WINDOW
    assert FAKE_KWARGS[-1].get("stdin") == hls_aria2.subprocess.DEVNULL


class _Pushback429Process:
    """aria2c that reports a 429 on its first poll and then never exits on its own."""

    def __init__(self, cmd, stdout=None, stderr=None, **kwargs):
        FAKE_KWARGS.append(kwargs)
        self.log = stdout
        self.killed = False

    def poll(self):
        if self.killed:
            return -9
        self.log.write(b"11/28 10:00:00 [ERROR] Download aborted. 429 Too Many Requests\r\n")
        self.log.flush()
        return None

    def kill(self):
        self.killed = True

    def wait(self, timeout=None):
        return -9


def test_pushback_stops_aria2c_while_it_runs(monkeypatch, tmp_path):
    # The whole list is one aria2c process now: a 429 must stop it at once,
    # not after it has worked through every segment.
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", _Pushback429Process)
    monkeypatch.setattr(hls_aria2.time, "sleep", lambda s: None)
    items = [(i, f"https://h/{i}.ts") for i in range(5)]
    procs = []
    real = _Pushback429Process

    def spy(cmd, **kwargs):
        proc = real(cmd, **kwargs)
        procs.append(proc)
        return proc

    monkeypatch.setattr(hls_aria2.subprocess, "Popen", spy)
    pushback = hls_aria2.fetch_chunk("aria2c", items, {}, 2, str(tmp_path / "w"), lambda i, p: None)
    assert pushback is True
    assert len(procs) == 1 and procs[0].killed is True


def test_command_resumes_segments_cut_short():
    # Without --continue aria2c starts a segment over, even with its files on disk.
    cmd = hls_aria2._command("aria2c", "list.txt", "work", 4, {})
    assert "--continue=true" in cmd
    assert "--auto-save-interval=1" in cmd


class _InterruptedProcess:
    """aria2c caught mid-segment by a pause: a partial file, its control file, then it hangs."""

    def __init__(self, cmd, stdout=None, stderr=None, **kwargs):
        self.work_dir = cmd[cmd.index("-d") + 1]
        self.cancel = None
        self.killed = False

    def poll(self):
        if self.cancel is not None:
            self.cancel.set()
        if not os.path.exists(os.path.join(self.work_dir, "seg0.bin")):
            with open(os.path.join(self.work_dir, "seg0.bin"), "wb") as out:
                out.write(b"partial")
            with open(os.path.join(self.work_dir, "seg0.bin.aria2"), "wb") as out:
                out.write(b"control")
        return None

    def wait(self):
        return 0

    def kill(self):
        self.killed = True


def test_pause_keeps_the_partial_segment_for_the_resume(monkeypatch, tmp_path):
    import threading
    monkeypatch.setattr(hls_aria2.time, "sleep", lambda s: None)
    proc_box = {}

    def make(cmd, stdout=None, stderr=None, **kwargs):
        proc = _InterruptedProcess(cmd, stdout=stdout, stderr=stderr, **kwargs)
        proc.cancel = cancel
        proc_box["proc"] = proc
        return proc

    cancel = threading.Event()
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", make)
    stored = []
    result = hls_aria2.fetch_chunk("aria2c", [(0, "https://h/0.ts")], {}, 1,
                                   str(tmp_path / "w"), lambda i, p: stored.append(i), cancel)
    assert result is False
    assert stored == []
    assert proc_box["proc"].killed
    work = tmp_path / "w"
    assert (work / "seg0.bin").read_bytes() == b"partial"
    assert (work / "seg0.bin.aria2").exists()


class _PushbackProcess:
    """aria2c writes a partial segment and a 429 line, then never exits on its own."""

    def __init__(self, cmd, stdout=None, stderr=None, **kwargs):
        self.work_dir = cmd[cmd.index("-d") + 1]
        self.log = stdout
        self.said = False
        self.killed = False

    def poll(self):
        if not self.said:
            self.said = True
            with open(os.path.join(self.work_dir, "seg0.bin"), "wb") as out:
                out.write(b"partial")
            self.log.write(b"[ERROR] HTTP 429 Too Many Requests\n")
            self.log.flush()
        return None

    def wait(self):
        return 0

    def kill(self):
        self.killed = True


def test_pushback_kill_does_not_hand_over_a_partial_segment(monkeypatch, tmp_path):
    # A kill on pushback leaves the segment in progress on disk. It is not a
    # finished file and must never reach the store.
    monkeypatch.setattr(hls_aria2.time, "sleep", lambda s: None)
    monkeypatch.setattr(hls_aria2.subprocess, "Popen", _PushbackProcess)
    stored = []
    pushback = hls_aria2.fetch_chunk("aria2c", [(0, "https://h/0.ts")], {}, 1,
                                     str(tmp_path / "w"), lambda i, p: stored.append(i))
    assert pushback is True
    assert stored == []
