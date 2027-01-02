export const TENANT_STORAGE_KEY = 'patholab_active_tenant_v1';
export const STORE_INITIALIZED_KEY = 'patholab_store_initialized_v1';
export const MIGRATION_V340_KEY = 'patholab_migration_v340_done';
export const MIGRATION_V400_KEY = 'patholab_migration_v400_done';
export const PRE_V400_SNAPSHOT_KEY = 'patholab_pre_v400_snapshot_v1';
export const MIGRATION_V410_KEY = 'patholab_migration_v410_done';
export const PRE_V410_SNAPSHOT_KEY = 'patholab_pre_v410_snapshot_v1';
export const WORKSPACE_PREFS_KEY = 'patholab_workspace_prefs_v410';
export const ARCHIVE_WRITE_LOG_KEY = 'patholab_archive_write_log_v1';
export const RESTORE_WAL_KEY = 'patholab_restore_wal_v1';
export const PRE_RESTORE_FALLBACK_KEY = 'patholab_pre_restore_snapshot_fallback_v1';
export const QUARANTINE_PREFIX = 'patholab_corrupt_quarantine_';

export const USER_LAYOUT_PREFIX = 'patholab_user_screen_layouts_v1_';
export const USER_THEME_PREFIX = 'patholab_user_theme_v1_';
export const USER_FONTSIZE_PREFIX = 'patholab_user_fontsize_v1_';
export const ACTIVE_DRAFT_KEY = 'patholab_active_draft_session_v1';
export const CUSTOM_SHORTCUT_CATEGORIES_KEY = 'patholab_custom_shortcut_categories_v1';
export const CUSTOM_DISPLAY_NAMES_KEY = 'patholab_custom_display_test_names_v1';
export const CUSTOM_UNITS_OPTIONS_KEY = 'patholab_custom_unit_options_v1';
export const SIDEBAR_COLLAPSED_KEY = 'patholab_sidebar_collapsed_v1';
export const CBC_TESTS_SYNC_KEY = 'patholab_cbc_tests_sync_v4_0_2';
export const CBC_PROFILE_SYNC_KEY = 'patholab_cbc_profile_sync_v4_0_2';
export const KNOWN_DEFAULT_TEST_IDS_KEY = 'patholab_known_default_test_ids_v1';
export const DELETED_DEFAULT_TEST_IDS_KEY = 'patholab_deleted_default_test_ids_v1';
export const AUTO_CAPITALIZE_RULE_KEY = 'patholab_autocap_rule_v1';
export const PERMANENT_NO_AUTO_DELETE_RULE_KEY = 'patholab_rule_no_auto_delete_forever_v1';
export const PERMANENT_NO_AUTO_DELETE_VALUE = 'NEVER_DELETE_REPORTS_OR_BILLS_FOREVER';
export const UNLIMITED_SNAPSHOTS_IDB_KEY = 'patholab_unlimited_daily_snapshots_v1';
export const OFFLINE_ERROR_QUEUE_KEY = 'patholab_offline_error_queue_v1';

