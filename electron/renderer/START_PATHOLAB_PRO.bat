@echo off
title PathoLab Pro v4.1.7 Desktop Edition
cd /d "%~dp0"
setlocal EnableDelayedExpansion
set "APP_FILE=%~dp0PathoLab_Pro_Win7_Offline.html"
if not exist "%APP_FILE%" (
    echo Error: PathoLab_Pro_Win7_Offline.html not found in this folder!
    pause
    exit /b 1
)
set "FILE_URL=file:///%APP_FILE:\=/%"
set "FILE_URL=!FILE_URL: =%%20!"

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\PathoLabPro\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\PathoLabPro\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\PathoLabPro\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\PathoLabPro\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" (
    start "" "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\PathoLabPro\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\Mozilla Firefox\firefox.exe" (
    start "" "%ProgramFiles%\Mozilla Firefox\firefox.exe" -new-window "!FILE_URL!"
    exit /b 0
)
if exist "%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe" (
    start "" "%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe" -new-window "!FILE_URL!"
    exit /b 0
)
start "" "%APP_FILE%"
exit /b 0
