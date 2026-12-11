@echo off
title PathoLab Pro - Standalone Windows 7/8/10/11 Setup.exe Builder
cd /d "%~dp0"

echo ============================================================================
echo  PathoLab Pro v3.4.0 - Windows 7 / 8 / 10 / 11 Setup.exe Builder
echo  (Clean Clinical Contrast • Hybrid AI • No Chrome/Edge Required • OTA)
echo ============================================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is not installed on this PC!
    echo Please install Node.js 18 LTS ^(Windows 8/10/11^) or Node.js 13.14/16 ^(Windows 7^)
    echo from https://nodejs.org and run this script again.
    pause
    exit /b 1
)

if exist "package.json" if exist "src\App.tsx" (
    echo [1/4] Building latest React frontend bundle...
    call npm install --legacy-peer-deps
    if errorlevel 1 exit /b 1
    call npm run build
    if errorlevel 1 exit /b 1

    echo [2/4] Copying fresh dist\ into electron\renderer\...
    if exist "electron\renderer" rmdir /s /q "electron\renderer"
    xcopy /E /I /Y "dist" "electron\renderer" >nul
    if exist "public\icon.ico" copy /Y "public\icon.ico" "electron\icon.ico" >nul
    cd electron
) else (
    echo [1/4] Pre-built renderer detected — entering Electron kit folder...
    if exist "electron\package.json" cd electron
)

echo [3/4] Installing Electron v22 LTS (Windows 7-11 compatible)...
call npm install
if errorlevel 1 (
    echo [ERROR] npm install failed inside electron folder. Check internet connection.
    pause
    exit /b 1
)

echo [4/4] Compiling PathoLab Pro Setup.exe installer (x64 + 32-bit x86)...
call npm run dist:win
if errorlevel 1 (
    echo [ERROR] electron-builder failed! Check logs above.
    pause
    exit /b 1
)

echo.
echo ============================================================================
echo  SUCCESS! Your Windows 7 / 8 / 10 / 11 Setup.exe Installer is ready inside:
echo  electron\dist-installer\
echo ============================================================================
explorer "dist-installer"
pause
