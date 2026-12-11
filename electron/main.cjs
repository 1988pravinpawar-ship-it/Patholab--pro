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
    autoCheckUpdates: false,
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

function startRendererServer(preferredPort) {
  const rendererDir = path.join(__dirname, 'renderer');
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
      if (preferredPort !== 0 && err.code === 'EADDRINUSE') {
        startRendererServer(0).then(resolve).catch(reject);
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

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('patholab:update-status', payload);
  }
}

function initAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false; // Ask user first so mid-work patient entries are never interrupted

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({ status: 'available', version: info?.version });
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({ status: 'up-to-date' });
  });

  autoUpdater.on('update-downloaded', async (info) => {
    sendUpdateStatus({ status: 'downloaded', version: info?.version });
    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      buttons: ['Update & Restart Now', 'Later (Keep Working)'],
      defaultId: 0,
      cancelId: 1,
      title: 'PathoLab Pro Update Ready',
      message: `New version ${info?.version || ''} downloaded!`,
      detail: 'All patient records, reports, billing, and lab settings remain 100% preserved in local storage. Restart now to apply the update?',
    });
    if (choice.response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({ status: 'error', message: err?.message || 'Update check error' });
  });

  if (config.autoCheckUpdates) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 5000);
  }
}

ipcMain.on('patholab:get-api-base', (event) => {
  event.returnValue = config.onlineApiBase;
});

ipcMain.handle('patholab:get-version', () => app.getVersion());

ipcMain.handle('patholab:check-updates', async () => {
  if (!autoUpdater || !app.isPackaged) {
    return { status: 'unpackaged' };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    return { status: 'checked', version: result?.updateInfo?.version };
  } catch (err) {
    return { status: 'error', message: err?.message };
  }
});

ipcMain.handle('patholab:install-update', () => {
  if (autoUpdater && app.isPackaged) {
    autoUpdater.quitAndInstall();
    return true;
  }
  return false;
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

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch {}
  }
  if (process.platform !== 'darwin') app.quit();
});
