export interface DesktopVaultBridge {
  isElectron?: boolean;
  loadPersistentVaultSync?: () => {
    ok: boolean;
    entries?: Record<string, string>;
    meta?: { lastAppVersion?: string; updatedAt?: string };
    vaultPath?: string;
  };
  savePersistentVault?: (
    entries: Record<string, string>,
    options?: { allowOverwriteEmpty?: boolean; createBackup?: boolean; backupLabel?: string }
  ) => Promise<{ ok: boolean; vaultPath?: string; keyCount?: number }>;
  flushPersistentVaultSync?: (
    entries: Record<string, string>,
    options?: { allowOverwriteEmpty?: boolean; createBackup?: boolean; backupLabel?: string }
  ) => { ok: boolean; vaultPath?: string; keyCount?: number };
  getPersistentVaultInfo?: () => Promise<{
    ok: boolean;
    vaultPath?: string;
    backupDir?: string;
    backupCount?: number;
    keyCount?: number;
    lastAppVersion?: string;
    updatedAt?: string | null;
  }>;
}

const EXCLUDED_PREFIXES = ['patholab_corrupt_quarantine_'];
const EXCLUDED_EXACT = new Set([
  'patholab_restore_wal_v1',
  'patholab_pre_restore_snapshot_fallback_v1',
]);

export function isPersistablePatholabKey(key: string | null | undefined): key is string {
  if (!key || typeof key !== 'string') return false;
  if (EXCLUDED_EXACT.has(key)) return false;
  for (const prefix of EXCLUDED_PREFIXES) {
    if (key.startsWith(prefix)) return false;
  }
  return key.startsWith('patholab_') || key.includes('__patholab_');
}

function getVaultBridge(): DesktopVaultBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { patholabDesktop?: DesktopVaultBridge }).patholabDesktop;
  return bridge?.isElectron ? bridge : null;
}

export function collectAllPersistableEntries(): Record<string, string> {
  const entries: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return entries;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!isPersistablePatholabKey(key)) continue;
      const val = localStorage.getItem(key);
      if (typeof val === 'string') {
        entries[key] = val;
      }
    }
  } catch {
    // ignore storage read errors
  }
  return entries;
}

function shouldRestoreFromVault(key: string, localVal: string | null, vaultVal: string): boolean {
  if (!vaultVal || typeof vaultVal !== 'string') return false;
  if (localVal === null || localVal === '') return true;
  if ((localVal === '[]' || localVal === '{}') && vaultVal.length > 10) {
    if (
      key.endsWith('patholab_settings_v1') ||
      key.endsWith('patholab_tests_master_v1') ||
      key.endsWith('patholab_patient_reports_v1') ||
      key.endsWith('patholab_profile_packages_v1') ||
      key.endsWith('patholab_doctor_profiles_v1') ||
      key.endsWith('patholab_doctors_list_v1') ||
      key.endsWith('patholab_invoices_v1')
    ) {
      return true;
    }
  }
  if (
    key.endsWith('patholab_patient_reports_v1') &&
    localVal.includes('rep-demo-001') &&
    !vaultVal.includes('rep-demo-001')
  ) {
    return true;
  }
  return false;
}

let autoSyncInstalled = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingDirtyKeys = new Set<string>();
let suppressHook = false;

/**
 * Runs SYNCHRONOUSLY before React renders <App />.
 * Restores 100% of settings, tests, custom names/units, shortcuts, profiles, doctors & reports
 * from the permanent Electron Disk Vault (%APPDATA%/PathoLabProVault/patholab-vault.json).
 */
export function hydrateLocalStorageFromDesktopVaultSync(): { restoredCount: number; vaultPath?: string } {
  const bridge = getVaultBridge();
  if (!bridge || typeof bridge.loadPersistentVaultSync !== 'function') {
    return { restoredCount: 0 };
  }
  let restoredCount = 0;
  try {
    const res = bridge.loadPersistentVaultSync();
    if (!res?.ok || !res.entries || typeof res.entries !== 'object') {
      return { restoredCount: 0 };
    }
    suppressHook = true;
    for (const [key, vaultVal] of Object.entries(res.entries)) {
      if (!isPersistablePatholabKey(key) || typeof vaultVal !== 'string') continue;
      const localVal = localStorage.getItem(key);
      if (shouldRestoreFromVault(key, localVal, vaultVal)) {
        try {
          localStorage.setItem(key, vaultVal);
          restoredCount++;
        } catch {
          // ignore quota errors
        }
      }
    }
    suppressHook = false;

    // Seed the disk vault with existing localStorage data (important on first upgrade from older version!)
    const currentEntries = collectAllPersistableEntries();
    if (Object.keys(currentEntries).length > 0 && typeof bridge.savePersistentVault === 'function') {
      void bridge.savePersistentVault(currentEntries, { allowOverwriteEmpty: false });
    }
    return { restoredCount, vaultPath: res.vaultPath };
  } catch {
    suppressHook = false;
    return { restoredCount };
  }
}

export function flushAllSettingsToPersistentVault(options?: {
  createBackup?: boolean;
  backupLabel?: string;
}): boolean {
  const bridge = getVaultBridge();
  if (!bridge) return false;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  pendingDirtyKeys.clear();
  const entries = collectAllPersistableEntries();
  if (Object.keys(entries).length === 0) return false;

  if (typeof bridge.flushPersistentVaultSync === 'function') {
    try {
      const res = bridge.flushPersistentVaultSync(entries, {
        allowOverwriteEmpty: false,
        createBackup: options?.createBackup,
        backupLabel: options?.backupLabel,
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }
  if (typeof bridge.savePersistentVault === 'function') {
    void bridge.savePersistentVault(entries, {
      allowOverwriteEmpty: false,
      createBackup: options?.createBackup,
      backupLabel: options?.backupLabel,
    });
    return true;
  }
  return false;
}

function scheduleDirtyVaultSync(key: string): void {
  const bridge = getVaultBridge();
  if (!bridge) return;
  pendingDirtyKeys.add(key);
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (pendingDirtyKeys.size === 0) return;
    const batch: Record<string, string> = {};
    pendingDirtyKeys.forEach((k) => {
      try {
        const val = localStorage.getItem(k);
        if (typeof val === 'string') batch[k] = val;
      } catch {
        // ignore
      }
    });
    pendingDirtyKeys.clear();
    if (Object.keys(batch).length > 0 && typeof bridge.savePersistentVault === 'function') {
      void bridge.savePersistentVault(batch, { allowOverwriteEmpty: true });
    }
  }, 350);
}

/**
 * Intercepts localStorage.setItem safely so EVERY user edit (settings, tests, units, shortcut categories,
 * profiles, doctors, print/bill layout, reports, language, zoom) auto-persists to the permanent disk vault.
 */
export function installPersistentVaultAutoSync(): void {
  if (autoSyncInstalled || typeof window === 'undefined' || typeof Storage === 'undefined') return;
  autoSyncInstalled = true;

  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function patchedSetItem(this: Storage, key: string, value: string): void {
    originalSetItem.call(this, key, value);
    if (!suppressHook && this === window.localStorage && isPersistablePatholabKey(key)) {
      scheduleDirtyVaultSync(key);
    }
  };

  // Flush synchronously before closing, refreshing, or switching windows
  const safeFlush = () => {
    if (pendingDirtyKeys.size > 0) {
      flushAllSettingsToPersistentVault();
    }
  };
  window.addEventListener('beforeunload', safeFlush);
  window.addEventListener('pagehide', safeFlush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') safeFlush();
  });
}
