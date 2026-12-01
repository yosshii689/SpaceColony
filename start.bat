@echo off
chcp 65001 >nul
rem ゲームを開く（Windows。ダブルクリック）: このパソコンの中だけのサーバーを動かして、ブラウザで http://localhost:8765 を開く
rem  テレビでインターネットを見るときは、この開き方が必要（index.html を直接開くと、テレビのブラウザが使えない）
rem  ブラウザは Brave があれば Brave（広告が出ない）。無ければふつうのブラウザ。Python 3 が要る
rem  止め方: ゲームのタブを閉じると、しばらくして自動で止まる（「SpaceColony server」の窓を閉じてもよい）
cd /d "%~dp0"
set URL=http://localhost:8765/index.html
set PY=
py -3 -c "import sys" >nul 2>nul && set PY=py -3
if not defined PY (python -c "import sys" >nul 2>nul && set PY=python)
if not defined PY (
  echo Python 3 が見つかりません。https://www.python.org/downloads/ から入れて（「Add python.exe to PATH」に印を付けて）、もう一度開いてください
  start "" https://www.python.org/downloads/
  pause
  exit /b 1
)
start "SpaceColony server" /min %PY% tools\serve.py 8765 --auto-stop
timeout /t 1 >nul
set BRAVE=%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe
if not exist "%BRAVE%" set BRAVE=%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe
if exist "%BRAVE%" (start "" "%BRAVE%" %URL%) else (start "" %URL%)
