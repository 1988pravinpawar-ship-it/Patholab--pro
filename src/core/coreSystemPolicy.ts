/**
 * CORE FOUNDATION MODULE — LOCKED SYSTEM POLICY & SELF-HEAL ENGINE
 * ================================================================
 * Permanent single source of truth for non-negotiable PathoLab Pro rules:
 * 1. 100% Offline-First operation (app, DB, reports, bills, PDF, Word, UPI QR,
 *    Code 128B barcodes, stickers, scanner listener & auto-backup).
 * 2. Zero Data Loss guarantee (NEVER auto-delete reports, bills, receipts,
 *    settings, or backup snapshots during recovery, updates, or resets).
 * 3. Locked Barcode & Date Format defaults (DD-MM-YYYY default, ISO Code 128B,
 *    vertical orientation, every-page placement, safe recovery on corruption).
 * 4. Locked Report Layout defaults (25 / 25 / 12 / 38 widths & "Reference Range").
 * 5. Update & Build Security invariants (never overwrite localStorage/IndexedDB,
 *    verify archive/bundle integrity, auto-install/repair 7z in packaging script).
 * 6. Safe Self-Check & Repair (quarantines corrupt config JSON before restoring
 *    defaults — never wipes patient data).
 */

import { verifyCoreQrPaymentInvariants } from './qrPaymentPolicy';
import { verifyCoreReportUiRules } from './reportUiRules';
import { encodeCode128B } from '../utils/barcodeEngine';
import {
  DATE_FORMAT_OPTIONS,
  DEFAULT_DISPLAY_DATE_FORMAT,
  DisplayDateFormat,
} from '../utils/dateFormat';
import {
  BASE_STORAGE_KEYS,
  PERMANENT_NO_AUTO_DELETE_RULE_KEY,
  PERMANENT_NO_AUTO_DELETE_VALUE,
  quarantineCorruptKey,
} from '../utils/storageKeys';

const VALID_DATE_FORMATS: readonly DisplayDateFormat[] = DATE_FORMAT_OPTIONS.map((o) => o.value);

export const CORE_SYSTEM_POLICY = Object.freeze({
  OFFLINE_FIRST_REQUIRED: true,
  NEVER_AUTO_DELETE_DATA: true,
  NEVER_WIPE_DATA_ON_UPDATE: true,
  REQUIRE_BUNDLE_INTEGRITY_CHECK: true,
  AUTO_REPAIR_7Z_IN_PACKAGING: true,
  DEFAULT_DATE_FORMAT: DEFAULT_DISPLAY_DATE_FORMAT,
  VALID_DATE_FORMATS: Object.freeze([...VALID_DATE_FORMATS]),
  BARCODE_CORE: Object.freeze({
    SYMBOLOGY: 'CODE_128B',
    OFFLINE_ONLY: true,
    DEFAULT_ORIENTATION: 'vertical' as const,
    DEFAULT_PAGES_MODE: 'every-page' as const,
    DEFAULT_INCLUDE_LAB_PREFIX: true,
    DEFAULT_INCLUDE_YEAR_MONTH: true,
    DEFAULT_PID_PADDING: 3,
    DEFAULT_YEAR_RESET_MODE: 'calendar' as const,
  }),
  REPORT_LAYOUT_LOCK: Object.freeze({
    COLUMN_WIDTHS_PCT: Object.freeze([25, 25, 12, 38]),
    RANGE_HEADER_LABEL: 'Reference Range',
  }),
  ERROR_DIAGNOSTICS_LOCK: Object.freeze({
    MAX_QUEUE_ITEMS: 50,
    STRIP_PII_BEFORE_STORE: true,
    NON_BLOCKING_OFFLINE: true,
  }),
});

export interface CoreInvariantCheckResult {
  ok: boolean;
  checks: {
    qrPayment: { ok: boolean; errors: string[] };
    reportUi: { ok: boolean; errors: string[] };
    barcodeAndDate: { ok: boolean; errors: string[] };
    storageAndOffline: { ok: boolean; errors: string[] };
  };
  errors: string[];
  checkedAt: string;
}

