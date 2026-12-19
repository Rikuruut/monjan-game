# Windows PowerShell 5.1 からも呼べるよう、ファイル名はコンパイル時に組み立てる。
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$name = -join [char[]](0x30E2,0x30F3,0x3058,0x3083,0x3093,0xFF01)
$exe = Join-Path $root ($name + '.exe')
$ico = Join-Path $PSScriptRoot 'monjan.ico'
$source = Join-Path $root 'design\windows-icon\a3.png'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$version = (Get-Content -Raw -Encoding UTF8 (Join-Path $root 'battle\package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
Add-Type -AssemblyName System.Drawing
$img = [Drawing.Image]::FromFile($source)
try {
    $sizes = 16,20,24,32,40,48,64,96,128,256
    $frames = @()
    foreach ($s in $sizes) {
        $bitmap = [Drawing.Bitmap]::new($s,$s)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        $buffer = [IO.MemoryStream]::new()
        try {
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $graphics.DrawImage($img,0,0,$s,$s)
            $bitmap.Save($buffer,[Drawing.Imaging.ImageFormat]::Png)
            $frames += ,$buffer.ToArray()
        } finally {
            $graphics.Dispose()
            $bitmap.Dispose()
            $buffer.Dispose()
        }
    }
} finally { $img.Dispose() }
$writer = [IO.BinaryWriter]::new([IO.File]::Create($ico))
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$frames.Count)
    $pos = 6 + 16*$frames.Count
    for ($i=0; $i -lt $sizes.Count; $i++) {
        $size = $sizes[$i] % 256
        $writer.Write([byte[]]@($size,$size,0,0,1,0,32,0))
        $writer.Write([int]$frames[$i].Length)
        $writer.Write([int]$pos)
        $pos += $frames[$i].Length
    }
    foreach ($frame in $frames) { $writer.Write([byte[]]$frame) }
} finally { $writer.Dispose() }
$meta = Join-Path $PSScriptRoot 'Version.cs'
[IO.File]::WriteAllText($meta, "[assembly:System.Reflection.AssemblyVersion(""$version.0"")] [assembly:System.Reflection.AssemblyInformationalVersion(""$version"")]")
& $compiler /nologo /codepage:65001 /target:winexe /optimize+ /r:System.Windows.Forms.dll "/win32icon:$ico" "/out:$exe" $meta (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE -ne 0) { throw 'Launcher build failed' }
Get-Item -LiteralPath $exe | Select-Object FullName,Length
