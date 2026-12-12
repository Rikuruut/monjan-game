@echo off
rem 本物の 3D の試作を見る(ゲームとは別のページ)。止めるときは この窓を閉じる
cd /d "%~dp0site"
start "" http://localhost:8766/
"%~dp0.venv\Scripts\python.exe" -m http.server 8766 --bind 127.0.0.1
