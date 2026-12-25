"""Files sent to the recycle bin leave their folder; off Windows the call refuses."""
import os

import pytest

from app.core import recycle


@pytest.mark.skipif(os.name != "nt", reason="Windows recycle bin")
def test_file_and_folder_go_to_recycle_bin(tmp_path):
    file = tmp_path / "clip.mp4"
    file.write_bytes(b"x" * 100)
    folder = tmp_path / "Serie"
    folder.mkdir()
    (folder / "ep1.mp4").write_bytes(b"y")
    recycle.send_to_trash(file)
    recycle.send_to_trash(folder)
    assert not file.exists()
    assert not folder.exists()


def test_refused_off_windows(tmp_path, monkeypatch):
    monkeypatch.setattr(recycle.os, "name", "posix")
    file = tmp_path / "x.mp4"
    file.write_bytes(b"x")
    with pytest.raises(recycle.RecycleBinUnavailable):
        recycle.send_to_trash(file)
    assert file.exists()
