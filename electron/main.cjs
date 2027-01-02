const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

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

function buildLazyDateArchivePath(rootDir, dateStr, filename, categoryFolder) {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || '').trim())
    ? String(dateStr).trim()
    : new Date().toISOString().slice(0, 10);
  const year = cleanDate.slice(0, 4);
  const mIdx = Math.max(0, Math.min(11, parseInt(cleanDate.slice(5, 7), 10) - 1 || 0));
  const monthFolder = MONTH_FOLDERS[mIdx];
  const safeName = String(filename || 'PathoLab_Document.bin').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_');
  const safeCategory =
    categoryFolder === 'Reports' || categoryFolder === 'Bills' ? categoryFolder : '';
  const segments = safeCategory
    ? [safeCategory, year, monthFolder, cleanDate]
    : [year, monthFolder, cleanDate];
  const dirPath = path.join(rootDir, ...segments);
  return {
    dirPath,
    filePath: path.join(dirPath, safeName),
    relativePath: path.join(...segments, safeName),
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

function sendStorageAlertToWindow(payload) {
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('patholab:storage-alert', {
        ...payload,
        timestamp: new Date().toISOString(),
      });
    }
  } catch {
    // ignore IPC send error during shutdown
  }
}

function getFallbackPointerFile() {
  return path.join(app.getPath('userData'), 'fallback-vault-path.txt');
}

function readRememberedFallbackVaultFile() {
  try {
    const ptr = getFallbackPointerFile();
    if (!fs.existsSync(ptr)) return '';
    return String(fs.readFileSync(ptr, 'utf8')).trim();
  } catch {
    return '';
  }
}

function rememberFallbackVaultFile(filePath) {
  try {
    fs.writeFileSync(getFallbackPointerFile(), String(filePath || ''), 'utf8');
  } catch {
    // best-effort pointer persistence
  }
}

function findAlternateWritableVaultDrive(primaryRoot, payloadBytes) {
  if (process.platform !== 'win32') return null;
  const primaryDrive = String(primaryRoot || '').slice(0, 2).toUpperCase();
  const minProbeSize = Math.max(payloadBytes || 0, 1024);
  for (let code = 68; code <= 90; code++) {
    // D: through Z:
    const letter = `${String.fromCharCode(code)}:`;
    if (letter === primaryDrive) continue;
    const root = `${letter}\\`;
    try {
      if (!fs.existsSync(root)) continue;
      const candidateDir = path.join(root, 'PathoLabProVault');
      fs.mkdirSync(candidateDir, { recursive: true });
      const probePath = path.join(candidateDir, '.space-probe.tmp');
      fs.writeFileSync(probePath, Buffer.alloc(Math.min(minProbeSize, 65536)));
      fs.unlinkSync(probePath);
      return { drive: letter, dir: candidateDir, file: path.join(candidateDir, 'patholab-vault.json') };
    } catch {
      // skip read-only, full, optical, or disconnected drives
    }
  }
  return null;
}

