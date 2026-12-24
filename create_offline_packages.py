import os
import re
import glob
import json
import zipfile
import subprocess
import shutil
import struct
import tempfile

APP_VERSION = "4.1.9"
APP_SHORT_VER = "v4.1.9"
TITLE_BANNER = (
    "PathoLab Pro v4.1.9 (Doctor Ledger Audit Fixes + Excel Export + 16mm QR Auto-Size + Locked Core Rules)"
)

print(f"=== Generating Upgraded {TITLE_BANNER} Standalone Desktop & Offline Packages ===")

build_env = os.environ.copy()
build_env["NODE_ENV"] = "production"

# 1a. Build standard React/Vite PWA bundle (dist/)
print("Running production npm run build (dist/)...")
res = subprocess.run(["npm", "run", "build"], capture_output=True, text=True, env=build_env)
if res.returncode != 0:
    print("Build STDOUT:", res.stdout)
    print("Build failed:", res.stderr)
    raise SystemExit(1)
print("Standard web/PWA build succeeded!")

# 1b. Build dedicated single-file classic IIFE offline bundle (dist-offline/)
print("Running dedicated single-file offline build (dist-offline/)...")
offline_res = subprocess.run(
    ["npx", "vite", "build", "--config", "vite.offline.config.ts"],
    capture_output=True,
    text=True,
    env=build_env,
)
if offline_res.returncode != 0:
    print("Offline build STDOUT:", offline_res.stdout)
    print("Offline build failed:", offline_res.stderr)
    raise SystemExit(1)
print("Single-file offline build succeeded!")

# 2. Read single-file dist-offline html, css, js
dist_dir = os.path.abspath("dist")
dist_offline_dir = os.path.abspath("dist-offline")
index_html_path = os.path.join(dist_offline_dir, "index.html")

css_files = sorted(glob.glob(os.path.join(dist_offline_dir, "assets", "*.css")))
js_files = sorted(glob.glob(os.path.join(dist_offline_dir, "assets", "*.js")))
html_content = open(index_html_path, "r", encoding="utf-8").read()

if not css_files or len(js_files) != 1:
    print(f"Error: Expected CSS + exactly 1 IIFE JS file in dist-offline/assets, got css={css_files}, js={js_files}")
    raise SystemExit(1)

css_content = "\n".join(open(p, "r", encoding="utf-8").read() for p in css_files)
js_content = open(js_files[0], "r", encoding="utf-8").read()
# Safely escape any literal </script in JS strings so embedded HTML <script> tag never closes prematurely
js_content = re.sub(r'</script', r'<\\/script', js_content, flags=re.IGNORECASE)

# Validate offline JS syntax immediately with Node vm.Script (classic script, NO module imports/exports)
val_res = subprocess.run(
    ["node", "-e", "const fs=require('fs'),vm=require('vm'); new vm.Script(fs.readFileSync(0,'utf8'));"],
    input=js_content,
    capture_output=True,
    text=True
)
if val_res.returncode != 0:
    print("FATAL: Offline JS syntax check failed:", val_res.stderr)
    raise SystemExit(1)

# Assert all core rules & fixes are actually bundled in the offline JS
required_markers = [
    ("paymentQrAmountBasis", "QR amount basis setting"),
    ("net_payable", "Net Payable QR policy"),
    ("balance_due", "Balance Due optional QR policy"),
    ("cbc-esr", "CBC/ESR standalone grouping tally fix"),
    ("OFFLINE_FIRST_REQUIRED", "Core offline-first system policy lock"),
    ("CODE_128B", "ISO Code 128B barcode core lock"),
    ("patholab_offline_error_queue_v1", "Offline-first error queue & diagnostics"),
    ("DEFAULT_RESULT_CORE_LOCK", "Locked Default Result auto-fill core rule"),
    (APP_VERSION, f"App version {APP_VERSION}"),
]
for marker, label in required_markers:
    if marker not in js_content:
        print(f"FATAL: Missing expected marker '{marker}' ({label}) in offline JS bundle!")
        raise SystemExit(1)
if re.search(r'\bimport\.meta\b', js_content):
    print("FATAL: Raw import.meta found in classic offline JS bundle!")
    raise SystemExit(1)
