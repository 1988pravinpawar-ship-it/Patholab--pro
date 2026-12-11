#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/*
 * PathoLab Pro Desktop Native Application Host
 * Runs independently as a desktop app without showing browser interface/tabs.
 * Compatible with Windows XP, Vista, 7, 8, 8.1, 10, 11
 */

int WINAPI WinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, LPSTR lpCmdLine, int nCmdShow) {
    char exePath[MAX_PATH];
    char appDir[MAX_PATH];
    char htmlPath[MAX_PATH];
    char fileUrl[MAX_PATH * 2];
    char localAppData[MAX_PATH];
    char profileDir[MAX_PATH];
    char cmdArgs[MAX_PATH * 4];
    
    // 1. Detect application directory
    GetModuleFileNameA(NULL, exePath, MAX_PATH);
    char *lastSlash = strrchr(exePath, '\\');
    if (lastSlash) {
        *lastSlash = '\0';
        strcpy(appDir, exePath);
    } else {
        strcpy(appDir, ".");
    }
    
    // 2. Locate standalone offline HTML
    snprintf(htmlPath, sizeof(htmlPath), "%s\\PathoLab_Pro_Win7_Offline.html", appDir);
    
    DWORD attr = GetFileAttributesA(htmlPath);
    if (attr == INVALID_FILE_ATTRIBUTES) {
        MessageBoxA(NULL, 
            "त्रुटी: PathoLab_Pro_Win7_Offline.html फाईल सापडली नाही!\nकृपया सॉफ्टवेअर पुन्हा इन्स्टॉल करा.",
            "PathoLab Pro - Error", 
            MB_ICONERROR | MB_OK);
        return 1;
    }
    
    // 3. Format file:/// URL
    snprintf(fileUrl, sizeof(fileUrl), "file:///%s", htmlPath);
    for (int i = 8; fileUrl[i] != '\0'; i++) {
        if (fileUrl[i] == '\\') {
            fileUrl[i] = '/';
        }
    }
    
    // 4. Isolated Profile Directory in %LOCALAPPDATA%\PathoLabPro\Profile
    if (SUCCEEDED(SHGetFolderPathA(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, localAppData))) {
        snprintf(profileDir, sizeof(profileDir), "%s\\PathoLabPro\\Profile", localAppData);
        CreateDirectoryA(profileDir, NULL);
    } else {
        snprintf(profileDir, sizeof(profileDir), "%s\\Profile", appDir);
    }
    
    // 5. Look for Chromium engine (Edge or Chrome) to host frameless standalone window
    char browserPath[MAX_PATH] = {0};
    int foundBrowser = 0;
    
    const char *candidates[] = {
        "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe",
        "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe",
        "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe",
        "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe",
        "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe",
        NULL
    };
    
    for (int i = 0; candidates[i] != NULL; i++) {
        char expanded[MAX_PATH];
        ExpandEnvironmentStringsA(candidates[i], expanded, MAX_PATH);
        if (GetFileAttributesA(expanded) != INVALID_FILE_ATTRIBUTES) {
            strcpy(browserPath, expanded);
            foundBrowser = 1;
            break;
        }
    }
    
    if (foundBrowser) {
        // Launch in standalone frameless app mode:
        // No address bar, no tabs, no extensions, custom window title, isolated storage
        snprintf(cmdArgs, sizeof(cmdArgs),
            "\"%s\" --app=\"%s\" --user-data-dir=\"%s\" --allow-file-access-from-files --window-size=1366,768 --disable-features=Translate --no-first-run --no-default-browser-check",
            browserPath, fileUrl, profileDir);
        
        STARTUPINFOA si;
        PROCESS_INFORMATION pi;
        ZeroMemory(&si, sizeof(si));
        si.cb = sizeof(si);
        ZeroMemory(&pi, sizeof(pi));
        
        if (CreateProcessA(NULL, cmdArgs, NULL, NULL, FALSE, 0, NULL, appDir, &si, &pi)) {
            CloseHandle(pi.hProcess);
            CloseHandle(pi.hThread);
            return 0;
        }
    }
    
    // 6. Firefox fallback
    const char *ffCandidates[] = {
        "%ProgramFiles%\\Mozilla Firefox\\firefox.exe",
        "%ProgramFiles(x86)%\\Mozilla Firefox\\firefox.exe",
        NULL
    };
    for (int i = 0; ffCandidates[i] != NULL; i++) {
        char expanded[MAX_PATH];
        ExpandEnvironmentStringsA(ffCandidates[i], expanded, MAX_PATH);
        if (GetFileAttributesA(expanded) != INVALID_FILE_ATTRIBUTES) {
            snprintf(cmdArgs, sizeof(cmdArgs), "\"%s\" -new-window \"%s\"", expanded, fileUrl);
            STARTUPINFOA si;
            PROCESS_INFORMATION pi;
            ZeroMemory(&si, sizeof(si));
            si.cb = sizeof(si);
            ZeroMemory(&pi, sizeof(pi));
            if (CreateProcessA(NULL, cmdArgs, NULL, NULL, FALSE, 0, NULL, appDir, &si, &pi)) {
                CloseHandle(pi.hProcess);
                CloseHandle(pi.hThread);
                return 0;
            }
        }
    }
    
    // 7. Fallback for older Windows without Chrome/Edge/Firefox
    ShellExecuteA(NULL, "open", htmlPath, NULL, appDir, SW_SHOWNORMAL);
    return 0;
}