function loadVaultFromDisk() {
  const { primaryFile, mirrorFile, backupDir } = getVaultPaths();
  let vault = readVaultFileSafe(primaryFile);
  if (!vault) {
    vault = readVaultFileSafe(mirrorFile);
  }
  if (!vault) {
    const remembered = readRememberedFallbackVaultFile();
    if (remembered) {
      vault = readVaultFileSafe(remembered);
    }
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

let cachedVaultState = null;

function saveVaultToDisk(incomingEntries, options = {}) {
  const { primaryFile, mirrorFile } = getVaultPaths();
  const current =
    cachedVaultState && cachedVaultState.vaultPath === primaryFile
      ? cachedVaultState
      : loadVaultFromDisk();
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

  let activeVaultPath = primaryFile;
  let usedFallbackDrive = '';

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
    try {
      writeFileAtomicSafe(primaryFile, buf);
      try {
        writeFileAtomicSafe(mirrorFile, buf);
      } catch {
        // mirror is secondary best-effort
      }
    } catch (primaryErr) {
      // Primary drive failed (e.g. C: full / permission error) — automatically try another drive (D:, E:, etc.)
      const alt = findAlternateWritableVaultDrive(primaryFile, buf.length);
      if (alt) {
        try {
          writeFileAtomicSafe(alt.file, buf);
          rememberFallbackVaultFile(alt.file);
          activeVaultPath = alt.file;
          usedFallbackDrive = alt.drive;
          sendStorageAlertToWindow({
            severity: 'warning',
            code: 'VAULT_SAVED_TO_ALT_DRIVE',
            fallbackDrive: alt.drive,
            fallbackPath: alt.file,
            messageMr: `मुख्य ड्राईव्हवर जागा कमी पडली किंवा सेव्ह फेल झाले — तुमचा सर्व डेटा सुरक्षितपणे ${alt.drive} ड्राईव्हवर सेव्ह करण्यात आला आहे.`,
            messageEn: `Primary drive save failed or low disk space — all data was safely saved to drive ${alt.drive}.`,
          });
        } catch (altErr) {
          sendStorageAlertToWindow({
            severity: 'error',
            code: 'VAULT_ALL_DRIVES_FAILED',
            messageMr: `मुख्य व इतर ड्राईव्हवर डेटा सेव्ह करता आला नाही (${String(altErr?.message || primaryErr?.message || 'Disk error').slice(0, 80)}). कृपया तात्काळ बॅकअप डाउनलोड करा.`,
            messageEn: `Failed to save vault on primary and alternate drives: ${String(altErr?.message || primaryErr?.message || 'Disk error').slice(0, 80)}`,
          });
          throw altErr;
        }
      } else {
        sendStorageAlertToWindow({
          severity: 'error',
          code: 'VAULT_PRIMARY_SAVE_FAILED',
          messageMr: `डेटा सेव्ह फेल झाले आणि इतर रिकामा ड्राईव्ह सापडला नाही (${String(primaryErr?.message || 'Disk full').slice(0, 80)}). कृपया ड्राईव्हमध्ये जागा मोकळी करा व बॅकअप घ्या.`,
          messageEn: `Vault save failed and no writable alternate drive was found: ${String(primaryErr?.message || 'Disk full').slice(0, 80)}`,
        });
        throw primaryErr;
      }
    }
    if (options?.createBackup && !changed) {
      createVaultBackupSnapshot(options?.backupLabel || `pre-update-v${curVer}`);
    }
  }

  cachedVaultState = {
    entries: merged,
    meta: {
      ...current.meta,
      lastAppVersion: curVer,
      updatedAt: new Date().toISOString(),
      keyCount: Object.keys(merged).length,
    },
    vaultPath: activeVaultPath,
  };

  return {
    ok: true,
    vaultPath: activeVaultPath,
    usedFallbackDrive: usedFallbackDrive || undefined,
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
        // Never serve index.html for missing JS/CSS/font/image assets (causes broken lazy imports like PrintableInvoice)
        const reqExt = path.extname(relPath).toLowerCase();
        if (
          relPath.startsWith('/assets/') ||
          (reqExt && reqExt !== '.html')
        ) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
          return res.end('Asset not found');
        }
        filePath = path.join(rendererDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' || relPath === '/sw.js' || relPath === '/registerSW.js'
          ? 'no-cache, no-store, must-revalidate'
          : 'no-cache',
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

  // After an auto-update on fixed loopback port 45821, clear ONLY stale serviceworker & cachestorage
  // (NEVER touch localStorage, IndexedDB, cookies, or any patient/lab data!)
  try {
    const markerFile = path.join(app.getPath('userData'), 'last-renderer-version.txt');
    const curVer = app.getVersion();
    const prevVer = fs.existsSync(markerFile) ? fs.readFileSync(markerFile, 'utf8').trim() : '';
    if (prevVer !== curVer) {
      const ses = mainWindow.webContents.session;
      ses
        .clearStorageData({ storages: ['serviceworkers', 'cachestorage'] })
        .then(() => ses.clearCache())
        .catch(() => {})
        .finally(() => {
          try { fs.writeFileSync(markerFile, curVer, 'utf8'); } catch {}
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.loadURL(activeOrigin);
          }
        });
    } else {
      mainWindow.loadURL(activeOrigin);
    }
  } catch {
    mainWindow.loadURL(activeOrigin);
  }

  // Allow safe external WhatsApp links to launch WhatsApp Desktop / Browser cleanly while blocking unsafe popups
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Safe recovery if renderer ever stalls offline (prevents endless hang while preserving all disk-vault data)
  mainWindow.on('unresponsive', () => {
    try {
      sendStorageAlertToWindow({
        severity: 'warning',
        code: 'RENDERER_UNRESPONSIVE_RECOVERED',
        messageMr: 'ॲप काही क्षण अडकले होते — सर्व सेव्ह डेटा सुरक्षित आहे. कृपया थोडा वेळ थांबा किंवा ॲप रीलोड करा.',
        messageEn: 'The app briefly stopped responding — all saved data is safe.',
      });
    } catch {
      // non-fatal
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details && details.reason !== 'clean-exit' && mainWindow && !mainWindow.isDestroyed()) {
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(activeOrigin);
        }
      }, 600);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    if (u.protocol === 'whatsapp:') return true;
    if (u.protocol === 'https:') {
      const h = u.hostname.toLowerCase();
      return (
        h === 'api.whatsapp.com' ||
        h === 'wa.me' ||
        h === 'web.whatsapp.com' ||
        h === 'github.com'
      );
    }
    return false;
  } catch {
    return false;
  }
}