print("Verified standalone JS bundle passes Node vm.Script check & contains all v4.1.9 core rules!")

# Remove external stylesheet, Google Fonts preconnect, manifest, PWA SW registration, and script references from HTML
clean_html = re.sub(r'<link[^>]*rel="stylesheet"[^>]*>', '', html_content)
clean_html = re.sub(r'<link[^>]*fonts\.googleapis\.com[^>]*>', '', clean_html)
clean_html = re.sub(r'<link[^>]*fonts\.gstatic\.com[^>]*>', '', clean_html)
clean_html = re.sub(r'<link[^>]*rel="manifest"[^>]*>', '', clean_html)
clean_html = re.sub(r'<script[^>]*register-sw[^>]*></script>', '', clean_html)
clean_html = re.sub(r'<script[^>]*vite-plugin-pwa[^>]*></script>', '', clean_html)
clean_html = re.sub(r'<script[^>]*src="[^"]*registerSW\.js"[^>]*></script>', '', clean_html)
clean_html = re.sub(r'<script[^>]*type="module"[^>]*></script>', '', clean_html)
clean_html = re.sub(r'<script[^>]*src="\./assets/app\.js"[^>]*></script>', '', clean_html)
clean_html = re.sub(r'<link[^>]*rel="modulepreload"[^>]*>', '', clean_html)

# Inline favicon SVG as data URI so file:/// has zero broken icon requests
icon_svg_path = os.path.join("public", "icon.svg")
if os.path.exists(icon_svg_path):
    import base64
    svg_b64 = base64.b64encode(open(icon_svg_path, "rb").read()).decode("ascii")
    clean_html = re.sub(
        r'<link[^>]*rel="icon"[^>]*>',
        f'<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,{svg_b64}" />',
        clean_html,
    )

# Inject inlined CSS and inlined standard JS (NO type="module" to prevent file:/// CORS blocks on Windows local files!)
inlined_style = f"<style>\n{css_content}\n</style>"
inlined_script = f"<script>\n{js_content}\n</script>"

clean_html = clean_html.replace("</head>", f"{inlined_style}\n</head>")
clean_html = clean_html.replace("</body>", f"{inlined_script}\n</body>")

offline_html_name = "PathoLab_Pro_Win7_Offline.html"
pub_offline_path = os.path.join("public", offline_html_name)
dist_offline_html_path = os.path.join("dist", offline_html_name)

with open(pub_offline_path, "w", encoding="utf-8") as f:
    f.write(clean_html)

with open(dist_offline_html_path, "w", encoding="utf-8") as f:
    f.write(clean_html)

# Sync all standalone offline HTML copies so NO stale version remains anywhere in public/
with open(os.path.join("public", "PathoLab_Pro_Offline.html"), "w", encoding="utf-8") as f:
    f.write(clean_html)
with open(os.path.join("dist", "PathoLab_Pro_Offline.html"), "w", encoding="utf-8") as f:
    f.write(clean_html)

win7_pkg_html = os.path.join("public", "win7-package", "PathoLab_Pro_App.html")
if os.path.exists(os.path.dirname(win7_pkg_html)):
    with open(win7_pkg_html, "w", encoding="utf-8") as f:
        f.write(clean_html)

print(f"Created standalone single-file HTML ({APP_SHORT_VER}): {len(clean_html)} bytes at {pub_offline_path}")

# 3. Ensure public/icon.ico & electron/icon.ico exist cleanly
if not os.path.exists("public/icon.ico"):
    png_path = "public/pwa-192x192.png"
    if os.path.exists(png_path):
        with open(png_path, "rb") as f:
            png_data = f.read()
        ico_header = struct.pack("<HHH", 0, 1, 1)
        ico_entry = struct.pack("<BBBBHHII", 0, 0, 0, 0, 1, 32, len(png_data), 6 + 16)
        with open("public/icon.ico", "wb") as f:
            f.write(ico_header + ico_entry + png_data)
        print("Created public/icon.ico from pwa-192x192.png")

if os.path.exists("public/icon.ico") and os.path.exists("electron"):
    shutil.copy2("public/icon.ico", "electron/icon.ico")

