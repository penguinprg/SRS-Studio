param([string]$OutputPath = (Join-Path $PSScriptRoot 'SRS Studio Setup 1.0.0.exe'))
$ErrorActionPreference = 'Stop'
$buildRoot = Join-Path ([IO.Path]::GetTempPath()) ('SrsInstaller-' + [Guid]::NewGuid().ToString('N'))
$payload = Join-Path $buildRoot 'Payload'
$ui = Join-Path $payload 'UI'
$tools = Join-Path $buildRoot 'Build'
New-Item -ItemType Directory -Path $ui,$tools | Out-Null
try {
    & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'Start-SRS-Studio.ps1') -BuildDirectory $tools -BuildOnly
    if ($LASTEXITCODE -ne 0) { throw 'Der Windows-Host konnte nicht gebaut werden.' }
    $applicationFiles = @('SRS Studio.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
    foreach ($file in $applicationFiles) {
        Copy-Item -LiteralPath (Join-Path $tools $file) -Destination $payload
    }
    foreach ($file in @('index.html','studio.css','studio.js','languages.js','srs-logo.svg')) {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $ui
    }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = Join-Path $buildRoot 'Application.zip'
    [IO.Compression.ZipFile]::CreateFromDirectory($payload,$archive)
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $icon = Join-Path $tools 'SRS Studio.ico'
    $compiled = Join-Path $buildRoot 'SRS Studio Setup.exe'
    & $compiler /nologo /target:winexe /platform:x64 "/out:$compiled" "/win32icon:$icon" "/resource:$archive,SrsPayload" /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll /reference:Microsoft.CSharp.dll (Join-Path $PSScriptRoot 'Installer.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Der Installer konnte nicht gebaut werden.' }

    $testInstall = Join-Path $buildRoot 'TestInstall'
    $installer = Start-Process -FilePath $compiled -ArgumentList @('--extract-for-test', ('"' + $testInstall + '"')) -Wait -PassThru
    if ($installer.ExitCode -ne 0) { throw (Get-Content -LiteralPath ($testInstall + '.error.txt') -Raw) }
    $report = Join-Path $buildRoot 'Smoke.txt'
    $application = Start-Process -FilePath (Join-Path $testInstall 'SRS Studio.exe') -ArgumentList @(('"' + (Join-Path $testInstall 'UI') + '"'), ('"' + $report + '"')) -PassThru
    if (-not $application.WaitForExit(15000) -or -not (Test-Path -LiteralPath $report)) {
        throw 'Der Starttest der entpackten Anwendung wurde nicht abgeschlossen.'
    }
    $result = Get-Content -LiteralPath $report -Raw | ConvertFrom-Json | ConvertFrom-Json
    if ($result.title -ne 'SRS Studio' -or -not $result.settingsVisible) { throw 'Der Starttest der entpackten Anwendung ist fehlgeschlagen.' }
    $version = (Get-Item -LiteralPath $compiled).VersionInfo.ProductVersion
    if ($version -ne '1.0.0') { throw 'Unerwartete Produktversion des Installers.' }
    Copy-Item -LiteralPath $compiled -Destination $OutputPath -Force
    Get-Item -LiteralPath $OutputPath | Select-Object FullName, Length
} finally {
    $resolvedTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    $resolvedBuild = (Resolve-Path -LiteralPath $buildRoot).Path
    if ($resolvedBuild.StartsWith($resolvedTemp,[StringComparison]::OrdinalIgnoreCase) -and
        [IO.Path]::GetFileName($resolvedBuild) -match '^SrsInstaller-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolvedBuild -Recurse -Force -ErrorAction SilentlyContinue
    }
}
