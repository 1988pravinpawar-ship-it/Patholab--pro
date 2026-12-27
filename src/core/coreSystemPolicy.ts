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

import { UPI_QR_CORE_SPEC, verifyCoreQrPaymentInvariants } from './qrPaymentPolicy';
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
  DEFAULT_RESULT_CORE_LOCK: Object.freeze({
    ENABLED: true,
    HIDDEN_BY_DEFAULT_IN_POPUP: true,
    AUTO_FILL_ON_NEW_REPORTS_WITHOUT_BUTTON: true,
    NEVER_OVERWRITE_EXISTING_SAVED_RESULTS: true,
    ALLOW_UPGRADES_WITHOUT_BREAKING: true,
  }),
  PRINT_ENGINE_CORE_LOCK: Object.freeze({
    ISOLATE_OVERFLOW_RESET_FROM_PRINT_SHEETS: true,
    MULTI_PAGE_BILL_CLOSED_BORDERS: true,
    DEDICATED_DOCTOR_STATEMENT_A4_PRINT: true,
  }),
  QR_SCANNABLE_MIN_LOCK: Object.freeze({
    MIN_SCANNABLE_SIZE_MM: 16,
    AUTO_SHRINK_ENABLED: true,
    NEVER_BELOW_SCANNABLE_FLOOR: true,
  }),
  REPORT_STATIC_QR_CORE_LOCK: Object.freeze({
    NO_AMOUNT_LOCK_ON_REPORT: true,
    USER_CONTROLLED_ONLY_IGNORES_PAID_STATUS: true,
    SHOW_ACCOUNT_NAME_AND_UPI_SUPPORTED: true,
    NEVER_PUSH_TO_EXTRA_PAGE_FOR_QR_ONLY: true,
  }),
  DOCTOR_LEDGER_CORE_LOCK: Object.freeze({
    NORMALIZE_DATES_TO_YYYY_MM_DD: true,
    EDITABLE_COMMISSION_PERCENT: true,
    SHOW_NEGATIVE_DEDUCTIONS_EXPLICITLY: true,
    ALLOW_BACKDATED_PAYMENT_ENTRY: true,
    EXCEL_AND_CSV_EXPORT_ENABLED: true,
  }),
});