# 4. Update 100% Pure ASCII Windows CRLF Batch Launchers & Marathi Readme to v4.1.9
bat_content = f"""@echo off
title PathoLab Pro {APP_SHORT_VER} Desktop Edition
cd /d "%~dp0"
setlocal EnableDelayedExpansion
set "APP_FILE=%~dp0PathoLab_Pro_Win7_Offline.html"
if not exist "%APP_FILE%" (
    echo Error: PathoLab_Pro_Win7_Offline.html not found in this folder!
    pause
    exit /b 1
)
set "FILE_URL=file:///%APP_FILE:\\=/%"
set "FILE_URL=!FILE_URL: =%%20!"

if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (
    start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\\PathoLabPro\\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" (
    start "" "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\\PathoLabPro\\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\\PathoLabPro\\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\\PathoLabPro\\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" (
    start "" "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" --app="!FILE_URL!" --user-data-dir="%LOCALAPPDATA%\\PathoLabPro\\Profile" --allow-file-access-from-files
    exit /b 0
)
if exist "%ProgramFiles%\\Mozilla Firefox\\firefox.exe" (
    start "" "%ProgramFiles%\\Mozilla Firefox\\firefox.exe" -new-window "!FILE_URL!"
    exit /b 0
)
if exist "%ProgramFiles(x86)%\\Mozilla Firefox\\firefox.exe" (
    start "" "%ProgramFiles(x86)%\\Mozilla Firefox\\firefox.exe" -new-window "!FILE_URL!"
    exit /b 0
)
start "" "%APP_FILE%"
exit /b 0
"""
with open("public/START_PATHOLAB_PRO.bat", "w", encoding="ascii", newline="\r\n") as f:
    f.write(bat_content.replace("\r\n", "\n"))

installer_bat_content = f"""@echo off
title PathoLab Pro {APP_SHORT_VER} - Desktop Setup & Upgrade
cd /d "%~dp0"

set "INSTALL_DIR=%LOCALAPPDATA%\\PathoLabPro"
if not exist "%INSTALL_DIR%" md "%INSTALL_DIR%" 2>nul

copy /y "PathoLab_Pro_Win7_Offline.html" "%INSTALL_DIR%\\" >nul
copy /y "START_PATHOLAB_PRO.bat" "%INSTALL_DIR%\\" >nul
if exist "PathoLabPro.exe" copy /y "PathoLabPro.exe" "%INSTALL_DIR%\\" >nul 2>nul
copy /y "icon.ico" "%INSTALL_DIR%\\" >nul 2>nul
copy /y "Readme_Installation.txt" "%INSTALL_DIR%\\" >nul 2>nul

REM Also update legacy C:\\PathoLabPro or Program Files installations without touching Profile/Backups
if exist "C:\\PathoLabPro" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "C:\\PathoLabPro\\" >nul 2>nul
    if exist "PathoLabPro.exe" copy /y "PathoLabPro.exe" "C:\\PathoLabPro\\" >nul 2>nul
)
if exist "%ProgramFiles%\\PathoLab Pro\\PathoLab_Pro_Win7_Offline.html" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "%ProgramFiles%\\PathoLab Pro\\" >nul 2>nul
)
if exist "%ProgramFiles(x86)%\\PathoLab Pro\\PathoLab_Pro_Win7_Offline.html" (
    copy /y "PathoLab_Pro_Win7_Offline.html" "%ProgramFiles(x86)%\\PathoLab Pro\\" >nul 2>nul
)

set "TARGET_EXE=%INSTALL_DIR%\\PathoLabPro.exe"
if exist "%TARGET_EXE%" (
    set "LNK_TARGET=%TARGET_EXE%"
    set "LNK_ARGS="
) else (
    set "LAUNCHER_VBS=%INSTALL_DIR%\\Launch_PathoLab.vbs"
    echo Set WshShell = CreateObject("WScript.Shell") > "%LAUNCHER_VBS%"
    echo WshShell.Run Chr(34) ^& "%INSTALL_DIR%\\START_PATHOLAB_PRO.bat" ^& Chr(34), 0, False >> "%LAUNCHER_VBS%"
    set "LNK_TARGET=wscript.exe"
    set "LNK_ARGS=^"%LAUNCHER_VBS%^""
)

set "VBS=%TEMP%\\CreatePathoLabShortcut.vbs"
echo Set oWS = WScript.CreateObject("WScript.Shell") > "%VBS%"
echo sLinkFile = oWS.SpecialFolders("Desktop") ^& "\\PathoLab Pro.lnk" >> "%VBS%"
echo Set oLink = oWS.CreateShortcut(sLinkFile) >> "%VBS%"
echo oLink.TargetPath = "%LNK_TARGET%" >> "%VBS%"
if defined LNK_ARGS echo oLink.Arguments = %LNK_ARGS% >> "%VBS%"
echo oLink.WorkingDirectory = "%INSTALL_DIR%" >> "%VBS%"
echo oLink.Description = "PathoLab Pro {APP_SHORT_VER} Desktop" >> "%VBS%"
if exist "%INSTALL_DIR%\\icon.ico" echo oLink.IconLocation = "%INSTALL_DIR%\\icon.ico, 0" >> "%VBS%"
echo oLink.Save >> "%VBS%"
cscript //nologo "%VBS%"
del "%VBS%" 2>nul

echo PathoLab Pro {APP_SHORT_VER} installed/updated at %INSTALL_DIR%
if exist "%TARGET_EXE%" (
    start "" "%TARGET_EXE%"
) else (
    wscript.exe "%INSTALL_DIR%\\Launch_PathoLab.vbs"
)
exit /b 0
"""
with open("public/SETUP_PATHOLAB_PRO.bat", "w", encoding="ascii", newline="\r\n") as f:
    f.write(installer_bat_content.replace("\r\n", "\n"))

