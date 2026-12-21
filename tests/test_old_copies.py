"""Start-up removal of old copies (app/old_copies.py).

Everything lives under tmp_path and a private HKCU test key; the real
installs.json, Uninstall keys and shortcuts are never touched.
"""
import json
import os
import subprocess
import uuid

import pytest

from app import distribution, installs, old_copies, windows_registration

pytestmark = pytest.mark.skipif(os.name != 'nt', reason='Windows old-copy clean-up')

EXE = old_copies.EXE


@pytest.fixture
def test_base():
    """A private HKCU key standing in for ...\\Uninstall; removed afterwards."""
    import winreg
    base = r'Software\SCDownloaderTest-' + uuid.uuid4().hex + r'\Uninstall'
    yield base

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
    wipe(base.rsplit('\\', 1)[0])


def _key(base, name, **values):
    import winreg
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, base + '\\' + name) as key:
        for value_name, data in values.items():
            winreg.SetValueEx(key, value_name, 0, winreg.REG_SZ, data)


def _key_names(base):
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base) as key:
            names = []
            while True:
                try:
                    names.append(winreg.EnumKey(key, len(names)))
                except OSError:
                    return names
    except FileNotFoundError:
        return []


def make_copy(folder, repository=distribution.PRODUCT):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / EXE).write_bytes(b'MZ old')
    (folder / distribution.MARKER).write_text(
        json.dumps({'schema': 1, 'repository': repository, 'mode': 'portable'}), encoding='utf-8')
    (folder / '_internal').mkdir(exist_ok=True)
    (folder / '_internal' / 'lib.dll').write_bytes(b'x')
    return folder


def junction(link, target):
    subprocess.run(['cmd', '/c', 'mklink', '/J', str(link), str(target)],
                   check=True, capture_output=True)


def make_shortcut(link, target):
    link.parent.mkdir(parents=True, exist_ok=True)
    script = ('$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:SC_LNK); '
              '$s.TargetPath = $env:SC_TARGET; $s.Save()')
    subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', script], check=True,
                   capture_output=True, env={**os.environ, 'SC_LNK': str(link), 'SC_TARGET': str(target)})


@pytest.fixture
def env(tmp_path):
    root = tmp_path / 'env'
    profile = root / 'profile'
    values = {
        'LOCALAPPDATA': str(profile / 'AppData' / 'Local'),
        'APPDATA': str(profile / 'AppData' / 'Roaming'),
        'USERPROFILE': str(profile),
        'SystemRoot': str(root / 'Windows'),
        'ProgramFiles': str(root / 'Program Files'),
        'ProgramData': str(root / 'ProgramData'),
        'PUBLIC': str(root / 'Public'),
    }
    for value in values.values():
        os.makedirs(value, exist_ok=True)
    return values


@pytest.fixture
def app_dir(tmp_path):
    return make_copy(tmp_path / 'current')


# ---- refusal: one test per reason --------------------------------------------

def test_a_valid_old_copy_passes_every_check(tmp_path, app_dir, env):
    assert old_copies.refusal(make_copy(tmp_path / 'old'), app_dir, env) == ''


def test_missing_folder_is_refused(tmp_path, app_dir, env):
    assert old_copies.refusal(tmp_path / 'gone', app_dir, env) == 'folder not found'
    assert old_copies.refusal('', app_dir, env) == 'folder not found'
    assert old_copies.refusal('relative\\path', app_dir, env) == 'folder not found'


def test_the_running_folder_its_parent_and_its_children_are_refused(tmp_path, app_dir, env):
    inner = make_copy(app_dir / 'nested')
    for folder in (app_dir, tmp_path, inner):
        assert old_copies.refusal(folder, app_dir, env).startswith('it is, contains or lies inside')
    # Case and trailing separators do not hide the running folder.
    assert old_copies.refusal(str(app_dir).upper() + '\\', app_dir, env).startswith('it is')


def test_network_path_is_refused(tmp_path, app_dir, env, monkeypatch):
    old = make_copy(tmp_path / 'old')
    monkeypatch.setattr(old_copies, '_network_drive', lambda folder: True)
    assert old_copies.refusal(old, app_dir, env) == 'network path'
    monkeypatch.undo()
    assert old_copies._network_drive(r'\\server\share\old') is True


def test_drive_root_is_refused(tmp_path, env):
    drive = os.path.splitdrive(str(tmp_path))[0] + '\\'
    assert old_copies.refusal(drive, r'Z:\elsewhere\app', env) == 'drive root'


def test_settings_folder_and_its_parents_are_refused(tmp_path, app_dir, env):
    settings = make_copy(old_copies.Path(env['LOCALAPPDATA']) / 'StreamingCommunityDownloader')
    inside = make_copy(settings / 'sub')
    assert old_copies.refusal(settings, app_dir, env) == 'settings and database folder'
    assert old_copies.refusal(inside, app_dir, env) == 'settings and database folder'


def test_windows_folder_is_refused(tmp_path, app_dir, env):
    inside = make_copy(old_copies.Path(env['SystemRoot']) / 'Temp' / 'old')
    assert old_copies.refusal(inside, app_dir, env) == 'inside Windows'