function getEffectiveRepoSlug() {
  const repo = String(config.githubRepo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    return repo;
  }
  return '1988pravinpawar-ship-it/Patholab--pro';
}

function getLatestReleasesPageUrl() {
  return `https://github.com/${getEffectiveRepoSlug()}/releases/latest`;
}

function compareSemverSimple(a, b) {
  const parse = (v) =>
    String(v || '')
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function isAllowedGithubUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'api.github.com' ||
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function httpsGetFollowRedirects(url, options = {}, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects < 0) {
      return reject(new Error('Too many redirects from GitHub update server.'));
    }
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return reject(new Error('Invalid update URL.'));
    }
    const client = parsed.protocol === 'http:' ? http : https;
    const reqTimeoutMs = options.timeoutMs || 120000;
    const req = client.get(
      parsed,
      {
        headers: {
          'User-Agent': `PathoLab-Pro-Updater/${app.getVersion()}`,
          Accept: options.accept || '*/*',
          ...(options.headers || {}),
        },
        timeout: reqTimeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, parsed).toString();
          if (!isAllowedGithubUrl(nextUrl)) {
            return reject(new Error('Blocked redirect to non-GitHub host.'));
          }
          return resolve(httpsGetFollowRedirects(nextUrl, options, maxRedirects - 1));
        }
        resolve(res);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('ETIMEDOUT: GitHub update server timed out.'));
    });
    req.on('error', reject);
  });
}

let latestUpdateState = {
  status: 'idle',
  currentVersion: app.getVersion(),
  releasePageUrl: getLatestReleasesPageUrl(),
};
let updateCheckTimer = null;
let isManualUpdateCheck = false;
let isUpdateDownloaded = false;
let fallbackExePath = '';
let isFallbackChecking = false;
let isFallbackDownloading = false;
let isHandlingAutoUpdaterError = false;

function sendUpdateStatus(payload) {
  latestUpdateState = {
    ...latestUpdateState,
    releasePageUrl: payload?.releasePageUrl || latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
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
  const repo = getEffectiveRepoSlug();
  return `https://github.com/${repo}/releases/latest/download/`;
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
    lower.includes('certificate') ||
    lower.includes('ssl') ||
    lower.includes('tls')
  ) {
    return 'Windows 7 SSL certificate or PC Date/Time blocked HTTPS auto-update. Check PC Date/Time or open the GitHub Releases page below to download the latest installer.';
  }
  if (
    lower.includes('enotfound') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('timed out')
  ) {
    return 'Could not reach GitHub update server. Please check your internet connection.';
  }
  if (lower.includes('403') || lower.includes('rate limit')) {
    return 'GitHub rate limit reached (403). Please try again in a few minutes or open GitHub Releases below.';
  }
  const clean = raw.split(/Headers:|"content-security-policy"/i)[0].trim();
  return clean.length > 180 ? `${clean.slice(0, 180)}…` : clean || 'Update check error';
}

