# Compila l'app Windows, il helper updater e l'installer Inno Setup.
# Per preparare una release: .\build.ps1 -PrepareRelease
# Per pubblicarla: .\build.ps1 -PublishPreparedRelease
# L'installer viene ricreato e sovrascritto a ogni compilazione quando Inno Setup è disponibile.
[CmdletBinding()]
param(
    [switch]$Help,
    [switch]$SkipInnoSetup,
    [switch]$PrepareRelease,
    [switch]$PublishPreparedRelease
)

$ErrorActionPreference = 'Stop'

if ($Help) {
    @'
StreamingCommunity Downloader - build.ps1

Uso:
  .\build.ps1                              Build locale, con installer se disponibile
  .\build.ps1 -SkipInnoSetup               Salta la compilazione dell'installer
  .\build.ps1 -PrepareRelease              Incrementa la patch e prepara note/commit
  .\build.ps1 -PublishPreparedRelease      Compila, pulisce e pubblica la release preparata
  .\build.ps1 -Help                        Mostra questo aiuto

Prerequisiti:
  Python 3.11-3.14, dipendenze del progetto e, per la pubblicazione, GitHub CLI autenticato
  con: gh auth login
'@ | Write-Host
    exit 0
}

if ($PrepareRelease -and $PublishPreparedRelease) {
    throw '-PrepareRelease e -PublishPreparedRelease sono alternativi.'
}
$BumpPatchVersion = $PrepareRelease
$CommitAll = $PrepareRelease
$Release = $PublishPreparedRelease
$CleanReleaseArtifacts = $PublishPreparedRelease
$PublishRelease = $PublishPreparedRelease

$ProjectRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path.TrimEnd('\')
$DistDir = Join-Path $ProjectRoot 'dist'
$WorkDir = Join-Path $ProjectRoot '.build-work'
$AppName = 'StreamingCommunityDownloader'
# Pinned: an unpinned bootloader would change with every build machine.
$PyInstallerVersion = '6.22.3'

function New-UpdateManifest {
    # update-manifest.json: one record per published asset. The setup is the
    # only separately published Windows package; it already offers install and
    # portable modes. tests/test_fix_ops_manifest.py runs this function in
    # isolation.
    # -PayloadPaths: the EXE and helper compiled into the setup. Their size and
    # SHA-256 are attached to the setup record as "portable_payload": the
    # portable in-app update downloads the setup, extracts these two files with
    # the setup's own silent extract mode (/SCUPDATEEXTRACT=1) and checks them
    # against this record. No extra asset is published.
    param(
        [Parameter(Mandatory)][string]$Version,
        [Parameter(Mandatory)][string[]]$AssetPaths,
        [string[]]$PayloadPaths = @()
    )
    $setupName = "StreamingCommunityDownloader-Setup-v$Version.exe"
    $payload = $null
    if ($PayloadPaths.Count -gt 0) {
        $payloadFiles = foreach ($path in $PayloadPaths) {
            $file = Get-Item -LiteralPath $path
            $hash = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
            [ordered]@{ name = $file.Name; size = $file.Length; sha256 = $hash }
        }
        $payload = [ordered]@{ extract = 'inno-sc-update-extract-1'; files = @($payloadFiles) }
    }
    $records = foreach ($asset in $AssetPaths) {
        $file = Get-Item -LiteralPath $asset
        $hash = (Get-FileHash -LiteralPath $asset -Algorithm SHA256).Hash.ToLowerInvariant()
        $record = [ordered]@{ name = $file.Name; size = $file.Length; sha256 = $hash }
        if ($payload -and $file.Name -eq $setupName) { $record['portable_payload'] = $payload }
        $record
    }
    if ($payload -and -not ($records | Where-Object { $_.Contains('portable_payload') })) {
        throw "Payload portable senza setup $setupName tra gli asset."
    }
    return [ordered]@{
        schema = 1
        variant = 'u064241'
        channel = 'stable'
        version = $Version
        repository = 'u064241/StreamingCommunity-downloader'
        assets = @($records)
    }
}

function Invoke-GhCommand {
    # gh can stall on a large upload (2.8.16: no progress for over ten minutes).
    # Each attempt gets a hard timeout; the caller decides whether to retry.
    param([string]$GhPath, [string[]]$Arguments, [int]$TimeoutSeconds = 3600)
    $quoted = $Arguments | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }
    $process = Start-Process -FilePath $GhPath -ArgumentList $quoted -NoNewWindow -PassThru
    if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
        $process.Kill()
        return -1
    }
    return $process.ExitCode
}

function Publish-ReleaseAsset {
    param([string]$GhPath, [string]$Tag, [string]$Path)
    $name = Split-Path -Leaf $Path
    for ($attempt = 1; $attempt -le 3; $attempt++) {
        $code = Invoke-GhCommand -GhPath $GhPath -Arguments @(
            'release', 'upload', $Tag, $Path, '--repo', 'u064241/StreamingCommunity-downloader', '--clobber')
        if ($code -eq 0) {
            Write-Host "Allegato caricato: $name" -ForegroundColor DarkGray
            return
        }
        Write-Warning "Upload di $name fallito (esito $code, tentativo $attempt di 3)."
    }
    throw "Upload di $name fallito dopo 3 tentativi. Elimina la bozza con 'gh release delete $Tag --yes' prima di riprovare."
}

function Get-AutoReleaseNotes([string]$Version) {
    $previousTag = (& git -C $ProjectRoot tag --sort=-version:refname | Where-Object { $_ -match '^v\d+\.\d+\.\d+$' } | Select-Object -First 1)
    $range = if ($previousTag) { "$previousTag..HEAD" } else { 'HEAD' }
    $messages = @(& git -C $ProjectRoot log $range --pretty=format:'%s' --no-merges)
    $groups = [ordered]@{
        'New features' = @()
        'Fixes' = @()
        'Documentation and build' = @()
        'Changes' = @()
    }
    foreach ($message in $messages) {
        if ([string]::IsNullOrWhiteSpace($message)) { continue }
        $clean = ($message -replace '^(feat|fix|docs|build|refactor|perf|style|chore|test)(\([^)]*\))?:\s*', '').Trim()
        if ($message -match '^(feat)(\([^)]*\))?:') { $groups['New features'] += $clean }
        elseif ($message -match '^(fix)(\([^)]*\))?:') { $groups['Fixes'] += $clean }
        elseif ($message -match '^(docs|build|test|chore)(\([^)]*\))?:') { $groups['Documentation and build'] += $clean }
        else { $groups['Changes'] += $clean }
    }
    $lines = @('## Changes', '')
    $hasChanges = $false
    foreach ($group in $groups.GetEnumerator()) {
        if ($group.Value.Count -eq 0) { continue }
        $hasChanges = $true
        $lines += "### $($group.Key)"
        $lines += ''
        foreach ($item in $group.Value) { $lines += "- $item" }
        $lines += ''
    }
    if (-not $hasChanges) { $lines += '- Internal updates and improvements.'; $lines += '' }
    $lines += '## Notes', '', '- Check the README and artifacts before publishing.'
    return ($lines -join "`n") + "`n"
}

