@echo off
setlocal
chcp 65001 >nul
title モンじゃん！ クラウド同期設定
pushd "%~dp0generator" || exit /b 1
set "PY=.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo ゲーム用の Python 環境がありません。先に SETUP.md の手順でゲームを準備してください。
  goto failed
)
echo 必要なライブラリを確認しています…
"%PY%" -B -X utf8 -c "import certifi, dotenv, anyio, PIL, fastapi, openai, uvicorn, multipart, qrcode, pypdfium2; assert tuple(map(int,certifi.__version__.split('.')[:3])) >= (2024,7,4)" >nul 2>&1
if errorlevel 1 (
  echo 不足しているライブラリをゲーム用の環境にインストールします…
  "%PY%" -X utf8 -m pip install --disable-pip-version-check -r requirements.txt
  if errorlevel 1 goto failed
)
"%PY%" -B -X utf8 -m app.setup_sync
if errorlevel 1 goto failed
popd
pause
exit /b 0

:failed
echo 設定を完了できませんでした。上のメッセージを確認してください。
popd
pause
exit /b 1
