const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

const MONTH_FOLDERS = [
  '01_January',
  '02_February',
  '03_March',
  '04_April',
  '05_May',
  '06_June',
  '07_July',
  '08_August',
  '09_September',
  '10_October',
  '11_November',
  '12_December',
];

function buildLazyDateArchivePath(rootDir, dateStr, filename) {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())
    ? String(dateStr).trim()
    : new Date().toISOString().slice(0, 10);
  const year = cleanDate.slice(0, 4);
  const mIdx = Math.max(0, Math.min(11, parseInt(cleanDate.slice(5, 7), 10) - 1 || 0));
  const monthFolder = MONTH_FOLDERS[mIdx];
  const safeName = String(filename || 'PathoLab_Document.bin').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_');
  const dirPath = path.join(rootDir, year, monthFolder, cleanDate);
  return {
    dirPath,
    filePath: path.join(dirPath, safeName),
    relativePath: path.join(year, monthFolder, cleanDate, safeName),
  };
}

function writeFileAtomicSafe(targetFilePath, rawBytes) {
  const buf = Buffer.isBuffer(rawBytes) ? rawBytes : Buffer.from(rawBytes || []);
  if (!buf || buf.length === 0) {
    throw new Error('EMPTY_DOCUMENT_BUFFER');
  }
  const parentDir = path.dirname(targetFilePath);
  fs.mkdirSync(parentDir, { recursive: true });

  const tmpPath = `${targetFilePath}.tmp.${process.pid}.${Date.now()}`;
  const bakPath = `${targetFilePath}.bak.${process.pid}`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w');
    fs.writeSync(fd, buf, 0, buf.length, 0);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;

    const stat = fs.statSync(tmpPath);
    if (!stat || stat.size !== buf.length) {
      throw new Error('ATOMIC_TMP_SIZE_MISMATCH');
    }

    const hadExisting = fs.existsSync(targetFilePath);
    if (hadExisting) {
      fs.copyFileSync(targetFilePath, bakPath);
    }

    try {
      fs.renameSync(tmpPath, targetFilePath);
    } catch (renameErr) {
      if (hadExisting && !fs.existsSync(targetFilePath) && fs.existsSync(bakPath)) {
        fs.copyFileSync(bakPath, targetFilePath);
      }
      throw renameErr;
    }

    if (fs.existsSync(bakPath)) {
      try { fs.unlinkSync(bakPath); } catch {}
    }
    return { ok: true, filePath: targetFilePath, bytesWritten: buf.length };
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    if (fs.existsSync(tmpPath)) {
      try { fs.unlinkSync(tmpPath); } catch {}
    }
    throw err;
  }
}

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

function loadDesktopConfig() {
  const cfgPath = path.join(__dirname, 'desktop-config.json');
  try {
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    }
  } catch {
    // ignore malformed config
  }
  return {
    onlineApiBase: 'https://ais-pre-m4kvrp52clvqga3xdtqvma-751381105889.asia-east1.run.app',
    autoCheckUpdates: true,
    githubRepo: '',
    githubUpdateFeedUrl: '',
    preferFixedLoopbackPort: 45821,
  };
}

const config = loadDesktopConfig();
let mainWindow = null;
let staticServer = null;
let activeOrigin = '';

// Low-RAM (2 GB) & legacy Windows 7 GPU compatibility optimization before app.whenReady
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// Single instance lock so opening Desktop shortcut focuses running PathoLab Pro window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getVaultPaths() {
  const appDataDir = app.getPath('appData');
  const primaryDir = path.join(appDataDir, 'PathoLabProVault');
  const primaryFile = path.join(primaryDir, 'patholab-vault.json');
  const backupDir = path.join(primaryDir, 'backups');
  const mirrorFile = path.join(app.getPath('userData'), 'patholab-vault.json');
  return { primaryDir, primaryFile, backupDir, mirrorFile };
}

function readVaultFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || raw.trim().length < 2) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.entries && typeof parsed.entries === 'object') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function loadVaultFromDisk() {
  const { primaryFile, mirrorFile, backupDir } = getVaultPaths();
  let vault = readVaultFileSafe(primaryFile);
  if (!vault) {
    vault = readVaultFileSafe(mirrorFile);
  }
  if (!vault && fs.existsSync(backupDir)) {
    try {
      const snaps = fs
        .readdirSync(backupDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse();
      for (const name of snaps) {
        const candidate = readVaultFileSafe(path.join(backupDir, name));
        if (candidate) {
          vault = candidate;
          break;
        }
      }
    } catch {
      // ignore backup scan errors
    }
  }
  if (!vault) {
    return {
      schemaVersion: 1,
      meta: {
        lastAppVersion: app.getVersion(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      entries: {},
    };
  }
  return {
    schemaVersion: 1,
    meta: vault.meta && typeof vault.meta === 'object' ? vault.meta : {},
    entries: vault.entries && typeof vault.entries === 'object' ? vault.entries : {},
  };
}

function createVaultBackupSnapshot(label) {
  try {
    const { primaryFile, backupDir } = getVaultPaths();
    if (!fs.existsSync(primaryFile)) return { ok: false, reason: 'NO_VAULT' };
    fs.mkdirSync(backupDir, { recursive: true });
    const safeLabel = String(label || 'auto').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 48);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapPath = path.join(backupDir, `${safeLabel}-${stamp}.json`);
    const raw = fs.readFileSync(primaryFile);
    if (raw.length > 2) {
      writeFileAtomicSafe(snapPath, raw);
    }
    // IMMUTABLE RULE: Never auto-delete historical backup snapshots from PC disk.
    return { ok: true, snapPath };
  } catch (err) {
    return { ok: false, error: err?.message || 'BACKUP_FAILED' };
  }
}

function isProtectedNonEmptyKey(key) {
  return (
    key.endsWith('patholab_settings_v1') ||
    key.endsWith('patholab_tests_master_v1') ||
    key.endsWith('patholab_patient_reports_v1') ||
    key.endsWith('patholab_profile_packages_v1') ||
    key.endsWith('patholab_doctor_profiles_v1') ||
    key.endsWith('patholab_doctors_list_v1') ||
    key.endsWith('patholab_invoices_v1') ||
    key.endsWith('patholab_recycle_bin_v1') ||
    key.endsWith('patholab_rule_no_auto_delete_forever_v1')
  );
}

function isPersistableVaultKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (key.startsWith('patholab_corrupt_quarantine_')) return false;
  if (key === 'patholab_restore_wal_v1') return false;
  if (key === 'patholab_pre_restore_snapshot_fallback_v1') return false;
  return key.startsWith('patholab_') || key.includes('__patholab_');
}

function saveVaultToDisk(incomingEntries, options = {}) {
  const { primaryFile, mirrorFile } = getVaultPaths();
  const current = loadVaultFromDisk();
  const merged = { ...current.entries };
  const allowOverwriteEmpty = Boolean(options?.allowOverwriteEmpty);
  let changed = false;

  if (incomingEntries && typeof incomingEntries === 'object') {
    for (const [k, v] of Object.entries(incomingEntries)) {
      if (!isPersistableVaultKey(k) || typeof v !== 'string') continue;
      const existing = merged[k];
      // Anti-wipe guard: never replace non-empty saved data with empty arrays/objects during automatic sync
      if (
        !allowOverwriteEmpty &&
        typeof existing === 'string' &&
        existing.length > 10 &&
        (v === '' || v === '[]' || v === '{}') &&
        isProtectedNonEmptyKey(k)
      ) {
        continue;
      }
      // Never replace real reports with factory demo report automatically
      if (
        !allowOverwriteEmpty &&
        k.endsWith('patholab_patient_reports_v1') &&
        typeof existing === 'string' &&
        existing.length > 20 &&
        !existing.includes('rep-demo-001') &&
        v.includes('rep-demo-001')
      ) {
        continue;
      }
      if (merged[k] !== v) {
        merged[k] = v;
        changed = true;
      }
    }
  }

  // Permanently lock immutable basic build rule inside PC Disk Vault
  if (merged.patholab_rule_no_auto_delete_forever_v1 !== 'NEVER_DELETE_REPORTS_OR_BILLS_FOREVER') {
    merged.patholab_rule_no_auto_delete_forever_v1 = 'NEVER_DELETE_REPORTS_OR_BILLS_FOREVER';
    changed = true;
  }

  const curVer = app.getVersion();
  const prevVer = String(current.meta?.lastAppVersion || '');
  const versionChanged = Boolean(prevVer && prevVer !== curVer);
  if (versionChanged && Object.keys(current.entries).length > 0) {
    createVaultBackupSnapshot(`pre-upgrade-from-v${prevVer}`);
  }

  if (options?.createBackup && Object.keys(merged).length > 0) {
    createVaultBackupSnapshot(options?.backupLabel || `pre-update-v${curVer}`);
  }

  if (changed || versionChanged || !fs.existsSync(primaryFile)) {
    const nextPayload = {
      schemaVersion: 1,
      meta: {
        ...current.meta,
        lastAppVersion: curVer,
        updatedAt: new Date().toISOString(),
        keyCount: Object.keys(merged).length,
      },
      entries: merged,
    };
    const buf = Buffer.from(JSON.stringify(nextPayload), 'utf8');
    writeFileAtomicSafe(primaryFile, buf);
    try {
      writeFileAtomicSafe(mirrorFile, buf);
    } catch {
      // mirror is secondary best-effort
    }
    if (options?.createBackup && !changed) {
      createVaultBackupSnapshot(options?.backupLabel || `pre-update-v${curVer}`);
    }
  }

  return {
    ok: true,
    vaultPath: primaryFile,
    keyCount: Object.keys(merged).length,
    changed,
  };
}

function getVaultInfoSafe() {
  const { primaryFile, backupDir } = getVaultPaths();
  const vault = loadVaultFromDisk();
  let backupCount = 0;
  try {
    if (fs.existsSync(backupDir)) {
      backupCount = fs.readdirSync(backupDir).filter((f) => f.endsWith('.json')).length;
    }
  } catch {
    backupCount = 0;
  }
  return {
    ok: true,
    vaultPath: primaryFile,
    backupDir,
    backupCount,
    keyCount: Object.keys(vault.entries).length,
    lastAppVersion: vault.meta?.lastAppVersion || app.getVersion(),
    updatedAt: vault.meta?.updatedAt || null,
  };
}

function startRendererServer(preferredPort, retryCount = 0) {
  const rendererDir = path.join(__dirname, 'renderer');
  const FALLBACK_PORTS = [45821, 45822, 45823, 45824, 45825];
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(reqUrl);
      if (relPath === '/' || relPath === '') relPath = '/index.html';

      let filePath = path.join(rendererDir, relPath.replace(/^\/+/, ''));
      if (!filePath.startsWith(rendererDir)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rendererDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE' && preferredPort !== 0) {
        // During update restarts the previous instance may hold 45821 briefly; retry before switching port
        if (retryCount < 6 && preferredPort === (config.preferFixedLoopbackPort || 45821)) {
          setTimeout(() => {
            startRendererServer(preferredPort, retryCount + 1).then(resolve).catch(reject);
          }, 300);
          return;
        }
        const nextPort = FALLBACK_PORTS.find((p) => p > preferredPort) || 0;
        startRendererServer(nextPort, 0).then(resolve).catch(reject);
      } else {
        reject(err);
      }
    });

    server.listen(preferredPort, '127.0.0.1', () => {
      const addr = server.address();
      staticServer = server;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function createWindow() {
  Menu.setApplicationMenu(null);

  const iconPath = path.join(__dirname, 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 650,
    title: 'PathoLab Pro — Standalone Pathology Management Desktop',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL(activeOrigin);

  // Open safe print dialogs cleanly via Chromium native desktop print pipeline
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

let latestUpdateState = { status: 'idle', currentVersion: app.getVersion() };
let updateCheckTimer = null;
let isManualUpdateCheck = false;
let isUpdateDownloaded = false;

function sendUpdateStatus(payload) {
  latestUpdateState = {
    ...latestUpdateState,
    ...payload,
    currentVersion: app.getVersion(),
    updatedAt: Date.now(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('patholab:update-status', latestUpdateState);
  }
}

function getEffectiveUpdateFeedUrl() {
  const raw = String(config.githubUpdateFeedUrl || '').trim();
  if (raw && /^https?:\/\//i.test(raw)) {
    return raw.endsWith('/') ? raw : `${raw}/`;
  }
  const repo = String(config.githubRepo || '').trim().replace(/^\/+|\/+$/g, '');
  if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return `https://github.com/${repo}/releases/latest/download/`;
  }
  return '';
}

function summarizeUpdaterError(err) {
  const raw = String(err?.message || err || 'Update check error').replace(/\s+/g, ' ').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('404') || lower.includes('latest.yml') || lower.includes('authentication token')) {
    return 'GitHub Release (latest.yml) not found (404). Make sure the repository is Public and the latest release is published.';
  }
  if (
    lower.includes('err_cert_authority_invalid') ||
    lower.includes('err_cert_date_invalid') ||
    lower.includes('cert_has_expired') ||
    lower.includes('unable to verify') ||
    lower.includes('certificate')
  ) {
    return 'Windows 7 SSL certificate or PC Date/Time blocked HTTPS auto-update. Check PC Date/Time or download the latest Windows Setup ZIP manually from GitHub Releases.';
  }
  if (
    lower.includes('enotfound') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout')
  ) {
    return 'Could not reach GitHub update server. Please check your internet connection.';
  }
  const clean = raw.split(/Headers:|"content-security-policy"/i)[0].trim();
  return clean.length > 180 ? `${clean.slice(0, 180)}…` : clean || 'Update check error';
}

function runSilentUpdateCheck() {
  if (!autoUpdater || !app.isPackaged || isUpdateDownloaded) return;
  autoUpdater.checkForUpdates().catch(() => {});
}

function initAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;

  const feedUrl = getEffectiveUpdateFeedUrl();
  if (feedUrl) {
    try {
      autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
    } catch {
      // fall back to resources/app-update.yml baked by electron-builder
    }
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // Ask user first so mid-work patient entries are never interrupted
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ status: 'checking', manual: isManualUpdateCheck, percent: 0, error: undefined });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({
      status: 'available',
      version: info?.version,
      manual: isManualUpdateCheck,
      percent: 0,
      error: undefined,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    const pct = Math.min(100, Math.max(0, Math.round(Number(progress?.percent || 0))));
    sendUpdateStatus({
      status: 'downloading',
      percent: pct,
      manual: isManualUpdateCheck,
      bytesPerSecond: progress?.bytesPerSecond,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendUpdateStatus({
      status: 'up-to-date',
      version: info?.version || app.getVersion(),
      manual: isManualUpdateCheck,
      percent: 100,
      error: undefined,
    });
    isManualUpdateCheck = false;
  });

  autoUpdater.on('update-downloaded', async (info) => {
    isUpdateDownloaded = true;
    sendUpdateStatus({
      status: 'downloaded',
      version: info?.version,
      manual: isManualUpdateCheck,
      percent: 100,
      error: undefined,
    });
    isManualUpdateCheck = false;

    // Show native OS dialog only if the app window is hidden/minimized (otherwise React modal handles it cleanly)
    if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
      const choice = await dialog.showMessageBox({
        type: 'info',
        buttons: ['Update & Restart Now', 'Later (Keep Working)'],
        defaultId: 0,
        cancelId: 1,
        title: 'PathoLab Pro Update Ready',
        message: `New version ${info?.version || ''} downloaded!`,
        detail: 'All patient records, reports, billing, and lab settings remain 100% preserved. Restart now to apply the update?',
      });
      if (choice.response === 0) {
        autoUpdater.quitAndInstall(false, true);
      }
    }
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({
      status: 'error',
      manual: isManualUpdateCheck,
      message: summarizeUpdaterError(err),
    });
    isManualUpdateCheck = false;
  });

  if (config.autoCheckUpdates !== false) {
    setTimeout(runSilentUpdateCheck, 8000);
    if (updateCheckTimer) clearInterval(updateCheckTimer);
    // Automatically poll every 30 minutes so all running PCs receive GitHub pushes automatically
    updateCheckTimer = setInterval(runSilentUpdateCheck, 30 * 60 * 1000);
  }
}

ipcMain.on('patholab:get-api-base', (event) => {
  event.returnValue = config.onlineApiBase;
});

ipcMain.on('patholab:get-update-feed', (event) => {
  event.returnValue = getEffectiveUpdateFeedUrl();
});

ipcMain.handle('patholab:get-version', () => app.getVersion());

ipcMain.handle('patholab:get-update-status', () => latestUpdateState);

ipcMain.handle('patholab:check-updates', async () => {
  if (!autoUpdater || !app.isPackaged) {
    return { status: 'unpackaged', currentVersion: app.getVersion() };
  }
  if (isUpdateDownloaded) {
    sendUpdateStatus({ status: 'downloaded', manual: true, percent: 100 });
    return { status: 'downloaded', version: latestUpdateState.version, currentVersion: app.getVersion() };
  }
  isManualUpdateCheck = true;
  try {
    const result = await autoUpdater.checkForUpdates();
    const remoteVer = result?.updateInfo?.version;
    const isNewer = Boolean(remoteVer && remoteVer !== app.getVersion());
    return {
      status: isNewer ? 'available' : 'up-to-date',
      version: remoteVer || app.getVersion(),
      currentVersion: app.getVersion(),
    };
  } catch (err) {
    isManualUpdateCheck = false;
    return {
      status: 'error',
      currentVersion: app.getVersion(),
      message: summarizeUpdaterError(err),
    };
  }
});

ipcMain.handle('patholab:install-update', () => {
  if (autoUpdater && app.isPackaged) {
    createVaultBackupSnapshot(`pre-update-v${app.getVersion()}`);
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return true;
  }
  return false;
});

ipcMain.on('patholab:load-vault-sync', (event) => {
  try {
    const vault = loadVaultFromDisk();
    const prevVer = String(vault.meta?.lastAppVersion || '');
    const curVer = app.getVersion();
    if (prevVer && prevVer !== curVer && Object.keys(vault.entries).length > 0) {
      createVaultBackupSnapshot(`pre-upgrade-from-v${prevVer}`);
    }
    event.returnValue = {
      ok: true,
      entries: vault.entries,
      meta: vault.meta,
      vaultPath: getVaultPaths().primaryFile,
    };
  } catch (err) {
    event.returnValue = { ok: false, entries: {}, error: err?.message || 'VAULT_READ_FAILED' };
  }
});

ipcMain.handle('patholab:save-vault', (_event, payload) => {
  try {
    const entries = payload && typeof payload === 'object' && payload.entries ? payload.entries : payload;
    const options = payload && typeof payload === 'object' && payload.options ? payload.options : {};
    return saveVaultToDisk(entries, options);
  } catch (err) {
    return { ok: false, error: err?.message || 'VAULT_SAVE_FAILED' };
  }
});

ipcMain.on('patholab:flush-vault-sync', (event, payload) => {
  try {
    const entries = payload && typeof payload === 'object' && payload.entries ? payload.entries : payload;
    const options = payload && typeof payload === 'object' && payload.options ? payload.options : {};
    event.returnValue = saveVaultToDisk(entries, options);
  } catch (err) {
    event.returnValue = { ok: false, error: err?.message || 'VAULT_FLUSH_FAILED' };
  }
});

ipcMain.handle('patholab:get-vault-info', () => {
  try {
    return getVaultInfoSafe();
  } catch (err) {
    return { ok: false, error: err?.message || 'VAULT_INFO_FAILED' };
  }
});

ipcMain.handle('patholab:set-auto-check-updates', (_event, enabled) => {
  const next = Boolean(enabled);
  config.autoCheckUpdates = next;
  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
    updateCheckTimer = null;
  }
  if (next && autoUpdater && app.isPackaged) {
    updateCheckTimer = setInterval(runSilentUpdateCheck, 30 * 60 * 1000);
  }
  return { ok: true, enabled: next };
});

ipcMain.handle('patholab:print-to-pdf', async (_event, options = {}) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { canceled: true, error: 'Window not available' };
  }
  const safeName = String(options?.defaultFilename || 'PathoLab_Report.pdf').replace(/[<>:"/\\|?*]+/g, '_');
  const saveResult = await dialog.showSaveDialog(mainWindow, {
    title: 'Save Vector PDF Report',
    defaultPath: safeName,
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
  });
  if (saveResult.canceled || !saveResult.filePath) {
    return { canceled: true };
  }
  try {
    const pdfBuffer = await mainWindow.webContents.printToPDF({
      printBackground: true,
      pageSize: options?.pageSize === 'A5' ? 'A5' : 'A4',
      landscape: Boolean(options?.landscape),
      margins: { marginType: 'default' },
    });
    writeFileAtomicSafe(saveResult.filePath, pdfBuffer);
    return { canceled: false, filePath: saveResult.filePath, bytesWritten: pdfBuffer.length };
  } catch (err) {
    return { canceled: false, error: err?.message || 'PDF generation error' };
  }
});

ipcMain.handle('patholab:select-archive-folder', async () => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { canceled: true };
  }
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Select PathoLab Pro Auto-Save Root Archive Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
    return { canceled: true };
  }
  return { canceled: false, folderPath: res.filePaths[0] };
});

