[CmdletBinding()]
param()
# Compiles the production installer recipe from build.ps1 with a separate test
# identity (AppId, mutex, legacy key prefix), dummy payload files, and every
# path outside {app} redirected into a fixture folder. It never touches the
# user's real installation, data folder, shortcuts or uninstall keys.
$ErrorActionPreference = 'Stop'
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('sc-setup-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture | Out-Null
$ProjectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$buildAst = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $ProjectRoot 'build.ps1'), [ref]$null, [ref]$null)
$recipe = $buildAst.Find({param($node)
    $node -is [System.Management.Automation.Language.ExpandableStringExpressionAst] -and
    $node.Value.StartsWith('#define MyAppName')
}, $true)
if (-not $recipe) { throw 'Installer recipe not found' }
$AppName = 'StreamingCommunityDownloader'
$Version = '2.8.4'
$DistDir = $fixture
$SoftEtherFileEntries = ''
$exePath = Join-Path $fixture "$AppName.exe"
$helperExePath = Join-Path $fixture "$AppName-Updater.exe"
[IO.File]::WriteAllText($exePath, 'test payload, not executable')
[IO.File]::WriteAllText($helperExePath, 'test payload, not executable')
$installedMarker = Join-Path $fixture 'installed.json'
[IO.File]::WriteAllText($installedMarker, '{"schema":1,"repository":"u064241/StreamingCommunity-downloader","mode":"installed"}')
$recipeText = Invoke-Expression $recipe.Extent.Text
$identity = [guid]::NewGuid().ToString()
$legacyPrefix = "StreamingCommunityDownloader-Test-$identity-Portable-"
$localData = Join-Path $fixture 'localappdata'
$recipeText = $recipeText.Replace('4C51C76A-2F6D-4B0E-A0DD-39AC03C3F60C', $identity)
$recipeText = $recipeText.Replace('StreamingCommunityDownloaderRunning', "StreamingCommunityDownloaderTest-$identity")
$updatingMutex = "Local\StreamingCommunityDownloaderTestUpdating-$identity"
$shutdownPrefix = "Local\StreamingCommunityDownloaderTestShutdown-$identity-"
$recipeText = $recipeText.Replace('Local\StreamingCommunityDownloaderUpdating', $updatingMutex)
$recipeText = $recipeText.Replace('Local\StreamingCommunityDownloaderShutdown-', $shutdownPrefix)
if ($recipeText.Contains('StreamingCommunityDownloaderUpdating') -or $recipeText.Contains('StreamingCommunityDownloaderShutdown-')) {
    throw 'Recipe still uses the real app shutdown/update names'
}
$recipeText = $recipeText.Replace('StreamingCommunityDownloader-Portable-', $legacyPrefix)
$recipeText = $recipeText.Replace('{localappdata}\StreamingCommunityDownloader', $localData)
$recipeText = $recipeText.Replace('{userprograms}\StreamingCommunity Downloader', (Join-Path $fixture 'programs'))
$recipeText = $recipeText.Replace('{autoprograms}\StreamingCommunity Downloader', (Join-Path $fixture 'autoprograms'))
$recipeText = $recipeText.Replace('{autodesktop}\StreamingCommunity Downloader', (Join-Path $fixture 'desktop\StreamingCommunity Downloader'))
$recipeText = [regex]::Replace($recipeText, '(?s)\[Icons\].*?\[Run\]', "[Icons]`r`n[Run]")
# DefaultDirName may stay: every run below passes /DIR or reuses the test entry.
if (($recipeText -replace 'DefaultDirName=.*', '') -match '\{(localappdata|userprograms|autoprograms|userdesktop|autodesktop)\}') {
    throw 'Recipe still reaches a real user folder'
}
$testRecipe = Join-Path $fixture 'test.iss'
[IO.File]::WriteAllText($testRecipe, $recipeText)
$compiler = @(Join-Path $env:ProgramFiles 'Inno Setup 7\ISCC.exe'; Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe') |
    Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $compiler) { throw 'Inno Setup compiler not found' }