function safeLaunchFallbackInstaller(exePath) {
  if (!exePath || !fs.existsSync(exePath)) return false;
  createVaultBackupSnapshot(`pre-update-v${app.getVersion()}`);
  try {
    const child = spawn(exePath, ['/S', '--updated'], {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    setTimeout(() => app.quit(), 400);
    return true;
  } catch (err) {
    sendUpdateStatus({
      status: 'error',
      manual: true,
      message: summarizeUpdaterError(err),
      downloadUrl: latestUpdateState.downloadUrl,
      releasePageUrl: latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
    });
    return false;
  }
}

async function promptMinimizedUpdateReady(version) {
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
    const choice = await dialog.showMessageBox({
      type: 'info',
      buttons: ['Update & Restart Now', 'Later (Keep Working)'],
      defaultId: 0,
      cancelId: 1,
      title: 'PathoLab Pro Update Ready',
      message: `New version ${version || ''} downloaded!`,
      detail: 'All patient records, reports, billing, and lab settings remain 100% preserved. Restart now to apply the update?',
    });
    if (choice.response === 0) {
      createVaultBackupSnapshot(`pre-update-v${app.getVersion()}`);
      if (fallbackExePath && fs.existsSync(fallbackExePath)) {
        safeLaunchFallbackInstaller(fallbackExePath);
      } else if (autoUpdater) {
        autoUpdater.quitAndInstall(false, true);
      }
    }
  }
}

function verifyExeFileHeader(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, header, 0, 2, 0);
    return bytesRead === 2 && header[0] === 0x4d && header[1] === 0x5a; // 'MZ'
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function downloadSingleAttempt(assetUrl, tmpPath, version, manual, attempt, maxAttempts) {
  return new Promise((resolve, reject) => {
    let existingBytes = 0;
    try {
      if (fs.existsSync(tmpPath)) {
        existingBytes = fs.statSync(tmpPath).size || 0;
      }
    } catch {
      existingBytes = 0;
    }

    const reqHeaders = { Accept: 'application/octet-stream' };
    if (existingBytes > 0) {
      reqHeaders.Range = `bytes=${existingBytes}-`;
    }

    let settled = false;
    let stallTimer = null;
    let activeRes = null;
    let activeStream = null;

    const clearStallTimer = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
    };

    const fail = (err, resetPartial = false) => {
      if (settled) return;
      settled = true;
      clearStallTimer();
      try { if (activeStream) activeStream.destroy(); } catch {}
      try { if (activeRes) activeRes.destroy(); } catch {}
      if (resetPartial) {
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
      }
      reject(err instanceof Error ? err : new Error(String(err || 'Download failed')));
    };

    const resetStallTimer = () => {
      clearStallTimer();
      // 120 seconds of NO incoming bytes before considering the download stalled
      stallTimer = setTimeout(() => {
        fail(new Error('ETIMEDOUT: Download stalled (no data received for 120s).'), false);
      }, 120000);
    };

    resetStallTimer();
    httpsGetFollowRedirects(assetUrl, {
      accept: 'application/octet-stream',
      headers: reqHeaders,
      timeoutMs: 120000,
    })
      .then((res) => {
        activeRes = res;
        const status = res.statusCode || 0;

        if (status === 416 && existingBytes > 0) {
          // Partial file size exceeds/matches remote; check if it's already a complete valid EXE
          res.resume();
          clearStallTimer();
          if (verifyExeFileHeader(tmpPath) && existingBytes >= 1024 * 100) {
            settled = true;
            return resolve({ ok: true, size: existingBytes });
          }
          return fail(new Error('Partial download mismatched remote file; retrying cleanly.'), true);
        }

        if (status >= 400) {
          res.resume();
          return fail(new Error(`HTTP ${status} downloading setup installer.`), status === 404);
        }

        const isResumed = status === 206 && existingBytes > 0;
        const startOffset = isResumed ? existingBytes : 0;
        let expectedTotal = 0;
        const contentRange = String(res.headers['content-range'] || '');
        const rangeMatch = contentRange.match(/\/(\d+)$/);
        if (rangeMatch && rangeMatch[1]) {
          expectedTotal = parseInt(rangeMatch[1], 10) || 0;
        } else {
          const contentLen = parseInt(res.headers['content-length'] || '0', 10) || 0;
          expectedTotal = contentLen > 0 ? startOffset + contentLen : 0;
        }

        let received = startOffset;
        let sessionBytes = 0;
        let lastPct = -1;
        let lastEmitAt = 0;
        const startTime = Date.now();
        const fileStream = fs.createWriteStream(tmpPath, { flags: isResumed ? 'a' : 'w' });
        activeStream = fileStream;

        res.on('data', (chunk) => {
          resetStallTimer();
          received += chunk.length;
          sessionBytes += chunk.length;
          const now = Date.now();
          const pct = expectedTotal > 0 ? Math.min(99, Math.max(0, Math.round((received / expectedTotal) * 100))) : 0;
          if (pct !== lastPct || now - lastEmitAt > 1200) {
            lastPct = pct;
            lastEmitAt = now;
            const elapsedSec = Math.max(0.2, (now - startTime) / 1000);
            sendUpdateStatus({
              status: 'downloading',
              version,
              percent: pct,
              manual,
              downloadUrl: assetUrl,
              bytesPerSecond: Math.round(sessionBytes / elapsedSec),
              transferredBytes: received,
              totalBytes: expectedTotal || undefined,
              attempt: attempt > 1 ? attempt : undefined,
              maxAttempts: attempt > 1 ? maxAttempts : undefined,
            });
          }
        });

        fileStream.on('finish', () => {
          fileStream.close(() => {
            if (settled) return;
            clearStallTimer();
            try {
              const stat = fs.statSync(tmpPath);
              if (!stat || stat.size < 1024 * 100) {
                return fail(new Error('Downloaded installer file appears incomplete.'), true);
              }
              if (expectedTotal > 0 && stat.size < expectedTotal) {
                return fail(new Error(`Download ended early (${stat.size}/${expectedTotal} bytes).`), false);
              }
              if (!verifyExeFileHeader(tmpPath)) {
                return fail(new Error('Downloaded file is not a valid Windows EXE installer.'), true);
              }
              settled = true;
              resolve({ ok: true, size: stat.size });
            } catch (statErr) {
              fail(statErr, false);
            }
          });
        });

        fileStream.on('error', (err) => {
          fail(err?.message || 'Disk write error during update download.', false);
        });

        res.on('error', (err) => {
          fail(err?.message || 'Network interrupted during update download.', false);
        });

        res.pipe(fileStream);
      })
      .catch((err) => {
        fail(err, false);
      });
  });
}

