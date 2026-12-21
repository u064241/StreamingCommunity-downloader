import os
import subprocess
import sys
import uuid

import pytest

from app import __version__, windows_registration

pytestmark = pytest.mark.skipif(os.name != 'nt', reason='Windows portable registration')


@pytest.fixture
def no_real_registry(monkeypatch):
    """Never touch the user's real Uninstall keys from a test."""
    writes = []
    monkeypatch.setattr(windows_registration, '_registry_is_present', lambda key: True)
    monkeypatch.setattr(windows_registration, '_register_direct',
                        lambda *a: (_ for _ in ()).throw(AssertionError('real registry write')))
    monkeypatch.setattr(windows_registration, 'sync_uninstall_entries',
                        lambda root, version, **kw: writes.append((root, version)) or [])
    # Nor the real %LOCALAPPDATA%\StreamingCommunityDownloader\installs.json.
    monkeypatch.setattr(windows_registration, 'record_install', lambda root, mode: None)
    return writes


def test_portable_registration_uses_bundled_script_and_current_version(tmp_path, monkeypatch, no_real_registry):
    root = tmp_path / 'portable'
    root.mkdir()
    bundle = tmp_path / 'bundle' / 'portable'
    bundle.mkdir(parents=True)
    (bundle / 'Register-Portable.ps1').write_text('# registration', encoding='utf-8')
    monkeypatch.setattr(windows_registration.distribution, 'mode', lambda: 'portable')
    monkeypatch.setattr(sys, 'executable', str(root / 'StreamingCommunityDownloader.exe'))
    monkeypatch.setattr(sys, '_MEIPASS', str(bundle.parent), raising=False)
    calls = []
    monkeypatch.setattr(subprocess, 'run', lambda *args, **kwargs: calls.append((args, kwargs)))
    windows_registration.register_portable()
    assert (root / 'Register-Portable.ps1').read_text() == '# registration'
    command = calls[0][0][0]
    assert command[-2:] == ['-Version', __version__]
    assert calls[0][1]['creationflags'] == subprocess.CREATE_NO_WINDOW
    assert no_real_registry == [(root, __version__)]


@pytest.mark.parametrize('mode', ['portable', 'installed'])
def test_setup_install_keeps_its_uninstaller_and_syncs_version(tmp_path, monkeypatch, no_real_registry, mode):
    (tmp_path / 'unins000.exe').write_bytes(b'existing uninstaller')
    monkeypatch.setattr(windows_registration.distribution, 'mode', lambda: mode)
    monkeypatch.setattr(sys, 'executable', str(tmp_path / 'StreamingCommunityDownloader.exe'))
    monkeypatch.setattr(subprocess, 'run', lambda *a, **k: (_ for _ in ()).throw(AssertionError('must not register twice')))
    windows_registration.register_portable()
    assert not (tmp_path / 'Register-Portable.ps1').exists()
    assert no_real_registry == [(tmp_path, __version__)]


def test_source_checkout_does_not_register(monkeypatch, no_real_registry):
    monkeypatch.setattr(windows_registration.distribution, 'mode', lambda: 'source')
    monkeypatch.setattr(subprocess, 'run', lambda *a, **k: (_ for _ in ()).throw(AssertionError('must not run')))
    windows_registration.register_portable()
    assert no_real_registry == []


@pytest.fixture
def test_base():
    """A private HKCU key standing in for ...\\Uninstall; removed afterwards."""
    import winreg
    base = r'Software\SCDownloaderTest-' + uuid.uuid4().hex + r'\Uninstall'
    yield base
    parent = base.rsplit('\\', 1)[0]

    def wipe(name):
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, name) as key:
                children = []
                while True:
                    try:
                        children.append(winreg.EnumKey(key, len(children)))
                    except OSError:
                        break
            for child in children:
                wipe(name + '\\' + child)
            winreg.DeleteKey(winreg.HKEY_CURRENT_USER, name)
        except FileNotFoundError:
            pass
    wipe(parent)


def _write(base, name, **values):
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + '\\' + name) as key:
        for value_name, data in values.items():
            winreg.SetValueEx(key, value_name, 0, winreg.REG_SZ, data)


def _read(base, name, value):
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base + '\\' + name) as key:
        return winreg.QueryValueEx(key, value)[0]


def _names(base):
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base) as key:
        names = []
        while True:
            try:
                names.append(winreg.EnumKey(key, len(names)))
            except OSError:
                return names


def test_sync_keeps_one_entry_with_the_current_version(tmp_path, test_base):
    app = tmp_path / 'app'
    other = tmp_path / 'other'
    gone = tmp_path / 'gone'
    for folder in (app, other):
        folder.mkdir()
        (folder / 'StreamingCommunityDownloader.exe').write_bytes(b'x')
    prefix = windows_registration.PORTABLE_PREFIX
    _write(test_base, windows_registration.APP_ID_KEY, DisplayName='StreamingCommunity Downloader version 2.8.9',
           DisplayVersion='2.8.9', InstallLocation=str(app) + '\\')
    _write(test_base, prefix + 'same', DisplayVersion='2.8.1', InstallLocation=str(app))
    _write(test_base, prefix + 'orphan', DisplayVersion='2.8.1', InstallLocation=str(gone))
    _write(test_base, prefix + 'empty', DisplayVersion='2.8.1')
    _write(test_base, prefix + 'other', DisplayVersion='2.8.4', InstallLocation=str(other))
    _write(test_base, 'SomeoneElse', DisplayVersion='1.0', InstallLocation=str(gone))

    removed = windows_registration.sync_uninstall_entries(app, '2.8.13', base=test_base)

    assert sorted(removed) == sorted([prefix + 'same', prefix + 'orphan', prefix + 'empty'])
    assert sorted(_names(test_base)) == sorted([windows_registration.APP_ID_KEY, prefix + 'other', 'SomeoneElse'])
    assert _read(test_base, windows_registration.APP_ID_KEY, 'DisplayVersion') == '2.8.13'
    assert _read(test_base, windows_registration.APP_ID_KEY, 'DisplayName') == 'StreamingCommunity Downloader'
    # Another real copy keeps its own entry and version.
    assert _read(test_base, prefix + 'other', 'DisplayVersion') == '2.8.4'


def test_sync_updates_the_legacy_portable_entry_of_its_own_folder(tmp_path, test_base):
    app = tmp_path / 'app'
    app.mkdir()
    (app / 'StreamingCommunityDownloader.exe').write_bytes(b'x')
    name = windows_registration.PORTABLE_PREFIX + 'legacy'
    _write(test_base, name, DisplayVersion='2.8.9', InstallLocation=str(app))
    assert windows_registration.sync_uninstall_entries(app, '2.8.13', base=test_base) == []
    assert _read(test_base, name, 'DisplayVersion') == '2.8.13'
