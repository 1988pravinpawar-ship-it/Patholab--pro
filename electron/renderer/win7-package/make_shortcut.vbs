Set oWS = WScript.CreateObject("WScript.Shell")
sDesktop = oWS.SpecialFolders("Desktop")
sLinkFile = sDesktop & "\PathoLab Pro.lnk"
Set oLink = oWS.CreateShortcut(sLinkFile)
oLink.TargetPath = oWS.CurrentDirectory & "\START_PATHOLAB_PRO.bat"
oLink.WorkingDirectory = oWS.CurrentDirectory
oLink.WindowStyle = 7
oLink.IconLocation = "shell32.dll, 13"
oLink.Description = "PathoLab Pro - Pathology Laboratory Management"
oLink.Save