if ($BumpPatchVersion -and ($Release -or $PublishRelease -or $CleanReleaseArtifacts -or $SkipInnoSetup)) {
    throw '-BumpPatchVersion va usato da solo.'
}
if ($Commit -and -not $BumpPatchVersion) {
    throw '-Commit richiede anche -BumpPatchVersion.'
}
if ($CommitAll -and -not $BumpPatchVersion) {
    throw '-CommitAll richiede anche -BumpPatchVersion.'
}
if ($Commit -and $CommitAll) {
    throw '-Commit e -CommitAll sono alternativi.'
}
if ($BumpPatchVersion) {
    $versionPath = Join-Path $ProjectRoot 'app\__init__.py'
    $versionText = Get-Content -LiteralPath $versionPath -Raw
    if ($versionText -notmatch '(?m)^__version__\s*=\s*"(\d+)\.(\d+)\.(\d+)"') {
        throw 'Versione semantica non trovata in app\__init__.py.'
    }
    $nextVersion = '{0}.{1}.{2}' -f [int]$Matches[1], [int]$Matches[2], ([int]$Matches[3] + 1)
    $updatedText = $versionText -replace '(?m)^(__version__\s*=\s*")\d+\.\d+\.\d+("\s*)$', "`${1}$nextVersion`${2}"
    Set-Content -LiteralPath $versionPath -Value $updatedText -Encoding utf8NoBOM
    $notesPath = Join-Path $ProjectRoot "releases\v$nextVersion.md"
    $regenerateNotes = -not (Test-Path -LiteralPath $notesPath -PathType Leaf)
    if (-not $regenerateNotes) {
        $existingNotes = Get-Content -LiteralPath $notesPath -Raw
        $regenerateNotes = [string]::IsNullOrWhiteSpace($existingNotes) -or
            $existingNotes -match '(?i)Descrivere qui le modifiche|Describe the main changes'
    }
    if ($regenerateNotes) {
        Get-AutoReleaseNotes $nextVersion | Set-Content -LiteralPath $notesPath -Encoding utf8NoBOM
        Write-Host "Note placeholder rigenerate automaticamente: $notesPath" -ForegroundColor Cyan
    } else {
        Write-Host "Note esistenti conservate: $notesPath" -ForegroundColor Cyan
    }
    if ($Commit -or $CommitAll) {
        if ($CommitAll) {
            & git -C $ProjectRoot add -A
        } else {
            & git -C $ProjectRoot add -- app/__init__.py "releases/v$nextVersion.md"
        }
        if ($LASTEXITCODE -ne 0) { throw 'Impossibile preparare il commit della nuova versione.' }
        & git -C $ProjectRoot commit -m "release: prepare version $nextVersion"
        if ($LASTEXITCODE -ne 0) { throw 'Impossibile creare il commit della nuova versione.' }
        Write-Host "Commit creato per la versione $nextVersion." -ForegroundColor Green
    }
    Write-Host "Versione aggiornata a $nextVersion." -ForegroundColor Green
    Write-Host "Note generate automaticamente in $notesPath. Puoi correggerle, poi lancia la build release." -ForegroundColor Yellow
    exit 0
}

$Version = $null
$versionSource = Get-Content -LiteralPath (Join-Path $ProjectRoot 'app\__init__.py') -Raw
if ($versionSource -match '(?m)^__version__\s*=\s*"([^"]+)"') { $Version = $Matches[1] }
if (-not $Version) { throw 'Versione mancante in app\__init__.py.' }
if ($PublishRelease -and -not $Release) { throw '-PublishRelease richiede anche -Release.' }
$OldBytecodeSetting = $env:PYTHONDONTWRITEBYTECODE