export interface CoreInvariantCheckResult {
  ok: boolean;
  checks: {
    qrPayment: { ok: boolean; errors: string[] };
    reportUi: { ok: boolean; errors: string[] };
    barcodeAndDate: { ok: boolean; errors: string[] };
    storageAndOffline: { ok: boolean; errors: string[] };
    defaultResult: { ok: boolean; errors: string[] };
    printAndQrFloor: { ok: boolean; errors: string[] };
    doctorLedger: { ok: boolean; errors: string[] };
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

export function verifyDefaultResultCorePolicy(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const lock = CORE_SYSTEM_POLICY.DEFAULT_RESULT_CORE_LOCK;
  if (!lock.ENABLED) {
    errors.push('DEFAULT_RESULT_CORE_LOCK.ENABLED must stay true');
  }
  if (!lock.HIDDEN_BY_DEFAULT_IN_POPUP) {
    errors.push('DEFAULT_RESULT_CORE_LOCK.HIDDEN_BY_DEFAULT_IN_POPUP must stay true');
  }
  if (!lock.AUTO_FILL_ON_NEW_REPORTS_WITHOUT_BUTTON) {
    errors.push('DEFAULT_RESULT_CORE_LOCK.AUTO_FILL_ON_NEW_REPORTS_WITHOUT_BUTTON must stay true');
  }
  if (!lock.NEVER_OVERWRITE_EXISTING_SAVED_RESULTS) {
    errors.push('DEFAULT_RESULT_CORE_LOCK.NEVER_OVERWRITE_EXISTING_SAVED_RESULTS must stay true');
  }
  if (!lock.ALLOW_UPGRADES_WITHOUT_BREAKING) {
    errors.push('DEFAULT_RESULT_CORE_LOCK.ALLOW_UPGRADES_WITHOUT_BREAKING must stay true');
  }
  return { ok: errors.length === 0, errors };
}

export function verifyPrintAndQrFloorPolicy(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const pLock = CORE_SYSTEM_POLICY.PRINT_ENGINE_CORE_LOCK;
  const qLock = CORE_SYSTEM_POLICY.QR_SCANNABLE_MIN_LOCK;
  const rLock = CORE_SYSTEM_POLICY.REPORT_STATIC_QR_CORE_LOCK;
  if (!pLock.ISOLATE_OVERFLOW_RESET_FROM_PRINT_SHEETS) errors.push('PRINT_ENGINE_CORE_LOCK.ISOLATE_OVERFLOW_RESET_FROM_PRINT_SHEETS must stay true');
  if (!pLock.MULTI_PAGE_BILL_CLOSED_BORDERS) errors.push('PRINT_ENGINE_CORE_LOCK.MULTI_PAGE_BILL_CLOSED_BORDERS must stay true');
  if (qLock.MIN_SCANNABLE_SIZE_MM < 15) errors.push('QR_SCANNABLE_MIN_LOCK.MIN_SCANNABLE_SIZE_MM must be >= 15mm');
  if (!qLock.NEVER_BELOW_SCANNABLE_FLOOR) errors.push('QR_SCANNABLE_MIN_LOCK.NEVER_BELOW_SCANNABLE_FLOOR must stay true');
  if (!rLock.NO_AMOUNT_LOCK_ON_REPORT) errors.push('REPORT_STATIC_QR_CORE_LOCK.NO_AMOUNT_LOCK_ON_REPORT must stay true');
  if (!rLock.USER_CONTROLLED_ONLY_IGNORES_PAID_STATUS) errors.push('REPORT_STATIC_QR_CORE_LOCK.USER_CONTROLLED_ONLY_IGNORES_PAID_STATUS must stay true');
  if (!rLock.NEVER_PUSH_TO_EXTRA_PAGE_FOR_QR_ONLY) errors.push('REPORT_STATIC_QR_CORE_LOCK.NEVER_PUSH_TO_EXTRA_PAGE_FOR_QR_ONLY must stay true');
  if (UPI_QR_CORE_SPEC.ALLOW_PERCENT_ENCODED_AT_IN_VPA) errors.push('UPI_QR_CORE_SPEC.ALLOW_PERCENT_ENCODED_AT_IN_VPA must stay false');
  if (UPI_QR_CORE_SPEC.ERROR_CORRECTION !== 'M') errors.push('UPI_QR_CORE_SPEC.ERROR_CORRECTION must stay M');
  if (UPI_QR_CORE_SPEC.QUIET_ZONE_MARGIN < 3) errors.push('UPI_QR_CORE_SPEC.QUIET_ZONE_MARGIN must be >= 3');
  return { ok: errors.length === 0, errors };
}

export function verifyDoctorLedgerCorePolicy(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const dLock = CORE_SYSTEM_POLICY.DOCTOR_LEDGER_CORE_LOCK;
  if (!dLock.NORMALIZE_DATES_TO_YYYY_MM_DD) errors.push('DOCTOR_LEDGER_CORE_LOCK.NORMALIZE_DATES_TO_YYYY_MM_DD must stay true');
  if (!dLock.EDITABLE_COMMISSION_PERCENT) errors.push('DOCTOR_LEDGER_CORE_LOCK.EDITABLE_COMMISSION_PERCENT must stay true');
  if (!dLock.SHOW_NEGATIVE_DEDUCTIONS_EXPLICITLY) errors.push('DOCTOR_LEDGER_CORE_LOCK.SHOW_NEGATIVE_DEDUCTIONS_EXPLICITLY must stay true');
  if (!dLock.EXCEL_AND_CSV_EXPORT_ENABLED) errors.push('DOCTOR_LEDGER_CORE_LOCK.EXCEL_AND_CSV_EXPORT_ENABLED must stay true');
  return { ok: errors.length === 0, errors };
}

export function verifyAllCoreInvariants(): CoreInvariantCheckResult {
  const qrPayment = verifyCoreQrPaymentInvariants();
  const reportUi = verifyCoreReportUiRules();
  const barcodeAndDate = verifyCoreBarcodeAndDatePolicy();
  const storageAndOffline = verifyStorageAndOfflineRules();
  const defaultResult = verifyDefaultResultCorePolicy();
  const printAndQrFloor = verifyPrintAndQrFloorPolicy();
  const doctorLedger = verifyDoctorLedgerCorePolicy();
  const errors = [
    ...qrPayment.errors,
    ...reportUi.errors,
    ...barcodeAndDate.errors,
    ...storageAndOffline.errors,
    ...defaultResult.errors,
    ...printAndQrFloor.errors,
    ...doctorLedger.errors,
  ];
  return {
    ok: errors.length === 0,
    checks: {
      qrPayment,
      reportUi,
      barcodeAndDate,
      storageAndOffline,
      defaultResult,
      printAndQrFloor,
      doctorLedger,
    },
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