# 5. Rebuild public/PathoLab_Pro_Setup.exe (ONLY when 7z/7za is available so we never ship an unverified binary)
sfx_stub_path = "scripts/7zS.sfx"
install_vbs_path = "scripts/install.vbs"
launcher_exe_path = "public/PathoLabPro.exe"
setup_exe_path = "public/PathoLab_Pro_Setup.exe"
setup_exe_rebuilt = False

def ensure_seven_z():
    """Return a verified working 7z/7za executable path, auto-installing or repairing p7zip-full if missing/corrupted."""
    def _find_working():
        for name in ("7z", "7za"):
            path = shutil.which(name)
            if not path:
                continue
            try:
                chk = subprocess.run([path, "i"], capture_output=True, text=True, timeout=15)
                if chk.returncode == 0:
                    return path
                print(f"WARNING: {path} appears corrupted (exit {chk.returncode}). Will attempt auto-repair...")
            except Exception as exc:
                print(f"WARNING: Failed to execute {path} ({exc}). Will attempt auto-repair...")
        return None

    exe = _find_working()
    if exe:
        return exe

    apt = shutil.which("apt-get")
    if not apt:
        print("WARNING: apt-get not available; cannot auto-install p7zip-full.")
        return None

    print("Auto-installing/repairing p7zip-full (7z) so PathoLab_Pro_Setup.exe can be built cleanly...")
    prefix = []
    if hasattr(os, "geteuid") and os.geteuid() != 0 and shutil.which("sudo"):
        prefix = ["sudo"]

    env = os.environ.copy()
    env["DEBIAN_FRONTEND"] = "noninteractive"
    subprocess.run(prefix + [apt, "update", "-qq"], env=env, capture_output=True, text=True)
    res = subprocess.run(
        prefix + [apt, "install", "-y", "-qq", "--reinstall", "p7zip-full"],
        env=env,
        capture_output=True,
        text=True,
    )
    if res.returncode != 0:
        print("WARNING: Auto-install of p7zip-full failed:", res.stderr.strip() or res.stdout.strip())
        return None

    exe = _find_working()
    if exe:
        print(f"Successfully auto-installed & verified 7z binary: {exe}")
    return exe


