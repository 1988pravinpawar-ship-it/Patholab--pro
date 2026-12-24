@echo off
title PathoLab Pro v4.1.9 - Desktop Setup & Upgrade
cd /d "%~dp0"

set "INSTALL_DIR=%LOCALAPPDATA%\PathoLabPro"
if not exist "%INSTALL_DIR%" md "%INSTALL_DIR%" 2>nul

copy /y "PathoLab_Pro_Win7_Offline.html" "%INSTALL_DIR%\" >nul
copy /y "START_PATHOLAB_PRO.bat" "%INSTALL_DIR%\" >nul
if exist "PathoLabPro.exe" copy /y "PathoLabPro.exe" "%INSTALL_DIR%\" >nul 2>nul
copy /y "icon.ico" "%INSTALL_DIR%\" >nul 2>nul
copy /y "Readme_Installation.txt" "%INSTALL_DIR%\" >nul 2>nul

REM Also update legacy C:\PathoLabPro or Program Files installations without touching Profile/Backups
if exist "C:\PathoLabPro" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "C:\PathoLabPro\" >nul 2>nul
    if exist "PathoLabPro.exe" copy /y "PathoLabPro.exe" "C:\PathoLabPro\" >nul 2>nul
)
if exist "%ProgramFiles%\PathoLab Pro\PathoLab_Pro_Win7_Offline.html" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "%ProgramFiles%\PathoLab Pro\" >nul 2>nul
)
if exist "%ProgramFiles(x86)%\PathoLab Pro\PathoLab_Pro_Win7_Offline.html" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "%ProgramFiles(x86)%\PathoLab Pro\" >nul 2>nul
)

set "TARGET_EXE=%INSTALL_DIR%\PathoLabPro.exe"
if exist "%TARGET_EXE%" (
    set "LNK_TARGET=%TARGET_EXE%"
    set "LNK_ARGS="
) else (
    set "LAUNCHER_VBS=%INSTALL_DIR%\Launch_PathoLab.vbs"
    echo Set WshShell = CreateObject("WScript.Shell") > "%LAUNCHER_VBS%"
    echo WshShell.Run Chr(34) ^& "%INSTALL_DIR%\START_PATHOLAB_PRO.bat" ^& Chr(34), 0, False >> "%LAUNCHER_VBS%"
    set "LNK_TARGET=wscript.exe"
    set "LNK_ARGS=^"%LAUNCHER_VBS%^""
)

set "VBS=%TEMP%\CreatePathoLabShortcut.vbs"
echo Set oWS = WScript.CreateObject("WScript.Shell") > "%VBS%"
echo sLinkFile = oWS.SpecialFolders("Desktop") ^& "\PathoLab Pro.lnk" >> "%VBS%"
echo Set oLink = oWS.CreateShortcut(sLinkFile) >> "%VBS%"
echo oLink.TargetPath = "%LNK_TARGET%" >> "%VBS%"
if defined LNK_ARGS echo oLink.Arguments = %LNK_ARGS% >> "%VBS%"
echo oLink.WorkingDirectory = "%INSTALL_DIR%" >> "%VBS%"
echo oLink.Description = "PathoLab Pro v4.1.9 Desktop" >> "%VBS%"
if exist "%INSTALL_DIR%\icon.ico" echo oLink.IconLocation = "%INSTALL_DIR%\icon.ico, 0" >> "%VBS%"
echo oLink.Save >> "%VBS%"
cscript //nologo "%VBS%"
del "%VBS%" 2>nul

echo PathoLab Pro v4.1.9 installed/updated at %INSTALL_DIR%
if exist "%TARGET_EXE%" (
    start "" "%TARGET_EXE%"
) else (
    wscript.exe "%INSTALL_DIR%\Launch_PathoLab.vbs"
)
exit /b 0
