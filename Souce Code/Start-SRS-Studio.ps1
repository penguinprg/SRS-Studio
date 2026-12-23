param([string]$BuildDirectory, [string]$SmokeFile, [switch]$BuildOnly)
$ErrorActionPreference = 'Stop'

try {
    $sdk = Join-Path ${env:ProgramFiles} 'Microsoft Office\root\Office16\ADDINS\Microsoft Power Query for Excel Integrated\bin'
    $required = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')
    foreach ($name in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $sdk $name))) {
            throw 'Die WebView2-Bibliothek fehlt. Auf diesem PC wird sie mit Microsoft Power Query für Excel bereitgestellt.'
        }
    }
    if (-not $BuildDirectory) { $BuildDirectory = Join-Path $env:LOCALAPPDATA 'SRS Studio' }
    New-Item -Path $BuildDirectory -ItemType Directory -Force | Out-Null
    $exe = Join-Path $BuildDirectory 'SRS Studio.exe'
    $source = Join-Path $PSScriptRoot 'WindowsHost.cs'
    if (-not (Test-Path -LiteralPath $exe) -or (Get-Item -LiteralPath $source).LastWriteTime -gt (Get-Item -LiteralPath $exe).LastWriteTime) {
        foreach ($name in $required) {
            Copy-Item -LiteralPath (Join-Path $sdk $name) -Destination $BuildDirectory -Force
        }

        Add-Type -AssemblyName System.Drawing
        $bitmap = New-Object Drawing.Bitmap 64,64
        $drawing = [Drawing.Graphics]::FromImage($bitmap)
        $pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(157,217,207)),3
        $pen.StartCap = $pen.EndCap = [Drawing.Drawing2D.LineCap]::Round
        $drawing.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $drawing.Clear([Drawing.Color]::FromArgb(36,48,61))
        $drawing.DrawArc($pen,14,10,36,38,180,180)
        $drawing.DrawLine($pen,14,29,14,37)
        $drawing.DrawLine($pen,50,29,50,37)
        $drawing.DrawRectangle($pen,12,34,9,14)
        $drawing.DrawRectangle($pen,43,34,9,14)
        $points = @([Drawing.Point]::new(22,35),[Drawing.Point]::new(26,30),[Drawing.Point]::new(30,41),[Drawing.Point]::new(34,24),[Drawing.Point]::new(38,35),[Drawing.Point]::new(42,35))
        $drawing.DrawLines($pen,[Drawing.Point[]]$points)
        $png = New-Object IO.MemoryStream
        $bitmap.Save($png,[Drawing.Imaging.ImageFormat]::Png)
        $ico = Join-Path $BuildDirectory 'SRS Studio.ico'
        $writer = New-Object IO.BinaryWriter ([IO.File]::Create($ico))
        try {
            $writer.Write([byte[]]@(0,0,1,0,1,0,64,64,0,0,1,0,32,0))
            $writer.Write([int]$png.Length)
            $writer.Write([int]22)
            $writer.Write($png.ToArray())
        } finally {
            $writer.Dispose()
            $png.Dispose()
            $pen.Dispose()
            $drawing.Dispose()
            $bitmap.Dispose()
        }
        $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
        & $compiler /nologo /target:winexe /platform:x64 "/out:$exe" "/win32icon:$ico" /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "/reference:$(Join-Path $BuildDirectory $required[0])" "/reference:$(Join-Path $BuildDirectory $required[1])" $source
        if ($LASTEXITCODE -ne 0) { throw 'Das SRS Studio-Fenster konnte nicht erstellt werden.' }
    }
    if ($BuildOnly) { exit 0 }
    Set-Content -LiteralPath (Join-Path $BuildDirectory 'Workspace.txt') -Value $PSScriptRoot -Encoding UTF8
    $arguments = @('"' + $PSScriptRoot + '"')
    if ($SmokeFile) { $arguments += ('"' + $SmokeFile + '"') }
    Start-Process -FilePath $exe -ArgumentList $arguments -PassThru | ForEach-Object {
        if ($SmokeFile) { $_.WaitForExit(12000) | Out-Null }
    }
} catch {
    if ($BuildOnly) { Write-Error $_; exit 1 }
    if ($SmokeFile) { $_ | Out-String | Set-Content -LiteralPath $SmokeFile; exit 1 }
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.MessageBox]::Show($_.Exception.Message,'SRS Studio') | Out-Null
    exit 1
}