seven_z = ensure_seven_z()
if seven_z and os.path.exists(sfx_stub_path) and os.path.exists(install_vbs_path) and os.path.exists(launcher_exe_path):
    with tempfile.TemporaryDirectory() as tmpdir:
        stage_dir = os.path.join(tmpdir, "stage")
        os.makedirs(stage_dir, exist_ok=True)
        shutil.copy2(launcher_exe_path, os.path.join(stage_dir, "PathoLabPro.exe"))
        shutil.copy2(pub_offline_path, os.path.join(stage_dir, offline_html_name))
        shutil.copy2("public/icon.ico", os.path.join(stage_dir, "icon.ico"))
        shutil.copy2(install_vbs_path, os.path.join(stage_dir, "install.vbs"))

        archive_7z = os.path.join(tmpdir, "payload.7z")
        cmd = [seven_z, "a", "-t7z", "-m0=lzma", "-mx=9", "-ms=on", archive_7z, "."]
        p7z = subprocess.run(cmd, cwd=stage_dir, capture_output=True, text=True)
        if p7z.returncode != 0:
            print("7z failed:", p7z.stdout, p7z.stderr)
            raise SystemExit(1)

        sfx_config = (
            ';!@Install@!UTF-8!\r\n'
            f'Title="PathoLab Pro {APP_SHORT_VER} - 1-Click Setup"\r\n'
            'Progress="yes"\r\n'
            'ExecuteFile="wscript.exe"\r\n'
            'ExecuteParameters="//B //Nologo install.vbs"\r\n'
            ';!@InstallEnd@!\r\n'
        ).encode("utf-8")

        with open(sfx_stub_path, "rb") as f_sfx, open(archive_7z, "rb") as f_7z, open(setup_exe_path, "wb") as f_out:
            f_out.write(f_sfx.read())
            f_out.write(sfx_config)
            f_out.write(f_7z.read())

    verify_7z = subprocess.run([seven_z, "t", setup_exe_path], capture_output=True, text=True)
    if verify_7z.returncode != 0:
        print("FATAL: Rebuilt Setup.exe failed 7z integrity test:", verify_7z.stdout, verify_7z.stderr)
        raise SystemExit(1)
    setup_exe_rebuilt = True
    print(f"Rebuilt & verified 1-Click Windows Setup.exe: {setup_exe_path} ({os.path.getsize(setup_exe_path)} bytes)")
else:
    print("WARNING: 7z/7za binary not found in PATH. Skipping Setup.exe repack (will NOT include stale Setup.exe inside updated ZIP).")

readme_update_note = (
    "१. १-क्लिक Setup.exe (सर्वात सोपा पर्याय):\n"
    "   - थेट 'PathoLab_Pro_Setup.exe' वर डबल-क्लिक करा.\n"
    "   - काही सेकंदांत जुने सॉफ्टवेअर v4.1.9 वर अपडेट होईल (जुना रुग्णांचा डेटा आणि बॅकअप १००% सुरक्षित राहतात)."
    if setup_exe_rebuilt
    else
    "१. १-क्लिक सुरक्षित अपडेट (SETUP_PATHOLAB_PRO.bat):\n"
    "   - ZIP फाईल Extract करून 'SETUP_PATHOLAB_PRO.bat' वर डबल-क्लिक करा.\n"
    "   - तुमचा जुना Profile आणि बॅकअप डेटा न हलवता नवीन v4.1.9 फाईल अपडेट होईल."
)

readme_content = f"""===============================================================
PathoLab Pro Desktop Edition ({APP_SHORT_VER}) - Windows 7/8/10/11
श्री समर्थ पॅथॉलॉजी लॅबोरेटरी व डायग्नोस्टिक सेंटर
===============================================================

कसे वापरावे / जुने सॉफ्टवेअर अपडेट कसे करावे (How to Install / Update):
{readme_update_note}

२. थेट ऑफलाइन सुरू करण्यासाठी:
   - 'PathoLabPro.exe' किंवा 'START_PATHOLAB_PRO.bat' वर डबल-क्लिक करा.
   - किंवा 'PathoLab_Pro_Offline.html' / 'PathoLab_Pro_Win7_Offline.html' थेट ब्राउझरमध्ये उघडा.

नवीन {APP_SHORT_VER} नियम व सुधारणा:
* Locked Core QR Payment Rules (src/core/qrPaymentPolicy.ts):
  - Net Payable (Bill Amount) डीफॉल्ट मोड: Paid / Unpaid बिलावर पूर्ण Bill Amount चा QR.
  - Partial Payment (Balance Due > 0 आणि Paid > 0) असल्यास डीफॉल्ट मोडमध्ये QR तयार होणार नाही.
  - गरज असल्यास Settings मध्ये optional 'Balance Due' मोड निवडता येईल.
  - Cancelled बिल, Rs.0 किंवा कोणताही हिशोब फरक (tally mismatch) असल्यास QR कायम बंद.
* CBC / Blood Group & ESR Screen Rs.90 टॅली दुरुस्ती व बिल ग्रुपिंग सुधारणा.
* GST सिंक, २-दशांश राउंडिंग, WhatsApp concession double-deduction दुरुस्ती, Cancel/Refund व Archive दुरुस्त्या.
* Bill No ओव्हरफ्लो आणि Footer ओव्हरलॅप लेआउट दुरुस्ती.
* १००% सुरक्षित अपडेट: जुने रिपोर्ट्स, बिले, पावत्या, बॅकअप आणि सेटिंग्ज बदललेले किंवा डिलीट केलेले नाहीत.
===============================================================
"""
with open("public/Readme_Installation.txt", "w", encoding="utf-8") as f:
    f.write(readme_content)