@pytest.mark.parametrize('name', ['APPDATA', 'ProgramFiles', 'ProgramData', 'PUBLIC'])
def test_system_and_user_folders_are_refused(tmp_path, app_dir, env, name):
    folder = make_copy(old_copies.Path(env[name]))
    assert old_copies.refusal(folder, app_dir, env).startswith('system or user folder')


@pytest.mark.parametrize('name', ['USERPROFILE', 'LOCALAPPDATA'])
def test_folders_holding_the_settings_folder_are_refused(tmp_path, app_dir, env, name):
    # Same order as OldCopyRefusal: the settings check answers first.
    folder = make_copy(old_copies.Path(env[name]))
    assert old_copies.refusal(folder, app_dir, env) == 'settings and database folder'


def test_programs_and_desktop_are_refused(tmp_path, app_dir, env):
    for folder in (old_copies.Path(env['LOCALAPPDATA']) / 'Programs',
                   old_copies.Path(env['USERPROFILE']) / 'Desktop'):
        make_copy(folder)
        assert old_copies.refusal(folder, app_dir, env).startswith('system or user folder')


def test_junction_is_refused(tmp_path, app_dir, env):
    real = make_copy(tmp_path / 'real')
    link = tmp_path / 'link'
    junction(link, real)
    assert old_copies.refusal(link, app_dir, env) == 'link or junction'
    # Also a folder reached through a junction higher up.
    parent = tmp_path / 'parent'
    make_copy(parent / 'old')
    junction(tmp_path / 'via', parent)
    assert old_copies.refusal(tmp_path / 'via' / 'old', app_dir, env) == 'link or junction'


def test_missing_exe_is_refused(tmp_path, app_dir, env):
    old = make_copy(tmp_path / 'old')
    (old / EXE).unlink()
    assert old_copies.refusal(old, app_dir, env) == f'no {EXE}'


@pytest.mark.parametrize('content', [None, '{broken', json.dumps({'repository': 'someone/else'})])
def test_missing_or_foreign_marker_is_refused(tmp_path, app_dir, env, content):
    old = make_copy(tmp_path / 'old')
    if content is None:
        (old / distribution.MARKER).unlink()
    else:
        (old / distribution.MARKER).write_text(content, encoding='utf-8')
    assert old_copies.refusal(old, app_dir, env) == f'no {distribution.MARKER} marker of this app'


@pytest.mark.parametrize('name', old_copies.USER_DATA)
def test_user_data_is_refused(tmp_path, app_dir, env, name):
    old = make_copy(tmp_path / 'old')
    if name == 'videos':
        (old / name).mkdir()
    else:
        (old / name).write_text('{}', encoding='utf-8')
    assert old_copies.refusal(old, app_dir, env) == f'user data present ({name})'


# ---- clean --------------------------------------------------------------------

def _installs(path, *entries):
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = ',\n'.join('    ' + json.dumps({'path': str(folder), 'version': version, 'kind': 'portable',
                                            'last_start': '2026-12-01T00:00:00Z'})
                       for folder, version in entries)
    path.write_text('{\n  "schema": 1,\n  "installs": [\n' + lines + '\n  ]\n}\n', encoding='ascii')
    return path


def _clean(app_dir, env, base, tmp_path, version='2.9.0', **kw):
    return old_copies.clean(app_dir, version, installs_path=tmp_path / 'installs.json', base=base,
                            programs=kw.get('programs', tmp_path / 'Programs'),
                            desktop=kw.get('desktop', tmp_path / 'Desktop'), environ=env)


def test_clean_removes_an_old_copy_without_following_junctions(tmp_path, app_dir, env, test_base):
    old = make_copy(tmp_path / 'old')
    (old / 'readonly.txt').write_text('x')
    os.chmod(old / 'readonly.txt', 0o444)
    outside = tmp_path / 'outside'
    outside.mkdir()
    (outside / 'precious.txt').write_text('keep me')
    junction(old / '_internal' / 'linked', outside)
    still = make_copy(tmp_path / 'still')  # another copy, version unknown, in use
    prefix = windows_registration.PORTABLE_PREFIX
    _key(test_base, prefix + 'old', InstallLocation=str(old), DisplayVersion='2.8.5')
    _key(test_base, prefix + 'other', InstallLocation=str(tmp_path / 'still'), DisplayVersion='2.8.6')
    _installs(tmp_path / 'installs.json', (app_dir, '2.9.0'), (old, '2.8.5'))
    make_shortcut(tmp_path / 'Programs' / 'StreamingCommunity Downloader (portable)' /
                  'StreamingCommunity Downloader.lnk', old / EXE)
    make_shortcut(tmp_path / 'Programs' / 'StreamingCommunity Downloader' /
                  'StreamingCommunity Downloader.lnk', app_dir / EXE)
    with open(still / EXE, 'rb'):  # "running": its EXE is locked
        removed = _clean(app_dir, env, test_base, tmp_path)

    assert removed == [str(old)]
    assert not old.exists()
    assert (outside / 'precious.txt').read_text() == 'keep me'
    assert (app_dir / EXE).is_file() and (still / EXE).is_file()
    assert [item['path'] for item in installs.load(tmp_path / 'installs.json')] == [str(app_dir)]
    assert sorted(_key_names(test_base)) == [prefix + 'other']
    assert not (tmp_path / 'Programs' / 'StreamingCommunity Downloader (portable)').exists()
    assert (tmp_path / 'Programs' / 'StreamingCommunity Downloader' / 'StreamingCommunity Downloader.lnk').exists()