& $compiler /Qp $testRecipe
if ($LASTEXITCODE -ne 0) { throw 'Isolated installer compilation failed' }
$SetupPath = Join-Path $fixture 'StreamingCommunityDownloader-Setup-v2.8.4.exe'

$uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$appKey = Join-Path $uninstallRoot "{$identity}_is1"
$location = Join-Path $fixture 'app'
$other = Join-Path $fixture 'other'
New-Item -ItemType Directory -Path $other | Out-Null
[IO.File]::WriteAllText((Join-Path $other "$AppName.exe"), 'other real copy')
$realMarker = '{"schema":1,"repository":"u064241/StreamingCommunity-downloader","mode":"portable"}'
function New-OldCopy([string]$Folder, [string[]]$Extra = @()) {
    New-Item -ItemType Directory -Path $Folder -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $Folder "$AppName.exe"), 'old copy')
    [IO.File]::WriteAllText((Join-Path $Folder 'sc-distribution.json'), $realMarker)
    foreach ($name in $Extra) { [IO.File]::WriteAllText((Join-Path $Folder $name), 'x') }
    $Folder
}
# Same layout as app/installs.py: ASCII (json ensure_ascii), one object per line.
function ConvertTo-JsonText([string]$Text) {
    $out = [Text.StringBuilder]::new()
    foreach ($c in $Text.ToCharArray()) {
        if ($c -eq '\') { [void]$out.Append('\\') }
        elseif ($c -eq '"') { [void]$out.Append('\"') }
        elseif ([int]$c -gt 126) { [void]$out.Append(('\u{0:x4}' -f [int]$c)) }
        else { [void]$out.Append($c) }
    }
    $out.ToString()
}
function Write-Installs([string[]]$Paths) {
    $lines = @($Paths | ForEach-Object {
        '    {"path": "' + (ConvertTo-JsonText $_) + '", "version": "2.8.10", "kind": "portable", "last_start": "2026-12-01T00:00:00Z"}' })
    New-Item -ItemType Directory -Path $localData -Force | Out-Null
    $text = "{`r`n  `"schema`": 1,`r`n  `"installs`": [`r`n" + ($lines -join ",`r`n") + "`r`n  ]`r`n}`r`n"
    [IO.File]::WriteAllText((Join-Path $localData 'installs.json'), $text, [Text.Encoding]::ASCII)
}
function Get-InstallPaths {
    $file = Join-Path $localData 'installs.json'
    if (-not (Test-Path -LiteralPath $file)) { return @() }
    @((Get-Content -LiteralPath $file -Raw | ConvertFrom-Json).installs | ForEach-Object { $_.path })
}
function New-Shortcut([string]$Path, [string]$Target) {
    New-Item -ItemType Directory -Path (Split-Path $Path) -Force | Out-Null
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Path)
    $link.TargetPath = $Target
    $link.Save()
}
# Old copies of earlier versions, found from installs.json, a legacy key and
# the Start menu/desktop shortcuts.
$oldJson = New-OldCopy (Join-Path $fixture "old-citt$([char]0xE0)") @("$AppName.previous-0123456789abcdef.exe", 'Register-Portable.ps1', "$AppName-Updater.exe")
New-Item -ItemType Directory -Path (Join-Path $oldJson 'logs') | Out-Null
[IO.File]::WriteAllText((Join-Path $oldJson 'logs\app.log'), 'log')
$oldLegacy = New-OldCopy (Join-Path $fixture 'old-legacy')
$oldShortcut = New-OldCopy (Join-Path $fixture 'old-shortcut')
$oldData = New-OldCopy (Join-Path $fixture 'old-data') @('data.json')
$oldExtra = New-OldCopy (Join-Path $fixture 'old-extra') @('notes.txt', "$AppName.failed-1.exe")
New-Item -ItemType Directory -Path (Join-Path $oldExtra 'sub\deep') -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $oldExtra 'sub\deep\file.txt'), 'x')
# A junction inside an old copy: removed as a link, its target never entered.
$junctionTarget = Join-Path $fixture 'junction-target'
New-Item -ItemType Directory -Path $junctionTarget | Out-Null
[IO.File]::WriteAllText((Join-Path $junctionTarget 'keep.txt'), 'keep')
New-Item -ItemType Junction -Path (Join-Path $oldExtra 'link') -Target $junctionTarget | Out-Null
$startLink = Join-Path $fixture 'programs\StreamingCommunity Downloader.lnk'
$portableLink = Join-Path $fixture 'programs (portable)\StreamingCommunity Downloader.lnk'
$desktopLink = Join-Path $fixture 'desktop\StreamingCommunity Downloader.lnk'
$legacy = @{
    same = $location; orphan = (Join-Path $fixture 'gone'); empty = ''; other = $other; oldlegacy = $oldLegacy
}
function Get-Entries {
    @(Get-ChildItem -LiteralPath $uninstallRoot | Where-Object {
        $_.PSChildName -eq "{$identity}_is1" -or $_.PSChildName.StartsWith($legacyPrefix)
    })
}
# A stand-in for the running app: a copy of cmd.exe in the install folder,
# under the app's name, that ignores the shutdown event (like a hung app).
function Start-FakeApp {
    Copy-Item -LiteralPath (Join-Path $env:SystemRoot 'System32\cmd.exe') -Destination (Join-Path $location "$AppName.exe") -Force
    $fake = Start-Process -FilePath (Join-Path $location "$AppName.exe") -ArgumentList '/c ping -n 600 127.0.0.1 >nul' -WindowStyle Hidden -PassThru
    Start-Sleep -Milliseconds 500
    if ($fake.HasExited) { throw 'Fake app did not start' }
    $fake
}
function Invoke-Setup([string[]]$Arguments, [string]$Log) {
    $all = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-', '/NOICONS', '/CURRENTUSER',
        ('/LOG="' + (Join-Path $fixture $Log) + '"')) + $Arguments
    $process = Start-Process -FilePath $SetupPath -ArgumentList $all -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installer failed ($($process.ExitCode)); log: $(Join-Path $fixture $Log)" }
}
try {
    foreach ($name in $legacy.Keys) {
        $key = Join-Path $uninstallRoot ($legacyPrefix + $name)
        New-Item -Path $key -Force | Out-Null
        New-ItemProperty -LiteralPath $key -Name DisplayVersion -Value '2.8.1' -Force | Out-Null
        if ($legacy[$name]) { New-ItemProperty -LiteralPath $key -Name InstallLocation -Value $legacy[$name] -Force | Out-Null }
    }
    New-Shortcut $startLink (Join-Path $oldShortcut "$AppName.exe")
    New-Shortcut $portableLink (Join-Path $oldShortcut "$AppName.exe")
    New-Shortcut $desktopLink (Join-Path $oldShortcut "$AppName.exe")
    # Refused: user data, settings folder, drive root, profile root, a folder
    # that contains the install folder, a copy without the marker.
    $dataCopy = New-OldCopy $localData
    $refused = @($oldData, $dataCopy, 'C:\', $env:USERPROFILE, $fixture, $other)
    Write-Installs (@($oldJson, $oldExtra) + $refused)

    Invoke-Setup @('/DIR="' + $location + '"') 'install.log'
    $marker = Get-Content -LiteralPath (Join-Path $location 'sc-distribution.json') -Raw | ConvertFrom-Json
    if ($marker.mode -ne 'installed') { throw "Wrong distribution marker: $($marker.mode)" }
    if (-not (Test-Path -LiteralPath (Join-Path $location 'unins000.exe'))) { throw 'Missing uninstaller' }
    $entry = Get-ItemProperty -LiteralPath $appKey
    if ($entry.DisplayName -ne 'StreamingCommunity Downloader' -or $entry.DisplayVersion -ne '2.8.4' -or
        ([string]$entry.InstallLocation).TrimEnd('\') -ne $location) { throw 'Wrong Installed apps entry' }
    $names = @(Get-Entries | ForEach-Object PSChildName | Sort-Object)
    $expected = @("{$identity}_is1", ($legacyPrefix + 'other')) | Sort-Object
    if (Compare-Object $names $expected) { throw "Legacy keys not cleaned: $($names -join ', ')" }
    Write-Output 'PASS: one Installed apps entry; legacy and orphan keys removed, other real copy kept'

    $installLog = Get-Content -LiteralPath (Join-Path $fixture 'install.log') -Raw
    foreach ($gone in @($oldJson, $oldLegacy, $oldShortcut, $oldExtra)) {
        if (Test-Path -LiteralPath $gone) { throw "Old copy not removed: $gone" }
    }
    foreach ($link in @($startLink, $portableLink, $desktopLink)) {
        if (Test-Path -LiteralPath $link) { throw "Shortcut to a removed copy kept: $link" }
    }
    if (-not $installLog.Contains("Old copy removed: $oldExtra (")) { throw 'Whole-folder removal not logged' }
    if ((Get-Content -LiteralPath (Join-Path $junctionTarget 'keep.txt') -Raw) -ne 'keep') { throw 'Junction target touched' }
    foreach ($kept in $refused) {
        if (-not (Test-Path -LiteralPath $kept)) { throw "Refused folder removed: $kept" }
        if (-not $installLog.Contains('Old copy kept (')) { throw 'No refusal in the setup log' }
        if (-not ($installLog -split "`r?`n" | Where-Object { $_.Contains('Old copy kept (') -and $_.TrimEnd('\').EndsWith(': ' + $kept.TrimEnd('\')) })) {
            throw "No logged reason for: $kept"
        }
    }
    foreach ($file in @((Join-Path $oldData "$AppName.exe"), (Join-Path $oldData 'data.json'), (Join-Path $dataCopy "$AppName.exe"))) {
        if (-not (Test-Path -LiteralPath $file)) { throw "Refused copy was touched: $file" }
    }
    if (-not $installLog.Contains('Old copy kept (user data present (data.json)): ' + $oldData)) { throw 'Wrong reason for the copy with data' }
    if (-not $installLog.Contains('Old copy kept (settings and database folder): ' + $dataCopy)) { throw 'Wrong reason for the settings folder' }
    if (-not $installLog.Contains('Old copy kept (drive root): C:\')) { throw 'Wrong reason for the drive root' }
    $paths = Get-InstallPaths
    if ($paths -contains $oldJson -or $paths -contains $oldExtra -or -not ($paths -contains $oldData)) {
        throw "installs.json not updated: $($paths -join ', ')"
    }
    Write-Output 'PASS: old copies (installs.json, legacy key, shortcuts) removed as whole folders with their shortcuts, junction target kept; data, system and foreign folders kept with a logged reason'

    # Reinstall over the same folder: program files replaced, data untouched.
    [IO.File]::WriteAllText((Join-Path $location 'data.json'), '{"keep":"app"}')
    [IO.File]::WriteAllText((Join-Path $localData 'data.json'), '{"keep":"local"}')
    [IO.File]::WriteAllText((Join-Path $localData 'panel.db'), 'db-before-upgrade')
    $failedLeftovers = @("$AppName.failed.exe", "$AppName.failed-0123456789abcdef.exe") | ForEach-Object { Join-Path $location $_ }
    foreach ($file in $failedLeftovers) { [IO.File]::WriteAllText($file, 'rolled back') }
    Invoke-Setup @() 'upgrade.log'
    foreach ($file in $failedLeftovers) {
        if (Test-Path -LiteralPath $file) { throw "Reinstall kept a rollback leftover: $file" }
    }
    Write-Output 'PASS: reinstall removes *.failed*.exe from the install folder'
    if ((Get-Content -LiteralPath (Join-Path $location 'data.json') -Raw) -ne '{"keep":"app"}' -or
        (Get-Content -LiteralPath (Join-Path $localData 'data.json') -Raw) -ne '{"keep":"local"}' -or
        (Get-Content -LiteralPath (Join-Path $localData 'panel.db') -Raw) -ne 'db-before-upgrade') { throw 'Reinstall changed user data' }
    Write-Output 'PASS: reinstall over the same folder keeps settings and database'
    if (@(Get-Entries | Where-Object PSChildName -eq "{$identity}_is1").Count -ne 1) { throw 'Upgrade duplicated the entry' }
    if (-not (Test-Path -LiteralPath (Join-Path $location "$AppName.exe"))) { throw 'Upgrade did not reuse the previous folder' }
    Write-Output 'PASS: upgrade reuses the previous folder and the same entry'

    $fake = Start-FakeApp
    Invoke-Setup @() 'upgrade-running.log'
    if (-not $fake.WaitForExit(5000)) { throw 'Setup did not close the app running from the install folder' }
    $upgradeLog = Get-Content -LiteralPath (Join-Path $fixture 'upgrade-running.log') -Raw
    if (-not $upgradeLog.Contains('Forcing app process') -or -not $upgradeLog.Contains('App processes ended: ' + $location)) {
        throw 'Setup did not log the automatic close'
    }
    if ((Get-Content -LiteralPath (Join-Path $location "$AppName.exe") -Raw) -ne 'test payload, not executable') { throw 'Setup did not replace the program after closing it' }
    Write-Output 'PASS: setup over a running copy closes it without asking and replaces the program'

    $staging = Join-Path $fixture 'staging'
    Invoke-Setup @('/SCUPDATEEXTRACT=1', ('/DIR="' + $staging + '"')) 'extract.log'
    foreach ($name in @('unins000.exe', 'sc-distribution.json')) {
        if (Test-Path -LiteralPath (Join-Path $staging $name)) { throw "Extract mode wrote $name" }
    }
    if (([string](Get-ItemProperty -LiteralPath $appKey).InstallLocation).TrimEnd('\') -ne $location) { throw 'Extract mode changed the entry' }
    Write-Output 'PASS: update extract mode writes only the payload'

    [IO.File]::WriteAllText((Join-Path $location 'data.json'), '{"keep":true}')
    New-Item -ItemType Directory -Path $localData -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $localData 'data.json'), '{"keep":true}')
    [IO.File]::WriteAllText((Join-Path $localData 'panel.db'), 'db')
    New-Item -ItemType Directory -Path (Join-Path $localData 'yt-dlp') -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $location "$AppName.previous-0123456789abcdef.exe"), 'old')
    [IO.File]::WriteAllText((Join-Path $location "$AppName.failed-1.exe"), 'rolled back')
    Write-Installs @($location, $oldData)
    # An in-app update in progress (its marker mutex exists): uninstall refused.
    $updating = [Threading.Mutex]::new($false, $updatingMutex)
    try {
        $blockedLog = Join-Path $fixture 'uninstall-blocked.log'
        $process = Start-Process -FilePath (Join-Path $location 'unins000.exe') -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/LOG="' + $blockedLog + '"')) -WindowStyle Hidden -Wait -PassThru
        Start-Sleep -Seconds 2
        if ($process.ExitCode -eq 0 -and -not (Test-Path -LiteralPath (Join-Path $location "$AppName.exe"))) { throw 'Uninstall ran during an update' }
        if (-not (Test-Path -LiteralPath (Join-Path $location 'unins000.exe')) -or -not (Test-Path -LiteralPath $appKey)) { throw 'Blocked uninstall removed files or the entry' }
        # The uninstaller follows the Windows display language.
        $blockedText = Get-Content -LiteralPath $blockedLog -Raw
        if (-not ($blockedText.Contains('Uninstall stopped: A StreamingCommunity Downloader update is in progress') -or
                  $blockedText.Contains("Uninstall stopped: $([char]0xC8) in corso un aggiornamento"))) { throw 'Blocked uninstall did not say why' }
    } finally {
        $updating.Dispose()
    }
    Write-Output 'PASS: uninstall stops with a message while an update is in progress'

    # Running app: the uninstaller sets the folder's shutdown event (received
    # by a listener with the name app/app_exit.py computes), then after ~10 s
    # forces the process that ignored it, and goes on.
    $fake = Start-FakeApp
    $flag = Join-Path $fixture 'shutdown-received.txt'
    $listener = Start-Process -FilePath python -ArgumentList @('-c', ('"import ctypes,sys; from app import app_exit; k=ctypes.windll.kernel32; ' +
        'k.CreateEventW.restype=ctypes.c_void_p; h=k.CreateEventW(None,True,False,app_exit.event_name(sys.argv[1],sys.argv[2])); ' +
        'r=k.WaitForSingleObject(ctypes.c_void_p(h),60000); open(sys.argv[3],''w'').write(str(r))"'),
        ('"' + $location + '"'), ('"' + $shutdownPrefix + '"'), ('"' + $flag + '"')) -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 3
    if ($listener.HasExited) { throw 'Shutdown listener did not start' }
    $uninstallLog = Join-Path $fixture 'uninstall.log'
    $started = Get-Date
    $process = Start-Process -FilePath (Join-Path $location 'unins000.exe') -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/LOG="' + $uninstallLog + '"')) -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw 'Test uninstaller failed' }
    Start-Sleep -Seconds 2  # the uninstaller finishes from a temporary copy
    if (-not $fake.HasExited) { throw 'Uninstall left the app running' }
    if (-not $listener.WaitForExit(5000) -or (Get-Content -LiteralPath $flag -Raw) -ne '0') { throw 'Shutdown event not received (name mismatch with app_exit)' }
    $text = Get-Content -LiteralPath $uninstallLog -Raw
    if (-not $text.Contains('Asking the app to close: ' + $location) -or -not $text.Contains('Forcing app process')) { throw 'Uninstall did not log the gentle and forced close' }
    if (((Get-Date) - $started).TotalSeconds -lt 9) { throw 'Uninstall forced the app before the gentle window' }
    Write-Output 'PASS: uninstall closes the running app without asking (shutdown event, then forced after ~10 s) and proceeds'
    if (Test-Path -LiteralPath $appKey) { throw 'Uninstall left the Installed apps entry' }
    foreach ($kept in @((Join-Path $location 'data.json'), (Join-Path $localData 'data.json'), (Join-Path $localData 'panel.db'))) {
        if (-not (Test-Path -LiteralPath $kept)) { throw "Silent uninstall removed user data: $kept" }
    }
    if (Test-Path -LiteralPath (Join-Path $location "$AppName.exe")) { throw 'Program not removed' }
    if (Test-Path -LiteralPath (Join-Path $location "$AppName.previous-0123456789abcdef.exe")) { throw 'Update backup not removed' }
    if (Test-Path -LiteralPath (Join-Path $location "$AppName.failed-1.exe")) { throw 'Rollback leftover not removed by uninstall' }
    if (Test-Path -LiteralPath (Join-Path $localData 'yt-dlp')) { throw 'Managed engines not removed' }
    $paths = Get-InstallPaths
    if ($paths -contains $location -or -not ($paths -contains $oldData)) { throw "Uninstall did not update installs.json: $($paths -join ', ')" }
    if (-not (Test-Path -LiteralPath (Join-Path $oldData "$AppName.exe"))) { throw 'Uninstall touched another copy' }
    Write-Output 'PASS: uninstall removes program, entry, backups and engines; keeps settings and database; installs.json loses only its entry'
} finally {
    foreach ($name in @("{$identity}_is1") + @($legacy.Keys | ForEach-Object { $legacyPrefix + $_ })) {
        $key = Join-Path $uninstallRoot $name
        if (Test-Path -LiteralPath $key) { Remove-Item -LiteralPath $key -Recurse -Force }
    }
    $uninstaller = Join-Path $location 'unins000.exe'
    if (Test-Path -LiteralPath $uninstaller) {
        Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -WindowStyle Hidden -Wait | Out-Null
    }
    Start-Sleep -Seconds 1
    Remove-Item -LiteralPath $fixture -Recurse -Force -ErrorAction SilentlyContinue
}