export const BASE_STORAGE_KEYS = {
  TESTS: 'patholab_tests_master_v1',
  REPORTS: 'patholab_patient_reports_v1',
  SETTINGS: 'patholab_settings_v1',
  ACTIVE_LANG: 'patholab_language_v1',
  DAILY_SNAPSHOTS: 'patholab_daily_snapshots_v1',
  LAST_DAILY_BACKUP: 'patholab_last_daily_backup_date',
  LAST_DAILY_PDF_BACKUP: 'patholab_last_daily_pdf_backup_date',
  DOCTORS: 'patholab_doctors_list_v1',
  DOCTOR_PROFILES: 'patholab_doctor_profiles_v1',
  PROFILES: 'patholab_profile_packages_v1',
  EXPENSES: 'patholab_expenses_v1',
  INVENTORY: 'patholab_inventory_v1',
  INVOICES: 'patholab_invoices_v1',
  DOCTOR_PAYMENTS: 'patholab_doctor_payments_v1',
  PRINT_PAGE_SETTINGS: 'patholab_print_page_settings_v1',
  TEST_QUICK_PRESETS: 'patholab_test_quick_presets_v1',
  STATEMENT_HISTORY: 'patholab_statement_print_history_v1',
  SIGNATORY_MASTER: 'patholab_signatory_master_v1',
  USER_ACCOUNTS: 'patholab_user_accounts_v1',
  RECYCLE_BIN: 'patholab_recycle_bin_v1',
  AUDIT_EDIT_HISTORY: 'patholab_audit_edit_history_v1',
  BACKUP_HISTORY: 'patholab_backup_history_v1',
  AI_ACTIVITY_LOGS: 'patholab_ai_activity_logs_v1',
  SOFTWARE_VERSIONS: 'patholab_software_versions_v1',
  RECEIPT_COUNTER: 'patholab_receipt_counter_v1',
  RESTORE_POINTS: 'patholab_prechange_restore_points_v1',
  PID_NEXT_OVERRIDE: 'patholab_next_pid_override_v1',
  PID_NEXT_OVERRIDE_YEAR: 'patholab_next_pid_override_year_v1',
  UHID_NEXT_OVERRIDE: 'patholab_next_uhid_override_v1',
  UHID_RESET_AT: 'patholab_uhid_reset_at_v1',
  BILL_NEXT_OVERRIDE: 'patholab_next_bill_override_v1',
  BILL_NEXT_OVERRIDE_PERIOD: 'patholab_next_bill_override_period_v1',
  BILL_PAGE_SETTINGS: 'patholab_bill_page_settings_v1',
  BILL_PRINT_OVERRIDES: 'patholab_bill_print_overrides_v1',
} as const;

export const STANDALONE_STORAGE_KEYS = [
  TENANT_STORAGE_KEY,
  'patholab_last_sequential_pid',
  'patholab_last_sequential_uhid',
  STORE_INITIALIZED_KEY,
  MIGRATION_V340_KEY,
  MIGRATION_V400_KEY,
  PRE_V400_SNAPSHOT_KEY,
  MIGRATION_V410_KEY,
  PRE_V410_SNAPSHOT_KEY,
  WORKSPACE_PREFS_KEY,
  ARCHIVE_WRITE_LOG_KEY,
  CUSTOM_SHORTCUT_CATEGORIES_KEY,
  CUSTOM_DISPLAY_NAMES_KEY,
  CUSTOM_UNITS_OPTIONS_KEY,
  SIDEBAR_COLLAPSED_KEY,
  CBC_TESTS_SYNC_KEY,
  CBC_PROFILE_SYNC_KEY,
  KNOWN_DEFAULT_TEST_IDS_KEY,
  DELETED_DEFAULT_TEST_IDS_KEY,
  AUTO_CAPITALIZE_RULE_KEY,
  PERMANENT_NO_AUTO_DELETE_RULE_KEY,
  'patholab_barcode_system_config_v1',
  'patholab_barcode_print_log_v1',
  OFFLINE_ERROR_QUEUE_KEY,
] as const;

export const SHADOW_KEYS: string[] = [
  ...Object.values(BASE_STORAGE_KEYS),
  STORE_INITIALIZED_KEY,
  'patholab_last_sequential_pid',
  'patholab_last_sequential_uhid',
  PRE_V410_SNAPSHOT_KEY,
  WORKSPACE_PREFS_KEY,
  CUSTOM_SHORTCUT_CATEGORIES_KEY,
  CUSTOM_DISPLAY_NAMES_KEY,
  CUSTOM_UNITS_OPTIONS_KEY,
  SIDEBAR_COLLAPSED_KEY,
  CBC_TESTS_SYNC_KEY,
  CBC_PROFILE_SYNC_KEY,
  KNOWN_DEFAULT_TEST_IDS_KEY,
  DELETED_DEFAULT_TEST_IDS_KEY,
  AUTO_CAPITALIZE_RULE_KEY,
  PERMANENT_NO_AUTO_DELETE_RULE_KEY,
  'patholab_barcode_system_config_v1',
  'patholab_barcode_print_log_v1',
];

