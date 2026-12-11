Option Explicit
On Error Resume Next

Dim fso, sh, srcDir, localAppData, installDir, profileDir, defaultDir, backupsDir
Dim lnkDesktop, lnkStart, smDir, fStream, exeTarget, icoTarget, firstRunFile, prefsFile

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

srcDir = fso.GetParentFolderName(WScript.ScriptFullName)
localAppData = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%")
If localAppData = "" Or InStr(localAppData, "%") > 0 Then
  localAppData = sh.ExpandEnvironmentStrings("%APPDATA%")
End If

installDir = fso.BuildPath(localAppData, "PathoLabPro")
profileDir = fso.BuildPath(installDir, "Profile")
defaultDir = fso.BuildPath(profileDir, "Default")
backupsDir = fso.BuildPath(installDir, "backups")

If Not fso.FolderExists(installDir) Then fso.CreateFolder installDir
If Not fso.FolderExists(profileDir) Then fso.CreateFolder profileDir
If Not fso.FolderExists(defaultDir) Then fso.CreateFolder defaultDir
If Not fso.FolderExists(backupsDir) Then fso.CreateFolder backupsDir

' Pre-seed Chromium First Run & Preferences ONLY on fresh install so Edge/Chrome never spawns Welcome / Multi-Windows
firstRunFile = fso.BuildPath(profileDir, "First Run")
If Not fso.FileExists(firstRunFile) Then
  Set fStream = fso.CreateTextFile(firstRunFile, True)
  fStream.Close
End If

prefsFile = fso.BuildPath(defaultDir, "Preferences")
If Not fso.FileExists(prefsFile) Then
  Set fStream = fso.CreateTextFile(prefsFile, True)
  fStream.Write "{""browser"":{""has_seen_welcome_page"":true},""distribution"":{""skip_first_run_ui"":true,""suppress_first_run_bubble"":true},""session"":{""restore_on_startup"":5}}"
  fStream.Close
End If

' Copy native PE32 PathoLabPro.exe + offline HTML + icon cleanly (never touches Profile localStorage or backups)
If fso.FileExists(fso.BuildPath(srcDir, "PathoLabPro.exe")) Then
  fso.CopyFile fso.BuildPath(srcDir, "PathoLabPro.exe"), fso.BuildPath(installDir, "PathoLabPro.exe"), True
End If
fso.CopyFile fso.BuildPath(srcDir, "PathoLab_Pro_Win7_Offline.html"), fso.BuildPath(installDir, "PathoLab_Pro_Win7_Offline.html"), True
If fso.FileExists(fso.BuildPath(srcDir, "icon.ico")) Then
  fso.CopyFile fso.BuildPath(srcDir, "icon.ico"), fso.BuildPath(installDir, "icon.ico"), True
End If

' Also update C:\PathoLabPro if legacy install exists
If fso.FolderExists("C:\PathoLabPro") Then
  Err.Clear
  If fso.FileExists(fso.BuildPath(srcDir, "PathoLabPro.exe")) Then
    fso.CopyFile fso.BuildPath(srcDir, "PathoLabPro.exe"), "C:\PathoLabPro\PathoLabPro.exe", True
  End If
  fso.CopyFile fso.BuildPath(srcDir, "PathoLab_Pro_Win7_Offline.html"), "C:\PathoLabPro\PathoLab_Pro_Win7_Offline.html", True
End If

exeTarget = fso.BuildPath(installDir, "PathoLabPro.exe")
icoTarget = fso.BuildPath(installDir, "icon.ico")

' Create Desktop Shortcut directly to PathoLabPro.exe
Set lnkDesktop = sh.CreateShortcut(fso.BuildPath(sh.SpecialFolders("Desktop"), "PathoLab Pro.lnk"))
If fso.FileExists(exeTarget) Then
  lnkDesktop.TargetPath = exeTarget
Else
  lnkDesktop.TargetPath = fso.BuildPath(installDir, "PathoLab_Pro_Win7_Offline.html")
End If
lnkDesktop.WorkingDirectory = installDir
lnkDesktop.Description = "PathoLab Pro Pathology Management Desktop"
If fso.FileExists(icoTarget) Then lnkDesktop.IconLocation = icoTarget & ", 0"
lnkDesktop.Save

' Create Start Menu Shortcut
smDir = sh.SpecialFolders("Programs")
Set lnkStart = sh.CreateShortcut(fso.BuildPath(smDir, "PathoLab Pro.lnk"))
lnkStart.TargetPath = lnkDesktop.TargetPath
lnkStart.WorkingDirectory = installDir
lnkStart.Description = "PathoLab Pro Pathology Management Desktop"
If fso.FileExists(icoTarget) Then lnkStart.IconLocation = icoTarget & ", 0"
lnkStart.Save

' Immediately launch single standalone PathoLab Pro window
If fso.FileExists(exeTarget) Then
  sh.Run Chr(34) & exeTarget & Chr(34), 1, False
Else
  sh.Run Chr(34) & fso.BuildPath(installDir, "PathoLab_Pro_Win7_Offline.html") & Chr(34), 1, False
End If
