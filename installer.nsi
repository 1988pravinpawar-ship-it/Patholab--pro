!include "MUI2.nsh"

Name "PathoLab Pro Desktop v3.4 - श्री समर्थ पॅथॉलॉजी"
OutFile "public/PathoLab_Pro_Setup.exe"
InstallDir "$PROGRAMFILES\PathoLab Pro"
InstallDirRegKey HKCU "Software\PathoLab Pro" ""
RequestExecutionLevel admin

; Modern UI Configuration
!define MUI_ICON "public/icon.ico"
!define MUI_UNICON "public/icon.ico"
!define MUI_ABORTWARNING

; Pages
!define MUI_WELCOMEPAGE_TITLE "PathoLab Pro Desktop (v3.4) सेटअप"
!define MUI_WELCOMEPAGE_TEXT "श्री समर्थ पॅथॉलॉजी लॅबोरेटरी व डायग्नोस्टिक सेंटर डेस्कटॉप सॉफ्टवेअर इन्स्टॉलरमध्ये आपले स्वागत आहे.$\r$\n$\r$\nहे सॉफ्टवेअर तुमच्या कॉम्प्युटरवर १००% ऑफलाइन चालेल. इन्स्टॉल झाल्यावर डेस्कटॉपवर थेट 'PathoLab Pro' चा आयकॉन तयार होईल.$\r$\n$\r$\nपुढे जाण्यासाठी 'Next' वर क्लिक करा."
!insertmacro MUI_PAGE_WELCOME

!insertmacro MUI_PAGE_DIRECTORY

!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_TITLE "इन्स्टॉलेशन यशस्वीरीत्या पूर्ण झाले!"
!define MUI_FINISHPAGE_TEXT "PathoLab Pro डेस्कटॉप सॉफ्टवेअर तुमच्या कॉम्प्युटरवर यशस्वीरीत्या इन्स्टॉल झाले आहे.$\r$\n$\r$\nतुमच्या Desktop वर 'PathoLab Pro' चा स्वतंत्र ॲप आयकॉन तयार करण्यात आला आहे."
!define MUI_FINISHPAGE_RUN "$INSTDIR\PathoLabPro.exe"
!define MUI_FINISHPAGE_RUN_TEXT "PathoLab Pro आताच सुरू करा"
!insertmacro MUI_PAGE_FINISH

; Uninstaller
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "MainSection" SEC01
  SetOutPath "$INSTDIR"
  SetOverwrite on
  
  File "public/PathoLabPro.exe"
  File "public/PathoLab_Pro_Win7_Offline.html"
  File "public/START_PATHOLAB_PRO.bat"
  File "public/SETUP_PATHOLAB_PRO.bat"
  File "public/icon.ico"
  File "public/icon.svg"
  File "public/Readme_Installation.txt"
  
  ; Create Desktop Shortcut pointing directly to PathoLabPro.exe
  CreateShortCut "$DESKTOP\PathoLab Pro.lnk" "$INSTDIR\PathoLabPro.exe" "" "$INSTDIR\icon.ico" 0 SW_SHOWNORMAL "" "श्री समर्थ पॅथॉलॉजी लॅबोरेटरी"
  
  ; Create Start Menu Shortcuts
  CreateDirectory "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी"
  CreateShortCut "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी\PathoLab Pro.lnk" "$INSTDIR\PathoLabPro.exe" "" "$INSTDIR\icon.ico" 0 SW_SHOWNORMAL "" "PathoLab Pro Desktop"
  CreateShortCut "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी\Uninstall PathoLab Pro.lnk" "$INSTDIR\Uninstall.exe"
  
  ; Create Uninstaller
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  
  ; Registry for Control Panel Add/Remove Programs
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro" "DisplayName" "PathoLab Pro Desktop v3.4 (श्री समर्थ पॅथॉलॉजी)"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro" "Publisher" "श्री समर्थ पॅथॉलॉजी लॅबोरेटरी व डायग्नोस्टिक सेंटर"
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro" "DisplayVersion" "3.4.0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\PathoLab Pro.lnk"
  Delete "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी\PathoLab Pro.lnk"
  Delete "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी\Uninstall PathoLab Pro.lnk"
  RMDir "$SMPROGRAMS\श्री समर्थ पॅथॉलॉजी लॅबोरेटरी"
  
  Delete "$INSTDIR\PathoLabPro.exe"
  Delete "$INSTDIR\PathoLab_Pro_Win7_Offline.html"
  Delete "$INSTDIR\START_PATHOLAB_PRO.bat"
  Delete "$INSTDIR\SETUP_PATHOLAB_PRO.bat"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\icon.svg"
  Delete "$INSTDIR\Readme_Installation.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\PathoLabPro"
SectionEnd