export const IDB_NAME = 'patholab_idb_backup';
export const IDB_STORE = 'kv_store';
export const PRE_RESTORE_IDB_KEY = '__pre_restore_snapshot_v1';

export function getActiveTenantId(): string {
  try {
    if (typeof localStorage === 'undefined') return 'default';
    return (localStorage.getItem(TENANT_STORAGE_KEY) || 'default').trim() || 'default';
  } catch {
    return 'default';
  }
}

export function setActiveTenantId(tenantId: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const cleaned = (tenantId || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
    localStorage.setItem(TENANT_STORAGE_KEY, cleaned);
  } catch (e) {
    console.error('Failed to switch tenant key:', e);
  }
}

export function resolveTenantStorageKey(baseKey: string, tenantId?: string): string {
  const tenant = (tenantId || getActiveTenantId()).trim();
  return tenant && tenant !== 'default' ? `${tenant}__${baseKey}` : baseKey;
}

export function quarantineCorruptKey(key: string, rawValue: string, errorMessage?: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const quarantineKey = `${QUARANTINE_PREFIX}${key}`;
    const record = {
      quarantinedAt: new Date().toISOString(),
      originalKey: key,
      error: errorMessage || 'Malformed JSON detected',
      rawSnippet: rawValue.slice(0, 16000),
      fullLength: rawValue.length,
    };
    localStorage.setItem(quarantineKey, JSON.stringify(record));
    return quarantineKey;
  } catch {
    return null;
  }
}

export function getQuarantinedKeys(): Array<{ quarantineKey: string; originalKey: string; quarantinedAt: string; error: string }> {
  const out: Array<{ quarantineKey: string; originalKey: string; quarantinedAt: string; error: string }> = [];
  try {
    if (typeof localStorage === 'undefined') return out;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(QUARANTINE_PREFIX)) {
        try {
          const parsed = JSON.parse(localStorage.getItem(k) || '{}');
          out.push({
            quarantineKey: k,
            originalKey: parsed.originalKey || k.slice(QUARANTINE_PREFIX.length),
            quarantinedAt: parsed.quarantinedAt || '',
            error: parsed.error || 'Malformed data',
          });
        } catch {
          out.push({
            quarantineKey: k,
            originalKey: k.slice(QUARANTINE_PREFIX.length),
            quarantinedAt: '',
            error: 'Corrupt quarantine record',
          });
        }
      }
    }
  } catch {
    // ignore
  }
  return out;
}

let cachedShadowDbPromise: Promise<IDBDatabase | null> | null = null;
const pendingShadowWrites = new Map<string, string>();
let shadowFlushTimer: ReturnType<typeof setTimeout> | null = null;
let shadowUnloadBound = false;

export function openShadowDb(): Promise<IDBDatabase | null> {
  if (cachedShadowDbPromise) return cachedShadowDbPromise;
  cachedShadowDbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        cachedShadowDbPromise = null;
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedShadowDbPromise = null;
        };
        db.onclose = () => {
          cachedShadowDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedShadowDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedShadowDbPromise = null;
      resolve(null);
    }
  });
  return cachedShadowDbPromise;
}

export interface StorageHealthAlert {
  severity: 'error' | 'warning';
  code: string;
  messageMr: string;
  messageEn: string;
  fallbackDrive?: string;
  fallbackPath?: string;
  timestamp: string;
}

export function emitStorageHealthAlert(
  alert: Omit<StorageHealthAlert, 'timestamp'>
): void {
  const payload: StorageHealthAlert = {
    ...alert,
    timestamp: new Date().toISOString(),
  };
  try {
    console.error(`[PathoLab Storage ${payload.severity.toUpperCase()}] ${payload.code}: ${payload.messageEn}`);
  } catch {
    // ignore console errors
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent<StorageHealthAlert>('patholab:storage-alert', { detail: payload }));
    } catch {
      // ignore event dispatch errors
    }
  }
}

