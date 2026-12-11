@echo off
title PathoLab Pro - Laboratory Software
cd /d "%~dp0"

:: 1. Check Google Chrome 64-bit
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app="%~dp0PathoLab_Pro_App.html"
    exit
)

:: 2. Check Google Chrome 32-bit
if exist "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe" --app="%~dp0PathoLab_Pro_App.html"
    exit
)

:: 3. Check Google Chrome User AppData
if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" --app="%~dp0PathoLab_Pro_App.html"
    exit
)

:: 4. Check Mozilla Firefox
if exist "C:\Program Files\Mozilla Firefox\firefox.exe" (
    start "" "C:\Program Files\Mozilla Firefox\firefox.exe" -new-window "%~dp0PathoLab_Pro_App.html"
    exit
)
if exist "C:\Program Files (x86)\Mozilla Firefox\firefox.exe" (
    start "" "C:\Program Files (x86)\Mozilla Firefox\firefox.exe" -new-window "%~dp0PathoLab_Pro_App.html"
    exit
)

:: 5. Try Chrome if in PATH
where chrome.exe >nul 2>nul
if %errorlevel% equ 0 (
    start "" chrome.exe --app="%~dp0PathoLab_Pro_App.html"
    exit
)

:: 6. Safe single fallback (no loop)
explorer.exe "%~dp0PathoLab_Pro_App.html"
exit
