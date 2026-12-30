const { contextBridge, ipcRenderer } = require('electron');

let onlineApiBase = 'https://ais-pre-m4kvrp52clvqga3xdtqvma-751381105889.asia-east1.run.app';
try {
  onlineApiBase = ipcRenderer.sendSync('patholab:get-api-base') || onlineApiBase;
} catch {
  // fallback to default URL
}

let updateFeedUrl = '';
try {
  updateFeedUrl = ipcRenderer.sendSync('patholab:get-update-feed') || '';
} catch {
  // optional
}

contextBridge.exposeInMainWorld('patholabDesktop', {
  isElectron: true,
  platform: process.platform,
  onlineApiBase,
  apiOrigin: onlineApiBase,
  updateFeedUrl,
  getAppVersion: () => ipcRenderer.invoke('patholab:get-version'),
  getUpdateStatus: () => ipcRenderer.invoke('patholab:get-update-status'),
  checkForUpdates: () => ipcRenderer.invoke('patholab:check-updates'),
  downloadUpdateNow: () => ipcRenderer.invoke('patholab:download-update'),
  installUpdateNow: () => ipcRenderer.invoke('patholab:install-update'),
  setAutoCheckUpdates: (enabled) => ipcRenderer.invoke('patholab:set-auto-check-updates', enabled),
  printToPdf: (options) => ipcRenderer.invoke('patholab:print-to-pdf', options),
  selectArchiveFolder: (defaultPath) => ipcRenderer.invoke('patholab:select-archive-folder', defaultPath),
  listDrives: () => ipcRenderer.invoke('patholab:list-drives'),
  saveDocumentAtomic: (payload) => ipcRenderer.invoke('patholab:save-document-atomic', payload),
  openArchiveFolder: (folderPath) => ipcRenderer.invoke('patholab:open-archive-folder', folderPath),
  openExternalUrl: (url) => ipcRenderer.invoke('patholab:open-external', url),
  showFileInFolder: (filePath) => ipcRenderer.invoke('patholab:show-item-in-folder', filePath),
  loadPersistentVaultSync: () => {
    try {
      return ipcRenderer.sendSync('patholab:load-vault-sync');
    } catch {
      return { ok: false, entries: {} };
    }
  },
  savePersistentVault: (entries, options) => ipcRenderer.invoke('patholab:save-vault', { entries, options }),
  flushPersistentVaultSync: (entries, options) => {
    try {
      return ipcRenderer.sendSync('patholab:flush-vault-sync', { entries, options });
    } catch {
      return { ok: false };
    }
  },
  getPersistentVaultInfo: () => ipcRenderer.invoke('patholab:get-vault-info'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('patholab:update-status', listener);
    return () => ipcRenderer.removeListener('patholab:update-status', listener);
  },
  onStorageAlert: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('patholab:storage-alert', listener);
    return () => ipcRenderer.removeListener('patholab:storage-alert', listener);
  },
});
