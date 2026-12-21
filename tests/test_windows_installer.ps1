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
$recipeText = $recipeText.Replace('StreamingCommunityDownloader-Portable-', $legacyPrefix)
$recipeText = $recipeText.Replace('{localappdata}\StreamingCommunityDownloader', $localData)
$recipeText = $recipeText.Replace('{userprograms}\StreamingCommunity Downloader', (Join-Path $fixture 'programs'))
$recipeText = $recipeText.Replace('{autoprograms}\StreamingCommunity Downloader', (Join-Path $fixture 'autoprograms'))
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
$legacy = @{
    same = $location; orphan = (Join-Path $fixture 'gone'); empty = ''; other = $other
}
function Get-Entries {
    @(Get-ChildItem -LiteralPath $uninstallRoot | Where-Object {
        $_.PSChildName -eq "{$identity}_is1" -or $_.PSChildName.StartsWith($legacyPrefix)
    })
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

    Invoke-Setup @() 'upgrade.log'
    if (@(Get-Entries | Where-Object PSChildName -eq "{$identity}_is1").Count -ne 1) { throw 'Upgrade duplicated the entry' }
    if (-not (Test-Path -LiteralPath (Join-Path $location "$AppName.exe"))) { throw 'Upgrade did not reuse the previous folder' }
    Write-Output 'PASS: upgrade reuses the previous folder and the same entry'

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
    $process = Start-Process -FilePath (Join-Path $location 'unins000.exe') -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw 'Test uninstaller failed' }
    Start-Sleep -Seconds 2  # the uninstaller finishes from a temporary copy
    if (Test-Path -LiteralPath $appKey) { throw 'Uninstall left the Installed apps entry' }
    foreach ($kept in @((Join-Path $location 'data.json'), (Join-Path $localData 'data.json'), (Join-Path $localData 'panel.db'))) {
        if (-not (Test-Path -LiteralPath $kept)) { throw "Silent uninstall removed user data: $kept" }
    }
    if (Test-Path -LiteralPath (Join-Path $location "$AppName.exe")) { throw 'Program not removed' }
    if (Test-Path -LiteralPath (Join-Path $location "$AppName.previous-0123456789abcdef.exe")) { throw 'Update backup not removed' }
    if (Test-Path -LiteralPath (Join-Path $localData 'yt-dlp')) { throw 'Managed engines not removed' }
    Write-Output 'PASS: uninstall removes program, entry, backups and engines; keeps settings and database'
} finally {
    foreach ($name in @("{$identity}_is1") + @($legacy.Keys | ForEach-Object { $legacyPrefix + $_ })) {
        $key = Join-Path $uninstallRoot $name
        if (Test-Path -LiteralPath $key) { Remove-Item -LiteralPath $key -Recurse -Force }
    }
    $uninstaller = Join-Path $location 'unins000.exe'
    if (Test-Path -LiteralPath $uninstaller) {
        Start-Process -FilePath $uninstaller -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART') -WindowStyle Hidden -Wait | Out-Null
    }
}