export function verifyCoreBarcodeAndDatePolicy(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (CORE_SYSTEM_POLICY.DEFAULT_DATE_FORMAT !== 'DD-MM-YYYY') {
    errors.push('DEFAULT_DATE_FORMAT must stay DD-MM-YYYY');
  }
  if (!CORE_SYSTEM_POLICY.VALID_DATE_FORMATS.includes('DD-MM-YYYY')) {
    errors.push('VALID_DATE_FORMATS must include DD-MM-YYYY');
  }
  if (CORE_SYSTEM_POLICY.BARCODE_CORE.SYMBOLOGY !== 'CODE_128B') {
    errors.push('BARCODE_CORE.SYMBOLOGY must stay CODE_128B');
  }
  if (!CORE_SYSTEM_POLICY.BARCODE_CORE.OFFLINE_ONLY) {
    errors.push('BARCODE_CORE.OFFLINE_ONLY must stay true');
  }
  try {
    const sample = encodeCode128B('PPL-2612-004');
    if (!sample || sample.totalModules <= 0 || sample.bars.length < 10) {
      errors.push('Code 128B self-test produced invalid bar sequence');
    }
  } catch (err) {
    errors.push(`Code 128B self-test threw: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { ok: errors.length === 0, errors };
}

export function verifyStorageAndOfflineRules(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!CORE_SYSTEM_POLICY.OFFLINE_FIRST_REQUIRED) {
    errors.push('OFFLINE_FIRST_REQUIRED must stay true');
  }
  if (!CORE_SYSTEM_POLICY.NEVER_AUTO_DELETE_DATA) {
    errors.push('NEVER_AUTO_DELETE_DATA must stay true');
  }
  if (!CORE_SYSTEM_POLICY.NEVER_WIPE_DATA_ON_UPDATE) {
    errors.push('NEVER_WIPE_DATA_ON_UPDATE must stay true');
  }
  if (!CORE_SYSTEM_POLICY.REQUIRE_BUNDLE_INTEGRITY_CHECK) {
    errors.push('REQUIRE_BUNDLE_INTEGRITY_CHECK must stay true');
  }
  if (!CORE_SYSTEM_POLICY.AUTO_REPAIR_7Z_IN_PACKAGING) {
    errors.push('AUTO_REPAIR_7Z_IN_PACKAGING must stay true');
  }
  return { ok: errors.length === 0, errors };
}

export function verifyAllCoreInvariants(): CoreInvariantCheckResult {
  const qrPayment = verifyCoreQrPaymentInvariants();
  const reportUi = verifyCoreReportUiRules();
  const barcodeAndDate = verifyCoreBarcodeAndDatePolicy();
  const storageAndOffline = verifyStorageAndOfflineRules();
  const errors = [
    ...qrPayment.errors,
    ...reportUi.errors,
    ...barcodeAndDate.errors,
    ...storageAndOffline.errors,
  ];
  return {
    ok: errors.length === 0,
    checks: { qrPayment, reportUi, barcodeAndDate, storageAndOffline },
    errors,
    checkedAt: new Date().toISOString(),
  };
}

export interface SelfRepairResult {
  ok: boolean;
  repairedKeys: string[];
  verified: CoreInvariantCheckResult;
}

const BARCODE_CONFIG_KEY = 'patholab_barcode_system_config_v1';

/**
 * Safely checks core locks and config JSON keys at boot or on demand.
 * Any malformed config key is quarantined first before applying safe defaults.
 * NEVER modifies or deletes patient reports, bills, receipts, or backups.
 */
export function runCoreSelfCheckAndRepair(): SelfRepairResult {
  const repairedKeys: string[] = [];

  try {
    if (typeof localStorage !== 'undefined') {
      // 1. Re-assert permanent no-auto-delete lock flag
      if (localStorage.getItem(PERMANENT_NO_AUTO_DELETE_RULE_KEY) !== PERMANENT_NO_AUTO_DELETE_VALUE) {
        localStorage.setItem(PERMANENT_NO_AUTO_DELETE_RULE_KEY, PERMANENT_NO_AUTO_DELETE_VALUE);
        repairedKeys.push(PERMANENT_NO_AUTO_DELETE_RULE_KEY);
      }

      // 2. Validate LabSettings dateFormat without wiping any user settings
      const rawSettings = localStorage.getItem(BASE_STORAGE_KEYS.SETTINGS);
      if (rawSettings !== null) {
        try {
          const parsed = JSON.parse(rawSettings);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const fmt = parsed.dateFormat;
            if (fmt !== undefined && !VALID_DATE_FORMATS.includes(fmt)) {
              parsed.dateFormat = DEFAULT_DISPLAY_DATE_FORMAT;
              localStorage.setItem(BASE_STORAGE_KEYS.SETTINGS, JSON.stringify(parsed));
              repairedKeys.push(`${BASE_STORAGE_KEYS.SETTINGS}:dateFormat`);
            }
          }
        } catch (err) {
          // Quarantine bad raw JSON, but do NOT silently destroy user settings — only flag it
          quarantineCorruptKey(
            BASE_STORAGE_KEYS.SETTINGS,
            rawSettings,
            err instanceof Error ? err.message : 'Malformed settings JSON'
          );
          repairedKeys.push(`${BASE_STORAGE_KEYS.SETTINGS}:quarantined`);
        }
      }

      // 3. Validate Barcode config JSON (safe to restore defaults after quarantine)
      const rawBarcode = localStorage.getItem(BARCODE_CONFIG_KEY);
      if (rawBarcode !== null) {
        try {
          const parsedBc = JSON.parse(rawBarcode);
          if (!parsedBc || typeof parsedBc !== 'object' || Array.isArray(parsedBc)) {
            quarantineCorruptKey(BARCODE_CONFIG_KEY, rawBarcode, 'Barcode config is not an object');
            localStorage.removeItem(BARCODE_CONFIG_KEY);
            repairedKeys.push(BARCODE_CONFIG_KEY);
          } else {
            let changed = false;
            if (parsedBc.orientation !== 'vertical' && parsedBc.orientation !== 'horizontal') {
              parsedBc.orientation = CORE_SYSTEM_POLICY.BARCODE_CORE.DEFAULT_ORIENTATION;
              changed = true;
            }
            if (parsedBc.pagesMode !== 'every-page' && parsedBc.pagesMode !== 'first-page') {
              parsedBc.pagesMode = CORE_SYSTEM_POLICY.BARCODE_CORE.DEFAULT_PAGES_MODE;
              changed = true;
            }
            if (typeof parsedBc.pidPadding !== 'number' || parsedBc.pidPadding < 1 || parsedBc.pidPadding > 6) {
              parsedBc.pidPadding = CORE_SYSTEM_POLICY.BARCODE_CORE.DEFAULT_PID_PADDING;
              changed = true;
            }
            if (changed) {
              localStorage.setItem(BARCODE_CONFIG_KEY, JSON.stringify(parsedBc));
              repairedKeys.push(`${BARCODE_CONFIG_KEY}:normalized`);
            }
          }
        } catch (err) {
          quarantineCorruptKey(
            BARCODE_CONFIG_KEY,
            rawBarcode,
            err instanceof Error ? err.message : 'Malformed barcode config JSON'
          );
          localStorage.removeItem(BARCODE_CONFIG_KEY);
          repairedKeys.push(BARCODE_CONFIG_KEY);
        }
      }
    }
  } catch {
    // Non-fatal: never block app boot
  }

  const verified = verifyAllCoreInvariants();
  return {
    ok: verified.ok,
    repairedKeys,
    verified,
  };
}
