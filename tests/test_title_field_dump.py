import json

import app.config as config
from app.core import metadata


def _props():
    return {
        "type": "tv", "name": "The Pitt", "plot": "must not be dumped", "images": [],
        "seasons_count": 2, "coming_soon": True,
        "upcoming_seasons": [{"number": 3, "release_date": "2027-01-10"}],
        "seasons": [{"number": 1, "episodes_count": 15, "release_date": "2025-01-09", "name": "S1",
                     "episodes": [{"x": 1}]},
                    {"number": 2, "episodes_count": 0, "release_date": None, "name": "S2"}],
    }


def test_dump_writes_only_date_fields_when_switch_is_on(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_FILE", tmp_path / "data.json")
    (tmp_path / metadata.DUMP_SWITCH).touch()

    metadata._dump_date_fields("15021", _props())

    lines = (tmp_path / metadata.DUMP_FILE).read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    entry = json.loads(lines[0])
    assert entry["title_id"] == "15021"
    props = entry["props"]
    assert props["upcoming_seasons"] == [{"number": 3, "release_date": "2027-01-10"}]
    assert props["seasons"][0] == {"number": 1, "episodes_count": 15,
                                   "release_date": "2025-01-09", "name": "S1"}
    assert "plot" not in props and "images" not in props
    assert "episodes" not in props["seasons"][0]


def test_no_dump_without_switch(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "DATA_FILE", tmp_path / "data.json")

    metadata._dump_date_fields("15021", _props())

    assert not (tmp_path / metadata.DUMP_FILE).exists()
