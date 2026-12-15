@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 18 or newer, then try again.
  echo You can still open public\index.html for the browser-only version.
  pause
  exit /b 1
)

start "Goodstay Hotel Simulator server" cmd /k "node server.js"
timeout /t 2 /nobreak >nul
start "" "http://localhost:3000"
endlocal