def test_clean_never_touches_the_running_copy(tmp_path, app_dir, env, test_base):
    _installs(tmp_path / 'installs.json', (app_dir, '2.8.0'))
    _key(test_base, windows_registration.PORTABLE_PREFIX + 'self', InstallLocation=str(app_dir))
    assert _clean(app_dir, env, test_base, tmp_path) == []
    assert (app_dir / EXE).is_file() and (app_dir / '_internal' / 'lib.dll').is_file()


def test_a_locked_exe_leaves_the_folder_intact(tmp_path, app_dir, env, test_base):
    old = make_copy(tmp_path / 'old')
    _installs(tmp_path / 'installs.json', (app_dir, '2.9.0'), (old, '2.8.5'))
    with open(old / EXE, 'rb'):  # no FILE_SHARE_DELETE: like a running EXE
        assert _clean(app_dir, env, test_base, tmp_path) == []
    assert (old / EXE).is_file() and (old / '_internal' / 'lib.dll').is_file()
    assert len(installs.load(tmp_path / 'installs.json')) == 2


def test_same_or_newer_version_is_kept(tmp_path, app_dir, env, test_base):
    same = make_copy(tmp_path / 'same')
    newer = make_copy(tmp_path / 'newer')
    _installs(tmp_path / 'installs.json', (app_dir, '2.9.0'), (same, '2.9.0'), (newer, '3.0.1'))
    assert _clean(app_dir, env, test_base, tmp_path) == []
    assert (same / EXE).is_file() and (newer / EXE).is_file()


def test_the_setup_install_folder_is_kept(tmp_path, app_dir, env, test_base):
    setup = make_copy(tmp_path / 'setup')
    _key(test_base, windows_registration.APP_ID_KEY, InstallLocation=str(setup) + '\\')
    _installs(tmp_path / 'installs.json', (app_dir, '2.9.0'), (setup, '2.8.0'))
    assert _clean(app_dir, env, test_base, tmp_path) == []
    assert (setup / EXE).is_file()


def test_a_refused_copy_is_left_alone(tmp_path, app_dir, env, test_base):
    old = make_copy(tmp_path / 'old')
    (old / 'data.json').write_text('{}')
    _installs(tmp_path / 'installs.json', (app_dir, '2.9.0'), (old, '2.8.0'))
    assert _clean(app_dir, env, test_base, tmp_path) == []
    assert sorted(p.name for p in old.iterdir()) == sorted([EXE, distribution.MARKER, '_internal', 'data.json'])


def test_shortcut_only_copy_is_found(tmp_path, app_dir, env, test_base):
    old = make_copy(tmp_path / 'old')
    make_shortcut(tmp_path / 'Desktop' / old_copies.DESKTOP_SHORTCUT, old / EXE)
    assert _clean(app_dir, env, test_base, tmp_path) == [str(old)]
    assert not (tmp_path / 'Desktop' / old_copies.DESKTOP_SHORTCUT).exists()


def test_shortcut_target_reads_the_link(tmp_path):
    target = make_copy(tmp_path / 'àccented dir') / EXE
    link = tmp_path / 'x.lnk'
    make_shortcut(link, target)
    assert old_copies.same(old_copies.shortcut_target(link), target)
    (tmp_path / 'junk.lnk').write_bytes(b'not a link')
    assert old_copies.shortcut_target(tmp_path / 'junk.lnk') == ''
    assert old_copies.shortcut_target(tmp_path / 'missing.lnk') == ''


def test_installs_drop(tmp_path):
    path = _installs(tmp_path / 'installs.json', (tmp_path / 'a', '1'), (tmp_path / 'b', '2'))
    assert installs.drop(str(tmp_path / 'B') + '\\', path) is True
    assert [item['path'] for item in installs.load(path)] == [str(tmp_path / 'a')]
    assert installs.drop(tmp_path / 'b', path) is False
    assert installs.drop(tmp_path / 'a', path) is True
    assert not path.exists()


def test_start_cleanup_is_off_outside_frozen_builds(monkeypatch):
    monkeypatch.setattr(old_copies.distribution, 'mode', lambda: 'source')
    monkeypatch.setattr(old_copies, 'clean', lambda *a, **k: pytest.fail('must not run'))
    assert old_copies.start_cleanup() is None


def test_start_cleanup_swallows_errors(monkeypatch):
    monkeypatch.setattr(old_copies.distribution, 'mode', lambda: 'portable')
    monkeypatch.setattr(old_copies, 'clean', lambda *a, **k: (_ for _ in ()).throw(RuntimeError('boom')))
    thread = old_copies.start_cleanup()
    thread.join(5)
    assert not thread.is_alive()
