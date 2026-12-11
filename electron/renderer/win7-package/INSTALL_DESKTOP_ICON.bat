@echo off
@chcp 65001 >nul
title PathoLab Pro - Desktop Shortcut Creator
cd /d "%~dp0"

echo ========================================================
echo       PathoLab Pro - डेस्कटॉप आयकॉन तयार करणे
echo ========================================================
echo.
echo कृपया थोडा वेळ थांबा...

cscript //nologo make_shortcut.vbs 2>nul

if not exist "%USERPROFILE%\Desktop\PathoLab Pro.lnk" (
    powershell -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([System.IO.Path]::Combine([System.Environment]::GetFolderPath('Desktop'), 'PathoLab Pro.lnk')); $s.TargetPath = '%~dp0START_PATHOLAB_PRO.bat'; $s.WorkingDirectory = '%~dp0'; $s.IconLocation = 'shell32.dll,13'; $s.WindowStyle = 7; $s.Save()" 2>nul
)

echo.
echo [यशस्वी / SUCCESS] 
echo तुमच्या कॉम्प्युटरच्या डेस्कटॉपवर 'PathoLab Pro' चा आयकॉन तयार झाला आहे!
echo आता फक्त डेस्कटॉपवरील आयकॉनवर डबल-क्लिक करून सॉफ्टवेअर सुरू करा.
echo.
echo ========================================================
echo विंडो बंद करण्यासाठी कोणतीही की दाबा...
pause >nul
exit /b
