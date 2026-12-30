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
const lastSyncedValues = new Map<string, string>();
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
      lastSyncedValues.set(key, vaultVal);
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

    // Seed the disk vault with existing localStorage data only for keys that actually differ
    const currentEntries = collectAllPersistableEntries();
    const diffEntries: Record<string, string> = {};
    for (const [k, v] of Object.entries(currentEntries)) {
      if (lastSyncedValues.get(k) !== v) {
        diffEntries[k] = v;
        lastSyncedValues.set(k, v);
      }
    }
    if (Object.keys(diffEntries).length > 0 && typeof bridge.savePersistentVault === 'function') {
      void bridge.savePersistentVault(diffEntries, { allowOverwriteEmpty: false });
    }
    return { restoredCount, vaultPath: res.vaultPath };
  } catch {
    suppressHook = false;
    return { restoredCount };
  }
}

function collectDirtyBatch(): Record<string, string> {
  const batch: Record<string, string> = {};
  pendingDirtyKeys.forEach((k) => {
    try {
      const val = localStorage.getItem(k);
      if (typeof val === 'string' && lastSyncedValues.get(k) !== val) {
        batch[k] = val;
        lastSyncedValues.set(k, val);
      }
    } catch {
      // ignore
    }
  });
  pendingDirtyKeys.clear();
  return batch;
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
  for (const [k, v] of Object.entries(entries)) {
    lastSyncedValues.set(k, v);
  }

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

function flushDirtyAsync(): void {
  const bridge = getVaultBridge();
  if (!bridge || typeof bridge.savePersistentVault !== 'function') return;
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (pendingDirtyKeys.size === 0) return;
  const batch = collectDirtyBatch();
  if (Object.keys(batch).length > 0) {
    void bridge.savePersistentVault(batch, { allowOverwriteEmpty: true });
  }
}

function scheduleDirtyVaultSync(key: string): void {
  const bridge = getVaultBridge();
  if (!bridge) return;
  pendingDirtyKeys.add(key);
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    if (pendingDirtyKeys.size === 0) return;
    const batch = collectDirtyBatch();
    if (Object.keys(batch).length > 0 && typeof bridge.savePersistentVault === 'function') {
      void bridge.savePersistentVault(batch, { allowOverwriteEmpty: true });
    }
  }, 1800);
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
      if (lastSyncedValues.get(key) !== value) {
        scheduleDirtyVaultSync(key);
      }
    }
  };

  // Use NON-BLOCKING async flush when switching windows/tabs so UI/mouse/keyboard never freeze
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushDirtyAsync();
    }
  });

  // Only flush changed keys synchronously when the window is actually closing
  const safeCloseFlush = () => {
    if (pendingDirtyKeys.size === 0) return;
    const bridge = getVaultBridge();
    if (!bridge) return;
    const batch = collectDirtyBatch();
    if (Object.keys(batch).length === 0) return;
    if (typeof bridge.flushPersistentVaultSync === 'function') {
      try {
        bridge.flushPersistentVaultSync(batch, { allowOverwriteEmpty: false });
      } catch {
        // non-fatal
      }
    } else if (typeof bridge.savePersistentVault === 'function') {
      void bridge.savePersistentVault(batch, { allowOverwriteEmpty: false });
    }
  };
  window.addEventListener('beforeunload', safeCloseFlush);
  window.addEventListener('pagehide', safeCloseFlush);
}