ipcMain.handle('patholab:save-document-atomic', async (_event, payload = {}) => {
  try {
    const rootDir =
      String(payload?.rootFolder || '').trim() ||
      path.join(app.getPath('documents'), 'PathoLab Pro Archive');
    const bytes = payload?.dataBytes;
    if (!bytes || (bytes.length || bytes.byteLength || 0) === 0) {
      return { ok: false, error: 'EMPTY_DOCUMENT_BYTES' };
    }
    const { filePath, relativePath } = buildLazyDateArchivePath(rootDir, payload?.dateStr, payload?.filename);
    const result = writeFileAtomicSafe(filePath, Buffer.from(bytes));
    return { ...result, relativePath, rootFolder: rootDir };
  } catch (err) {
    return { ok: false, error: err?.message || 'ATOMIC_SAVE_FAILED' };
  }
});

ipcMain.handle('patholab:open-archive-folder', async (_event, folderPath) => {
  const target =
    String(folderPath || '').trim() ||
    path.join(app.getPath('documents'), 'PathoLab Pro Archive');
  if (fs.existsSync(target)) {
    await shell.openPath(target);
    return { ok: true, opened: target };
  }
  await shell.openPath(app.getPath('documents'));
  return { ok: true, opened: app.getPath('documents'), note: 'Archive folder not yet created (Option A lazy creation)' };
});

app.whenReady().then(async () => {
  activeOrigin = await startRendererServer(config.preferFixedLoopbackPort || 45821);
  createWindow();
  initAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  try {
    createVaultBackupSnapshot(`session-exit-v${app.getVersion()}`);
  } catch {
    // non-fatal
  }
});

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch {}
  }
  if (process.platform !== 'darwin') app.quit();
});