function downloadFallbackExeWithProgress(assetUrl, assetName, version, manual) {
  if (isFallbackDownloading) return Promise.resolve({ ok: false, inProgress: true });
  if (!isAllowedGithubUrl(assetUrl)) {
    return Promise.resolve({ ok: false, error: 'Blocked non-GitHub download URL.' });
  }
  isFallbackDownloading = true;
  const safeName = String(assetName || `PathoLab_Pro_Setup_${version || 'latest'}.exe`).replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_');
  const destPath = path.join(app.getPath('temp'), safeName);
  const tmpPath = `${destPath}.part`;
  const maxAttempts = 3;

  return (async () => {
    let lastError = 'Could not download setup installer.';
    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await downloadSingleAttempt(assetUrl, tmpPath, version, manual, attempt, maxAttempts);
          if (fs.existsSync(destPath)) {
            try { fs.unlinkSync(destPath); } catch {}
          }
          fs.renameSync(tmpPath, destPath);
          fallbackExePath = destPath;
          isUpdateDownloaded = true;
          sendUpdateStatus({
            status: 'downloaded',
            version,
            manual,
            percent: 100,
            downloadUrl: assetUrl,
            attempt: undefined,
            maxAttempts: undefined,
            error: undefined,
          });
          promptMinimizedUpdateReady(version).catch(() => {});
          return { ok: true, exePath: destPath };
        } catch (err) {
          lastError = err?.message || 'Network interrupted during update download.';
          if (attempt < maxAttempts) {
            const delayMs = attempt === 1 ? 1500 : 3500;
            sendUpdateStatus({
              status: 'downloading',
              version,
              manual,
              downloadUrl: assetUrl,
              attempt: attempt + 1,
              maxAttempts,
              message: `Retrying download (${attempt + 1}/${maxAttempts})…`,
            });
            await new Promise((r) => setTimeout(r, delayMs));
          }
        }
      }
      sendUpdateStatus({
        status: 'error',
        version,
        manual,
        message: summarizeUpdaterError(lastError),
        downloadUrl: assetUrl,
        releasePageUrl: latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
      });
      return { ok: false, error: lastError };
    } finally {
      isFallbackDownloading = false;
    }
  })();
}

