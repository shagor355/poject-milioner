@echo off
title 24moneybd - Real Google Chrome 720x1600 Multi-Profile Launcher
cd /d "%~dp0"

echo =======================================================================
echo   24moneybd - Multi Mobile Browser Pro Real Google Chrome 720x1600
echo =======================================================================
echo.

where node >nul 2>&1
if errorlevel 1 goto :no_node

if exist "node_modules\tsx" goto :start_server
echo [1/2] Installing dependencies - first run only...
call npm.cmd install --legacy-peer-deps
if errorlevel 1 goto :npm_fail

:start_server
echo [2/2] Starting 24moneybd Control Server on http://localhost:3000 ...
echo       Control Panel will open in your browser automatically.
echo       Keep this window open while running your 720x1600 Chrome profiles.
echo.

start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm.cmd run dev
pause
exit /b 0

:no_node
echo [ERROR] Node.js not found! Please install Node.js 20+ from https://nodejs.org
pause
exit /b 1

:npm_fail
echo [ERROR] npm install failed. Check internet connection and try again.
pause
exit /b 1
