@echo off
title Build 24moneybd Windows 11 EXE Installer
cd /d "%~dp0"

echo ==============================================================
echo   Building 24moneybd - Multi Mobile Browser Pro EXE
echo ==============================================================
echo.

where node >nul 2>nul
if errorlevel 1 goto :no_node

if exist "node_modules\vite" goto :check_electron
echo [1/3] Installing app dependencies...
call npm.cmd install --legacy-peer-deps
if errorlevel 1 goto :npm_fail

:check_electron
if exist "node_modules\electron" goto :check_builder
echo [2/3] Installing Electron and EXE Builder...
call npm.cmd install -D electron electron-builder --legacy-peer-deps
if errorlevel 1 goto :electron_fail
goto :build_exe

:check_builder
if exist "node_modules\electron-builder" goto :build_exe
echo [2/3] Installing EXE Builder...
call npm.cmd install -D electron-builder --legacy-peer-deps
if errorlevel 1 goto :electron_fail

:build_exe
echo [3/3] Building UI, Standalone Server, and Windows EXE Installer...
call npm.cmd run electron:build-win
if errorlevel 1 goto :build_fail

echo.
echo ==============================================================
echo   SUCCESS! Your Windows EXE Installer is inside "release"
echo ==============================================================
if exist "release" explorer "release"
pause
exit /b 0

:no_node
echo [ERROR] Node.js not found! Please install Node.js LTS v22+ from https://nodejs.org
pause
exit /b 1

:npm_fail
echo [ERROR] npm install failed! Check your internet connection and try again.
pause
exit /b 1

:electron_fail
echo [ERROR] Failed to install Electron or electron-builder!
pause
exit /b 1

:build_fail
echo.
echo [ERROR] EXE build failed! Please read the error message above.
pause
exit /b 1