win7_readme_path = os.path.join("public", "win7-package", "README_मराठी.txt")
if os.path.exists(os.path.dirname(win7_readme_path)):
    with open(win7_readme_path, "w", encoding="utf-8") as f:
        f.write(readme_content)

# 6. Create PathoLab_Pro_Windows7_Setup.zip containing updated offline bundle + launcher + setup script
win7_zip_path = os.path.join("public", "PathoLab_Pro_Windows7_Setup.zip")
with zipfile.ZipFile(win7_zip_path, "w", zipfile.ZIP_DEFLATED) as z:
    if setup_exe_rebuilt:
        z.write(setup_exe_path, arcname="PathoLab_Pro_Setup.exe")
    if os.path.exists(launcher_exe_path):
        z.write(launcher_exe_path, arcname="PathoLabPro.exe")
    z.write(pub_offline_path, arcname=offline_html_name)
    z.write("public/Readme_Installation.txt", arcname="Readme_Installation.txt")
    z.write("public/START_PATHOLAB_PRO.bat", arcname="START_PATHOLAB_PRO.bat")
    z.write("public/SETUP_PATHOLAB_PRO.bat", arcname="SETUP_PATHOLAB_PRO.bat")
    if os.path.exists("public/icon.ico"):
        z.write("public/icon.ico", arcname="icon.ico")
print(f"Rebuilt Windows 7-11 Setup ZIP: {win7_zip_path} ({os.path.getsize(win7_zip_path)} bytes) [setup_exe_rebuilt={setup_exe_rebuilt}]")

# Sync updated public scripts/readme/win7-package into dist/ before copying into electron/renderer/
for fname in ("START_PATHOLAB_PRO.bat", "SETUP_PATHOLAB_PRO.bat", "Readme_Installation.txt"):
    src_p = os.path.join("public", fname)
    if os.path.exists(src_p):
        shutil.copy2(src_p, os.path.join(dist_dir, fname))
if os.path.exists("public/win7-package"):
    dist_win7_pkg = os.path.join(dist_dir, "win7-package")
    os.makedirs(dist_win7_pkg, exist_ok=True)
    for fname in os.listdir("public/win7-package"):
        src_p = os.path.join("public/win7-package", fname)
        if os.path.isfile(src_p):
            shutil.copy2(src_p, os.path.join(dist_win7_pkg, fname))

# 7. Sync clean dist -> electron/renderer/ (excluding heavy self-referential archives) and rebuild Electron Builder Kit ZIP
electron_renderer_dir = os.path.join("electron", "renderer")
if os.path.exists(electron_renderer_dir):
    shutil.rmtree(electron_renderer_dir)
os.makedirs(electron_renderer_dir, exist_ok=True)

SKIP_EXTENSIONS = (".exe", ".zip", ".pdf")
SKIP_DIRS = {"aistudio", "download-win7", "win7-package"}
for root_dir, dirs, files in os.walk(dist_dir):
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    rel_root = os.path.relpath(root_dir, dist_dir)
    dest_root = electron_renderer_dir if rel_root == "." else os.path.join(electron_renderer_dir, rel_root)
    os.makedirs(dest_root, exist_ok=True)
    for fname in files:
        if fname.lower().endswith(SKIP_EXTENSIONS):
            continue
        shutil.copy2(os.path.join(root_dir, fname), os.path.join(dest_root, fname))