async function checkGithubReleaseApiFallback(manual = false) {
  if (isFallbackChecking) {
    return { status: 'checking', currentVersion: app.getVersion(), releasePageUrl: getLatestReleasesPageUrl() };
  }
  if (isUpdateDownloaded) {
    return {
      status: 'downloaded',
      version: latestUpdateState.version,
      currentVersion: app.getVersion(),
      downloadUrl: latestUpdateState.downloadUrl,
      releasePageUrl: latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
    };
  }
  isFallbackChecking = true;
  const repo = getEffectiveRepoSlug();
  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest?t=${Date.now()}`;
  const releasePageFallback = getLatestReleasesPageUrl();

  try {
    const res = await httpsGetFollowRedirects(apiUrl, {
      accept: 'application/vnd.github+json',
      timeoutMs: 15000,
    });
    const status = res.statusCode || 0;
    const chunks = [];
    await new Promise((resolve, reject) => {
      res.on('data', (c) => chunks.push(c));
      res.on('end', resolve);
      res.on('error', reject);
    });
    if (status === 404) {
      sendUpdateStatus({
        status: 'up-to-date',
        version: app.getVersion(),
        manual,
        percent: 100,
        error: undefined,
      });
      return {
        status: 'up-to-date',
        version: app.getVersion(),
        currentVersion: app.getVersion(),
      };
    }
    if (status < 200 || status >= 300) {
      throw new Error(`HTTP ${status} from GitHub Releases API.`);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const remoteVer = String(data?.tag_name || '').replace(/^v/i, '').trim();
    const releasePageUrl = String(data?.html_url || releasePageFallback);
    const releasedAt = String(data?.published_at || '').slice(0, 10) || undefined;
    const rawBody = String(data?.body || data?.name || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, 1200);
    const notes = rawBody || undefined;
    const assets = Array.isArray(data?.assets) ? data.assets : [];
    const exeAsset =
      assets.find((a) => /patholab.*setup.*\.exe$/i.test(String(a?.name || ''))) ||
      assets.find((a) => String(a?.name || '').toLowerCase().endsWith('.exe'));
    const downloadUrl = exeAsset?.browser_download_url || undefined;

    if (remoteVer && compareSemverSimple(remoteVer, app.getVersion()) > 0) {
      // Data-saver mode: NEVER auto-download the large .exe in the background.
      // Emit 'available' so the UI popup asks the user first.
      sendUpdateStatus({
        status: 'available',
        version: remoteVer,
        notes,
        releasedAt,
        manual,
        percent: 0,
        downloadUrl,
        releasePageUrl,
        error: undefined,
      });
      return {
        status: 'available',
        version: remoteVer,
        notes,
        releasedAt,
        currentVersion: app.getVersion(),
        downloadUrl,
        releasePageUrl,
      };
    }

    sendUpdateStatus({
      status: 'up-to-date',
      version: remoteVer || app.getVersion(),
      notes,
      releasedAt,
      manual,
      percent: 100,
      releasePageUrl,
      error: undefined,
    });
    return {
      status: 'up-to-date',
      version: remoteVer || app.getVersion(),
      notes,
      releasedAt,
      currentVersion: app.getVersion(),
      releasePageUrl,
    };
  } catch (err) {
    const message = summarizeUpdaterError(err);
    sendUpdateStatus({
      status: 'error',
      manual,
      message,
      releasePageUrl: releasePageFallback,
    });
    return {
      status: 'error',
      currentVersion: app.getVersion(),
      message,
      releasePageUrl: releasePageFallback,
    };
  } finally {
    isFallbackChecking = false;
  }
}

function getTodayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getLastAutoUpdateCheckFile() {
  return path.join(app.getPath('userData'), 'last-update-check.txt');
}

const AUTO_UPDATE_COOLDOWN_MS = 10 * 60 * 1000;

function hasCheckedUpdateRecently() {
  try {
    const file = getLastAutoUpdateCheckFile();
    if (!fs.existsSync(file)) return false;
    const raw = String(fs.readFileSync(file, 'utf8')).trim();
    const lastTs = /^\d+$/.test(raw) ? parseInt(raw, 10) : 0;
    if (!lastTs) return false;
    return Date.now() - lastTs < AUTO_UPDATE_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function markUpdateCheckedNow() {
  try {
    fs.writeFileSync(getLastAutoUpdateCheckFile(), String(Date.now()), 'utf8');
  } catch {
    // ignore non-fatal marker write failure
  }
}

function runSilentUpdateCheck() {
  if (!app.isPackaged || isUpdateDownloaded || isFallbackDownloading) return;
  if (config.autoCheckUpdates === false) return;
  if (hasCheckedUpdateRecently()) return;
  markUpdateCheckedNow();
  if (autoUpdater) {
    autoUpdater.checkForUpdates().catch(() => {
      checkGithubReleaseApiFallback(false).catch(() => {});
    });
  } else {
    checkGithubReleaseApiFallback(false).catch(() => {});
  }
}

function initAutoUpdater() {
  if (!app.isPackaged) return;

  if (autoUpdater) {
    const feedUrl = getEffectiveUpdateFeedUrl();
    if (feedUrl) {
      try {
        autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });
      } catch {
        // fall back to resources/app-update.yml baked by electron-builder
      }
    }

    autoUpdater.autoDownload = false; // Ask user before downloading large installer to save internet data
    autoUpdater.autoInstallOnAppQuit = false; // Ask user first so mid-work patient entries are never interrupted
    autoUpdater.allowDowngrade = false;

    autoUpdater.on('checking-for-update', () => {
      sendUpdateStatus({ status: 'checking', manual: isManualUpdateCheck, percent: 0, error: undefined });
    });

    autoUpdater.on('update-available', (info) => {
      const rawNotes = Array.isArray(info?.releaseNotes)
        ? info.releaseNotes.map((n) => (typeof n === 'string' ? n : n?.note || '')).join('\n')
        : typeof info?.releaseNotes === 'string'
        ? info.releaseNotes
        : '';
      const notes = rawNotes
        .replace(/<[^>]+>/g, ' ')
        .replace(/\r\n/g, '\n')
        .trim()
        .slice(0, 1200) || undefined;
      sendUpdateStatus({
        status: 'available',
        version: info?.version,
        notes,
        releasedAt: info?.releaseDate ? String(info.releaseDate).slice(0, 10) : undefined,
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
      fallbackExePath = '';
      sendUpdateStatus({
        status: 'downloaded',
        version: info?.version,
        manual: isManualUpdateCheck,
        percent: 100,
        error: undefined,
      });
      isManualUpdateCheck = false;
      await promptMinimizedUpdateReady(info?.version);
    });

    autoUpdater.on('error', () => {
      if (isHandlingAutoUpdaterError || isFallbackChecking || isFallbackDownloading || isUpdateDownloaded) {
        return;
      }
      isHandlingAutoUpdaterError = true;
      const manualFlag = isManualUpdateCheck;
      isManualUpdateCheck = false;
      checkGithubReleaseApiFallback(manualFlag)
        .catch(() => {})
        .finally(() => {
          isHandlingAutoUpdaterError = false;
        });
    });
  }

  if (updateCheckTimer) {
    clearInterval(updateCheckTimer);
    updateCheckTimer = null;
  }
  if (config.autoCheckUpdates !== false) {
    // Low-data mode: check AT MOST once per day on morning startup (no 30-min background polling)
    setTimeout(runSilentUpdateCheck, 8000);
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
  if (!app.isPackaged) {
    return {
      status: 'unpackaged',
      currentVersion: app.getVersion(),
      releasePageUrl: getLatestReleasesPageUrl(),
    };
  }
  if (isUpdateDownloaded) {
    sendUpdateStatus({ status: 'downloaded', manual: true, percent: 100 });
    return {
      status: 'downloaded',
      version: latestUpdateState.version,
      currentVersion: app.getVersion(),
      downloadUrl: latestUpdateState.downloadUrl,
      releasePageUrl: latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
    };
  }
  if (isFallbackDownloading) {
    return {
      status: 'downloading',
      version: latestUpdateState.version,
      percent: latestUpdateState.percent || 0,
      currentVersion: app.getVersion(),
      downloadUrl: latestUpdateState.downloadUrl,
      releasePageUrl: latestUpdateState.releasePageUrl || getLatestReleasesPageUrl(),
    };
  }
  isManualUpdateCheck = true;
  if (autoUpdater) {
    try {
      const result = await autoUpdater.checkForUpdates();
      const remoteVer = result?.updateInfo?.version;
      const isNewer = Boolean(remoteVer && compareSemverSimple(remoteVer, app.getVersion()) > 0);
      if (isNewer) {
        const rawNotes = Array.isArray(result?.updateInfo?.releaseNotes)
          ? result.updateInfo.releaseNotes.map((n) => (typeof n === 'string' ? n : n?.note || '')).join('\n')
          : typeof result?.updateInfo?.releaseNotes === 'string'
          ? result.updateInfo.releaseNotes
          : '';
        const notes = rawNotes
          .replace(/<[^>]+>/g, ' ')
          .replace(/\r\n/g, '\n')
          .trim()
          .slice(0, 1200) || undefined;
        return {
          status: 'available',
          version: remoteVer,
          notes,
          releasedAt: result?.updateInfo?.releaseDate ? String(result.updateInfo.releaseDate).slice(0, 10) : undefined,
          currentVersion: app.getVersion(),
          releasePageUrl: getLatestReleasesPageUrl(),
        };
      }
      isManualUpdateCheck = false;
      return {
        status: 'up-to-date',
        version: remoteVer || app.getVersion(),
        currentVersion: app.getVersion(),
        releasePageUrl: getLatestReleasesPageUrl(),
      };
    } catch {
      isManualUpdateCheck = false;
      return checkGithubReleaseApiFallback(true);
    }
  }
  isManualUpdateCheck = false;
  return checkGithubReleaseApiFallback(true);
});

ipcMain.handle('patholab:download-update', async () => {
  if (!app.isPackaged) return { ok: false, error: 'Unpackaged mode' };
  if (isUpdateDownloaded) return { ok: true, status: 'downloaded' };
  if (isFallbackDownloading) return { ok: false, inProgress: true };
  if (autoUpdater && !latestUpdateState.downloadUrl) {
    try {
      sendUpdateStatus({ status: 'downloading', version: latestUpdateState.version, percent: 0, manual: true });
      await autoUpdater.downloadUpdate();
      return { ok: true, status: 'downloading' };
    } catch {
      // Fall back to direct GitHub Release asset download
    }
  }
  if (latestUpdateState.downloadUrl) {
    const ver = latestUpdateState.version || 'latest';
    downloadFallbackExeWithProgress(latestUpdateState.downloadUrl, `PathoLab_Pro_Setup_${ver}.exe`, ver, true).catch(() => {});
    return { ok: true, status: 'downloading' };
  }
  const check = await checkGithubReleaseApiFallback(true);
  if (check?.status === 'available' && check.downloadUrl) {
    downloadFallbackExeWithProgress(check.downloadUrl, `PathoLab_Pro_Setup_${check.version || 'latest'}.exe`, check.version, true).catch(() => {});
    return { ok: true, status: 'downloading' };
  }
  return { ok: false, error: check?.message || 'Download URL not found.' };
});

ipcMain.handle('patholab:install-update', () => {
  if (!app.isPackaged) return false;
  if (fallbackExePath && fs.existsSync(fallbackExePath)) {
    return safeLaunchFallbackInstaller(fallbackExePath);
  }
  if (autoUpdater) {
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

ipcMain.handle('patholab:list-drives', async () => {
  try {
    if (process.platform === 'win32') {
      const drives = [];
      for (let code = 67; code <= 90; code++) {
        const letter = `${String.fromCharCode(code)}:`;
        const root = `${letter}\\`;
        try {
          if (fs.existsSync(root)) drives.push(letter);
        } catch {
          // skip unreadable optical/network drives
        }
      }
      return { ok: true, drives };
    }
    return { ok: true, drives: [] };
  } catch {
    return { ok: false, drives: [] };
  }
});

ipcMain.handle('patholab:select-archive-folder', async (_event, defaultPath) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { canceled: true };
  }
  const cleanDefault = String(defaultPath || '').trim();
  const options = {
    title: 'Select PathoLab Pro Auto-Save Archive Folder',
    properties: ['openDirectory', 'createDirectory'],
  };
  if (cleanDefault && fs.existsSync(cleanDefault)) {
    options.defaultPath = cleanDefault;
  }
  const res = await dialog.showOpenDialog(mainWindow, options);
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
    const { filePath, relativePath } = buildLazyDateArchivePath(
      rootDir,
      payload?.dateStr,
      payload?.filename,
      payload?.categoryFolder
    );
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

ipcMain.handle('patholab:open-external', async (_event, url) => {
  try {
    if (!isAllowedExternalUrl(url)) {
      return { ok: false, error: 'URL_NOT_ALLOWED' };
    }
    await shell.openExternal(String(url));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'OPEN_EXTERNAL_FAILED' };
  }
});

ipcMain.handle('patholab:show-item-in-folder', async (_event, filePath) => {
  try {
    const target = String(filePath || '').trim();
    if (!target) return { ok: false, error: 'EMPTY_PATH' };
    if (fs.existsSync(target)) {
      shell.showItemInFolder(target);
      return { ok: true, shown: target };
    }
    return { ok: false, error: 'FILE_NOT_FOUND' };
  } catch (err) {
    return { ok: false, error: err?.message || 'SHOW_ITEM_FAILED' };
  }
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
