@echo off
setlocal
chcp 65001 >nul
set "MONJAN_ROOT=%~dp0"
powershell.exe -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$exe=Join-Path $env:MONJAN_ROOT 'モンじゃん！.exe';" ^
  "if (!(Test-Path -LiteralPath $exe -PathType Leaf)) { throw 'モンじゃん！.exe がありません。ゲームを更新してください。' };" ^
  "$desktop=[Environment]::GetFolderPath('Desktop');" ^
  "if (!$desktop) { throw 'デスクトップが見つかりません。' };" ^
  "$path=Join-Path $desktop 'モンじゃん！.lnk';" ^
  "$shell=New-Object -ComObject WScript.Shell;" ^
  "$link=$shell.CreateShortcut($path);" ^
  "if ((Test-Path -LiteralPath $path) -and $link.TargetPath -ne $exe) { throw '同名のショートカットが別の場所を指しています。既存のショートカットの名前を変更してください。' };" ^
  "$link.TargetPath=$exe; $link.WorkingDirectory=Split-Path -LiteralPath $exe; $link.IconLocation=$exe+',0'; $link.Description='モンじゃん！'; $link.Save();" ^
  "Write-Host 'デスクトップに「モンじゃん！」のショートカットを作成しました。'"
if errorlevel 1 (
  pause
  exit /b 1
)
pause