function Assert-ReleaseReady {
    $notesPath = Join-Path $ProjectRoot "releases\v$Version.md"
    if (-not (Test-Path -LiteralPath $notesPath -PathType Leaf) -or
        [string]::IsNullOrWhiteSpace((Get-Content -LiteralPath $notesPath -Raw))) {
        throw "Note della release mancanti o vuote: $notesPath. Aggiorna anche le Features nel README prima di pubblicare."
    }
    $changes = @(& git -C $ProjectRoot status --porcelain --untracked-files=all)
    if ($LASTEXITCODE -ne 0) { throw 'Impossibile verificare lo stato Git.' }
    if ($changes.Count -gt 0) {
        throw "Pubblicazione annullata: salva prima tutte le modifiche in un commit. Per compilare soltanto, ometti -PublishRelease.`n$($changes -join "`n")"
    }
    $commit = & git -C $ProjectRoot rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Impossibile leggere il commit della release.' }
    $originUrl = & git -C $ProjectRoot remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $originUrl -notmatch '(?i)github\.com[/:]u064241/StreamingCommunity-downloader(?:\.git)?$') {
        throw "origin non punta al fork u064241: $originUrl"
    }
    $gh = Get-Command gh.exe -ErrorAction SilentlyContinue
    if (-not $gh) { throw 'GitHub CLI non trovato. Installa gh e configura gh auth login.' }
    $previousToken = $env:GH_TOKEN
    if ($env:SC_GITHUB_TOKEN) { $env:GH_TOKEN = $env:SC_GITHUB_TOKEN }
    try {
        $releaseTags = @(& $gh.Source api 'repos/u064241/StreamingCommunity-downloader/releases?per_page=100' --paginate --jq '.[].tag_name')
        if ($LASTEXITCODE -ne 0) { throw 'Impossibile controllare le release GitHub. Verifica autenticazione e connessione.' }
        $tag = "v$Version"
        if ($tag -in $releaseTags) {
            throw "La release $tag esiste gia. Incrementa __version__ in app\__init__.py e crea un nuovo commit."
        }
        $null = & git -C $ProjectRoot ls-remote --exit-code --tags origin "refs/tags/$tag"
        if ($LASTEXITCODE -eq 0) { throw "Il tag remoto $tag esiste gia. Scegli una nuova versione." }
        if ($LASTEXITCODE -ne 2) { throw 'Impossibile controllare i tag remoti. Pubblicazione annullata.' }
    } finally {
        if ($null -eq $previousToken) { Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue }
        else { $env:GH_TOKEN = $previousToken }
    }
    return ([string]$commit).Trim()
}

# Refuse inconsistent or duplicate releases before the expensive compilation.
$ReleaseCommit = $null
if ($PublishRelease) { $ReleaseCommit = Assert-ReleaseReady }

# Validate before compilation or dependency installation; no downloads or setup execution.
$SoftEtherFileEntries = ''

function Resolve-Python {
    $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($launcher) {
        foreach ($version in @('3.12', '3.13', '3.11', '3.14')) {
            $candidate = & $launcher.Source "-$version" -c 'import sys; print(sys.executable)' 2>$null
            if ($LASTEXITCODE -eq 0 -and $candidate) { return ([string]$candidate).Trim() }
        }
    }

    $python = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($python) {
        $version = & $python.Source -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")'
        if ($LASTEXITCODE -eq 0 -and [version]$version -ge [version]'3.11' -and [version]$version -lt [version]'3.15') {
            return $python.Source
        }
    }
    throw 'Python 3.11–3.14 non trovato. Installa Python 3.12 oppure aggiungilo al PATH.'
}

function Find-ReadyBuildPython {
    $modules = 'fastapi,uvicorn,mcp,jinja2,filelock,cloudscraper,requests,PyInstaller'
    foreach ($environment in @('.venv', '.venv312')) {
        $candidate = [IO.Path]::GetFullPath((Join-Path $ProjectRoot "..\..\$environment\Scripts\python.exe"))
        if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
        & $candidate -c "import importlib.util,sys; names='$modules'.split(','); sys.exit(0 if all(importlib.util.find_spec(n) for n in names) else 1)" 2>$null
        if ($LASTEXITCODE -eq 0) { return $candidate }
    }
    return $null
}

function Find-InnoCompiler {
    $command = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    foreach ($programRoot in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
        if (-not $programRoot) { continue }
        foreach ($version in @('7', '6', '5')) {
            $candidate = Join-Path $programRoot "Inno Setup $version\ISCC.exe"
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
        }
    }
    return $null
}

function Remove-SafeTemporaryPath([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path)) { return }
    $resolved = (Resolve-Path -LiteralPath $Path).Path.TrimEnd('\')
    $prefix = $ProjectRoot + '\'
    if (-not $resolved.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or
        $resolved -eq $DistDir -or $resolved -eq $ProjectRoot) {
        throw "Rifiuto di rimuovere un percorso fuori dall'area temporanea: $resolved"
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}

function Remove-PythonCaches([string]$Directory) {
    foreach ($child in Get-ChildItem -LiteralPath $Directory -Directory -Force -ErrorAction SilentlyContinue) {
        if ($child.Name -in @('.git', '.build-work', 'dist', '.venv', 'venv', 'env', 'node_modules', '.cache', 'tmp', 'videos')) {
            continue
        }
        if ($child.Name -in @('__pycache__', '.pytest_cache', '.mypy_cache')) {
            Remove-SafeTemporaryPath $child.FullName
            continue
        }
        Remove-PythonCaches $child.FullName
    }
}


try {
    $env:PYTHONDONTWRITEBYTECODE = '1'
    New-Item -ItemType Directory -Path $DistDir -Force | Out-Null
    New-Item -ItemType Directory -Path $WorkDir -Force | Out-Null

    $venvPython = Find-ReadyBuildPython
    if ($venvPython) {
        Write-Host "Uso l'ambiente Python già pronto: $venvPython"
    } else {
        $basePython = Resolve-Python
        $venvPath = Join-Path $WorkDir 'venv'
        $venvPython = Join-Path $venvPath 'Scripts\python.exe'
        & $basePython -m venv $venvPath
        if ($LASTEXITCODE -ne 0) { throw 'Creazione ambiente temporaneo Python fallita.' }
        & $venvPython -m pip install --disable-pip-version-check -r (Join-Path $ProjectRoot 'requirements.txt')
        if ($LASTEXITCODE -ne 0) { throw 'Installazione delle dipendenze del progetto fallita.' }
    }

    # Fresh or reused, the environment must build with the pinned PyInstaller.
    & $venvPython -c "import importlib.metadata,sys; sys.exit(0 if importlib.metadata.version('pyinstaller') == '$PyInstallerVersion' else 1)" 2>$null
    if ($LASTEXITCODE -ne 0) {
        & $venvPython -m pip install --disable-pip-version-check "pyinstaller==$PyInstallerVersion"
        if ($LASTEXITCODE -ne 0) { throw 'Installazione di PyInstaller fallita.' }
    }

    # Reused environments must also bundle the pinned FFmpeg version. Newer
    # imageio-ffmpeg releases require NVENC APIs absent from Pascal R580 drivers.
    & $venvPython -c "import importlib.metadata,sys; sys.exit(0 if importlib.metadata.version('imageio-ffmpeg') == '0.6.0' else 1)" 2>$null
    if ($LASTEXITCODE -ne 0) {
        & $venvPython -m pip install --disable-pip-version-check 'imageio-ffmpeg==0.6.0'
        if ($LASTEXITCODE -ne 0) { throw 'Installazione di FFmpeg compatibile fallita.' }
    }

    $runtimeHook = Join-Path $WorkDir 'runtime_hook.py'
    @'
import os
import sys
from pathlib import Path

if getattr(sys, "frozen", False):
    executable_dir = Path(sys.executable).resolve().parent
    data_dir = executable_dir
    # Program Files is read-only for the application after installation, and
    # the per-user install lives under %LOCALAPPDATA%\Programs. Keep settings,
    # databases and relative download paths in the user profile in both cases.
    install_roots = [os.environ.get(v) for v in ("ProgramW6432", "ProgramFiles", "ProgramFiles(x86)")]
    if os.environ.get("LOCALAPPDATA"):
        install_roots.append(os.path.join(os.environ["LOCALAPPDATA"], "Programs"))
    for program_files in install_roots:
        if program_files and executable_dir.is_relative_to(Path(program_files).resolve()):
            data_dir = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "StreamingCommunityDownloader"
            data_dir.mkdir(parents=True, exist_ok=True)
            break
    os.chdir(data_dir)
'@ | Set-Content -LiteralPath $runtimeHook -Encoding utf8

    $pyinstallerArgs = @(
        '--noconfirm', '--clean', '--onefile', '--windowed',
        '--name', $AppName,
        '--distpath', $DistDir,
        '--workpath', (Join-Path $WorkDir 'pyinstaller'),
        '--specpath', $WorkDir,
        '--runtime-hook', $runtimeHook,
        '--add-data', "$(Join-Path $ProjectRoot 'scripts\Register-Portable.ps1');portable",
        '--add-data', "$(Join-Path $ProjectRoot 'app\templates');app/templates",
        '--add-data', "$(Join-Path $ProjectRoot 'app\static');app/static",
        '--collect-all', 'app',
        '--collect-all', 'uvicorn',
        '--collect-all', 'fastapi',
        '--collect-all', 'starlette',
        # random-user-agent loads this archive at runtime from package data;
        # without it the frozen app cannot build request headers, so saving a
        # source URL fails even though the same code works from Python.
        '--collect-data', 'random_user_agent',
        '--collect-submodules', 'mcp.server',
        '--collect-submodules', 'mcp.types',
        (Join-Path $ProjectRoot 'main.py')
    )
    # PyInstaller 6.22 con --clean può rimuovere la workpath appena prima
    # della scrittura del warning file; ricrearla evita il FileNotFoundError.
    New-Item -ItemType Directory -Path (Join-Path $WorkDir 'pyinstaller') -Force | Out-Null
    & $venvPython -m PyInstaller @pyinstallerArgs
    if ($LASTEXITCODE -ne 0) { throw 'Build PyInstaller fallita.' }

    $exePath = Join-Path $DistDir "$AppName.exe"
    if (-not (Test-Path -LiteralPath $exePath -PathType Leaf)) { throw "Eseguibile non trovato: $exePath" }
    $helperExePath = Join-Path $DistDir "$AppName-Updater.exe"
    & $venvPython -m PyInstaller --noconfirm --clean --onefile --console `
        --name "$AppName-Updater" --distpath $DistDir --workpath (Join-Path $WorkDir 'updater') `
        --specpath $WorkDir (Join-Path $ProjectRoot 'app\portable_update.py')
    if ($LASTEXITCODE -ne 0) { throw 'Build helper aggiornamento fallita.' }
    if (-not (Test-Path -LiteralPath $helperExePath -PathType Leaf)) { throw "Helper aggiornamento non trovato: $helperExePath" }
    $outputPath = $exePath

    $portablePath = Join-Path $DistDir "$AppName-$Version-Portable.zip"
    $portableMarker = Join-Path $WorkDir 'sc-distribution.json'
    $installedMarker = Join-Path $WorkDir 'installed-distribution.json'
    [IO.File]::WriteAllText($portableMarker, '{"schema":1,"repository":"u064241/StreamingCommunity-downloader","mode":"portable"}', [Text.UTF8Encoding]::new($false))
    [IO.File]::WriteAllText($installedMarker, '{"schema":1,"repository":"u064241/StreamingCommunity-downloader","mode":"installed"}', [Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $portablePath) { Remove-Item -LiteralPath $portablePath -Force }
    Compress-Archive -LiteralPath @($exePath, $helperExePath, $portableMarker) -DestinationPath $portablePath -CompressionLevel Optimal

    if (-not $SkipInnoSetup) {
        $iscc = Find-InnoCompiler
        if ($iscc) {
            $issPath = Join-Path $WorkDir 'StreamingCommunityDownloader.iss'
            $iss = @"
#define MyAppName "StreamingCommunity Downloader"
#define MyAppVersion "$Version"
[Setup]
AppId={{4C51C76A-2F6D-4B0E-A0DD-39AC03C3F60C}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=u064241
; One installer, one uninstaller, one entry in Installed apps: the standard
; {AppId}_is1 key. The folder is free (default per-user Programs); there is no
; Install/Portable choice any more. The app keeps DisplayVersion current after
; in-app updates (app/windows_registration.py).
UninstallDisplayName={#MyAppName}
DefaultDirName={localappdata}\Programs\StreamingCommunity Downloader
UsePreviousAppDir=yes
DisableDirPage=auto
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DefaultGroupName=StreamingCommunity Downloader
; /SCUPDATEEXTRACT=1 (in-app update only): copy the EXE and helper
; into /DIR and nothing else. No uninstaller, registry entry, marker, shortcut
; or [Run]; refused unless very silent, non-admin (/CURRENTUSER) and with /DIR.
; A running copy in the install folder is closed by PrepareToInstall (no
; AppMutex prompt); extract mode skips it because the running app performs the update.
PrivilegesRequiredOverridesAllowed=commandline
Uninstallable=not IsUpdateExtract
CreateUninstallRegKey=not IsUpdateExtract
OutputDir="$DistDir"
OutputBaseFilename=StreamingCommunityDownloader-Setup-v$Version
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\$AppName.exe
LicenseFile="$ProjectRoot\LICENSE"
[Languages]
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"
[CustomMessages]
italian.DesktopIcon=Crea un collegamento sul &desktop
italian.UninstallName=Disinstalla StreamingCommunity Downloader
italian.LaunchApp=Avvia StreamingCommunity Downloader
italian.RemoveData=Vuoi eliminare log e file temporanei di StreamingCommunity Downloader? Impostazioni e database saranno conservati.
italian.RemoveSettings=Vuoi eliminare anche impostazioni, cronologia, chiave TMDB e database (data.json, panel.db) in %1? Questa operazione è definitiva. Rispondi No per conservarli e ritrovarli con una nuova installazione.
italian.RemoveDownloads=Vuoi eliminare anche i file scaricati nelle cartelle videos dell'applicazione e del suo profilo utente? Questa operazione è definitiva. Le cartelle esterne a queste due posizioni non saranno toccate.
italian.CloseBeforeUninstall=Non è stato possibile chiudere StreamingCommunity Downloader. Riavvia il computer e ripeti la disinstallazione.
italian.CloseBeforeSetup=Non è stato possibile chiudere StreamingCommunity Downloader in esecuzione nella cartella di installazione. Riavvia il computer e ripeti l'installazione.
italian.UpdateInProgress=È in corso un aggiornamento di StreamingCommunity Downloader. Attendi che finisca (l'app si riavvia da sola), poi riprova.
italian.OtherCopyRunning=Un'altra copia di StreamingCommunity Downloader è in esecuzione da un'altra cartella. Chiudila (chiudi il portale e attendi qualche secondo), poi riprova.
english.DesktopIcon=Create a &desktop shortcut
english.UninstallName=Uninstall StreamingCommunity Downloader
english.LaunchApp=Launch StreamingCommunity Downloader
english.RemoveData=Delete StreamingCommunity Downloader logs and temporary files? Settings and the database will be kept.
english.RemoveSettings=Also permanently delete settings, history, TMDB key and database (data.json, panel.db) in %1? Answer No to keep them for a later installation.
english.RemoveDownloads=Also permanently delete downloaded files in the application and user profile videos folders? Folders outside these two locations will not be touched.
english.CloseBeforeUninstall=StreamingCommunity Downloader could not be closed. Restart the computer and run the uninstaller again.
english.CloseBeforeSetup=StreamingCommunity Downloader running from the install folder could not be closed. Restart the computer and run the setup again.
english.UpdateInProgress=A StreamingCommunity Downloader update is in progress. Wait for it to finish (the app restarts by itself), then try again.
english.OtherCopyRunning=Another copy of StreamingCommunity Downloader is running from a different folder. Close it (close the portal and wait a few seconds), then try again.
[Files]
$SoftEtherFileEntries
Source: "$exePath"; DestDir: "{app}"; Flags: ignoreversion
Source: "$helperExePath"; DestDir: "{app}"; Flags: ignoreversion
Source: "$installedMarker"; DestDir: "{app}"; DestName: "sc-distribution.json"; Flags: ignoreversion; Check: not IsUpdateExtract
[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopIcon}"
[Icons]
Name: "{group}\StreamingCommunity Downloader"; Filename: "{app}\$AppName.exe"; WorkingDir: "{app}"; Check: not IsUpdateExtract
Name: "{group}\{cm:UninstallName}"; Filename: "{uninstallexe}"; Check: not IsUpdateExtract
Name: "{autodesktop}\StreamingCommunity Downloader"; Filename: "{app}\$AppName.exe"; WorkingDir: "{app}"; Tasks: desktopicon; Check: not IsUpdateExtract
[Run]
Filename: "{app}\$AppName.exe"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent runascurrentuser; Check: not IsUpdateExtract
[InstallDelete]
; Rollback leftovers of in-app updates: never kept across an install or update.
Type: files; Name: "{app}\$AppName.failed*.exe"
[UninstallDelete]
; Program files the app itself creates in {app}: always removed with it.
Type: files; Name: "{app}\$AppName.previous-*.exe"
Type: files; Name: "{app}\$AppName.failed*.exe"
Type: files; Name: "{app}\Register-Portable.ps1"
Type: files; Name: "{app}\Register-Portable.cmd"
Type: filesandordirs; Name: "{app}\yt-dlp"
Type: filesandordirs; Name: "{app}\aria2"
Type: filesandordirs; Name: "{app}\ffmpeg"
Type: filesandordirs; Name: "{app}\tmp"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{app}\logs"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{app}\__pycache__"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{app}\videos"; Check: ShouldRemoveLocalDownloads
; Settings copies left in {app} by versions that kept them in the working folder.
Type: files; Name: "{app}\*.json"; Check: ShouldRemoveSettings
Type: files; Name: "{app}\panel.db*"; Check: ShouldRemoveSettings
Type: dirifempty; Name: "{app}"
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\tmp"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\logs"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\__pycache__"; Check: ShouldRemoveTemporaryData
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\videos"; Check: ShouldRemoveLocalDownloads
; data.json, panel.db(-wal/-shm), schedule.json, tmdb.json, source_*.json...:
; top-level files only, after an explicit Yes (default No).
Type: files; Name: "{localappdata}\StreamingCommunityDownloader\*"; Check: ShouldRemoveSettings
; Managed engines are installed by the app, not shipped: always removed with it.
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\yt-dlp"
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\aria2"
Type: filesandordirs; Name: "{localappdata}\StreamingCommunityDownloader\ffmpeg"
Type: dirifempty; Name: "{localappdata}\StreamingCommunityDownloader"
Type: dirifempty; Name: "{userprograms}\StreamingCommunity Downloader"
Type: dirifempty; Name: "{userprograms}\StreamingCommunity Downloader (portable)"
Type: dirifempty; Name: "{autoprograms}\StreamingCommunity Downloader"
[Code]
const
  UninstallRoot = 'Software\Microsoft\Windows\CurrentVersion\Uninstall';
  // Per-folder keys written up to 2.8.12 (setup "portable" mode and
  // Register-Portable.ps1). Superseded by the single {AppId}_is1 key.
  LegacyPrefix = 'StreamingCommunityDownloader-Portable-';

var
  RemoveTemporaryData: Boolean;
  RemoveSettings: Boolean;
  RemoveLocalDownloads: Boolean;
  Candidates: TArrayOfString;

function IsUpdateExtract: Boolean;
begin
  Result := ExpandConstant('{param:SCUPDATEEXTRACT|0}') = '1';
end;

function RunningMutex(Param: String): String;
begin
  if IsUpdateExtract then Result := ''
  else Result := 'Local\StreamingCommunityDownloaderRunning';
end;

function SameFolder(A, B: String): Boolean;
begin
  Result := CompareText(RemoveBackslashUnlessRoot(A), RemoveBackslashUnlessRoot(B)) = 0;
end;

function HasApp(Folder: String): Boolean;
begin
  Result := (Folder <> '') and FileExists(AddBackslash(Folder) + '$AppName.exe');
end;

// Delete legacy per-folder keys for this folder (now covered by _is1) and
// orphans: empty location, or a mounted drive where the EXE is gone. A key
// of another folder that still holds the app is kept (real copy).
procedure RemoveLegacyEntries(Folder: String);
var
  Names: TArrayOfString;
  I: Integer;
  Key, Location: String;
begin
  if not RegGetSubkeyNames(HKEY_CURRENT_USER, UninstallRoot, Names) then Exit;
  for I := 0 to GetArrayLength(Names) - 1 do begin
    if CompareText(Copy(Names[I], 1, Length(LegacyPrefix)), LegacyPrefix) <> 0 then Continue;
    Key := UninstallRoot + '\' + Names[I];
    Location := '';
    RegQueryStringValue(HKEY_CURRENT_USER, Key, 'InstallLocation', Location);
    if (Location = '') or SameFolder(Location, Folder) or
       (DirExists(AddBackslash(ExtractFileDrive(Location))) and not HasApp(Location)) then
      RegDeleteKeyIncludingSubkeys(HKEY_CURRENT_USER, Key);
  end;
end;

// Up to 2.8.12 the "portable" mode wrote no _is1 key, so Inno cannot offer
// that folder again. Find it from the legacy key or the Start menu shortcut,
// so the upgrade replaces it instead of creating a second copy.
function ShortcutTarget(Path: String): String;
var
  Shell, Link: Variant;
begin
  Result := '';
  if not FileExists(Path) then Exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Link := Shell.CreateShortcut(Path);
    Result := Link.TargetPath;
  except
    Result := '';
  end;
end;

function LegacyAppDir: String;
var
  Names: TArrayOfString;
  I: Integer;
  Location: String;
begin
  Result := '';
  if RegGetSubkeyNames(HKEY_CURRENT_USER, UninstallRoot, Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if CompareText(Copy(Names[I], 1, Length(LegacyPrefix)), LegacyPrefix) = 0 then begin
        Location := '';
        if RegQueryStringValue(HKEY_CURRENT_USER, UninstallRoot + '\' + Names[I], 'InstallLocation', Location) and
           HasApp(Location) then begin
          Result := RemoveBackslashUnlessRoot(Location);
          Exit;
        end;
      end;
  Location := ExtractFileDir(ShortcutTarget(ExpandConstant('{userprograms}\StreamingCommunity Downloader\StreamingCommunity Downloader.lnk')));
  if HasApp(Location) then Result := Location;
end;

function InitializeSetup: Boolean;
begin
  Result := True;
  // Extract mode only as the in-app updater runs it: very silent,
  // per-user (no elevation, no HKLM) and into an explicit folder.
  if IsUpdateExtract and ((not WizardSilent) or IsAdminInstallMode or
     (ExpandConstant('{param:DIR|}') = '')) then
    Result := False;
end;

procedure InitializeWizard;
var
  Legacy: String;
begin
  if (WizardForm.PrevAppDir = '') and (ExpandConstant('{param:DIR|}') = '') and not IsUpdateExtract then begin
    Legacy := LegacyAppDir;
    if Legacy <> '' then WizardForm.DirEdit.Text := Legacy;
  end;
end;

// ---- Copies of earlier versions in other folders -------------------------
// Sources, merged: installs.json (written by the app at every start, see
// app/installs.py: ASCII, one object per line), legacy per-folder keys, the
// Start menu and desktop shortcuts, and the previous {AppId}_is1 folder.
// Read before the files are installed (the setup rewrites the shortcuts),
// acted upon after a successful install. A folder is removed only when every
// check in OldCopyRefusal passes, and then as a whole (settings live in the
// user's data folder, the program is recreated in {app}). Every decision is
// written to the setup log.

function InstallsFile: String;
begin
  Result := ExpandConstant('{localappdata}\StreamingCommunityDownloader\installs.json');
end;

function NormFolder(Folder: String): String;
begin
  Result := Trim(Folder);
  if (Length(Result) >= 2) and (Copy(Result, 1, 1) = '"') and (Copy(Result, Length(Result), 1) = '"') then
    Result := Copy(Result, 2, Length(Result) - 2);
  if Result <> '' then Result := RemoveBackslashUnlessRoot(ExpandFileName(Result));
end;

// True when Child is Parent or lies below it.
function IsWithin(Child, Parent: String): Boolean;
begin
  Result := False;
  if (Trim(Child) = '') or (Trim(Parent) = '') then Exit;
  Child := Lowercase(AddBackslash(NormFolder(Child)));
  Parent := Lowercase(AddBackslash(NormFolder(Parent)));
  Result := Copy(Child, 1, Length(Parent)) = Parent;
end;

procedure AddCandidate(Folder: String);
var
  I: Integer;
begin
  Folder := NormFolder(Folder);
  if Folder = '' then Exit;
  for I := 0 to GetArrayLength(Candidates) - 1 do
    if SameFolder(Candidates[I], Folder) then Exit;
  I := GetArrayLength(Candidates);
  SetArrayLength(Candidates, I + 1);
  Candidates[I] := Folder;
end;

function HexValue(S: String): Integer;
var
  I, D: Integer;
begin
  Result := -1;
  if Length(S) <> 4 then Exit;
  Result := 0;
  for I := 1 to 4 do begin
    D := Pos(Lowercase(Copy(S, I, 1)), '0123456789abcdef') - 1;
    if D < 0 then begin
      Result := -1;
      Exit;
    end;
    Result := Result * 16 + D;
  end;
end;

// String value of "Key": "..." in one installs.json line; '' if absent or malformed.
function JsonField(Line, Key: String): String;
var
  P, I, Code: Integer;
  C, E: String;
begin
  Result := '';
  P := Pos('"' + Key + '": "', Line);
  if P = 0 then Exit;
  I := P + Length(Key) + 5;
  while I <= Length(Line) do begin
    C := Copy(Line, I, 1);
    if C = '"' then Exit;
    if C = '\' then begin
      E := Copy(Line, I + 1, 1);
      if E = 'u' then begin
        Code := HexValue(Copy(Line, I + 2, 4));
        if Code < 0 then Break;
        Result := Result + Chr(Code);
        I := I + 6;
        Continue;
      end;
      if (E <> '\') and (E <> '"') and (E <> '/') then Break;
      Result := Result + E;
      I := I + 2;
      Continue;
    end;
    Result := Result + C;
    I := I + 1;
  end;
  Result := '';
end;

function EntryLine(Line: String): String;
begin
  Result := Trim(Line);
  if Copy(Result, Length(Result), 1) = ',' then Result := Trim(Copy(Result, 1, Length(Result) - 1));
  if (Copy(Result, 1, 1) <> '{') or (Copy(Result, Length(Result), 1) <> '}') or
     (JsonField(Result, 'path') = '') then Result := '';
end;

// Remove the entry of Folder from installs.json. A file in another layout is
// left alone; the app rewrites it at its next start anyway.
procedure DropInstallEntry(Folder: String);
var
  Lines, Kept, Output: TArrayOfString;
  I, Count, Found: Integer;
  Entry: String;
begin
  if not LoadStringsFromFile(InstallsFile, Lines) then Exit;
  Count := 0;
  Found := 0;
  for I := 0 to GetArrayLength(Lines) - 1 do begin
    Entry := EntryLine(Lines[I]);
    if Entry = '' then Continue;
    if SameFolder(NormFolder(JsonField(Entry, 'path')), Folder) then begin
      Found := Found + 1;
      Continue;
    end;
    SetArrayLength(Kept, Count + 1);
    Kept[Count] := Entry;
    Count := Count + 1;
  end;
  if Found = 0 then Exit;
  if Count = 0 then begin
    DeleteFile(InstallsFile);
    Log('installs.json: last entry removed (' + Folder + ')');
    Exit;
  end;
  SetArrayLength(Output, Count + 5);
  Output[0] := '{';
  Output[1] := '  "schema": 1,';
  Output[2] := '  "installs": [';
  for I := 0 to Count - 1 do
    if I < Count - 1 then Output[I + 3] := '    ' + Kept[I] + ','
    else Output[I + 3] := '    ' + Kept[I];
  Output[Count + 3] := '  ]';
  Output[Count + 4] := '}';
  if SaveStringsToFile(InstallsFile, Output, False) then
    Log('installs.json: entry removed (' + Folder + ')')
  else
    Log('installs.json: could not rewrite the file');
end;

procedure CollectCandidates;
var
  Lines, Names: TArrayOfString;
  I: Integer;
  Location: String;
begin
  SetArrayLength(Candidates, 0);
  if LoadStringsFromFile(InstallsFile, Lines) then
    for I := 0 to GetArrayLength(Lines) - 1 do
      if EntryLine(Lines[I]) <> '' then AddCandidate(JsonField(EntryLine(Lines[I]), 'path'));
  if RegGetSubkeyNames(HKEY_CURRENT_USER, UninstallRoot, Names) then
    for I := 0 to GetArrayLength(Names) - 1 do
      if CompareText(Copy(Names[I], 1, Length(LegacyPrefix)), LegacyPrefix) = 0 then begin
        Location := '';
        if RegQueryStringValue(HKEY_CURRENT_USER, UninstallRoot + '\' + Names[I], 'InstallLocation', Location) then
          AddCandidate(Location);
      end;
  AddCandidate(ExtractFileDir(ShortcutTarget(ExpandConstant('{userprograms}\StreamingCommunity Downloader\StreamingCommunity Downloader.lnk'))));
  AddCandidate(ExtractFileDir(ShortcutTarget(ExpandConstant('{userprograms}\StreamingCommunity Downloader (portable)\StreamingCommunity Downloader.lnk'))));
  AddCandidate(ExtractFileDir(ShortcutTarget(ExpandConstant('{autodesktop}\StreamingCommunity Downloader.lnk'))));
  AddCandidate(WizardForm.PrevAppDir);
  for I := 0 to GetArrayLength(Candidates) - 1 do
    Log('Old copy candidate: ' + Candidates[I]);
end;

function IsReparsePoint(Folder: String): Boolean;
var
  Rec: TFindRec;
begin
  Result := False;
  if FindFirst(RemoveBackslashUnlessRoot(Folder), Rec) then begin
    Result := (Rec.Attributes and 1024) <> 0;  // FILE_ATTRIBUTE_REPARSE_POINT
    FindClose(Rec);
  end;
end;

// '' when Folder may be removed, otherwise the reason to keep it.
function OldCopyRefusal(Folder, App: String): String;
var
  Guarded: TArrayOfString;
  I: Integer;
  Profile, Marker: String;
  Content: AnsiString;
begin
  Result := '';
  if not DirExists(Folder) then begin Result := 'folder not found'; Exit; end;
  if IsWithin(Folder, App) or IsWithin(App, Folder) then begin
    Result := 'it is, contains or lies inside the install folder'; Exit; end;
  if Copy(Folder, 1, 2) = '\\' then begin Result := 'network path'; Exit; end;
  if Length(Folder) <= 3 then begin Result := 'drive root'; Exit; end;
  if IsWithin(Folder, ExpandConstant('{localappdata}\StreamingCommunityDownloader')) or
     IsWithin(ExpandConstant('{localappdata}\StreamingCommunityDownloader'), Folder) then begin
    Result := 'settings and database folder'; Exit; end;
  if IsWithin(Folder, GetEnv('SystemRoot')) then begin Result := 'inside Windows'; Exit; end;
  Profile := GetEnv('USERPROFILE');
  Guarded := [GetEnv('SystemRoot'), GetEnv('ProgramFiles'), GetEnv('ProgramFiles(x86)'),
    GetEnv('ProgramW6432'), GetEnv('ProgramData'), GetEnv('PUBLIC'), Profile,
    GetEnv('LOCALAPPDATA'), AddBackslash(GetEnv('LOCALAPPDATA')) + 'Programs', GetEnv('APPDATA'),
    AddBackslash(Profile) + 'Desktop', AddBackslash(Profile) + 'Documents',
    AddBackslash(Profile) + 'Downloads', AddBackslash(Profile) + 'Videos',
    AddBackslash(Profile) + 'OneDrive'];
  for I := 0 to GetArrayLength(Guarded) - 1 do
    if IsWithin(Guarded[I], Folder) then begin
      Result := 'system or user folder (' + Guarded[I] + ')'; Exit; end;
  if IsReparsePoint(Folder) then begin Result := 'link or junction'; Exit; end;
  if not HasApp(Folder) then begin Result := 'no $AppName.exe'; Exit; end;
  Marker := AddBackslash(Folder) + 'sc-distribution.json';
  if not LoadStringFromFile(Marker, Content) or
     (Pos('u064241/StreamingCommunity-downloader', String(Content)) = 0) then begin
    Result := 'no sc-distribution.json marker of this app'; Exit; end;
  Guarded := ['data.json', 'panel.db', 'schedule.json', 'tmdb.json', 'videos'];
  for I := 0 to GetArrayLength(Guarded) - 1 do
    if FileExists(AddBackslash(Folder) + Guarded[I]) or DirExists(AddBackslash(Folder) + Guarded[I]) then begin
      Result := 'user data present (' + Guarded[I] + ')'; Exit; end;
end;

// Delete everything below Folder. A link or junction is removed as a link:
// its target is never entered.
procedure WipeTree(Folder: String; var Files, Dirs, Failed: Integer);
var
  Rec: TFindRec;
  Path: String;
begin
  if FindFirst(AddBackslash(Folder) + '*', Rec) then begin
    try
      repeat
        if (Rec.Name <> '.') and (Rec.Name <> '..') then begin
          Path := AddBackslash(Folder) + Rec.Name;
          if (Rec.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then begin
            if (Rec.Attributes and 1024) = 0 then WipeTree(Path, Files, Dirs, Failed);
            if RemoveDir(Path) then Dirs := Dirs + 1
            else begin
              Failed := Failed + 1;
              Log('Old copy: could not delete ' + Path);
            end;
          end else if DeleteFile(Path) then Files := Files + 1
          else begin
            Failed := Failed + 1;
            Log('Old copy: could not delete ' + Path);
          end;
        end;
      until not FindNext(Rec);
    finally
      FindClose(Rec);
    end;
  end;
end;

// Shortcuts (Start menu groups, desktop) that point into a removed folder.
procedure DeleteShortcutsInto(Folder, Group: String);
var
  Rec: TFindRec;
begin
  if FindFirst(AddBackslash(Group) + '*.lnk', Rec) then begin
    try
      repeat
        if IsWithin(ExtractFileDir(ShortcutTarget(AddBackslash(Group) + Rec.Name)), Folder) then begin
          DeleteFile(AddBackslash(Group) + Rec.Name);
          Log('Old copy: shortcut removed ' + AddBackslash(Group) + Rec.Name);
        end;
      until not FindNext(Rec);
    finally
      FindClose(Rec);
    end;
  end;
  RemoveDir(Group);  // only when now empty
end;

procedure RemoveOldCopy(Folder: String);
var
  Files, Dirs, Failed: Integer;
  Desktop: String;
begin
  // OldCopyRefusal already passed; never wipe an empty path or a drive root.
  Folder := NormFolder(Folder);
  if (Length(Folder) <= 3) or SameFolder(Folder, ExtractFileDrive(Folder)) then begin
    Log('Old copy kept (empty path or drive root): ' + Folder);
    Exit;
  end;
  // A running copy keeps its EXE locked: then nothing in the folder is touched.
  if not DeleteFile(AddBackslash(Folder) + '$AppName.exe') then begin
    Log('Old copy kept (program file in use or not deletable): ' + Folder);
    Exit;
  end;
  Files := 1;
  Dirs := 0;
  Failed := 0;
  WipeTree(Folder, Files, Dirs, Failed);
  if RemoveDir(Folder) then
    Log(Format('Old copy removed: %s (%d files, %d subfolders)', [Folder, Files, Dirs]))
  else
    Log(Format('Old copy partly removed: %s (%d files, %d subfolders removed, %d not deletable)', [Folder,
      Files, Dirs, Failed]));
  DropInstallEntry(Folder);
  DeleteShortcutsInto(Folder, ExpandConstant('{userprograms}\StreamingCommunity Downloader'));
  DeleteShortcutsInto(Folder, ExpandConstant('{userprograms}\StreamingCommunity Downloader (portable)'));
  Desktop := ExpandConstant('{autodesktop}\StreamingCommunity Downloader.lnk');
  if IsWithin(ExtractFileDir(ShortcutTarget(Desktop)), Folder) and DeleteFile(Desktop) then
    Log('Old copy: shortcut removed ' + Desktop);
end;

procedure RemoveOldCopies(App: String);
var
  I: Integer;
  Reason: String;
begin
  for I := 0 to GetArrayLength(Candidates) - 1 do begin
    if SameFolder(Candidates[I], App) then Continue;
    Reason := OldCopyRefusal(Candidates[I], App);
    if Reason <> '' then Log('Old copy kept (' + Reason + '): ' + Candidates[I])
    else RemoveOldCopy(Candidates[I]);
  end;
end;

// ---- Closing the running app --------------------------------------------
// Shared with app/app_exit.py: the per-folder shutdown event (gentle close)
// and the mutex that exists while an in-app update is in progress.
const
  UpdatingMutex = 'Local\StreamingCommunityDownloaderUpdating';
  ShutdownPrefix = 'Local\StreamingCommunityDownloaderShutdown-';
  EventModifyState = 2;

function OpenEventW(Access: DWORD; Inherit: BOOL; Name: String): THandle;
  external 'OpenEventW@kernel32.dll stdcall';
function SetEvent(Handle: THandle): BOOL;
  external 'SetEvent@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): BOOL;
  external 'CloseHandle@kernel32.dll stdcall';
function GetCurrentProcessId: DWORD;
  external 'GetCurrentProcessId@kernel32.dll stdcall';

function UpdateInProgress: Boolean;
begin
  Result := CheckForMutexes(UpdatingMutex);
end;

// WQL LIKE pattern for "Folder\ and below": backslash doubled, [ % _ quoted.
// Filtered by WMI itself: enumerating every process costs seconds per call.
function WqlFolderPattern(Folder: String): String;
var
  I: Integer;
  C: String;
begin
  Folder := AddBackslash(Folder);
  Result := '';
  for I := 1 to Length(Folder) do begin
    C := Copy(Folder, I, 1);
    if C = '\' then C := '\\'
    else if (C = '[') or (C = '%') or (C = '_') then C := '[' + C + ']';
    Result := Result + C;
  end;
  Result := Result + '%';
end;

// Processes whose EXE lies in Folder or below it (the app, its one-file
// child, engines started from there). Uninstallers and this process are
// skipped; nothing outside Folder is ever counted or ended.
function AppProcessesIn(Folder: String; Kill: Boolean): Integer;
var
  Locator, Service, Procs, Proc: Variant;
  I, Pid, Code: Integer;
  Path: String;
begin
  Result := 0;
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Procs := Service.ExecQuery('SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE ExecutablePath LIKE "' +
      WqlFolderPattern(Folder) + '"');
    for I := 0 to Procs.Count - 1 do begin
      Proc := Procs.ItemIndex(I);
      if VarIsNull(Proc.ExecutablePath) or VarIsEmpty(Proc.ExecutablePath) then Continue;
      Path := Proc.ExecutablePath;
      Pid := Proc.ProcessId;
      if (Pid = GetCurrentProcessId) or not IsWithin(ExtractFileDir(Path), Folder) or
         (CompareText(Copy(ExtractFileName(Path), 1, 5), 'unins') = 0) then Continue;
      Result := Result + 1;
      if Kill then begin
        Log(Format('Forcing app process %d to close: %s', [Pid, Path]));
        Exec(ExpandConstant('{sys}\taskkill.exe'), Format('/F /T /PID %d', [Pid]), '',
          SW_HIDE, ewWaitUntilTerminated, Code);
      end;
    end;
  except
    Log('Process list not available: ' + GetExceptionMessage);
  end;
end;

function WaitAppGone(Folder: String; Tries: Integer): Boolean;
var
  I: Integer;
begin
  Result := True;
  for I := 1 to Tries do begin
    Sleep(500);
    if AppProcessesIn(Folder, False) = 0 then Exit;
  end;
  Result := False;
end;

// Close the app running from Folder, without asking: shutdown event first,
// then after about 10 s its processes are forced. True when none is left.
function CloseAppIn(Folder: String): Boolean;
var
  Handle: THandle;
begin
  Folder := NormFolder(Folder);
  Result := (Folder = '') or (AppProcessesIn(Folder, False) = 0);
  if Result then Exit;
  Handle := OpenEventW(EventModifyState, False, ShutdownPrefix + GetSHA256OfUnicodeString(Lowercase(Folder)));
  if Handle <> 0 then begin
    Log('Asking the app to close: ' + Folder);
    SetEvent(Handle);
    CloseHandle(Handle);
    if WaitAppGone(Folder, 20) then begin
      Log('App closed: ' + Folder);
      Exit;
    end;
  end else
    Log('App shutdown event not found (earlier version): ' + Folder);
  AppProcessesIn(Folder, True);
  Result := WaitAppGone(Folder, 20);
  if Result then Log('App processes ended: ' + Folder)
  else Log('App processes still running: ' + Folder);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if IsUpdateExtract then Exit;
  if UpdateInProgress then Result := CustomMessage('UpdateInProgress')
  else if not CloseAppIn(WizardDirValue) then Result := CustomMessage('CloseBeforeSetup')
  else if CheckForMutexes(RunningMutex('')) then Result := CustomMessage('OtherCopyRunning');
  if Result <> '' then Log('Setup stopped: ' + Result);
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if IsUpdateExtract then Exit;
  if CurStep = ssInstall then CollectCandidates;
  if CurStep = ssPostInstall then begin
    RemoveOldCopies(ExpandConstant('{app}'));
    RemoveLegacyEntries(ExpandConstant('{app}'));
  end;
end;

function ShouldRemoveTemporaryData: Boolean;
begin
  Result := RemoveTemporaryData;
end;

function ShouldRemoveSettings: Boolean;
begin
  Result := RemoveSettings;
end;

function ShouldRemoveLocalDownloads: Boolean;
begin
  Result := RemoveLocalDownloads;
end;

function InitializeUninstall: Boolean;
begin
  // Automatic: no question. Refused only while an update is in progress;
  // otherwise the copy running from {app} is closed (gently, then forced).
  Result := False;
  if UpdateInProgress then begin
    Log('Uninstall stopped: ' + CustomMessage('UpdateInProgress'));
    MsgBox(CustomMessage('UpdateInProgress'), mbError, MB_OK);
    Exit;
  end;
  if not CloseAppIn(ExpandConstant('{app}')) then begin
    Log('Uninstall stopped: ' + CustomMessage('CloseBeforeUninstall'));
    MsgBox(CustomMessage('CloseBeforeUninstall'), mbError, MB_OK);
    Exit;
  end;
  Result := True;
  // Silent uninstall never deletes user data. Every question defaults to No.
  RemoveTemporaryData := False;
  RemoveSettings := False;
  RemoveLocalDownloads := False;
  if not UninstallSilent then begin
    RemoveTemporaryData := MsgBox(CustomMessage('RemoveData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
    RemoveSettings := MsgBox(FmtMessage(CustomMessage('RemoveSettings'), [ExpandConstant('{localappdata}\StreamingCommunityDownloader')]),
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
    RemoveLocalDownloads := MsgBox(CustomMessage('RemoveDownloads'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  // Before [UninstallDelete], so an emptied data folder can still go.
  if CurUninstallStep = usUninstall then
    DropInstallEntry(RemoveBackslashUnlessRoot(ExpandConstant('{app}')));
  if CurUninstallStep = usPostUninstall then
    RemoveLegacyEntries(ExpandConstant('{app}'));
end;
"@
            [IO.File]::WriteAllText($issPath, $iss, [Text.UTF8Encoding]::new($false))
            & $iscc /Qp $issPath
            if ($LASTEXITCODE -ne 0) { throw 'Compilazione installer Inno Setup fallita.' }
            $outputPath = Join-Path $DistDir "$AppName-Setup-v$Version.exe"
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { throw 'Installer Inno Setup non trovato.' }
            # The installer already contains both executables. Keep only the
            # setup in dist after packaging; the standalone files are build
            # intermediates and are not published separately. A release keeps
            # them until update-manifest.json records their hashes, then
            # removes them below.
            if (-not $Release) {
                foreach ($intermediate in @($exePath, $helperExePath)) {
                    if (Test-Path -LiteralPath $intermediate -PathType Leaf) {
                        Remove-Item -LiteralPath $intermediate -Force
                    }
                }
            }
            # The setup is the only package (one installer, one uninstaller),
            # so the standalone ZIP is only a build intermediate.
            if (Test-Path -LiteralPath $portablePath -PathType Leaf) {
                Remove-Item -LiteralPath $portablePath -Force
            }
        } else {
            Write-Warning 'Inno Setup non trovato: creato solo eseguibile PyInstaller.'
        }
    }

    if ($Release) {
        # The installer is the only release asset: one installer into a folder
        # of the user's choice, one uninstaller, one Installed apps entry.
        if (Test-Path -LiteralPath $portablePath -PathType Leaf) {
            Remove-Item -LiteralPath $portablePath -Force
        }
        $assets = @($outputPath)
        # The EXE and helper were kept in dist for this step: their hashes go
        # in the manifest as the setup's portable payload.
        foreach ($payloadFile in @($exePath, $helperExePath)) {
            if (-not (Test-Path -LiteralPath $payloadFile -PathType Leaf)) { throw "Payload portable mancante: $payloadFile" }
        }
        $manifest = New-UpdateManifest -Version $Version -AssetPaths $assets -PayloadPaths @($exePath, $helperExePath)
        $manifestPath = Join-Path $DistDir 'update-manifest.json'
        $manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $manifestPath -Encoding utf8
        $checksums = $manifest.assets | ForEach-Object { "$($_.sha256)  $($_.name)" }
        $checksums | Set-Content -LiteralPath (Join-Path $DistDir 'SHA256SUMS.txt') -Encoding ascii
        Write-Host "Release manifest: $manifestPath" -ForegroundColor Green
        if ($CleanReleaseArtifacts -and $outputPath -ne $exePath) {
            foreach ($intermediate in @($exePath, $helperExePath)) {
                if (Test-Path -LiteralPath $intermediate -PathType Leaf) {
                    Remove-Item -LiteralPath $intermediate -Force
                }
            }
            Get-ChildItem -LiteralPath $DistDir -Filter "$AppName-*-Portable.zip" -File |
                Remove-Item -Force
            Write-Host 'Artefatti intermedi rimossi: EXE principale e helper separato.' -ForegroundColor DarkGray
        }

        if ($PublishRelease) {
            $verifiedCommit = Assert-ReleaseReady
            if ($verifiedCommit -ne $ReleaseCommit) {
                throw 'Il commit e cambiato durante la build. Ricompila prima di pubblicare.'
            }
            $gh = Get-Command gh.exe -ErrorAction SilentlyContinue
            if (-not $gh) { throw 'GitHub CLI (gh.exe) non trovato. Installalo e autenticalo prima di usare -PublishRelease.' }
            $originUrl = (& git remote get-url origin 2>$null).Trim()
            if ($originUrl -notmatch '(?i)github\.com[/:]u064241/StreamingCommunity-downloader(?:\.git)?$') {
                throw "origin non punta al fork u064241: $originUrl"
            }
            $token = $env:SC_GITHUB_TOKEN
            $oldGhToken = $env:GH_TOKEN
            if ($token) { $env:GH_TOKEN = $token }
            try {
                & $gh.Source auth status --hostname github.com
                if ($LASTEXITCODE -ne 0) { throw 'Autenticazione GitHub non disponibile. Configura SC_GITHUB_TOKEN o gh auth login.' }
                $releaseFiles = @(
                    (Join-Path $DistDir "$AppName-Setup-v$Version.exe"),
                    (Join-Path $DistDir 'update-manifest.json'),
                    (Join-Path $DistDir 'SHA256SUMS.txt')
                )
                foreach ($releaseFile in $releaseFiles) {
                    if (-not (Test-Path -LiteralPath $releaseFile -PathType Leaf)) {
                        throw "Artefatto release mancante: $releaseFile"
                    }
                }
                # Single branch: releases are cut from main. Checked only after
                # every artifact exists, so a failed build never moves main.
                $currentBranch = (& git -C $ProjectRoot rev-parse --abbrev-ref HEAD).Trim()
                if ($currentBranch -ne 'main') { throw "Pubblicazione solo da main (HEAD su '$currentBranch')." }
                & git -C $ProjectRoot push origin ("${ReleaseCommit}:refs/heads/main")
                if ($LASTEXITCODE -ne 0) { throw 'Push di main fallito (serve fast-forward).' }
                $releaseTarget = 'main'
                $tag = "v$Version"
                $notesPath = Join-Path $ProjectRoot "releases\v$Version.md"
                # Draft first, assets one by one with timeout and retry, then publish.
                # A failure leaves a draft, never a published release with missing assets.
                & $gh.Source release create $tag --draft --repo 'u064241/StreamingCommunity-downloader' --target $releaseTarget --title "StreamingCommunity Downloader $Version" --notes-file $notesPath
                if ($LASTEXITCODE -ne 0) { throw "Creazione della bozza GitHub fallita per $tag." }
                foreach ($releaseFile in $releaseFiles) {
                    Publish-ReleaseAsset -GhPath $gh.Source -Tag $tag -Path $releaseFile
                }
                & $gh.Source release edit $tag --repo 'u064241/StreamingCommunity-downloader' --draft=false --latest
                if ($LASTEXITCODE -ne 0) { throw "Pubblicazione GitHub fallita per ${tag}: la bozza con gli allegati resta da completare." }
                Write-Host "Release GitHub pubblicata: $tag" -ForegroundColor Green
                try {
                    & (Join-Path $ProjectRoot 'scripts\github-release-retention.ps1') -PublishedTag $tag -Confirm:$false
                } catch {
                    Write-Warning "Release pubblicata; pulizia allegati GitHub non completata: $($_.Exception.Message)"
                }
            } finally {
                if ($null -eq $oldGhToken) { Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue }
                else { $env:GH_TOKEN = $oldGhToken }
            }
        }
    }
    Write-Host "Artefatto: $outputPath" -ForegroundColor Green
} finally {
    Remove-SafeTemporaryPath $WorkDir
    Remove-SafeTemporaryPath (Join-Path $ProjectRoot 'build')
    Remove-PythonCaches $ProjectRoot
    if ($null -eq $OldBytecodeSetting) { Remove-Item Env:PYTHONDONTWRITEBYTECODE -ErrorAction SilentlyContinue }
    else { $env:PYTHONDONTWRITEBYTECODE = $OldBytecodeSetting }
    Write-Host "Cartelle temporanee rimosse; dist conservata: $DistDir" -ForegroundColor Green
}
