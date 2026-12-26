@echo off
title 24moneybd - Multi Mobile Browser Pro Windows 11 Desktop
cd /d "%~dp0"

echo ==============================================================
echo   24moneybd - Multi Mobile Browser Pro Windows 11 Desktop
echo ==============================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

if exist "node_modules\vite" goto :check_electron
echo [1/3] Installing app dependencies...
call npm.cmd install --legacy-peer-deps
if errorlevel 1 goto :npm_fail

:check_electron
if exist "node_modules\electron" goto :check_dist
echo [2/3] Installing Electron for Windows 11 native Chromium...
call npm.cmd install -D electron electron-builder --legacy-peer-deps
if errorlevel 1 goto :npm_fail

:check_dist
if exist "dist\index.html" goto :launch_app
echo [3/3] Building production UI bundle...
call npm.cmd run build
if errorlevel 1 goto :npm_fail

:launch_app
echo Launching 24moneybd - Multi Mobile Browser Pro on Windows 11...
call npx.cmd electron .
if errorlevel 1 goto :launch_fail
exit /b 0

:no_node
echo [ERROR] Node.js not found! Please install Node.js LTS v22+ from https://nodejs.org
pause
exit /b 1

:npm_fail
echo [ERROR] Setup failed! Check your internet connection and try again.
pause
exit /b 1

:launch_fail
echo.
echo [ERROR] Failed to launch Electron. Check messages above.
pause
exit /b 1
