"""First-run wizard: the flag that decides whether it opens."""

import json

from app import config


def _write_data(path, data):
    path.write_text(json.dumps(data), encoding="utf-8")


def test_new_install_has_wizard_pending(tmp_path, monkeypatch):
    # No data.json at all: a new installation.
    monkeypatch.setattr(config, "DATA_FILE", tmp_path / "missing.json")
    assert config.get_settings()["first_run_completed"] is False


def test_install_with_saved_settings_counts_as_set_up(tmp_path, monkeypatch):
    # An installation from before the wizard: its settings are already there.
    data_file = tmp_path / "data.json"
    _write_data(data_file, {"settings": {"video_conversion": "copy"}})
    monkeypatch.setattr(config, "DATA_FILE", data_file)
    assert config.get_settings()["first_run_completed"] is True


def test_explicit_flag_is_kept(tmp_path, monkeypatch):
    data_file = tmp_path / "data.json"
    _write_data(data_file, {"settings": {"first_run_completed": False, "video_conversion": "copy"}})
    monkeypatch.setattr(config, "DATA_FILE", data_file)
    assert config.get_settings()["first_run_completed"] is False


def test_put_settings_accepts_the_flag(client, admin_credentials):
    response = client.put("/api/domain/settings", json={"first_run_completed": True},
                          headers=admin_credentials)
    assert response.status_code == 200, response.text
    assert response.json()["first_run_completed"] is True