async function flushPendingShadowWrites(): Promise<void> {
  if (shadowFlushTimer) {
    clearTimeout(shadowFlushTimer);
    shadowFlushTimer = null;
  }
  if (pendingShadowWrites.size === 0) return;
  const entries = Array.from(pendingShadowWrites.entries());
  pendingShadowWrites.clear();
  try {
    const db = await openShadowDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const [k, v] of entries) {
        store.put(v, k);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        emitStorageHealthAlert({
          severity: 'error',
          code: 'IDB_SHADOW_WRITE_ERROR',
          messageMr: 'ब्राउझर बॅकअप (IndexedDB) मध्ये डेटा सेव्ह करताना अडचण आली — कृपया तात्काळ बॅकअप डाउनलोड करा.',
          messageEn: 'Failed to write backup snapshot to IndexedDB. Please export a backup file to stay safe.',
        });
        resolve();
      };
    });
  } catch (err) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'IDB_SHADOW_EXCEPTION',
      messageMr: `मोठ्या बॅकअप स्टोरेजमध्ये सेव्ह एरर आला (${String(err instanceof Error ? err.message : err).slice(0, 80)}). कृपया बॅकअप डाउनलोड करा.`,
      messageEn: `IndexedDB backup error (${String(err instanceof Error ? err.message : err).slice(0, 80)}). Please export a backup.`,
    });
  }
}

export async function putShadowKey(key: string, val: string): Promise<void> {
  pendingShadowWrites.set(key, val);
  if (!shadowUnloadBound && typeof window !== 'undefined') {
    shadowUnloadBound = true;
    const flushNow = () => {
      if (pendingShadowWrites.size > 0) void flushPendingShadowWrites();
    };
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('pagehide', flushNow);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushNow();
      });
    }
  }
  if (shadowFlushTimer) return;
  shadowFlushTimer = setTimeout(() => {
    void flushPendingShadowWrites();
  }, 800);
}

export async function getShadowKey(key: string): Promise<string | null> {
  if (pendingShadowWrites.has(key)) {
    return pendingShadowWrites.get(key) ?? null;
  }
  try {
    const db = await openShadowDb();
    if (!db) return null;
    return await new Promise<string | null>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        resolve(typeof req.result === 'string' ? req.result : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function deleteShadowKey(key: string): Promise<void> {
  pendingShadowWrites.delete(key);
  try {
    const db = await openShadowDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function syncAllToShadowVault(): Promise<void> {
  try {
    if (typeof localStorage === 'undefined') return;
    const db = await openShadowDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const tenant = getActiveTenantId();
      Object.values(BASE_STORAGE_KEYS).forEach((baseKey) => {
        const key = tenant && tenant !== 'default' ? `${tenant}__${baseKey}` : baseKey;
        const val = localStorage.getItem(key);
        if (val !== null) store.put(val, key);
      });
      STANDALONE_STORAGE_KEYS.forEach((k) => {
        const val = localStorage.getItem(k);
        if (val !== null) store.put(val, k);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        emitStorageHealthAlert({
          severity: 'error',
          code: 'IDB_FULL_SYNC_ERROR',
          messageMr: 'पूर्ण डेटा बॅकअप सिंक करताना एरर आला — कृपया बॅकअप फाईल डाउनलोड करून ठेवा.',
          messageEn: 'Full shadow vault sync failed in IndexedDB. Please download a backup file.',
        });
        resolve();
      };
    });
  } catch (err) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'IDB_FULL_SYNC_EXCEPTION',
      messageMr: `डेटा सिंक करताना अडचण आली (${String(err instanceof Error ? err.message : err).slice(0, 80)}).`,
      messageEn: `Shadow vault sync error (${String(err instanceof Error ? err.message : err).slice(0, 80)}).`,
    });
  }
}
export async function requestPersistentBrowserStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