electron_kit_zip = os.path.join("public", "PathoLab_Pro_Electron_Builder_Kit.zip")
with zipfile.ZipFile(electron_kit_zip, "w", zipfile.ZIP_DEFLATED) as z:
    for root_dir, dirs, files in os.walk("electron"):
        dirs[:] = [d for d in dirs if d not in ("node_modules", "dist-installer", ".git")]
        for fname in sorted(files):
            full_path = os.path.join(root_dir, fname)
            arc_name = os.path.relpath(full_path, ".").replace(os.sep, "/")
            z.write(full_path, arcname=arc_name)
    if os.path.exists("BUILD_WINDOWS_SETUP.bat"):
        z.write("BUILD_WINDOWS_SETUP.bat", arcname="BUILD_WINDOWS_SETUP.bat")
    wf_path = os.path.join(".github", "workflows", "build-windows-setup.yml")
    if os.path.exists(wf_path):
        z.write(wf_path, arcname=".github/workflows/build-windows-setup.yml")
print(f"Synced electron/renderer/ & rebuilt Electron Builder Kit ZIP: {electron_kit_zip} ({os.path.getsize(electron_kit_zip)} bytes)")

# 8. Rebuild PathoLab_Pro_ProgramFiles_Portable.zip preserving VBS scripts & updating v4.1.9 files
portable_zip_path = os.path.join("public", "PathoLab_Pro_ProgramFiles_Portable.zip")
preserved_entries = {}
if os.path.exists(portable_zip_path):
    with zipfile.ZipFile(portable_zip_path, "r") as z_old:
        for entry_name in (
            "PathoLab_Pro_ProgramFiles/Open_PathoLab_Pro.vbs",
            "PathoLab_Pro_ProgramFiles/Install_Desktop_Shortcut.vbs",
            "PathoLab_Pro_ProgramFiles/backups/README_BACKUP_HERE.txt",
            "PathoLab_Pro_ProgramFiles/README_MARATHI.txt",
        ):
            if entry_name in z_old.namelist():
                preserved_entries[entry_name] = z_old.read(entry_name)

with zipfile.ZipFile(portable_zip_path, "w", zipfile.ZIP_DEFLATED) as z:
    z.write(pub_offline_path, arcname="PathoLab_Pro_ProgramFiles/app/PathoLab_Pro_Offline.html")
    z.write(pub_offline_path, arcname="PathoLab_Pro_ProgramFiles/app/index.html")
    z.writestr(
        "PathoLab_Pro_ProgramFiles/app/app-manifest.json",
        json.dumps({"name": "PathoLab Pro", "version": APP_VERSION, "portableProgramFolder": True}, separators=(",", ":"))
    )
    if os.path.exists("public/icon.ico"):
        z.write("public/icon.ico", arcname="PathoLab_Pro_ProgramFiles/app/icon.ico")
    for k, data in preserved_entries.items():
        z.writestr(k, data)
print(f"Rebuilt Portable ProgramFiles ZIP: {portable_zip_path} ({os.path.getsize(portable_zip_path)} bytes)")

# 9. Update AI Studio Artifacts
artifact_dir = "/.aistudio/artifacts/brain/4f5fe39e-2447-4273-93ee-83e1242c0b2a"
os.makedirs(artifact_dir, exist_ok=True)
shutil.copy2(pub_offline_path, os.path.join(artifact_dir, "PathoLab_Pro.html"))
shutil.copy2(win7_zip_path, os.path.join(artifact_dir, "PathoLab_Pro_Windows7_Setup.zip"))
if setup_exe_rebuilt:
    shutil.copy2(setup_exe_path, os.path.join(artifact_dir, "PathoLab_Pro_Setup.exe"))

# Clean up temporary dist-offline folder
if os.path.exists(dist_offline_dir):
    shutil.rmtree(dist_offline_dir)

print(f"Updated all artifacts in: {artifact_dir}")
print(f"=== All Offline Bundles ({TITLE_BANNER}) Successfully Built & Verified [setup_exe_rebuilt={setup_exe_rebuilt}] ===")

