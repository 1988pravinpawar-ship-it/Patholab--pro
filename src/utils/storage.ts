import { expandBilirubinTestIds } from './cbcOrder';
import { 
  TestParameter, 
  PatientLabReport, 
  PatientInfo,
  LabSettings, 
  DailyBackupSnapshot,
  ProfilePackage,
  DoctorProfile,
  ExpenseEntry,
  ReagentItem,
  PrintPageSettings,
  LabInvoice,
  PaymentRecord,
  RefundRecord,
  DoctorPayment,
  DoctorLedgerEntry,
  DoctorStatementPrintRecord,
  SignatoryMasterItem,
  UserAccount,
  DeletedRecordItem,
  AuditEditHistoryItem,
  BackupHistoryRecord,
  AiActivityLogItem,
  SoftwareVersionRecord,
  BillCorrectionAudit,
  DeliveryRecord,
  ScreenLayoutPreferences,
  BillPageSetup,
  BillPrintOverrideSnapshot,
  BillItem,
  BillingDetails,
} from '../types/pathology';
import { DEFAULT_TESTS, DEFAULT_LAB_SETTINGS } from '../data/defaultTests';
import { getParameterFieldType, getParameterDropdownOptions } from './fieldTypes';
import { APP_VERSION } from './appVersion';
import { computeBilling, calculateDoctorCommissionBase, calculateReportTotals } from './calculator';
import { sha256HexSync, hashPinSync } from './authCrypto';
import {
  TENANT_STORAGE_KEY,
  STORE_INITIALIZED_KEY,
  MIGRATION_V340_KEY,
  MIGRATION_V400_KEY,
  PRE_V400_SNAPSHOT_KEY,
  MIGRATION_V410_KEY,
  PRE_V410_SNAPSHOT_KEY,
  USER_LAYOUT_PREFIX,
  USER_THEME_PREFIX,
  USER_FONTSIZE_PREFIX,
  ACTIVE_DRAFT_KEY,
  BASE_STORAGE_KEYS,
  SHADOW_KEYS,
  KNOWN_DEFAULT_TEST_IDS_KEY,
  DELETED_DEFAULT_TEST_IDS_KEY,
  UNLIMITED_SNAPSHOTS_IDB_KEY,
  getActiveTenantId,
  setActiveTenantId,
  resolveTenantStorageKey,
  openShadowDb,
  putShadowKey,
  getShadowKey,
  syncAllToShadowVault,
  quarantineCorruptKey,
  getQuarantinedKeys,
  emitStorageHealthAlert,
} from './storageKeys';
import {
  exportBackupV2,
  inspectBackupPayloadV2,
  atomicRestoreFromBackup,
  recoverInterruptedRestoreIfNeeded,
} from './backupCrypto';

export {
  getActiveTenantId,
  setActiveTenantId,
  syncAllToShadowVault,
  quarantineCorruptKey,
  getQuarantinedKeys,
  exportBackupV2,
  inspectBackupPayloadV2,
  atomicRestoreFromBackup,
  recoverInterruptedRestoreIfNeeded,
};

const IDB_STORE = 'kv_store';

const STORAGE_KEYS = new Proxy(BASE_STORAGE_KEYS, {
  get(target, prop: keyof typeof BASE_STORAGE_KEYS) {
    const base = target[prop];
    return resolveTenantStorageKey(base);
  },
});

let cachedReportsRaw: string | null = null;
let cachedReportsTenant: string | null = null;
let cachedReportsList: PatientLabReport[] | null = null;
let cachedReportsOverflowed = false;
let cachedStorageMetrics: { usedKB: number; percentUsed: number; itemCount: number } | null = null;
let cachedStorageMetricsAt = 0;

function invalidateStorageMetricsCache(): void {
  cachedStorageMetricsAt = 0;
}

const inMemoryStorageFallback = new Map<string, string>();

function readStorageWithFallback(key: string): string | null {
  const mem = inMemoryStorageFallback.get(key);
  if (mem !== undefined) return mem;
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorageAndShadow(key: string, serialized: string): void {
  inMemoryStorageFallback.set(key, serialized);
  void putShadowKey(key, serialized);
  if (key.endsWith(BASE_STORAGE_KEYS.REPORTS)) {
    cachedReportsRaw = null;
    cachedReportsList = null;
  }
  try {
    localStorage.setItem(key, serialized);
    inMemoryStorageFallback.delete(key);
    invalidateStorageMetricsCache();
  } catch (e) {
    // IMMUTABLE BUILD RULE: Never delete or drop any report, bill, or record on quota limit —
    // full dataset is safely persisted in memory + PC storage (IndexedDB + Electron Disk Vault).
    console.warn(`localStorage quota reached for ${key}; preserving 100% in PC IndexedDB/Vault:`, e);
    try {
      const bridge = typeof window !== 'undefined'
        ? (window as unknown as {
            patholabDesktop?: {
              savePersistentVault?: (entries: Record<string, string>, opts?: { allowOverwriteEmpty?: boolean }) => Promise<unknown>;
            };
          }).patholabDesktop
        : undefined;
      if (bridge?.savePersistentVault) {
        void bridge.savePersistentVault({ [key]: serialized }, { allowOverwriteEmpty: false });
      }
    } catch {
      // non-fatal
    }
  }
}

export async function hydrateFromShadowVault(): Promise<{ restoredKeys: string[] }> {
  const restoredKeys: string[] = [];
  try {
    if (typeof localStorage === 'undefined') return { restoredKeys };
    const db = await openShadowDb();
    if (!db) return { restoredKeys };
    const tenant = getActiveTenantId();
    await new Promise<void>((resolve) => {
      const store = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE);
      const keys = SHADOW_KEYS.map((baseKey) => (tenant && tenant !== 'default' ? `${tenant}__${baseKey}` : baseKey));
      let remaining = keys.length;
      if (remaining === 0) {
        resolve();
        return;
      }
      keys.forEach((key) => {
        const localVal = localStorage.getItem(key);
        const req = store.get(key);
        req.onsuccess = () => {
          const shadowVal = req.result;
          const isReportsOrInvoices =
            key.endsWith(BASE_STORAGE_KEYS.REPORTS) || key.endsWith(BASE_STORAGE_KEYS.INVOICES);
          const shadowHasMoreData =
            isReportsOrInvoices &&
            typeof shadowVal === 'string' &&
            typeof localVal === 'string' &&
            shadowVal.length > localVal.length;
          if (
            typeof shadowVal === 'string' &&
            shadowVal.trim().length > 2 &&
            (!localVal ||
              localVal === '[]' ||
              localVal === '{}' ||
              shadowHasMoreData ||
              (key.endsWith(BASE_STORAGE_KEYS.REPORTS) &&
                localVal.includes('rep-demo-001') &&
                !shadowVal.includes('rep-demo-001')))
          ) {
            try {
              localStorage.setItem(key, shadowVal);
              if (key.endsWith(BASE_STORAGE_KEYS.REPORTS)) {
                cachedReportsRaw = null;
                cachedReportsList = null;
                cachedReportsOverflowed = false;
              }
              restoredKeys.push(key);
            } catch {
              // If localStorage is full, still hydrate full reports array straight into memory from PC IndexedDB!
              if (key.endsWith(BASE_STORAGE_KEYS.REPORTS)) {
                try {
                  const parsed = JSON.parse(shadowVal);
                  if (Array.isArray(parsed)) {
                    cachedReportsTenant = key;
                    cachedReportsRaw = shadowVal;
                    cachedReportsList = parsed.map((r: any, idx: number) => normalizeStoredReport(r, idx));
                    cachedReportsOverflowed = true;
                    restoredKeys.push(key);
                  }
                } catch {
                  // ignore corrupt shadow payload
                }
              }
            }
          }
          remaining--;
          if (remaining === 0) {
            resolve();
          }
        };
        req.onerror = () => {
          remaining--;
          if (remaining === 0) {
            resolve();
          }
        };
      });
    });
    if (restoredKeys.length === 0) {
      await syncAllToShadowVault();
    }
  } catch {
    // ignore
  }
  return { restoredKeys };
}

export function getStoredSettings(): LabSettings {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.SETTINGS);
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const migratedAlready = localStorage.getItem(MIGRATION_V340_KEY) === '1';
          if (!migratedAlready) {
            if (parsed.defaultExpensePercentage === 15) {
              parsed.defaultExpensePercentage = 0;
            }
            const mergedOnce = { ...DEFAULT_LAB_SETTINGS, ...parsed, closedAccountMonths: [] };
            localStorage.setItem(MIGRATION_V340_KEY, '1');
            saveSettings(mergedOnce);
            return mergedOnce;
          }
          // Monthly account locking has been permanently removed per owner request
          return { ...DEFAULT_LAB_SETTINGS, ...parsed, closedAccountMonths: [] };
        }
        quarantineCorruptKey(STORAGE_KEYS.SETTINGS, data, 'Invalid settings object structure');
        return {
          ...DEFAULT_LAB_SETTINGS,
          corruptStorageQuarantineNotice: 'सेटिंग्ज डेटा खराब आढळल्यामुळे Quarantine मध्ये सुरक्षित केला आहे.',
        };
      } catch (parseErr) {
        console.error('Corrupt settings JSON quarantined:', parseErr);
        quarantineCorruptKey(STORAGE_KEYS.SETTINGS, data, String(parseErr));
        return {
          ...DEFAULT_LAB_SETTINGS,
          corruptStorageQuarantineNotice: 'सेटिंग्ज डेटा खराब आढळल्यामुळे Quarantine मध्ये सुरक्षित केला आहे.',
        };
      }
    }
  } catch (e) {
    console.error('Failed to load settings:', e);
  }
  return DEFAULT_LAB_SETTINGS;
}

export function saveSettings(settings: LabSettings): void {
  try {
    const serialized = JSON.stringify(settings);
    writeStorageAndShadow(STORAGE_KEYS.SETTINGS, serialized);
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

function getDeletedDefaultTestIds(): Set<string> {
  try {
    const raw = localStorage.getItem(resolveTenantStorageKey(DELETED_DEFAULT_TEST_IDS_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.filter((id) => typeof id === 'string'));
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function markDefaultTestDeleted(testId: string): void {
  if (!testId) return;
  try {
    const key = resolveTenantStorageKey(DELETED_DEFAULT_TEST_IDS_KEY);
    const set = getDeletedDefaultTestIds();
    set.add(testId);
    writeStorageAndShadow(key, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function getKnownDefaultTestIds(): Set<string> | null {
  try {
    const raw = localStorage.getItem(resolveTenantStorageKey(KNOWN_DEFAULT_TEST_IDS_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.filter((id) => typeof id === 'string'));
    }
  } catch {
    // ignore
  }
  return null;
}

export function getStoredTests(): TestParameter[] {
  const enrich = (t: TestParameter): TestParameter => ({
    ...t,
    fieldType: t.fieldType || getParameterFieldType(t, t.name, t.category),
    dropdownOptions: t.dropdownOptionsCustomized
      ? Array.isArray(t.dropdownOptions)
        ? t.dropdownOptions
        : []
      : t.dropdownOptions && t.dropdownOptions.length > 0
      ? t.dropdownOptions
      : getParameterDropdownOptions(t, t.name),
  });
  try {
    const data = localStorage.getItem(STORAGE_KEYS.TESTS);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) {
            return [];
          }
          if (parsed.length > 0) {
            let working: TestParameter[] = parsed;
            let changed = false;

            // One-time v4.0.2 cleanup: remove extra unrequested CBC analyzer/legacy defaults & separate ESR from CBC
            const cbcTestsSyncKey = resolveTenantStorageKey('patholab_cbc_tests_sync_v4_0_2');
            if (localStorage.getItem(cbcTestsSyncKey) !== '1') {
              const removedExtraCbcIds = new Set([
                'cbc-plcc',
                'cbc-ps',
                'cbc-3part-lymph',
                'cbc-3part-mid',
                'cbc-3part-gran',
                'cbc-anc',
                'cbc-alc',
                'cbc-aec',
                'cbc-amc',
                'cbc-abc',
                'cbc-retic',
                'cbc-rpi',
              ]);
              const beforeLen = working.length;
              working = working.filter((t: TestParameter) => !removedExtraCbcIds.has(t.id));
              if (working.length !== beforeLen) {
                changed = true;
              }
              working.forEach((t: TestParameter) => {
                if (t.id === 'cbc-esr' && t.category === 'Complete Blood Count (CBC)') {
                  t.category = 'Haematology / ESR';
                  t.marathiCategory = 'हिमॅटॉलॉजी / ईएसआर';
                  changed = true;
                }
              });
              try {
                localStorage.setItem(cbcTestsSyncKey, '1');
              } catch {
                // ignore quota errors
              }
            }

            // One-time non-destructive sync for CRP, ASO, RA Quantitative labels, fees & costs
            const crpAsoRaTestsSyncKey = resolveTenantStorageKey('patholab_crp_aso_ra_tests_sync_v4_2_1');
            if (localStorage.getItem(crpAsoRaTestsSyncKey) !== '1') {
              const quantIds = new Set(['sero-crp', 'sero-aso', 'sero-ra']);
              working.forEach((t: TestParameter) => {
                if (!quantIds.has(t.id)) return;
                const defT = DEFAULT_TESTS.find((d) => d.id === t.id);
                if (!defT) return;
                t.name = defT.name;
                t.marathiName = defT.marathiName;
                t.fieldType = defT.fieldType;
                if (t.defaultFee === undefined || t.defaultFee === null) t.defaultFee = defT.defaultFee;
                if (t.defaultCost === undefined || t.defaultCost === null) t.defaultCost = defT.defaultCost;
                t.clinicalNotes = defT.clinicalNotes;
                t.clinicalNotesMarathi = defT.clinicalNotesMarathi;
                changed = true;
              });
              try {
                localStorage.setItem(crpAsoRaTestsSyncKey, '1');
              } catch {
                // ignore quota errors
              }
            }

            // One-time non-destructive sync: standardize Absent / Present +..++++ dropdown grading
            const absentPresentSyncKey = resolveTenantStorageKey('patholab_absent_present_grade_sync_v4_2_3');
            if (localStorage.getItem(absentPresentSyncKey) !== '1') {
              const gradedIds = new Set([
                'urine-alb',
                'urine-sug',
                'urine-bile-salts',
                'urine-bile-pigments',
                'diab-usl-fasting',
                'diab-usl-pp',
                'diab-usl-random',
                'stool-macro-mucus',
                'stool-macro-blood',
                'stool-chem-reducing',
                'stool-micro-veg-cells',
                'stool-micro-starch',
                'stool-micro-elastic',
                'stool-micro-muscle',
                'stool-micro-fats',
                'stool-micro-macrophages',
                'semen-other-parasite',
                'semen-other-trichomonas',
              ]);
              const standardOpts = ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'];
              working.forEach((t: TestParameter) => {
                if (!gradedIds.has(t.id)) return;
                t.fieldType = 'Dropdown';
                t.dropdownOptions = [...standardOpts];
                t.dropdownOptionsCustomized = true;
                t.quickOptions = [...standardOpts];
                if (
                  !t.normalRange ||
                  t.normalRange === 'Nil / Negative' ||
                  t.normalRange === 'Negative / Absent'
                ) {
                  t.normalRange = 'Absent';
                }
                if (t.id.startsWith('diab-usl-') && (!t.unit || t.unit === '-')) {
                  t.unit = 'Qualitative';
                }
                changed = true;
              });
              try {
                localStorage.setItem(absentPresentSyncKey, '1');
              } catch {
                // ignore quota errors
              }
            }

            // One-time non-destructive sync for verified clinical standards (WHO 2021, ADA, KDIGO, Thyrocare, Metropolis).
            // Updates ONLY reference range text/bounds & lft-protein label; NEVER touches fees, costs, custom tests,
            // profiles, or any previously saved patient reports/bills.
            const verifiedRangesSyncKey = resolveTenantStorageKey('patholab_verified_clinical_ranges_sync_v4_2_4');
            if (localStorage.getItem(verifiedRangesSyncKey) !== '1') {
              const verifiedIds = new Set([
                'lft-protein',
                'diab-hba1c',
                'sero-crp',
                'sero-vitb12',
                'card-trop-i',
                'urine-microalbumin',
                'lip-hdl-ldl',
                'semen-micro-count',
                'semen-micro-motility',
                'semen-micro-abnormal-morph',
              ]);
              working.forEach((t: TestParameter) => {
                if (!verifiedIds.has(t.id)) return;
                const defT = DEFAULT_TESTS.find((d) => d.id === t.id);
                if (!defT) return;
                if (t.id === 'lft-protein') {
                  t.name = defT.name;
                  t.marathiName = defT.marathiName;
                }
                t.normalRange = defT.normalRange;
                if (defT.minNormal !== undefined) t.minNormal = defT.minNormal;
                else delete t.minNormal;
                if (defT.maxNormal !== undefined) t.maxNormal = defT.maxNormal;
                else delete t.maxNormal;
                changed = true;
              });
              try {
                localStorage.setItem(verifiedRangesSyncKey, '1');
              } catch {
                // ignore quota errors
              }
            }

            const existingIds = new Set(working.map((t: TestParameter) => t.id));
            const deletedIds = getDeletedDefaultTestIds();
            const knownDefaultIds = getKnownDefaultTestIds();
            DEFAULT_TESTS.forEach((defT) => {
              if (existingIds.has(defT.id) || deletedIds.has(defT.id)) return;
              // Once known defaults are recorded, only append genuinely NEW tests added in future updates
              if (knownDefaultIds && knownDefaultIds.has(defT.id)) return;
              working.push(defT);
              changed = true;
            });
            try {
              const allKnown = new Set<string>(knownDefaultIds ? Array.from(knownDefaultIds) : []);
              let knownUpdated = !knownDefaultIds;
              DEFAULT_TESTS.forEach((d) => {
                if (!allKnown.has(d.id)) {
                  allKnown.add(d.id);
                  knownUpdated = true;
                }
              });
              if (knownUpdated) {
                writeStorageAndShadow(
                  resolveTenantStorageKey(KNOWN_DEFAULT_TEST_IDS_KEY),
                  JSON.stringify(Array.from(allKnown))
                );
              }
            } catch {
              // ignore
            }
            if (changed) {
              saveTests(working);
            }
            return working.map(enrich);
          }
        } else {
          quarantineCorruptKey(STORAGE_KEYS.TESTS, data, 'Tests store is not an array');
          return DEFAULT_TESTS.map(enrich);
        }
      } catch (parseErr) {
        console.error('Corrupt tests master JSON quarantined:', parseErr);
        quarantineCorruptKey(STORAGE_KEYS.TESTS, data, String(parseErr));
        // Do NOT overwrite raw corrupt key on disk
        return DEFAULT_TESTS.map(enrich);
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load tests master:', e);
  }
  // Return defaults in memory ONLY without clobbering IndexedDB Shadow Vault or Disk Vault
  return DEFAULT_TESTS.map(enrich);
}

export function saveTests(tests: TestParameter[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.TESTS, JSON.stringify(tests));
  } catch (e) {
    console.error('Failed to save tests master:', e);
  }
}

export function resetTestsToDefault(): TestParameter[] {
  saveTests(DEFAULT_TESTS);
  return DEFAULT_TESTS;
}

// Initial sample patient report for demonstration
const SAMPLE_REPORTS: PatientLabReport[] = [
  {
    id: 'rep-demo-001',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'Completed',
    technicianName: 'Pravin Pawar (DMLT)',
    pathologistName: 'Dr. Sachin M. Kulkarni (M.D. Path)',
    overallInterpretation: 'Hemoglobin is slightly low (Mild Anemia). Fasting sugar and ESR are mildly elevated. Clinical correlation and iron-rich diet advised.',
    patient: {
      id: 'pid-001',
      patientId: '1',
      fullName: 'Ganesh Tukaram Shinde',
      age: 48,
      ageUnit: 'years',
      gender: 'Male',
      contact: '9822011223',
      address: 'Warje, Pune - 411058',
      referringDoctor: 'Dr. Anand Joshi (M.D. Medicine)',
      sampleCollectionDate: new Date().toISOString().split('T')[0],
      reportDate: new Date().toISOString().split('T')[0],
      sampleType: 'Whole Blood (EDTA) & Fluoride Plasma',
    },
    results: [
      {
        testId: 'cbc-hb',
        testName: 'Hemoglobin (Hb)',
        marathiName: 'हिमोग्लोबिन (Hb)',
        category: 'Complete Blood Count (CBC)',
        result: '11.8',
        numericResult: 11.8,
        unit: 'g/dL',
        normalRange: '13.0 - 17.0',
        status: 'low',
        fee: 150,
        customNote: 'Mild anemia noted.',
        indicationsNotes: 'Low indicates iron deficiency anemia or chronic blood loss.',
      },
      {
        testId: 'cbc-wbc',
        testName: 'Total WBC Count (TLC)',
        marathiName: 'एकूण पांढऱ्या पेशी (WBC)',
        category: 'Complete Blood Count (CBC)',
        result: '8,400',
        numericResult: 8400,
        unit: '/cumm',
        normalRange: '4,000 - 11,000',
        status: 'normal',
        fee: 120,
        indicationsNotes: 'Normal immune response.',
      },
      {
        testId: 'cbc-platelets',
        testName: 'Platelet Count',
        marathiName: 'प्लेटलेट्स संख्या (Platelets)',
        category: 'Complete Blood Count (CBC)',
        result: '2,65,000',
        numericResult: 265000,
        unit: '/cumm',
        normalRange: '1,50,000 - 4,50,000',
        status: 'normal',
        fee: 150,
      },
      {
        testId: 'cbc-esr',
        testName: 'ESR (Erythrocyte Sedimentation Rate)',
        marathiName: 'ईएसआर (ESR)',
        category: 'Haematology / ESR',
        result: '24',
        numericResult: 24,
        unit: 'mm/1st hr',
        normalRange: '0 - 15',
        status: 'high',
        fee: 100,
        customNote: 'Mild inflammatory state possible.',
        indicationsNotes: 'High indicates mild inflammatory state.',
      },
      {
        testId: 'diab-fbs',
        testName: 'Fasting Blood Sugar (FBS)',
        marathiName: 'फास्टिंग ब्लड शुगर (उपाशीपोटी)',
        category: 'Diabetes / Glucose',
        result: '118',
        numericResult: 118,
        unit: 'mg/dL',
        normalRange: '70 - 99',
        status: 'high',
        fee: 80,
        customNote: 'Impaired fasting glucose (Prediabetes).',
        indicationsNotes: 'Prediabetes stage. Needs lifestyle and diet changes.',
      },
      {
        testId: 'kft-creat',
        testName: 'Serum Creatinine',
        marathiName: 'सिरम क्रिएटिनिन (Creatinine)',
        category: 'Kidney Function Test (KFT)',
        result: '0.95',
        numericResult: 0.95,
        unit: 'mg/dL',
        normalRange: '0.7 - 1.3',
        status: 'normal',
        fee: 150,
      },
    ],
    billing: {
      grossAmount: 750,
      expenseName: 'Lab Processing Expense',
      expensePercentage: 0,
      expenseAmount: 0,
      expenseType: 'percentage',
      discountPercentage: 10,
      discountAmount: 75,
      discountType: 'percentage',
      otherCharges: 0,
      netPatientPayable: 675,
      netLabIncome: 562.5,
      paidAmount: 675,
      balanceAmount: 0,
      paymentMode: 'UPI ID / QR',
      paymentStatus: 'Paid',
      billingInstructions: 'ज्येष्ठ नागरिक / १०% विशेष सवलत लागू केली आहे.',
    },
  },
];

const VALID_REPORT_STATUSES = new Set<PatientLabReport['status']>(['Draft', 'Completed', 'Delivered']);

export function normalizeStoredReport(raw: any, idx = 0): PatientLabReport {
  const r = raw && typeof raw === 'object' ? raw : {};
  const rawPatient = r.patient && typeof r.patient === 'object' ? r.patient : {};
  const rawBilling = r.billing && typeof r.billing === 'object' ? r.billing : {};
  const rawStatus = r.status;

  let canonicalStatus: PatientLabReport['status'] = 'Completed';
  let preservedReportStatus = r.reportStatus;

  if (typeof rawStatus === 'string' && VALID_REPORT_STATUSES.has(rawStatus as PatientLabReport['status'])) {
    canonicalStatus = rawStatus as PatientLabReport['status'];
  } else if (typeof rawStatus === 'string' && rawStatus.trim() !== '') {
    const trimmed = rawStatus.trim();
    if (trimmed === 'Result Pending' || trimmed === 'Verification Pending' || trimmed === 'Recheck Required') {
      canonicalStatus = 'Draft';
    } else if (trimmed === 'Printed') {
      canonicalStatus = 'Completed';
    } else {
      canonicalStatus = 'Completed';
    }
    if (!preservedReportStatus) {
      preservedReportStatus = trimmed as PatientLabReport['reportStatus'];
    }
  } else if (preservedReportStatus === 'Result Pending' || preservedReportStatus === 'Draft') {
    canonicalStatus = 'Draft';
  } else if (preservedReportStatus === 'Delivered') {
    canonicalStatus = 'Delivered';
  }

  const todayDate = new Date().toISOString().slice(0, 10);
  const normalizedPatient = {
    ...rawPatient,
    id: rawPatient.id ?? `pid-${idx}`,
    patientId: rawPatient.patientId ?? `PID-${idx + 100}`,
    fullName: rawPatient.fullName ?? 'रुग्ण नाव',
    age: rawPatient.age ?? '',
    ageUnit: rawPatient.ageUnit ?? 'years',
    gender: rawPatient.gender ?? 'Male',
    contact: rawPatient.contact ?? '',
    address: rawPatient.address ?? '',
    referringDoctor: rawPatient.referringDoctor ?? 'Self',
    sampleCollectionDate: rawPatient.sampleCollectionDate ?? todayDate,
    reportDate: rawPatient.reportDate ?? todayDate,
    sampleType: rawPatient.sampleType ?? 'Whole Blood',
  };

  const normalizedBilling = {
    ...rawBilling,
    grossAmount: rawBilling.grossAmount ?? 0,
    expenseName: rawBilling.expenseName ?? 'Lab Processing Expense',
    expensePercentage: rawBilling.expensePercentage ?? 0,
    expenseAmount: rawBilling.expenseAmount ?? 0,
    expenseType: rawBilling.expenseType ?? 'percentage',
    discountPercentage: rawBilling.discountPercentage ?? 0,
    discountAmount: rawBilling.discountAmount ?? 0,
    discountType: rawBilling.discountType ?? 'percentage',
    otherCharges: rawBilling.otherCharges ?? 0,
    netPatientPayable: rawBilling.netPatientPayable ?? 0,
    netLabIncome: rawBilling.netLabIncome ?? 0,
    paidAmount: rawBilling.paidAmount ?? 0,
    balanceAmount: rawBilling.balanceAmount ?? 0,
    paymentMode: rawBilling.paymentMode ?? 'Cash',
    paymentStatus: rawBilling.paymentStatus ?? 'Paid',
    billingInstructions: rawBilling.billingInstructions ?? '',
  };

  const normalized: PatientLabReport = {
    ...r,
    id: r.id ?? `rep-${idx}-${Date.now()}`,
    createdAt: r.createdAt ?? new Date().toISOString(),
    updatedAt: r.updatedAt ?? new Date().toISOString(),
    status: canonicalStatus,
    ...(preservedReportStatus !== undefined ? { reportStatus: preservedReportStatus } : {}),
    technicianName: r.technicianName ?? '',
    pathologistName: r.pathologistName ?? '',
    overallInterpretation: r.overallInterpretation ?? '',
    patient: normalizedPatient,
    results: Array.isArray(r.results) ? r.results : [],
    billing: normalizedBilling,
  };

  return normalized;
}

export function getStoredReports(): PatientLabReport[] {
  try {
    const reportsKey = STORAGE_KEYS.REPORTS;
    // If reports overflowed localStorage quota into PC IndexedDB/Vault, always serve the complete in-memory set
    if (cachedReportsOverflowed && cachedReportsList && cachedReportsTenant === reportsKey) {
      return cachedReportsList;
    }
    const data = localStorage.getItem(reportsKey);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      if (cachedReportsList && cachedReportsTenant === reportsKey && cachedReportsRaw === data) {
        return cachedReportsList;
      }
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          const normalized = parsed.length === 0 ? [] : parsed.map((r: any, idx: number) => normalizeStoredReport(r, idx));
          cachedReportsTenant = reportsKey;
          cachedReportsRaw = data;
          cachedReportsList = normalized;
          cachedReportsOverflowed = false;
          return normalized;
        }
        quarantineCorruptKey(reportsKey, data, 'Reports store is not an array');
        return [];
      } catch (parseErr) {
        console.error('Corrupt reports JSON quarantined:', parseErr);
        quarantineCorruptKey(reportsKey, data, String(parseErr));
        return [];
      }
    }
    if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load reports:', e);
    return [];
  }
  // Return sample reports in memory ONLY so an empty origin never overwrites the saved vault
  return SAMPLE_REPORTS;
}

export function saveReports(reports: PatientLabReport[]): void {
  const reportsKey = STORAGE_KEYS.REPORTS;
  const serialized = JSON.stringify(reports);
  // Always update in-memory cache and IndexedDB (GBs of PC storage) so ZERO reports are ever lost
  cachedReportsTenant = reportsKey;
  cachedReportsRaw = serialized;
  cachedReportsList = reports;
  void putShadowKey(reportsKey, serialized);
  try {
    localStorage.setItem(reportsKey, serialized);
    cachedReportsOverflowed = false;
    invalidateStorageMetricsCache();
  } catch (e) {
    // IMMUTABLE RULE: Never truncate or delete any report if localStorage fills up —
    // full dataset is safely persisted in memory + PC storage (IndexedDB + Electron Disk Vault).
    cachedReportsOverflowed = true;
    console.warn('localStorage quota reached for reports; preserving 100% of reports in PC IndexedDB/Vault:', e);
    try {
      const bridge = (typeof window !== 'undefined'
        ? (window as unknown as {
            patholabDesktop?: {
              savePersistentVault?: (entries: Record<string, string>, opts?: { allowOverwriteEmpty?: boolean }) => Promise<unknown>;
            };
          }).patholabDesktop
        : undefined);
      if (bridge?.savePersistentVault) {
        void bridge.savePersistentVault({ [reportsKey]: serialized }, { allowOverwriteEmpty: false });
      }
    } catch {
      // non-fatal
    }
  }
}

function getPidScopeYear(dateStr?: string): number {
  if (dateStr) {
    const clean = String(dateStr).trim();
    const iso = clean.match(/^(\d{4})-\d{1,2}-\d{1,2}/);
    if (iso) {
      const y = parseInt(iso[1], 10);
      if (y >= 2000 && y <= 2100) return y;
    }
    const dmy = clean.match(/^\d{1,2}[-/]\d{1,2}[-/](\d{4})$/);
    if (dmy) {
      const y = parseInt(dmy[1], 10);
      if (y >= 2000 && y <= 2100) return y;
    }
  }
  return new Date().getFullYear();
}

function getReportScopeYear(report: PatientLabReport): number {
  return getPidScopeYear(report.patient?.reportDate || report.createdAt);
}

/** Returns today's local calendar date (YYYY-MM-DD), safe for IST midnight–5:30AM on Jan 1st. */
export function getTodayLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYearlyPidSeqKey(year: number): string {
  return `patholab_last_sequential_pid_${year}`;
}

export function getNextPidOverride(): number | null {
  try {
    const raw = readStorageWithFallback(STORAGE_KEYS.PID_NEXT_OVERRIDE);
    if (!raw) return null;
    const val = parseInt(raw, 10);
    return !isNaN(val) && val >= 1 ? val : null;
  } catch {
    return null;
  }
}

export function setNextPidOverride(nextPid: number, targetYear?: number): number {
  const clean = Math.max(1, Math.floor(Number(nextPid) || 1));
  const yr = targetYear && targetYear >= 2000 ? targetYear : new Date().getFullYear();
  try {
    writeStorageAndShadow(STORAGE_KEYS.PID_NEXT_OVERRIDE, String(clean));
    writeStorageAndShadow(STORAGE_KEYS.PID_NEXT_OVERRIDE_YEAR, String(yr));
    writeStorageAndShadow(getYearlyPidSeqKey(yr), String(Math.max(0, clean - 1)));
    writeStorageAndShadow('patholab_last_sequential_pid', String(Math.max(0, clean - 1)));
  } catch (e) {
    console.error('Failed to set patient ID start counter:', e);
  }
  return clean;
}

export function getNextUhidOverride(): number | null {
  try {
    const raw = readStorageWithFallback(STORAGE_KEYS.UHID_NEXT_OVERRIDE);
    if (raw === null || raw === '') return null;
    const val = parseInt(raw, 10);
    return !isNaN(val) && val >= 0 ? val : null;
  } catch {
    return null;
  }
}

export function setNextUhidOverride(nextUhid: number): number {
  const parsed = Number(nextUhid);
  const clean = Number.isFinite(parsed) ? Math.max(0, Math.floor(parsed)) : 0;
  try {
    writeStorageAndShadow(STORAGE_KEYS.UHID_NEXT_OVERRIDE, String(clean));
    // Record reset moment so future sequential UHIDs count cleanly from `clean` (e.g. 0, 1, 2...)
    // without deleting or altering any existing saved patient records.
    writeStorageAndShadow(STORAGE_KEYS.UHID_RESET_AT, new Date().toISOString());
    writeStorageAndShadow('patholab_last_sequential_uhid', String(clean - 1));
  } catch (e) {
    console.error('Failed to set UHID start counter:', e);
  }
  return clean;
}

export function getNextBillOverride(): number | null {
  try {
    const raw = readStorageWithFallback(STORAGE_KEYS.BILL_NEXT_OVERRIDE);
    if (!raw) return null;
    const val = parseInt(raw, 10);
    return !isNaN(val) && val >= 1 ? val : null;
  } catch {
    return null;
  }
}

export function getNextBillOverrideForPeriod(expectedPeriod: string): number | null {
  try {
    const savedPeriod = readStorageWithFallback(STORAGE_KEYS.BILL_NEXT_OVERRIDE_PERIOD);
    // Strict rule: if period key is missing or belongs to a prior year/FY, ignore stale override so Jan 1st resets to #1
    if (!savedPeriod || savedPeriod !== expectedPeriod) return null;
    return getNextBillOverride();
  } catch {
    return null;
  }
}

export function setNextBillOverride(nextBill: number, targetPeriod?: string): number {
  const clean = Math.max(1, Math.floor(Number(nextBill) || 1));
  const period = targetPeriod || formatBillPeriodPrefix(getTodayLocalIsoDate()).prefix;
  try {
    writeStorageAndShadow(STORAGE_KEYS.BILL_NEXT_OVERRIDE, String(clean));
    writeStorageAndShadow(STORAGE_KEYS.BILL_NEXT_OVERRIDE_PERIOD, period);
  } catch (e) {
    console.error('Failed to set bill number start counter:', e);
  }
  return clean;
}

function extractTrailingNumericId(raw?: string): number | null {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return null;
  const match = cleaned.match(/\d+/g);
  if (!match) return null;
  const val = parseInt(match[match.length - 1], 10);
  return !isNaN(val) && val >= 0 && val < 1000000 ? val : null;
}

export function getNextSequentialPatientId(
  reports?: PatientLabReport[],
  reservedIds?: string[],
  referenceDateStr?: string
): string {
  try {
    const list = reports || getStoredReports();
    const targetYear = getPidScopeYear(referenceDateStr);
    const sameYearReports = list.filter((r) => getReportScopeYear(r) === targetYear);

    const usedNums = new Set<number>();
    let maxId = 0;

    sameYearReports.forEach((r) => {
      const val = extractTrailingNumericId(r.patient?.patientId);
      if (val !== null) {
        usedNums.add(val);
        if (val > maxId) maxId = val;
      }
    });

    if (Array.isArray(reservedIds)) {
      reservedIds.forEach((rid) => {
        const val = extractTrailingNumericId(rid);
        if (val !== null) {
          usedNums.add(val);
          if (val > maxId) maxId = val;
        }
      });
    }

    const savedYearSeq = readStorageWithFallback(getYearlyPidSeqKey(targetYear));
    if (savedYearSeq !== null && savedYearSeq !== '') {
      const seqVal = parseInt(savedYearSeq, 10);
      if (!isNaN(seqVal) && seqVal > maxId && seqVal < 1000000) {
        maxId = seqVal;
      }
    }

    // Respect manual PID override ONLY when explicitly scoped to this exact calendar year
    // (if PID_NEXT_OVERRIDE_YEAR is missing or from a previous year, ignore it so Jan 1st ALWAYS resets to #1!).
    const override = getNextPidOverride();
    const overrideYearRaw = readStorageWithFallback(STORAGE_KEYS.PID_NEXT_OVERRIDE_YEAR);
    const overrideYear = overrideYearRaw ? parseInt(overrideYearRaw, 10) : NaN;

    let candidate: number;
    if (override !== null && !isNaN(overrideYear) && overrideYear === targetYear) {
      candidate = override;
    } else {
      candidate = maxId + 1;
    }

    while (usedNums.has(candidate)) {
      candidate += 1;
    }

    return String(candidate);
  } catch {
    return '1';
  }
}

/**
 * Checks whether a Patient ID is already used in the SAME calendar year
 * (prevents 2026 #1 from blocking 2027 #1 during draft restore or save!).
 */
export function isPidUsedInSameYear(
  reports: PatientLabReport[],
  pid: string | undefined,
  referenceDateStr?: string,
  excludeReportId?: string
): boolean {
  const cleanPid = String(pid || '').trim();
  if (!cleanPid) return true;
  const targetYear = getPidScopeYear(referenceDateStr);
  return reports.some((r) => {
    if (excludeReportId && r.id === excludeReportId) return false;
    if (getReportScopeYear(r) !== targetYear) return false;
    return String(r.patient?.patientId || '').trim() === cleanPid;
  });
}

/**
 * Checks whether a UHID collides with another distinct patient created AT/AFTER
 * the latest explicit UHID reset (so resetting UHID to 0 starts 0, 1, 2... cleanly
 * without older pre-reset records overwriting it on save!).
 */
export function isUhidUsedSinceReset(
  reports: PatientLabReport[],
  rawUhid: string | undefined,
  patient: Partial<PatientInfo>,
  isSamePerson: (a: Partial<PatientInfo>, b: Partial<PatientInfo>) => boolean,
  excludeReportId?: string
): boolean {
  const cleanUhid = String(rawUhid || '').trim().replace(/^(uhid[\s\-_:]*|#\s*)/i, '');
  if (!cleanUhid) return true;
  const norm = /^\d+$/.test(cleanUhid) ? String(parseInt(cleanUhid, 10)) : cleanUhid;
  const resetAtIso = readStorageWithFallback(STORAGE_KEYS.UHID_RESET_AT) || '';
  const resetAtMs = resetAtIso ? Date.parse(resetAtIso) : 0;

  return reports.some((r) => {
    if (excludeReportId && r.id === excludeReportId) return false;
    if (resetAtMs > 0) {
      const repMs = Date.parse(r.createdAt || '') || 0;
      if (repMs > 0 && repMs < resetAtMs) return false;
    }
    const rClean = String(r.patient?.uhid || '').trim().replace(/^(uhid[\s\-_:]*|#\s*)/i, '');
    if (!rClean) return false;
    const rNorm = /^\d+$/.test(rClean) ? String(parseInt(rClean, 10)) : rClean;
    return rNorm === norm && !isSamePerson(patient, r.patient || {});
  });
}

export function getNextSequentialUhid(
  reports?: PatientLabReport[],
  reservedUhids?: string[]
): string {
  try {
    const list = reports || getStoredReports();
    const resetAtIso = readStorageWithFallback(STORAGE_KEYS.UHID_RESET_AT) || '';
    const resetAtMs = resetAtIso ? Date.parse(resetAtIso) : 0;
    const override = getNextUhidOverride();

    const usedNums = new Set<number>();
    const usedExact = new Set<string>();
    let maxNum = override !== null ? override - 1 : 0;

    const registerUhid = (raw?: string) => {
      const clean = (raw || '').trim();
      if (!clean) return;
      usedExact.add(clean.toUpperCase());
      const num = extractTrailingNumericId(clean);
      if (num !== null) {
        usedNums.add(num);
        if (num > maxNum) maxNum = num;
      }
    };

    list.forEach((r) => {
      // After an explicit UHID reset (e.g., start from 0), count only records created at/after reset
      // so the new sequence increments 0, 1, 2, 3... smoothly without deleting any older records.
      if (resetAtMs > 0) {
        const repMs = Date.parse(r.createdAt || '') || 0;
        if (repMs > 0 && repMs < resetAtMs) return;
      }
      registerUhid(r.patient?.uhid);
    });
    if (Array.isArray(reservedUhids)) {
      reservedUhids.forEach((u) => registerUhid(u));
    }

    let candidate: number;
    if (override !== null) {
      candidate = override;
    } else {
      const savedSeqRaw = readStorageWithFallback('patholab_last_sequential_uhid');
      if (savedSeqRaw !== null && savedSeqRaw !== '') {
        const seqVal = parseInt(savedSeqRaw, 10);
        if (!isNaN(seqVal) && seqVal > maxNum && seqVal < 1000000) {
          maxNum = seqVal;
        }
      }
      candidate = Math.max(1, maxNum + 1);
    }

    let formatted = String(candidate);
    while (usedNums.has(candidate) || usedExact.has(formatted.toUpperCase())) {
      candidate += 1;
      formatted = String(candidate);
    }
    return formatted;
  } catch {
    return '0';
  }
}

export function saveSingleReport(
  report: PatientLabReport,
  options?: { bypassClosedLock?: boolean }
): PatientLabReport[] {
  const reportMonth = normalizeLedgerDate(report.patient?.reportDate || new Date().toISOString().slice(0, 10)).slice(0, 7);
  if (!options?.bypassClosedLock && isAccountMonthClosed(reportMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${reportMonth}`);
  }

  const all = getStoredReports();
  const index = all.findIndex((r) => r.id === report.id);
  const nowIso = new Date().toISOString();

  // Keep isSelfPatient consistent with referringDoctor while preserving explicit skipDoctorCommission (Self 0% override)
  const docName = report.patient?.referringDoctor || '';
  const normalizedPatient = {
    ...report.patient,
    isSelfPatient: isDoctorNameSelf(docName),
    skipDoctorCommission: Boolean(report.patient?.skipDoctorCommission),
  };
  const savedReport: PatientLabReport =
    index >= 0
      ? { ...report, patient: normalizedPatient, updatedAt: nowIso }
      : { ...report, patient: normalizedPatient };

  let updated: PatientLabReport[];
  if (index >= 0) {
    updated = [...all];
    updated[index] = savedReport;
  } else {
    updated = [savedReport, ...all];
  }
  saveReports(updated);

  // Atomically keep linked LabInvoice synchronized with every saved PatientLabReport
  try {
    syncInvoiceFromReport(savedReport);
  } catch (syncErr) {
    console.error('Invoice sync warning during report save:', syncErr);
  }

  const isNewReport = index < 0;
  const val = extractTrailingNumericId(savedReport.patient?.patientId);
  const repYear = getReportScopeYear(savedReport);
  if (isNewReport && val !== null) {
    const yearSeqKey = getYearlyPidSeqKey(repYear);
    const currYear = parseInt(readStorageWithFallback(yearSeqKey) || '0', 10) || 0;
    if (val > currYear) {
      writeStorageAndShadow(yearSeqKey, String(val));
    }
    const curr = parseInt(readStorageWithFallback('patholab_last_sequential_pid') || '0', 10) || 0;
    if (val > curr && repYear >= new Date().getFullYear()) {
      writeStorageAndShadow('patholab_last_sequential_pid', String(val));
    }
    const ovr = getNextPidOverride();
    const ovrYearRaw = readStorageWithFallback(STORAGE_KEYS.PID_NEXT_OVERRIDE_YEAR);
    const ovrYear = ovrYearRaw ? parseInt(ovrYearRaw, 10) : NaN;
    if (ovr !== null && !isNaN(ovrYear) && ovrYear === repYear && val === ovr) {
      writeStorageAndShadow(STORAGE_KEYS.PID_NEXT_OVERRIDE, String(val + 1));
      writeStorageAndShadow(STORAGE_KEYS.PID_NEXT_OVERRIDE_YEAR, String(repYear));
    }
  }

  const uhidVal = extractTrailingNumericId(savedReport.patient?.uhid);
  if (isNewReport && uhidVal !== null) {
    const currUhidRaw = readStorageWithFallback('patholab_last_sequential_uhid');
    const currUhid = currUhidRaw !== null && currUhidRaw !== '' ? parseInt(currUhidRaw, 10) : -1;
    if (uhidVal > currUhid) {
      writeStorageAndShadow('patholab_last_sequential_uhid', String(uhidVal));
    }
    const uhidOvr = getNextUhidOverride();
    if (uhidOvr !== null && uhidVal === uhidOvr) {
      writeStorageAndShadow(STORAGE_KEYS.UHID_NEXT_OVERRIDE, String(uhidVal + 1));
    }
  }

  return updated;
}

export function deleteReport(reportId: string, options?: { bypassClosedLock?: boolean }): PatientLabReport[] {
  const all = getStoredReports();
  const target = all.find((r) => r.id === reportId);
  if (target) {
    const reportMonth = normalizeLedgerDate(target.patient?.reportDate || '').slice(0, 7);
    if (!options?.bypassClosedLock && reportMonth && isAccountMonthClosed(reportMonth)) {
      throw new Error(`ACCOUNT_MONTH_CLOSED:${reportMonth}`);
    }
    // Section 16.3: Move to Recycle Bin instead of instant permanent loss
    moveRecordToRecycleBin({
      recordType: 'PatientReport',
      title: `${target.patient.fullName} (PID #${target.patient.patientId})`,
      summary: `Date: ${target.patient.reportDate} | Net: ₹${target.billing.netPatientPayable} | Paid: ₹${target.billing.paidAmount}`,
      deletedBy: getStoredSettings().currentUser || 'Admin',
      retentionDays: getStoredSettings().recycleBinRetentionDays || 90,
      payload: target,
    });
  }
  const filtered = all.filter((r) => r.id !== reportId);
  saveReports(filtered);

  // Bidirectional consistency: cancel linked invoice so DayBook/revenue does not count deleted report
  try {
    const invoices = getStoredInvoices();
    let changed = false;
    const now = new Date().toISOString();
    const updatedInvoices = invoices.map((inv) => {
      if ((inv.reportId === reportId || inv.id === reportId) && inv.status !== 'Cancelled') {
        changed = true;
        return {
          ...inv,
          status: 'Cancelled' as const,
          cancellationReason: 'Linked patient report deleted (Moved to Recycle Bin)',
          cancelledAt: now,
        };
      }
      return inv;
    });
    if (changed) {
      saveStoredInvoices(updatedInvoices);
    }
  } catch (e) {
    console.error('Failed to cancel linked invoice on report delete:', e);
  }

  return filtered;
}

export function getStoredLanguage(): 'mr' | 'en' {
  try {
    const lang = localStorage.getItem(STORAGE_KEYS.ACTIVE_LANG);
    if (lang === 'en' || lang === 'mr') return lang;
  } catch (e) {
    console.error('Failed to load language preference:', e);
  }
  return 'en'; // default English; switch to Marathi when user toggles language
}

export function saveStoredLanguage(lang: 'mr' | 'en'): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.ACTIVE_LANG, lang);
  } catch (e) {
    console.error('Failed to save language:', e);
  }
}

export function exportFullBackup(): void {
  void exportBackupV2().then(({ jsonText }) => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PathoLab_Backup_v2_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

export function exportPatientsToExcelCSV(): void {
  const reports = getStoredReports();
  // Generate UTF-8 BOM so Marathi characters display in Excel without corruption
  const BOM = '\uFEFF';
  const headers = [
    'Patient ID (आयडी)',
    'Date (तारीख)',
    'Patient Name (नाव)',
    'Age (वय)',
    'Gender (लिंग)',
    'Contact (मोबाईल)',
    'Referring Doctor (रेफरिंग डॉ)',
    'Tests Conducted (केलेल्या चाचण्या)',
    'Gross Bill (एकूण बिल ₹)',
    'Discount (सवलत ₹)',
    'Net Payable (देय रक्कम ₹)',
    'Paid (जमा रक्कम ₹)',
    'Balance Due (बाकी रक्कम ₹)',
    'Expense Deducted (खर्च वजावट ₹)',
    'Net Lab Profit (निव्वळ नफा ₹)',
    'Payment Mode (पेमेंट पद्धत)',
    'Status (स्थिती)',
  ];

  const rows = reports.map((r) => [
    `"${r.patient.patientId}"`,
    `"${r.patient.reportDate}"`,
    `"${r.patient.fullName.replace(/"/g, '""')}"`,
    `"${r.patient.age} ${r.patient.ageUnit}"`,
    `"${r.patient.gender}"`,
    `"${r.patient.contact}"`,
    `"${(r.patient.referringDoctor || '').replace(/"/g, '""')}"`,
    `"${r.results.map((t) => t.testName).join('; ')}"`,
    r.billing.grossAmount || 0,
    r.billing.discountAmount || 0,
    r.billing.netPatientPayable || 0,
    r.billing.paidAmount || 0,
    r.billing.balanceAmount || 0,
    r.billing.expenseAmount || 0,
    r.billing.netLabIncome || 0,
    `"${r.billing.paymentMode}"`,
    `"${r.status}"`,
  ]);

  const csvContent = BOM + [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PathoLab_Patients_Export_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importFullBackup(jsonText: string): boolean {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return false;
    }

    // Handle Schema v2.0 plain manifest if passed directly to legacy sync helper
    if (parsed.schemaVersion === '2.0' && parsed.data && typeof parsed.data === 'object') {
      const tenant = getActiveTenantId();
      Object.entries(parsed.data as Record<string, unknown>).forEach(([canonicalKey, val]) => {
        if (typeof val !== 'string') return;
        const isBase = (Object.values(BASE_STORAGE_KEYS) as string[]).includes(canonicalKey);
        const targetKey = isBase ? resolveTenantStorageKey(canonicalKey, tenant) : canonicalKey;
        writeStorageAndShadow(targetKey, val);
      });
      localStorage.setItem(STORE_INITIALIZED_KEY, '1');
      return true;
    }

    const hasSettings = parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings);
    const hasTests = Array.isArray(parsed.tests);
    const hasReports = Array.isArray(parsed.reports);
    if (!hasSettings && !hasTests && !hasReports) {
      return false; // Reject {} or unrelated JSON payloads
    }

    if (hasSettings) saveSettings(parsed.settings);
    if (hasTests) saveTests(parsed.tests);
    if (hasReports) saveReports(parsed.reports.map((r: any, idx: number) => normalizeStoredReport(r, idx)));
    if (Array.isArray(parsed.invoices)) saveStoredInvoices(parsed.invoices);
    if (Array.isArray(parsed.inventory)) saveStoredInventory(parsed.inventory);
    if (Array.isArray(parsed.doctors)) saveStoredDoctorProfiles(parsed.doctors);
    if (Array.isArray(parsed.doctorPayments)) saveStoredDoctorPayments(parsed.doctorPayments);
    if (Array.isArray(parsed.profiles)) saveStoredProfiles(parsed.profiles);
    if (Array.isArray(parsed.expenses)) saveStoredExpenses(parsed.expenses);
    if (Array.isArray(parsed.signatories)) saveStoredSignatories(parsed.signatories);
    if (Array.isArray(parsed.users)) saveStoredUsers(parsed.users);
    if (Array.isArray(parsed.statementHistory)) {
      writeStorageAndShadow(STORAGE_KEYS.STATEMENT_HISTORY, JSON.stringify(parsed.statementHistory));
    }
    if (Array.isArray(parsed.recycleBin)) {
      writeStorageAndShadow(STORAGE_KEYS.RECYCLE_BIN, JSON.stringify(parsed.recycleBin));
    }
    if (parsed.printPageSettings && typeof parsed.printPageSettings === 'object' && !Array.isArray(parsed.printPageSettings)) {
      saveStoredPrintPageSettings(parsed.printPageSettings);
    }
    if (parsed.billPageSettings && typeof parsed.billPageSettings === 'object' && !Array.isArray(parsed.billPageSettings)) {
      saveStoredBillPageSettings(parsed.billPageSettings);
    }
    if (Array.isArray(parsed.backupHistory)) saveStoredBackupHistory(parsed.backupHistory);
    localStorage.setItem(STORE_INITIALIZED_KEY, '1');
    return true;
  } catch (e) {
    console.error('Invalid backup file:', e);
    return false;
  }
}

// =================== प्रत्येक दिवसाचा ऑटो बॅकअप (DAILY AUTO-BACKUP) ===================

/**
 * Retrieve stored daily backup snapshots (stores up to last 30 days)
 */
export function getDailySnapshots(): DailyBackupSnapshot[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.DAILY_SNAPSHOTS);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Failed to load daily snapshots:', e);
  }
  return [];
}

/**
 * Reads ALL historical daily snapshots from unlimited PC storage (IndexedDB).
 * No snapshot is ever auto-deleted regardless of days, months, or years.
 */
export async function getAllUnlimitedDailySnapshots(): Promise<DailyBackupSnapshot[]> {
  try {
    const tenantKey = resolveTenantStorageKey(UNLIMITED_SNAPSHOTS_IDB_KEY);
    const raw = await getShadowKey(tenantKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fall back to localStorage cache
  }
  return getDailySnapshots();
}

/**
 * Save daily backup snapshots:
 * - IMMUTABLE RULE: 100% of ALL daily snapshots are merged and preserved FOREVER in PC storage (IndexedDB).
 * - localStorage keeps only a compact fast-cache slice so the app stays ultra-fast with zero data loss.
 */
export function saveDailySnapshots(snapshots: DailyBackupSnapshot[]): void {
  const sorted = [...snapshots].sort((a, b) => b.date.localeCompare(a.date));

  // Persist UNLIMITED archive in IndexedDB (computer storage) by merging with all previous days
  const idbKey = resolveTenantStorageKey(UNLIMITED_SNAPSHOTS_IDB_KEY);
  void (async () => {
    try {
      const prevRaw = await getShadowKey(idbKey);
      const prevList: DailyBackupSnapshot[] = prevRaw ? JSON.parse(prevRaw) : [];
      const byDate = new Map<string, DailyBackupSnapshot>();
      if (Array.isArray(prevList)) {
        for (const item of prevList) {
          if (item && item.date) byDate.set(item.date, item);
        }
      }
      for (const item of sorted) {
        if (item && item.date) byDate.set(item.date, item);
      }
      const mergedAll = Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
      await putShadowKey(idbKey, JSON.stringify(mergedAll));
    } catch {
      // non-fatal
    }
  })();

  // Keep localStorage mirror small & fast (never deletes anything from the unlimited IndexedDB archive!)
  try {
    let limit = Math.min(7, sorted.length);
    let serialized = '';
    while (limit >= 1) {
      serialized = JSON.stringify(sorted.slice(0, limit));
      if (serialized.length <= 1_200_000 || limit <= 2) break;
      limit -= 1;
    }
    localStorage.setItem(STORAGE_KEYS.DAILY_SNAPSHOTS, serialized || '[]');
    invalidateStorageMetricsCache();
  } catch {
    try {
      localStorage.setItem(STORAGE_KEYS.DAILY_SNAPSHOTS, JSON.stringify(sorted.slice(0, 1)));
      invalidateStorageMetricsCache();
    } catch {
      // full archive is already safely persisted in IndexedDB PC storage
    }
  }
}

/**
 * Triggers a download of a JSON backup file with a specified date or filename
 */
export function downloadBackupFile(customName?: string): void {
  const dateStr = new Date().toISOString().slice(0, 10);
  const backupData = {
    appName: 'PathoLab Pro',
    backupType: 'Daily Auto-Backup',
    version: '2.7',
    date: dateStr,
    timestamp: new Date().toISOString(),
    settings: getStoredSettings(),
    tests: getStoredTests(),
    reports: getStoredReports(),
  };

  const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = customName || `PathoLab_Daily_AutoBackup_${dateStr}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Executes a daily backup snapshot right now.
 * Saves to internal 30-day snapshot archive and optionally downloads a JSON file.
 */
let lastSilentSnapshotAt = 0;

export function executeDailyBackup(triggerDownload: boolean = true): {
  success: boolean;
  date: string;
  patientCount: number;
  testsCount: number;
} {
  const todayStr = new Date().toISOString().slice(0, 10);
  const settings = getStoredSettings();
  const tests = getStoredTests();
  const reports = getStoredReports();

  const nowMs = Date.now();
  const shouldThrottleSilent =
    !triggerDownload &&
    settings.lastDailyBackupDate === todayStr &&
    nowMs - lastSilentSnapshotAt < 10 * 60_000;

  if (!shouldThrottleSilent) {
    const snapshot: DailyBackupSnapshot = {
      date: todayStr,
      timestamp: new Date(nowMs).toISOString(),
      patientCount: reports.length,
      testsCount: tests.length,
      data: {
        settings,
        tests,
        reports,
      },
    };

    const existing = getDailySnapshots();
    const filtered = existing.filter((s) => s.date !== todayStr);
    saveDailySnapshots([snapshot, ...filtered]);
    lastSilentSnapshotAt = nowMs;

    localStorage.setItem(STORAGE_KEYS.LAST_DAILY_BACKUP, todayStr);
    if (settings.lastDailyBackupDate !== todayStr) {
      saveSettings({
        ...settings,
        lastDailyBackupDate: todayStr,
      });
    }
  }

  if (triggerDownload) {
    downloadBackupFile(`PathoLab_Daily_AutoBackup_${todayStr}.json`);
  }

  return {
    success: true,
    date: todayStr,
    patientCount: reports.length,
    testsCount: tests.length,
  };
}

/**
 * Checks if daily backup should run on app startup.
 * Runs once per calendar day.
 */
export function checkAndRunDailyAutoBackup(): {
  ran: boolean;
  date?: string;
  patientCount?: number;
} {
  try {
    const settings = getStoredSettings();
    if (settings.autoBackupDaily === false) {
      return { ran: false };
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const lastRun = localStorage.getItem(STORAGE_KEYS.LAST_DAILY_BACKUP);

    if (lastRun !== todayStr) {
      // Execute auto-backup for today
      const res = executeDailyBackup(settings.autoDownloadDailyFile ?? false);
      return {
        ran: true,
        date: todayStr,
        patientCount: res.patientCount,
      };
    }
  } catch (e) {
    console.error('Error during daily auto backup check:', e);
  }
  return { ran: false };
}

/**
 * Restores all data from a selected daily snapshot date
 */
export function restoreFromDailySnapshot(dateStr: string): boolean {
  try {
    const snapshots = getDailySnapshots();
    const target = snapshots.find((s) => s.date === dateStr);
    if (!target) return false;

    if (target.data.settings) saveSettings(target.data.settings);
    if (Array.isArray(target.data.tests)) saveTests(target.data.tests);
    if (Array.isArray(target.data.reports)) saveReports(target.data.reports);
    return true;
  } catch (e) {
    console.error('Failed to restore daily snapshot:', e);
    return false;
  }
}

/**
 * Referring Doctors Management (Bidirectionally synced with DOCTOR_PROFILES)
 */
export const DEFAULT_DOCTORS: string[] = [
  'Self',
  'Dr. आनंद जोशी (M.D. Med)',
  'Dr. एस. के. कुलकर्णी (M.B.B.S)',
  'Dr. राहुल पाटील (M.S. Surg)',
  'Dr. सौ. प्रिया देशमुख (D.G.O.)',
  'Dr. अमित शिंदे (B.A.M.S.)',
  'Dr. व्ही. एन. पवार (M.D. Path)',
  'Dr. महेश कुलकर्णी (M.B.B.S., D.C.H.)',
];

export function isDoctorNameSelf(name?: string): boolean {
  const clean = (name || '').toLowerCase().trim();
  if (!clean) return true;
  return clean === 'self' || clean.includes('self') || clean.includes('स्वतः');
}

export function normalizeLedgerDate(dateStr?: string): string {
  const raw = (dateStr || '').trim();
  if (!raw) return '';
  // Match YYYY-MM-DD (optionally followed by ISO time)
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // Match DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // Match DD-MM-YY or DD/MM/YY (2-digit year -> 20YY)
  const dmyShortMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2})$/);
  if (dmyShortMatch) {
    const [, d, m, yy] = dmyShortMatch;
    const fullYear = Number(yy) >= 70 ? `19${yy}` : `20${yy}`;
    return `${fullYear}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return raw.slice(0, 10);
}

export function formatLedgerDateDMY(dateStr?: string): string {
  const iso = normalizeLedgerDate(dateStr);
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateStr || '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function doesDoctorNameMatch(targetDocName: string, candidateDocName?: string): boolean {
  const targetIsSelf = isDoctorNameSelf(targetDocName);
  const candidateIsSelf = isDoctorNameSelf(candidateDocName);
  if (targetIsSelf) return candidateIsSelf;
  if (candidateIsSelf) return false;

  const cleanBasic = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const a = cleanBasic(targetDocName);
  const b = cleanBasic(candidateDocName || '');
  if (!a || !b) return false;
  if (a === b) return true;

  // Canonical form: strip parenthetical degrees, punctuation, honorifics & trailing degree tokens
  // Prevents false collisions like "Dr. Pravin" vs "Dr. Pravin Pawar" while still matching
  // "Dinesh Mali Sir" vs "Dinesh Mali Sir (M.S.)" and "Dr. S. K. Kulkarni" vs "Dr. S.K. Kulkarni".
  const DEGREE_TOKENS = new Set([
    'mbbs', 'md', 'ms', 'bams', 'bhms', 'bums', 'bds', 'mds', 'dch', 'dgo', 'dnb',
    'dm', 'mch', 'fcps', 'path', 'med', 'surg', 'ortho', 'ent', 'ped', 'obg',
  ]);
  const HONORIFIC_TOKENS = new Set([
    'dr', 'doctor', 'prof', 'mr', 'mrs', 'ms', 'miss', 'smt', 'shri', 'shree',
    'sir', 'madam', 'maam', 'डॉ', 'श्री', 'सौ', 'सर',
  ]);

  const toCanonical = (s: string): string => {
    const noParens = s.replace(/\([^)]*\)/g, ' ');
    const cleaned = noParens
      .toLowerCase()
      .replace(/[.,;:/\\\-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const tokens = cleaned
      .split(' ')
      .filter(Boolean)
      .filter((tok) => !HONORIFIC_TOKENS.has(tok));
    while (tokens.length > 1 && DEGREE_TOKENS.has(tokens[tokens.length - 1])) {
      tokens.pop();
    }
    return tokens.join(' ');
  };

  const ca = toCanonical(targetDocName);
  const cb = toCanonical(candidateDocName || '');
  if (!ca || !cb) return false;
  return ca === cb;
}

export function getStoredDoctors(): string[] {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.DOCTORS);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) return [];
          const normalized: string[] = [];
          let seenSelf = false;
          parsed.forEach((rawName) => {
            const cleaned = String(rawName || '').trim();
            if (!cleaned) return;
            const mapped = cleaned.toLowerCase() === 'self / स्वतः' ? 'Self' : cleaned;
            if (isDoctorNameSelf(mapped)) {
              if (seenSelf) return;
              seenSelf = true;
            }
            if (!normalized.some((x) => x.toLowerCase() === mapped.toLowerCase())) {
              normalized.push(mapped);
            }
          });
          return normalized;
        }
        quarantineCorruptKey(STORAGE_KEYS.DOCTORS, data, 'Doctors list is not an array');
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.DOCTORS, data, String(e));
        return [];
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load doctors list:', e);
  }
  // Return defaults in memory ONLY so an empty origin never overwrites the saved vault
  return DEFAULT_DOCTORS;
}

export function saveStoredDoctors(doctors: string[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.DOCTORS, JSON.stringify(doctors));
  } catch (e) {
    console.error('Failed to save doctors list:', e);
  }
}

export function addStoredDoctor(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return getStoredDoctors();
  const current = getStoredDoctors();
  const exists = current.some((d) => d.toLowerCase().trim() === trimmed.toLowerCase());
  const updatedNames = exists ? current : [trimmed, ...current];
  if (!exists) {
    saveStoredDoctors(updatedNames);
  }

  // Bidirectional sync into DOCTOR_PROFILES so new doctor immediately appears in Doctor Ledger & Statements
  try {
    const profiles = getStoredDoctorProfiles();
    const profileExists = profiles.some(
      (p) => p.name.toLowerCase().trim() === trimmed.toLowerCase() || doesDoctorNameMatch(p.name, trimmed)
    );
    if (!profileExists) {
      const qualMatch = trimmed.match(/\(([^)]+)\)/);
      const newProfile: DoctorProfile = {
        id: `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: trimmed,
        qualification: qualMatch ? qualMatch[1].trim() : '',
        clinicName: '',
        mobile: '',
        address: '',
        notes: 'Added from Doctor Quick List',
        active: true,
      };
      const nextProfiles = isDoctorNameSelf(trimmed)
        ? profiles
        : [
            ...profiles.filter((p) => p.id === 'doc-self'),
            newProfile,
            ...profiles.filter((p) => p.id !== 'doc-self'),
          ];
      writeStorageAndShadow(STORAGE_KEYS.DOCTOR_PROFILES, JSON.stringify(nextProfiles));
    }
  } catch (e) {
    console.error('Failed to sync added doctor to profiles:', e);
  }

  return updatedNames;
}

export function deleteStoredDoctor(name: string): string[] {
  if (isDoctorNameSelf(name)) {
    return getStoredDoctors();
  }
  const targetLower = name.toLowerCase().trim();
  const current = getStoredDoctors();
  const updated = current.filter((d) => d.toLowerCase().trim() !== targetLower);
  saveStoredDoctors(updated);

  // Bidirectional sync into DOCTOR_PROFILES so deleted doctor does not linger in Doctor Master / Ledger / Dashboard
  try {
    const profiles = getStoredDoctorProfiles();
    const nextProfiles = profiles.filter((p) => {
      if (p.id === 'doc-self' || isDoctorNameSelf(p.name)) return true;
      return p.name.toLowerCase().trim() !== targetLower && !doesDoctorNameMatch(p.name, name);
    });
    if (nextProfiles.length !== profiles.length) {
      writeStorageAndShadow(STORAGE_KEYS.DOCTOR_PROFILES, JSON.stringify(nextProfiles));
    }
  } catch (e) {
    console.error('Failed to sync deleted doctor from profiles:', e);
  }

  return updated;
}

/**
 * Word Presets for Test Results (e.g. Negative, Positive, Reactive, Non-Reactive, Nil, etc.)
 */
export function getStoredTestPresets(): Record<string, string[]> {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.TEST_QUICK_PRESETS);
    if (data) {
      const parsed = JSON.parse(data);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed to load test quick presets:', e);
  }
  return {};
}

export function saveTestQuickPreset(testKey: string, presetWord: string): Record<string, string[]> {
  try {
    const current = getStoredTestPresets();
    const existing = current[testKey] || [];
    if (!existing.includes(presetWord.trim())) {
      const updated = {
        ...current,
        [testKey]: [...existing, presetWord.trim()],
      };
      writeStorageAndShadow(STORAGE_KEYS.TEST_QUICK_PRESETS, JSON.stringify(updated));
      return updated;
    }
    return current;
  } catch (e) {
    console.error('Failed to save test preset word:', e);
    return {};
  }
}

/**
 * ======================= PROFILE PACKAGES MASTER =======================
 */
export const DEFAULT_PROFILES: ProfilePackage[] = [
  // 1. COMPLETE BLOOD COUNT — CBC (PLAIN)
  {
    id: 'prof-cbc',
    name: 'Complete Blood Count — CBC (Plain)',
    marathiName: 'पूर्ण रक्त गणना (साधी CBC)',
    code: 'CBC',
    department: 'Haematology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'haematology',
    packageRate: 350,
    individualRate: 450,
    sampleType: 'Whole Blood (EDTA)',
    description: 'Haemoglobin, RBC, PCV, MCV, MCH, MCHC, RDW-CV, Total WBC, DLC (5-Part), Platelet Count & MPV (Plain CBC without PBS)',
    discount: 100,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
    ],
  },
  // 2. COMPLETE BLOOD COUNT — CBC + ESR + PBS
  {
    id: 'prof-cbc-esr',
    name: 'Complete Blood Count — CBC + ESR + PBS',
    marathiName: 'पूर्ण रक्त गणना (CBC + ESR + PBS)',
    code: 'CBC-ESR',
    department: 'Haematology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'haematology',
    packageRate: 450,
    individualRate: 600,
    sampleType: 'Whole Blood (EDTA)',
    description: 'Complete Blood Count (15 Parameters), ESR & Peripheral Blood Smear (RBC, WBC & Platelet Morphology)',
    discount: 150,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'cbc-pbs-rbc', 'cbc-pbs-wbc', 'cbc-pbs-platelet',
      'cbc-esr',
    ],
  },
  // 3. COMPLETE BLOOD COUNT — CBC + BLOOD GROUP + BSL RANDOM
  {
    id: 'prof-cbc-bg-rbs',
    name: 'Complete Blood Count — CBC + Blood Group + BSL Random',
    marathiName: 'सीबीसी + रक्तगट + रँडम शुगर',
    code: 'CBC-BG-RBS',
    department: 'Haematology',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'general',
    packageRate: 500,
    individualRate: 650,
    sampleType: 'Whole Blood (EDTA) & Fluoride Plasma',
    description: 'Plain Complete Blood Count (CBC), Blood Group & Rh Type, and Random Blood Sugar (BSL Random)',
    discount: 150,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'blood-group',
      'diab-rbs',
    ],
  },
  // 4. RFT (MINI — RENAL FUNCTION TEST)
  {
    id: 'prof-rft-mini',
    name: 'RFT (Mini — Renal Function Test)',
    marathiName: 'मूत्रपिंड कार्य चाचणी (मिनी RFT)',
    code: 'RFT-MINI',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 300,
    individualRate: 380,
    sampleType: 'Serum',
    description: 'Serum Creatinine, Blood Urea, BUN (Auto-calculated) & eGFR (Auto-calculated)',
    discount: 80,
    testIds: ['kft-creat', 'kft-urea', 'kft-bun', 'kft-egfr'],
  },
  // 5. LIVER FUNCTION TEST (MINI LFT)
  {
    id: 'prof-lft-mini',
    name: 'Liver Function Test (Mini LFT)',
    marathiName: 'यकृत कार्य चाचणी (मिनी LFT)',
    code: 'LFT-MINI',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 400,
    individualRate: 500,
    sampleType: 'Serum',
    description: 'Bilirubin (Total, Direct, Indirect Auto), SGOT & SGPT',
    discount: 100,
    testIds: ['lft-tbili', 'lft-dbili', 'lft-ibili', 'lft-sgot', 'lft-sgpt'],
  },
  // 6. LIVER FUNCTION TEST (FULL LFT) — GGT KEPT
  {
    id: 'prof-lft',
    name: 'Liver Function Test (Full LFT)',
    marathiName: 'यकृत कार्य चाचणी (पूर्ण LFT)',
    code: 'LFT',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 650,
    individualRate: 850,
    sampleType: 'Serum',
    description: 'Bilirubin (Total/Direct/Indirect Auto), SGPT, SGOT, Alk Phos, GGT, Total Protein, Albumin, Globulin (Auto) & A/G Ratio (Auto)',
    discount: 200,
    testIds: [
      'lft-tbili',
      'lft-dbili',
      'lft-ibili',
      'lft-sgpt',
      'lft-sgot',
      'lft-alp',
      'lft-ggt',
      'lft-protein',
      'lft-alb',
      'lft-glob',
      'lft-ag',
    ],
  },
  // 7. PRE-OPERATIVE MINI PROFILE (WITH CREATININE)
  {
    id: 'prof-pre-op-mini',
    name: 'Pre-Operative Mini Profile',
    marathiName: 'शस्त्रक्रियेपूर्वी मिनी प्रोफाईल',
    code: 'PRE-OP-MINI',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'general',
    packageRate: 700,
    individualRate: 950,
    sampleType: 'Whole Blood (EDTA), Serum & Fluoride Plasma',
    description: 'CBC, Bilirubin (Total/Direct/Indirect), Blood Group, BSL Random, SGOT, SGPT & Creatinine',
    discount: 250,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'lft-tbili', 'lft-dbili', 'lft-ibili',
      'blood-group',
      'diab-rbs',
      'lft-sgot', 'lft-sgpt',
      'kft-creat',
    ],
  },
  // 8. PRE-OPERATIVE PROFILE (HCV KEPT AS STANDALONE TEST)
  {
    id: 'prof-pre-op',
    name: 'Pre-Operative Profile',
    marathiName: 'शस्त्रक्रियेपूर्वी संपूर्ण प्रोफाईल',
    code: 'PRE-OP',
    department: 'Serology',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'general',
    packageRate: 1150,
    individualRate: 1600,
    sampleType: 'EDTA Blood, Serum, Plasma & Urine',
    description: 'CBC, BSL Random, Blood Group, BT, CT, Creatinine, Urea, BUN, eGFR, Bilirubin (Total/Direct/Indirect), HIV, HBsAg & Urine Routine',
    discount: 450,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'diab-rbs', 'blood-group', 'coag-bt', 'coag-ct',
      'kft-creat', 'kft-urea', 'kft-bun', 'kft-egfr',
      'lft-tbili', 'lft-dbili', 'lft-ibili',
      'sero-hiv', 'sero-hbsag',
      'urine-color', 'urine-app', 'urine-alb', 'urine-sug',
      'urine-pus', 'urine-rbc', 'urine-epi', 'urine-casts', 'urine-crystals',
    ],
  },
  // 9. RFT (FULL — RENAL FUNCTION TEST + ELECTROLYTES + IONIC CALCIUM + CALCULATED)
  {
    id: 'prof-kft',
    name: 'RFT (Full — Renal Function Test with Electrolytes)',
    marathiName: 'मूत्रपिंड कार्य चाचणी (पूर्ण RFT + इलेक्ट्रोलाईट्स)',
    code: 'RFT-FULL',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'biochemistry',
    packageRate: 850,
    individualRate: 1150,
    sampleType: 'Serum',
    description: 'Creatinine, Urea, BUN, eGFR, Uric Acid, Urea/Creat & BUN/Creat Ratios, Sodium, Potassium, Na+/K+ Ratio, Chloride, Ionized Calcium (iCa++), Bicarbonate, Anion Gap & Osmolality',
    discount: 300,
    testIds: [
      'kft-creat', 'kft-urea', 'kft-bun', 'kft-egfr', 'kft-uric',
      'kft-urea-creat-ratio', 'kft-bun-creat-ratio',
      'kft-sodium', 'kft-potassium', 'kft-na-k-ratio',
      'kft-chloride', 'kft-ionic-ca',
      'kft-bicarb', 'kft-anion-gap', 'kft-osmolality',
    ],
  },
  // 10. SUGAR PROFILE (PAIRED BSL + USL)
  {
    id: 'prof-sugar',
    name: 'Sugar Profile (BSL & USL)',
    marathiName: 'मधुमेह साखर प्रोफाईल (रक्त व लघवी साखर)',
    code: 'SUGAR-PANEL',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 280,
    individualRate: 330,
    sampleType: 'Fluoride Plasma & Urine',
    description: 'BSL Fasting / USL Fasting, BSL Post Prandial (PP) / USL PP & BSL Random / USL Random',
    discount: 50,
    testIds: [
      'diab-fbs', 'diab-usl-fasting',
      'diab-ppbs', 'diab-usl-pp',
      'diab-rbs', 'diab-usl-random',
    ],
  },
  // 11. LIPID PROFILE (ALL 10 PARAMETERS IN EXACT PHOTO ORDER)
  {
    id: 'prof-lipid',
    name: 'Lipid Profile',
    marathiName: 'लिपिड प्रोफाईल (कोलेस्ट्रॉल व हृदय तपासणी)',
    code: 'LIPID',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 550,
    individualRate: 750,
    sampleType: 'Serum (Fasting 12 Hrs)',
    description: 'Total Cholesterol, Triglycerides, HDL, LDL, TC/HDL, TG/HDL, LDL/HDL, HDL/LDL, Non-HDL & VLDL Cholesterol',
    discount: 200,
    testIds: [
      'lip-chol',
      'lip-trig',
      'lip-hdl',
      'lip-ldl',
      'lip-ratio',
      'lip-tg-hdl',
      'lip-ldl-hdl',
      'lip-hdl-ldl',
      'lip-non-hdl',
      'lip-vldl',
    ],
  },
  // 12. ANC PROFILE
  {
    id: 'prof-antenatal',
    name: 'ANC Profile',
    marathiName: 'गरोदरपणातील तपासणी प्रोफाईल (ANC)',
    code: 'ANC-PANEL',
    department: 'Serology',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'general',
    packageRate: 950,
    individualRate: 1300,
    sampleType: 'Whole Blood (EDTA), Serum & Urine',
    description: 'CBC, BSL Random, Blood Group, HIV, HBsAg, VDRL & Urine Routine',
    discount: 350,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'diab-rbs', 'blood-group',
      'sero-hiv', 'sero-hbsag', 'sero-vdrl',
      'urine-color', 'urine-app', 'urine-alb', 'urine-sug',
      'urine-pus', 'urine-rbc', 'urine-epi', 'urine-casts', 'urine-crystals',
    ],
  },

  // 13. SEPARATE ELECTROLYTES PROFILE (SINGLE PROFILE WITH IONIC CALCIUM & CALCULATED)
  {
    id: 'prof-electrolytes',
    name: 'Serum Electrolytes Profile',
    marathiName: 'सिरम इलेक्ट्रोलाईट्स प्रोफाईल',
    code: 'ELECT',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 500,
    individualRate: 680,
    sampleType: 'Serum',
    description: 'Sodium (Na+), Potassium (K+), Na+/K+ Ratio (Auto), Chloride (Cl-), Ionized Calcium (iCa++), Bicarbonate (HCO3-) & Anion Gap (Auto)',
    discount: 180,
    testIds: [
      'kft-sodium', 'kft-potassium', 'kft-na-k-ratio',
      'kft-chloride', 'kft-ionic-ca',
      'kft-bicarb', 'kft-anion-gap',
    ],
  },
  // 14. DIABETIC HEALTH PROFILE
  {
    id: 'prof-diabetic',
    name: 'Diabetic Health Profile (FBS, PPBS, HbA1c)',
    marathiName: 'मधुमेह संपूर्ण तपासणी प्रोफाईल',
    code: 'DIAB-PANEL',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 600,
    individualRate: 800,
    sampleType: 'Fluoride Plasma & Whole Blood',
    description: 'Fasting Blood Sugar (FBS), Post Meal Sugar (PPBS) & HbA1c',
    discount: 200,
    testIds: ['diab-fbs', 'diab-ppbs', 'diab-hba1c'],
  },
  // 15. BLOOD GROUP & ESR SCREEN
  {
    id: 'prof-blood-group-esr',
    name: 'Blood Group & ESR Screen',
    marathiName: 'रक्तगट व ईएसआर तपासणी',
    code: 'BG-ESR',
    department: 'Haematology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'haematology',
    packageRate: 180,
    individualRate: 200,
    sampleType: 'Whole Blood (EDTA)',
    description: 'ABO & Rh typing with Erythrocyte Sedimentation Rate',
    discount: 20,
    testIds: ['blood-group', 'cbc-esr'],
  },
  // 16. COAGULATION PROFILE
  {
    id: 'prof-coagulation',
    name: 'Coagulation Profile (BT, CT, PT, INR)',
    marathiName: 'रक्त गोठणे चाचण्या प्रोफाईल (BT, CT, PT, INR)',
    code: 'COAG-PANEL',
    department: 'Haematology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'haematology',
    packageRate: 500,
    individualRate: 700,
    sampleType: 'Citrated Plasma & Capillary Blood',
    description: 'Bleeding Time, Clotting Time, Prothrombin Time, Control (MNPT), ISI, PT Ratio & INR',
    discount: 200,
    testIds: ['coag-bt', 'coag-ct', 'coag-pt', 'coag-pt-control', 'coag-isi', 'coag-pt-ratio', 'coag-inr'],
  },
  // 17. URINE ROUTINE & MICROSCOPIC
  {
    id: 'prof-urine',
    name: 'Urine Routine & Microscopic Examination',
    marathiName: 'लघवी नियमित व सूक्ष्मदर्शकीय तपासणी',
    code: 'URINE-RM',
    department: 'Clinical Pathology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'urine',
    packageRate: 150,
    individualRate: 200,
    sampleType: 'Clean Catch Midstream Urine',
    description: 'Physical (Color, Appearance), Chemical (Albumin, Sugar) & Microscopy (Pus, RBC, Epithelial, Casts, Crystals)',
    discount: 50,
    testIds: [
      'urine-color', 'urine-app', 'urine-alb', 'urine-sug',
      'urine-pus', 'urine-rbc', 'urine-epi', 'urine-casts', 'urine-crystals',
    ],
  },
  // 18. DIABETIC RENAL SCREEN
  {
    id: 'prof-urine-diabetic',
    name: 'Diabetic Renal Screen (Urine Routine + Microalbumin)',
    marathiName: 'डायबिटीस लघवी व मायक्रोअल्ब्युमिन तपासणी',
    code: 'URINE-MICRO',
    department: 'Clinical Pathology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'urine',
    packageRate: 450,
    individualRate: 550,
    sampleType: 'Early Morning Urine',
    description: 'Complete Urine Routine with Urine Microalbumin for early kidney injury detection',
    discount: 100,
    testIds: ['urine-alb', 'urine-sug', 'urine-pus', 'urine-microalbumin'],
  },
  // 19. THYROID PROFILE TOTAL
  {
    id: 'prof-thyroid-total',
    name: 'Thyroid Profile Total (T3, T4, TSH)',
    marathiName: 'थायरॉईड प्रोफाईल (Total T3, T4, TSH)',
    code: 'THY-TOTAL',
    department: 'Thyroid',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 450,
    individualRate: 600,
    sampleType: 'Serum',
    description: 'Total T3, Total T4, Ultrasensitive TSH',
    discount: 150,
    testIds: ['thy-t3', 'thy-t4', 'thy-tsh'],
  },
  // 20. THYROID PROFILE FREE
  {
    id: 'prof-thyroid-free',
    name: 'Thyroid Profile Free (FT3, FT4, TSH)',
    marathiName: 'फ्री थायरॉईड प्रोफाईल (FT3, FT4, TSH)',
    code: 'THY-FREE',
    department: 'Thyroid',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 750,
    individualRate: 900,
    sampleType: 'Serum',
    description: 'Free T3, Free T4, Ultrasensitive TSH',
    discount: 150,
    testIds: ['thy-ft3', 'thy-ft4', 'thy-tsh'],
  },
  // 21. THYROID AUTOIMMUNE
  {
    id: 'prof-thyroid-complete',
    name: 'Thyroid Autoimmune Profile (T3, T4, TSH + Anti-TPO)',
    marathiName: 'संपूर्ण थायरॉईड व ऑटो-इम्यून प्रोफाईल',
    code: 'THY-AUTO',
    department: 'Thyroid',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 1050,
    individualRate: 1250,
    sampleType: 'Serum',
    description: 'Complete Thyroid profile with Anti-TPO Hashimoto antibodies',
    discount: 200,
    testIds: ['thy-t3', 'thy-t4', 'thy-tsh', 'thy-anti-tpo'],
  },
  // 22. ACUTE FEVER PROFILE
  {
    id: 'prof-fever',
    name: 'Acute Fever Profile (CBC, Widal, MP, Dengue, Urine)',
    marathiName: 'तीव्र ताप तपासणी प्रोफाईल',
    code: 'FEVER-PANEL',
    department: 'Serology',
    active: true,
    pageLayout: 'allow-split',
    reportTemplate: 'serology',
    packageRate: 850,
    individualRate: 1100,
    sampleType: 'Whole Blood (EDTA), Serum & Urine',
    description: 'CBC with Platelets, Typhoid (Widal), Malaria (MP), Dengue NS1 & Urine Routine',
    discount: 250,
    testIds: ['cbc-hb', 'cbc-wbc', 'cbc-platelets', 'sero-widal', 'sero-mp', 'sero-dengue', 'urine-pus'],
  },
  // 23. ARTHRITIS & JOINT PAIN PROFILE
  {
    id: 'prof-arthritis',
    name: 'Arthritis & Joint Pain Profile (RA, Uric Acid, CRP, ASO)',
    marathiName: 'संधिवात व सांधेदुखी प्रोफाईल',
    code: 'ARTH-PANEL',
    department: 'Serology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'serology',
    packageRate: 750,
    individualRate: 950,
    sampleType: 'Serum',
    description: 'RA Factor, Serum Uric Acid, C-Reactive Protein (CRP) & ASO Titre',
    discount: 200,
    testIds: ['sero-ra', 'kft-uric', 'sero-crp', 'sero-aso'],
  },
  // 24. PANCREATIC ENZYME PROFILE
  {
    id: 'prof-pancreatic',
    name: 'Pancreatic Enzyme Profile (Amylase + Lipase)',
    marathiName: 'स्वादुपिंड तपासणी (Amylase व Lipase)',
    code: 'PANC-PANEL',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 650,
    individualRate: 750,
    sampleType: 'Serum',
    description: 'Serum Amylase & Serum Lipase for Acute Pancreatitis diagnosis',
    discount: 100,
    testIds: ['pan-amylase', 'pan-lipase'],
  },
  // 25. CARDIAC RISK MARKER PROFILE
  {
    id: 'prof-cardiac-marker',
    name: 'Cardiac Risk Marker Profile (Troponin I + CK-MB)',
    marathiName: 'हृदयविकार मार्कर प्रोफाईल',
    code: 'CARD-PANEL',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 950,
    individualRate: 1050,
    sampleType: 'Serum / Heparin Plasma',
    description: 'Troponin I (High Sensitivity) & CK-MB for chest pain and acute coronary syndrome',
    discount: 100,
    testIds: ['card-trop-i', 'card-cpk-mb'],
  },
  // 26. VITAMIN DEFICIENCY PROFILE
  {
    id: 'prof-vitamin',
    name: 'Vitamin Deficiency Profile (Vitamin D + Vitamin B12)',
    marathiName: 'व्हिटॅमिन तपासणी (D + B12)',
    code: 'VIT-PANEL',
    department: 'Special Chemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 1300,
    individualRate: 1450,
    sampleType: 'Serum',
    description: '25-OH Vitamin D3 & Cyanocobalamin Vitamin B12',
    discount: 150,
    testIds: ['sero-vitd', 'sero-vitb12'],
  },
  // 27. IRON DEFICIENCY ANEMIA PROFILE
  {
    id: 'prof-iron',
    name: 'Iron Deficiency Anemia Profile (Iron, TIBC, Ferritin, CBC)',
    marathiName: 'रक्तक्षय व लोह साठा प्रोफाईल',
    code: 'IRON-PANEL',
    department: 'Special Chemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 1100,
    individualRate: 1350,
    sampleType: 'Serum & EDTA Blood',
    description: 'Serum Iron, TIBC, Transferrin Saturation (TSAT %), Serum Ferritin & CBC Hemogram',
    discount: 250,
    testIds: ['cbc-hb', 'cbc-mcv', 'iron-serum', 'iron-tibc', 'iron-tsat', 'iron-ferritin'],
  },
  // 28. MICROSCOPY EXAMINATION PROFILE
  {
    id: 'prof-stool-sputum',
    name: 'Microscopy Examination Profile (Stool Routine + Sputum AFB)',
    marathiName: 'विष्ठा व कफ सूक्ष्मदर्शकीय तपासणी',
    code: 'MICRO-PANEL',
    department: 'Microbiology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'microscopy',
    packageRate: 280,
    individualRate: 300,
    sampleType: 'Stool & Early Morning Sputum',
    description: 'Stool Routine/Microscopy and Sputum for Acid Fast Bacilli (ZN Stain)',
    discount: 20,
    testIds: ['stool-routine', 'sputum-afb'],
  },
  // 29. CRP, ASO, RA PROFILE (QUANTITATIVE)
  {
    id: 'prof-crp-aso-ra-quant',
    name: 'CRP, ASO, RA Profile (Quantitative)',
    marathiName: 'सीआरपी, एएसओ, आरए प्रोफाईल (संख्यात्मक)',
    code: 'CAR-QUANT',
    department: 'Serology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'serology',
    packageRate: 1700,
    packageCost: 500,
    individualRate: 1700,
    testPriceOverrides: { 'sero-crp': 500, 'sero-aso': 600, 'sero-ra': 600 },
    testCostOverrides: { 'sero-crp': 100, 'sero-aso': 200, 'sero-ra': 200 },
    sampleType: 'Serum',
    description: 'Quantitative CRP (mg/L), ASO Titre (IU/mL) & RA Factor (IU/mL)',
    discount: 0,
    testIds: ['sero-crp', 'sero-aso', 'sero-ra'],
  },
  // 30. CRP, ASO, RA PROFILE (QUALITATIVE)
  {
    id: 'prof-crp-aso-ra-qual',
    name: 'CRP, ASO, RA Profile (Qualitative)',
    marathiName: 'सीआरपी, एएसओ, आरए प्रोफाईल (गुणात्मक)',
    code: 'CAR-QUAL',
    department: 'Serology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'serology',
    packageRate: 900,
    packageCost: 150,
    individualRate: 900,
    testPriceOverrides: { 'sero-crp-qual': 300, 'sero-aso-qual': 300, 'sero-ra-qual': 300 },
    testCostOverrides: { 'sero-crp-qual': 50, 'sero-aso-qual': 50, 'sero-ra-qual': 50 },
    sampleType: 'Serum',
    description: 'Qualitative CRP, ASO & RA Factor (Negative / Positive / Titre)',
    discount: 0,
    testIds: ['sero-crp-qual', 'sero-aso-qual', 'sero-ra-qual'],
  },
  // 31. HbA1c & ESTIMATED AVERAGE GLUCOSE PROFILE
  {
    id: 'prof-hba1c-eag',
    name: 'HbA1c & Estimated Average Glucose (eAG)',
    marathiName: 'एचबीए१सी व सरासरी साखर (HbA1c + eAG)',
    code: 'HBA1C-EAG',
    department: 'Biochemistry',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'biochemistry',
    packageRate: 500,
    individualRate: 500,
    sampleType: 'Whole Blood (EDTA)',
    description: 'HbA1c (HPLC) with auto-calculated 3-month Estimated Average Glucose (eAG / ABG)',
    discount: 0,
    testIds: ['diab-hba1c', 'diab-eag'],
  },
  // 32. COMPLETE STOOL EXAMINATION (MACROSCOPIC, CHEMICAL & MICROSCOPIC)
  {
    id: 'prof-stool-complete',
    name: 'Stool Examination — Complete (Macroscopic, Chemical & Microscopic)',
    marathiName: 'संपूर्ण विष्ठा तपासणी (Stool Examination)',
    code: 'STOOL-FULL',
    department: 'Clinical Pathology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'microscopy',
    packageRate: 250,
    individualRate: 250,
    sampleType: 'Fresh Stool Sample',
    description: 'Macroscopic, Chemical (Occult Blood & Reducing Substances) & full Microscopic Stool Examination',
    discount: 0,
    testIds: [
      'stool-macro-color',
      'stool-macro-consistency',
      'stool-macro-reaction',
      'stool-macro-mucus',
      'stool-macro-blood',
      'stool-macro-parasites',
      'stool-chem-occult-blood',
      'stool-chem-reducing',
      'stool-micro-veg-cells',
      'stool-micro-starch',
      'stool-micro-elastic',
      'stool-micro-muscle',
      'stool-micro-fats',
      'stool-micro-crystals',
      'stool-micro-pus',
      'stool-micro-rbc',
      'stool-micro-epithelial',
      'stool-micro-macrophages',
      'stool-micro-trophozoites',
      'stool-micro-cysts',
      'stool-micro-ova',
      'stool-micro-organisms',
    ],
  },
  // 33. COMPLETE SEMEN ANALYSIS
  {
    id: 'prof-semen-analysis',
    name: 'Semen Analysis — Complete (Seminal Fluid Examination)',
    marathiName: 'संपूर्ण वीर्य तपासणी (Semen Analysis)',
    code: 'SEMEN-FULL',
    department: 'Clinical Pathology',
    active: true,
    pageLayout: 'keep-together',
    reportTemplate: 'microscopy',
    packageRate: 400,
    individualRate: 400,
    sampleType: 'Fresh Seminal Fluid',
    description: 'General, Chemical (pH, Fructose), Microscopic (Count, Motility, Morphology) & Other Constituents',
    discount: 0,
    testIds: [
      'semen-gen-time',
      'semen-gen-method',
      'semen-gen-liquefaction',
      'semen-gen-abstinence',
      'semen-gen-volume',
      'semen-chem-ph',
      'semen-chem-fructose',
      'semen-micro-count',
      'semen-micro-motility',
      'semen-micro-motility-1hr',
      'semen-micro-normal-morph',
      'semen-micro-abnormal-morph',
      'semen-other-epithelial',
      'semen-other-pus',
      'semen-other-rbc',
      'semen-other-parasite',
      'semen-other-trichomonas',
    ],
  },
  // Merged into #2 (CBC + ESR + PBS) — kept inactive to avoid duplicate CBC profiles while preserving historical links
  {
    id: 'prof-cbc-ps',
    name: 'CBC with Peripheral Blood Smear (PBS)',
    marathiName: 'सीबीसी व रक्त स्मिअर तपासणी',
    code: 'CBC-PS',
    department: 'Haematology',
    active: false,
    pageLayout: 'keep-together',
    reportTemplate: 'haematology',
    packageRate: 450,
    individualRate: 600,
    sampleType: 'Whole Blood (EDTA)',
    description: 'Merged into #2 Complete Blood Count — CBC + ESR + PBS',
    discount: 150,
    testIds: [
      'cbc-hb', 'cbc-rbc',
      'cbc-pcv', 'cbc-mcv', 'cbc-mch', 'cbc-mchc', 'cbc-rdw-cv',
      'cbc-wbc',
      'cbc-neutrophils', 'cbc-lymphocytes', 'cbc-monocytes', 'cbc-eosinophils', 'cbc-basophils',
      'cbc-platelets', 'cbc-mpv',
      'cbc-pbs-rbc', 'cbc-pbs-wbc', 'cbc-pbs-platelet',
    ],
  },
];

export function getStoredProfiles(): ProfilePackage[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.PROFILES);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) return [];
          if (parsed.length > 0) {
            const existingIds = new Set(parsed.map((p: ProfilePackage) => p.id));
            const deletedProfileKey = resolveTenantStorageKey('patholab_deleted_profile_ids');
            let deletedProfileIds = new Set<string>();
            try {
              const rawDel = localStorage.getItem(deletedProfileKey);
              if (rawDel) {
                const delArr = JSON.parse(rawDel);
                if (Array.isArray(delArr)) deletedProfileIds = new Set(delArr.filter((x) => typeof x === 'string'));
              }
            } catch {
              // ignore corrupt tombstone list
            }
            let changed = false;
            DEFAULT_PROFILES.forEach((defP) => {
              if (!existingIds.has(defP.id) && !deletedProfileIds.has(defP.id)) {
                parsed.push(defP);
                changed = true;
              }
            });

            // One-time non-destructive sync for CBC default panels so ONLY exact 18 printed CBC parameters remain
            const cbcSyncKey = resolveTenantStorageKey('patholab_cbc_profile_sync_v4_0_2');
            if (localStorage.getItem(cbcSyncKey) !== '1') {
              const targetCbcIds = new Set(['prof-cbc', 'prof-cbc-ps']);
              const removedDefaultExtras = new Set([
                'cbc-plcc',
                'cbc-esr',
                'cbc-ps',
                'cbc-3part-lymph',
                'cbc-3part-mid',
                'cbc-3part-gran',
                'cbc-anc',
                'cbc-alc',
                'cbc-aec',
                'cbc-amc',
                'cbc-abc',
                'cbc-retic',
                'cbc-rpi',
              ]);
              parsed.forEach((prof: ProfilePackage) => {
                if (!targetCbcIds.has(prof.id)) return;
                const defP = DEFAULT_PROFILES.find((d) => d.id === prof.id);
                if (!defP) return;
                const prevIds = Array.isArray(prof.testIds) ? prof.testIds : [];
                const canonicalSet = new Set(defP.testIds);
                const customExtras = prevIds.filter(
                  (tid) => !canonicalSet.has(tid) && !removedDefaultExtras.has(tid)
                );
                const mergedIds = [...defP.testIds, ...customExtras];
                if (
                  mergedIds.length !== prevIds.length ||
                  mergedIds.some((tid, idx) => prevIds[idx] !== tid)
                ) {
                  prof.testIds = mergedIds;
                  changed = true;
                }
                if (prof.id === 'prof-cbc' && prof.name === 'Complete Blood Count (CBC with ESR)') {
                  prof.name = defP.name;
                  prof.marathiName = defP.marathiName;
                  prof.code = defP.code;
                  prof.description = defP.description;
                  changed = true;
                } else if (
                  !prof.description ||
                  prof.description.includes('P-LCC') ||
                  prof.description.includes('& ESR') ||
                  prof.description.startsWith('Hb, RBC, PCV, MCV') ||
                  prof.description.startsWith('Complete Hemogram with Microscopic')
                ) {
                  prof.description = defP.description;
                  changed = true;
                }
              });
              try {
                localStorage.setItem(cbcSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive sync for Lipid Profile (10 tests) & LFT Complete (11 tests)
            const lipidLftSyncKey = resolveTenantStorageKey('patholab_lipid_lft_sync_v4_1_12');
            if (localStorage.getItem(lipidLftSyncKey) !== '1') {
              const targetSyncIds = new Set(['prof-lipid', 'prof-lft']);
              parsed.forEach((prof: ProfilePackage) => {
                if (!targetSyncIds.has(prof.id)) return;
                const defP = DEFAULT_PROFILES.find((d) => d.id === prof.id);
                if (!defP) return;
                const prevIds = Array.isArray(prof.testIds) ? prof.testIds : [];
                const canonicalSet = new Set(defP.testIds);
                const customExtras = prevIds.filter((tid) => !canonicalSet.has(tid));
                const mergedIds = [...defP.testIds, ...customExtras];
                if (
                  mergedIds.length !== prevIds.length ||
                  mergedIds.some((tid, idx) => prevIds[idx] !== tid)
                ) {
                  prof.testIds = mergedIds;
                  changed = true;
                }
                prof.description = defP.description;
                changed = true;
              });
              try {
                localStorage.setItem(lipidLftSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive sync for Coagulation Profile so PT Control (MNPT), ISI & PT Ratio
            // are included for WHO INR auto-calculation (preserving any custom tests added by user).
            const coagSyncKey = resolveTenantStorageKey('patholab_coag_profile_sync_v4_1_21');
            if (localStorage.getItem(coagSyncKey) !== '1') {
              const defCoag = DEFAULT_PROFILES.find((d) => d.id === 'prof-coagulation');
              if (defCoag) {
                parsed.forEach((prof: ProfilePackage) => {
                  if (prof.id !== 'prof-coagulation') return;
                  const prevIds = Array.isArray(prof.testIds) ? prof.testIds : [];
                  const canonicalSet = new Set(defCoag.testIds);
                  const customExtras = prevIds.filter((tid) => !canonicalSet.has(tid));
                  const mergedIds = [...defCoag.testIds, ...customExtras];
                  if (
                    mergedIds.length !== prevIds.length ||
                    mergedIds.some((tid, idx) => prevIds[idx] !== tid)
                  ) {
                    prof.testIds = mergedIds;
                    prof.description = defCoag.description;
                    changed = true;
                  }
                });
              }
              try {
                localStorage.setItem(coagSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive sync for confirmed numbered Profiles 1-12 & clean 13-28 sequence
            // Preserves all user-customized rates and any extra custom profiles (appended safely at end)
            const numberedSyncKey = resolveTenantStorageKey('patholab_profiles_numbered_sync_v4_2_0');
            if (localStorage.getItem(numberedSyncKey) !== '1') {
              const defById = new Map(DEFAULT_PROFILES.map((d) => [d.id, d]));
              const syncTestIds = new Set([
                'prof-cbc',
                'prof-cbc-esr',
                'prof-cbc-bg-rbs',
                'prof-rft-mini',
                'prof-lft-mini',
                'prof-lft',
                'prof-pre-op-mini',
                'prof-pre-op',
                'prof-kft',
                'prof-sugar',
                'prof-lipid',
                'prof-antenatal',
                'prof-electrolytes',
              ]);
              const existingMap = new Map<string, ProfilePackage>();
              parsed.forEach((p: ProfilePackage) => {
                if (p && p.id) existingMap.set(p.id, p);
              });

              const orderedIds = DEFAULT_PROFILES.map((d) => d.id);
              const orderedSet = new Set(orderedIds);
              const nextProfiles: ProfilePackage[] = [];

              orderedIds.forEach((id) => {
                if (deletedProfileIds.has(id)) return;
                const defP = defById.get(id)!;
                const existing = existingMap.get(id);
                if (!existing) {
                  nextProfiles.push({ ...defP });
                  changed = true;
                  return;
                }
                if (id === 'prof-cbc-ps') {
                  if (existing.active !== false) {
                    existing.active = false;
                    changed = true;
                  }
                  nextProfiles.push(existing);
                  return;
                }
                if (syncTestIds.has(id)) {
                  const prevIds = Array.isArray(existing.testIds) ? existing.testIds : [];
                  // Explicitly remove PBS from Plain CBC #1 and HCV from Pre-Op #8 (kept as standalone test)
                  const explicitRemovals =
                    id === 'prof-cbc'
                      ? new Set(['cbc-pbs-rbc', 'cbc-pbs-wbc', 'cbc-pbs-platelet'])
                      : id === 'prof-pre-op'
                      ? new Set(['sero-hcv'])
                      : new Set<string>();
                  const canonicalSet = new Set(defP.testIds);
                  const customExtras = prevIds.filter(
                    (tid) => !canonicalSet.has(tid) && !explicitRemovals.has(tid)
                  );
                  existing.testIds = [...defP.testIds, ...customExtras];
                  existing.name = defP.name;
                  existing.marathiName = defP.marathiName;
                  existing.description = defP.description;
                  existing.active = true;
                  changed = true;
                } else {
                  existing.name = defP.name;
                  existing.marathiName = defP.marathiName;
                  changed = true;
                }
                nextProfiles.push(existing);
              });

              // Keep any user-created custom profiles safely at the end without deleting anything
              parsed.forEach((p: ProfilePackage) => {
                if (p && p.id && !orderedSet.has(p.id)) {
                  nextProfiles.push(p);
                }
              });

              parsed.length = 0;
              parsed.push(...nextProfiles);
              changed = true;
              try {
                localStorage.setItem(numberedSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive sync to place #29 Quantitative & #30 Qualitative CRP/ASO/RA profiles right after #28
            const crpAsoRaProfSyncKey = resolveTenantStorageKey('patholab_crp_aso_ra_profiles_sync_v4_2_1');
            if (localStorage.getItem(crpAsoRaProfSyncKey) !== '1') {
              const targetNewIds = ['prof-crp-aso-ra-quant', 'prof-crp-aso-ra-qual'];
              const targetSet = new Set(targetNewIds);
              const existingNewMap = new Map<string, ProfilePackage>();
              parsed.forEach((p: ProfilePackage) => {
                if (p && targetSet.has(p.id)) existingNewMap.set(p.id, p);
              });
              const rest = parsed.filter((p: ProfilePackage) => p && !targetSet.has(p.id) && p.id !== 'prof-cbc-ps');
              const inactiveCbcPs = parsed.find((p: ProfilePackage) => p && p.id === 'prof-cbc-ps');
              const mergedNew = targetNewIds.map((id) => {
                const defP = DEFAULT_PROFILES.find((d) => d.id === id)!;
                const prev = existingNewMap.get(id);
                return prev ? { ...defP, ...prev, testIds: [...defP.testIds], active: true } : { ...defP };
              });
              const insertAfterIdx = rest.findIndex((p: ProfilePackage) => p.id === 'prof-stool-sputum');
              const reordered: ProfilePackage[] =
                insertAfterIdx >= 0
                  ? [...rest.slice(0, insertAfterIdx + 1), ...mergedNew, ...rest.slice(insertAfterIdx + 1)]
                  : [...rest, ...mergedNew];
              if (inactiveCbcPs) reordered.push(inactiveCbcPs);
              parsed.length = 0;
              parsed.push(...reordered);
              changed = true;
              try {
                localStorage.setItem(crpAsoRaProfSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive sync for iron-tsat in #27 and new #31 HbA1c+eAG, #32 Stool Complete, #33 Semen Analysis
            const gdKausalyaSyncKey = resolveTenantStorageKey('patholab_profiles_gd_kausalya_sync_v4_2_2');
            if (localStorage.getItem(gdKausalyaSyncKey) !== '1') {
              const ironProf = parsed.find((p: ProfilePackage) => p && p.id === 'prof-iron');
              if (ironProf && Array.isArray(ironProf.testIds) && !ironProf.testIds.includes('iron-tsat')) {
                const tibcIdx = ironProf.testIds.indexOf('iron-tibc');
                if (tibcIdx >= 0) {
                  ironProf.testIds.splice(tibcIdx + 1, 0, 'iron-tsat');
                } else {
                  ironProf.testIds.push('iron-tsat');
                }
                ironProf.description =
                  DEFAULT_PROFILES.find((d) => d.id === 'prof-iron')?.description || ironProf.description;
                changed = true;
              }
              const targetNewIds = ['prof-hba1c-eag', 'prof-stool-complete', 'prof-semen-analysis'];
              const targetSet = new Set(targetNewIds);
              const existingNewMap = new Map<string, ProfilePackage>();
              parsed.forEach((p: ProfilePackage) => {
                if (p && targetSet.has(p.id)) existingNewMap.set(p.id, p);
              });
              const rest = parsed.filter((p: ProfilePackage) => p && !targetSet.has(p.id) && p.id !== 'prof-cbc-ps');
              const inactiveCbcPs = parsed.find((p: ProfilePackage) => p && p.id === 'prof-cbc-ps');
              const mergedNew = targetNewIds.map((id) => {
                const defP = DEFAULT_PROFILES.find((d) => d.id === id)!;
                const prev = existingNewMap.get(id);
                return prev ? { ...defP, ...prev, testIds: [...defP.testIds], active: true } : { ...defP };
              });
              const insertAfterIdx = rest.findIndex((p: ProfilePackage) => p.id === 'prof-crp-aso-ra-qual');
              const reordered: ProfilePackage[] =
                insertAfterIdx >= 0
                  ? [...rest.slice(0, insertAfterIdx + 1), ...mergedNew, ...rest.slice(insertAfterIdx + 1)]
                  : [...rest, ...mergedNew];
              if (inactiveCbcPs) reordered.push(inactiveCbcPs);
              parsed.length = 0;
              parsed.push(...reordered);
              changed = true;
              try {
                localStorage.setItem(gdKausalyaSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // One-time non-destructive cleanup sync: strip stray leaked HbA1c/eAG/HBsAg/HIV IDs
            // from Sugar, Mini RFT, Mini LFT, and Mini Pre-Op profiles if carried over from legacy
            // localStorage/cloud customExtras — without touching any reports, bills, standalone tests,
            // custom profiles, or Full Pre-Op / Diabetic / HbA1c+eAG profiles.
            const cleanLeakSyncKey = resolveTenantStorageKey('patholab_profile_clean_sync_v4_1_22');
            if (localStorage.getItem(cleanLeakSyncKey) !== '1') {
              const stripByProfile: Record<string, Set<string>> = {
                'prof-sugar': new Set(['diab-hba1c', 'diab-eag']),
                'prof-rft-mini': new Set(['diab-hba1c', 'diab-eag', 'sero-hbsag', 'sero-hiv']),
                'prof-lft-mini': new Set(['diab-hba1c', 'diab-eag', 'sero-hbsag', 'sero-hiv']),
                'prof-pre-op-mini': new Set(['diab-hba1c', 'diab-eag', 'sero-hbsag', 'sero-hiv']),
              };
              const nowIso = new Date().toISOString();
              parsed.forEach((prof: ProfilePackage) => {
                if (!prof || !Array.isArray(prof.testIds)) return;
                const banned = stripByProfile[prof.id];
                if (!banned) return;
                const cleaned = prof.testIds.filter((tid) => !banned.has(tid));
                if (cleaned.length !== prof.testIds.length) {
                  prof.testIds = cleaned;
                  prof.updatedAt = nowIso;
                  changed = true;
                }
              });
              try {
                localStorage.setItem(cleanLeakSyncKey, '1');
              } catch {
                // ignore quota errors for flag
              }
            }

            // Always keep Bilirubin sub-tests (Total → Direct → Indirect) together in exact serial order on every profile
            parsed.forEach((prof: ProfilePackage) => {
              if (!Array.isArray(prof.testIds)) return;
              const expanded = expandBilirubinTestIds(prof.testIds);
              if (
                expanded.length !== prof.testIds.length ||
                expanded.some((tid, idx) => prof.testIds[idx] !== tid)
              ) {
                prof.testIds = expanded;
                changed = true;
              }
            });

            if (changed) {
              saveStoredProfiles(parsed);
            }
            return parsed;
          }
        } else {
          quarantineCorruptKey(STORAGE_KEYS.PROFILES, data, 'Profiles store is not an array');
          return DEFAULT_PROFILES;
        }
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.PROFILES, data, String(e));
        return DEFAULT_PROFILES;
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load profiles:', e);
  }
  // Return defaults in memory ONLY so an empty origin never overwrites the saved vault
  return DEFAULT_PROFILES;
}

export function resetProfilesToDefault(): ProfilePackage[] {
  try {
    localStorage.removeItem(resolveTenantStorageKey('patholab_deleted_profile_ids'));
  } catch {
    // ignore
  }
  saveStoredProfiles(DEFAULT_PROFILES);
  return DEFAULT_PROFILES;
}

export function saveStoredProfiles(profiles: ProfilePackage[]): void {
  try {
    const deletedProfileKey = resolveTenantStorageKey('patholab_deleted_profile_ids');
    const prevRaw = localStorage.getItem(STORAGE_KEYS.PROFILES);
    if (prevRaw) {
      try {
        const prevList = JSON.parse(prevRaw);
        if (Array.isArray(prevList)) {
          const nextIds = new Set(profiles.map((p) => p.id));
          const defaultIds = new Set(DEFAULT_PROFILES.map((d) => d.id));
          let delSet = new Set<string>();
          const rawDel = localStorage.getItem(deletedProfileKey);
          if (rawDel) {
            const parsedDel = JSON.parse(rawDel);
            if (Array.isArray(parsedDel)) delSet = new Set(parsedDel.filter((x) => typeof x === 'string'));
          }
          // Track newly removed default profiles & un-track any re-added ones
          prevList.forEach((p: ProfilePackage) => {
            if (p && defaultIds.has(p.id) && !nextIds.has(p.id)) {
              delSet.add(p.id);
            }
          });
          nextIds.forEach((id) => delSet.delete(id));
          localStorage.setItem(deletedProfileKey, JSON.stringify(Array.from(delSet)));
        }
      } catch {
        // ignore tombstone errors
      }
    }
    writeStorageAndShadow(STORAGE_KEYS.PROFILES, JSON.stringify(profiles));
  } catch (e) {
    console.error('Failed to save profiles:', e);
  }
}

/**
 * ======================= DOCTOR PROFILES & LEDGER =======================
 */
export const DEFAULT_DOCTOR_PROFILES: DoctorProfile[] = [
  {
    id: 'doc-self',
    name: 'Self',
    qualification: 'Direct Walk-in',
    clinicName: 'Lab Direct',
    mobile: '',
    address: 'Local',
    notes: 'Direct patient visit',
    active: true,
  },
  {
    id: 'doc-anand-joshi',
    name: 'Dr. Anand Joshi (M.D. Med)',
    qualification: 'M.D. (Medicine)',
    clinicName: 'Joshi Clinic & Multispeciality',
    mobile: '9822112233',
    address: 'Station Road',
    notes: 'General Physician',
    active: true,
  },
  {
    id: 'doc-sk-kulkarni',
    name: 'Dr. S. K. Kulkarni (M.B.B.S)',
    qualification: 'M.B.B.S.',
    clinicName: 'Kulkarni Family Clinic',
    mobile: '9422001122',
    address: 'Main Chowk',
    notes: 'Family Physician',
    active: true,
  },
  {
    id: 'doc-rahul-patil',
    name: 'Dr. Rahul Patil (M.S. Surg)',
    qualification: 'M.S. (General Surgery)',
    clinicName: 'Patil Surgical Hospital',
    mobile: '9823456789',
    address: 'Bypass Road',
    notes: 'Consulting Surgeon',
    active: true,
  },
  {
    id: 'doc-priya-deshmukh',
    name: 'Dr. Priya Deshmukh (D.G.O.)',
    qualification: 'M.B.B.S., D.G.O.',
    clinicName: 'Matrutva Nursing Home',
    mobile: '9766554433',
    address: 'College Road',
    notes: 'Gynecologist & Obstetrician',
    active: true,
  },
  {
    id: 'doc-amit-shinde',
    name: 'Dr. Amit Shinde (B.A.M.S.)',
    qualification: 'B.A.M.S.',
    clinicName: 'Dhanvantari Ayurveda & Panchakarma',
    mobile: '9890123456',
    address: 'Bazar Peth',
    notes: 'Ayurvedic Consultant',
    active: true,
  },
  {
    id: 'doc-vn-pawar',
    name: 'Dr. V. N. Pawar (M.D. Path)',
    qualification: 'M.D. (Pathology)',
    clinicName: 'Pawar Clinic & Diagnostics',
    mobile: '9822334455',
    address: 'Hospital Chowk',
    notes: 'Consulting Physician',
    active: true,
  },
  {
    id: 'doc-mahesh-kulkarni',
    name: 'Dr. Mahesh Kulkarni (M.B.B.S., D.C.H.)',
    qualification: 'M.B.B.S., D.C.H.',
    clinicName: 'Kulkarni Pediatric Clinic',
    mobile: '9422556677',
    address: 'Tilak Road',
    notes: 'Pediatrician',
    active: true,
  },
];

function normalizeSelfDisplayLabel(name?: string): string {
  const trimmed = (name || '').trim();
  if (trimmed.toLowerCase() === 'self / स्वतः') return 'Self';
  return trimmed;
}

function deduplicateDoctorProfiles(profiles: DoctorProfile[]): DoctorProfile[] {
  const result: DoctorProfile[] = [];
  let hasSelf = false;
  // Prefer canonical 'doc-self' first if present
  const canonicalSelf = profiles.find((p) => p.id === 'doc-self');
  if (canonicalSelf) {
    result.push({ ...canonicalSelf, name: normalizeSelfDisplayLabel(canonicalSelf.name) });
    hasSelf = true;
  }
  profiles.forEach((p) => {
    if (p.id === 'doc-self') return;
    const cleanP: DoctorProfile = { ...p, name: normalizeSelfDisplayLabel(p.name) };
    if (isDoctorNameSelf(cleanP.name)) {
      if (!hasSelf) {
        result.push(cleanP);
        hasSelf = true;
      }
      return;
    }
    const alreadyExists = result.some(
      (existing) =>
        existing.id === cleanP.id ||
        existing.name.toLowerCase().trim() === cleanP.name.toLowerCase()
    );
    if (!alreadyExists) {
      result.push(cleanP);
    }
  });
  return result;
}

export function syncDoctorNamesFromProfiles(profiles: DoctorProfile[]): string[] {
  const seen = new Set<string>();
  let seenSelf = false;
  const names: string[] = [];
  profiles.forEach((p) => {
    if (p.active === false) return;
    const trimmed = normalizeSelfDisplayLabel(p.name);
    if (!trimmed) return;
    if (isDoctorNameSelf(trimmed)) {
      if (seenSelf) return;
      seenSelf = true;
      names.push(trimmed);
      return;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(trimmed);
    }
  });
  saveStoredDoctors(names);
  return names;
}

export function getStoredDoctorProfiles(): DoctorProfile[] {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.DOCTOR_PROFILES);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) return [];
          // Non-destructively collapse duplicate Self entries while keeping every real doctor untouched
          return deduplicateDoctorProfiles(parsed);
        } else {
          quarantineCorruptKey(STORAGE_KEYS.DOCTOR_PROFILES, data, 'Doctor profiles is not an array');
          return [];
        }
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.DOCTOR_PROFILES, data, String(e));
        return [];
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load doctor profiles:', e);
  }
  // Return defaults in memory ONLY so an empty origin never overwrites the saved vault
  return DEFAULT_DOCTOR_PROFILES;
}

export function saveStoredDoctorProfiles(doctors: DoctorProfile[]): void {
  try {
    const cleaned = deduplicateDoctorProfiles(doctors);
    writeStorageAndShadow(STORAGE_KEYS.DOCTOR_PROFILES, JSON.stringify(cleaned));
    syncDoctorNamesFromProfiles(cleaned);
  } catch (e) {
    console.error('Failed to save doctor profiles:', e);
  }
}

export function addDoctorProfileRecord(profile: Omit<DoctorProfile, 'id'>): DoctorProfile[] {
  const current = getStoredDoctorProfiles();
  const trimmedName = profile.name.trim();
  if (!trimmedName) return current;
  // Never create duplicate Self entries (e.g. "Self" when "Self / स्वतः" already exists)
  if (isDoctorNameSelf(trimmedName)) {
    const selfExists = current.some((d) => d.id === 'doc-self' || isDoctorNameSelf(d.name));
    if (selfExists) return current;
  }
  const existingIdx = current.findIndex(
    (d) =>
      d.name.toLowerCase().trim() === trimmedName.toLowerCase() ||
      (!isDoctorNameSelf(trimmedName) && doesDoctorNameMatch(d.name, trimmedName))
  );
  let updated: DoctorProfile[];
  if (existingIdx >= 0) {
    updated = current.map((d, i) => (i === existingIdx ? { ...d, ...profile, name: trimmedName } : d));
  } else {
    const item: DoctorProfile = {
      ...profile,
      name: trimmedName,
      id: `doc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    };
    updated = [
      ...current.filter((d) => d.id === 'doc-self'),
      item,
      ...current.filter((d) => d.id !== 'doc-self'),
    ];
  }
  saveStoredDoctorProfiles(updated);
  return updated;
}

export function updateDoctorProfileRecord(
  doctorId: string,
  patch: Partial<Omit<DoctorProfile, 'id'>>
): DoctorProfile[] {
  const current = getStoredDoctorProfiles();
  const updated = current.map((d) => {
    if (d.id !== doctorId) return d;
    const nextName = typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : d.name;
    return {
      ...d,
      ...patch,
      name: nextName,
    };
  });
  saveStoredDoctorProfiles(updated);
  return updated;
}

export function deleteDoctorProfileRecord(doctorId: string): DoctorProfile[] {
  const current = getStoredDoctorProfiles();
  const target = current.find((d) => d.id === doctorId);
  if (!target || target.id === 'doc-self' || isDoctorNameSelf(target.name)) {
    return current;
  }
  const updated = current.filter((d) => d.id !== doctorId);
  saveStoredDoctorProfiles(updated);
  return updated;
}

/**
 * ======================= ACCOUNTS & DAILY EXPENSES =======================
 */
export const DEFAULT_EXPENSES: ExpenseEntry[] = [
  {
    id: 'exp-001',
    date: new Date().toISOString().slice(0, 10),
    category: 'Reagent / Kits',
    description: 'CBC Diluent व Lyse रिएजंट बॉटल खरेदी',
    amount: 1800,
    paymentMode: 'UPI',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'exp-002',
    date: new Date().toISOString().slice(0, 10),
    category: 'Consumables',
    description: 'व्हॅक्युकंटेनर, सिरिंज व कॉटन रोल',
    amount: 650,
    paymentMode: 'Cash',
    createdAt: new Date().toISOString(),
  },
];

export function getStoredExpenses(): ExpenseEntry[] {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.EXPENSES);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
        quarantineCorruptKey(STORAGE_KEYS.EXPENSES, data, 'Expenses is not an array');
        return [];
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.EXPENSES, data, String(e));
        return [];
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load expenses:', e);
  }
  saveStoredExpenses(DEFAULT_EXPENSES);
  return DEFAULT_EXPENSES;
}

export function saveStoredExpenses(expenses: ExpenseEntry[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.EXPENSES, JSON.stringify(expenses));
  } catch (e) {
    console.error('Failed to save expenses:', e);
  }
}

export function checkExpenseDoubleDeductionRisk(
  report: PatientLabReport | undefined,
  amount: number,
  deductionMode: ExpenseEntry['deductionMode'],
  testName?: string
): { hasRisk: boolean; reasonMr: string; reasonEn: string } {
  if (!report || deductionMode !== 'commission_base_deduction') {
    return { hasRisk: false, reasonMr: '', reasonEn: '' };
  }
  const extraExp = report.billing.expenseAmount || 0;
  const otherDirect = report.billing.otherDirectExpenses || 0;
  const outsourcedSum = (report.results || []).reduce(
    (sum, r) => sum + (r.isOutsourced ? Number(r.externalLabCharge ?? r.cost ?? 0) : 0),
    0
  );

  if (testName) {
    const matchingOutsourced = (report.results || []).find(
      (r) =>
        r.isOutsourced &&
        (r.testName.toLowerCase().includes(testName.toLowerCase()) ||
          testName.toLowerCase().includes(r.testName.toLowerCase())) &&
        Number(r.externalLabCharge ?? r.cost ?? 0) > 0
    );
    if (matchingOutsourced) {
      const charge = matchingOutsourced.externalLabCharge ?? matchingOutsourced.cost;
      return {
        hasRisk: true,
        reasonMr: `या रुग्णाच्या "${matchingOutsourced.testName}" चाचणीचा आउटसोर्स खर्च (₹${charge}) बिलात आधीच वजा झाला आहे. पुन्हा कमीशन बेसमधून वजा केल्यास दुहेरी वजावट होईल!`,
        reasonEn: `Outsourced cost (₹${charge}) for "${matchingOutsourced.testName}" is already deducted in the bill. Deducting from commission base again would cause double deduction.`,
      };
    }
  }

  if (extraExp > 0 && Math.abs(extraExp - amount) < 0.01) {
    return {
      hasRisk: true,
      reasonMr: `या बिलावर ₹${extraExp} चा प्रक्रिया खर्च (Extra Expense) आधीच वजा आहे. दुहेरी वजावट टाळण्यासाठी कृपया "फक्त लॅब खाते खर्च" निवडा.`,
      reasonEn: `Extra Expense of ₹${extraExp} is already deducted on this bill. Use "Lab Accounting Only" to avoid double deduction.`,
    };
  }
  if (otherDirect > 0) {
    return {
      hasRisk: true,
      reasonMr: `या बिलावर ₹${otherDirect} इतर थेट खर्च आधीच जोडलेला आहे. कृपया रक्कम दुप्पट होणार नाही याची खात्री करा.`,
      reasonEn: `Other direct expense (₹${otherDirect}) is already linked to this bill. Verify to prevent double deduction.`,
    };
  }
  if (outsourcedSum > 0 && Math.abs(outsourcedSum - amount) < 0.01) {
    return {
      hasRisk: true,
      reasonMr: `या बिलाचा ₹${outsourcedSum} आउटसोर्स खर्च आधीच वजा आहे. दुहेरी वजावट करू नका.`,
      reasonEn: `Outsourced cost of ₹${outsourcedSum} is already deducted on this bill.`,
    };
  }
  return { hasRisk: false, reasonMr: '', reasonEn: '' };
}

export function addStoredExpense(
  entry: Omit<ExpenseEntry, 'id' | 'createdAt'>,
  options?: { applyToLinkedReport?: boolean }
): ExpenseEntry[] {
  const expMonth = (entry.date || '').slice(0, 7);
  if (expMonth && isAccountMonthClosed(expMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${expMonth}`);
  }
  const current = getStoredExpenses();
  const syncedToReportBilling = Boolean(
    options?.applyToLinkedReport &&
      entry.deductionMode === 'commission_base_deduction' &&
      entry.reportId
  );
  const newItem: ExpenseEntry = {
    ...entry,
    deductionMode: entry.deductionMode || 'lab_accounting_only',
    syncedToReportBilling,
    id: `exp-${Date.now()}`,
    createdAt: new Date().toISOString(),
  };

  if (syncedToReportBilling && entry.reportId) {
    const reports = getStoredReports();
    const idx = reports.findIndex((r) => r.id === entry.reportId);
    if (idx >= 0) {
      const target = reports[idx];
      const prevDirect = target.billing.otherDirectExpenses || 0;
      const nextDirect = Math.round((prevDirect + (entry.amount || 0)) * 100) / 100;
      const expSettings = getStoredSettings();
      const expGstRate = expSettings.enableGst && expSettings.gstRate ? expSettings.gstRate : 0;
      const updatedBilling = computeBilling(
        {
          ...target.billing,
          otherDirectExpenses: nextDirect,
          otherDirectExpensesName:
            entry.expenseName || entry.description || target.billing.otherDirectExpensesName,
        },
        target.billing.grossAmount,
        target.billing.totalTestCost,
        target.billing.outsourceCost,
        expGstRate
      );
      reports[idx] = {
        ...target,
        billing: updatedBilling,
        updatedAt: new Date().toISOString(),
      };
      saveReports(reports);
      try {
        syncInvoiceFromReport(reports[idx]);
      } catch {
        // ignore
      }
      logAuditEdit({
        entityType: 'Invoice',
        entityId: target.patient.patientId || target.id,
        field: 'Linked Direct Expense Added',
        oldValue: `Other Direct ₹${prevDirect}`,
        newValue: `Other Direct ₹${nextDirect} (+₹${entry.amount}: ${entry.expenseName || entry.description})`,
        editedBy: entry.enteredBy || 'Admin',
        reason: entry.remarks || 'Linked direct expense applied with audit log',
      });
    }
  }

  const updated = [newItem, ...current];
  saveStoredExpenses(updated);
  return updated;
}

export function deleteStoredExpense(id: string): ExpenseEntry[] {
  const current = getStoredExpenses();
  const targetExpense = current.find((e) => e.id === id);
  if (targetExpense) {
    const expMonth = (targetExpense.date || '').slice(0, 7);
    if (expMonth && isAccountMonthClosed(expMonth)) {
      throw new Error(`ACCOUNT_MONTH_CLOSED:${expMonth}`);
    }
  }

  if (targetExpense && targetExpense.syncedToReportBilling && targetExpense.reportId) {
    const reports = getStoredReports();
    const idx = reports.findIndex((r) => r.id === targetExpense.reportId);
    if (idx >= 0) {
      const target = reports[idx];
      const prevDirect = target.billing.otherDirectExpenses || 0;
      const nextDirect = Math.max(
        0,
        Math.round((prevDirect - (targetExpense.amount || 0)) * 100) / 100
      );
      const expSettings = getStoredSettings();
      const expGstRate = expSettings.enableGst && expSettings.gstRate ? expSettings.gstRate : 0;
      reports[idx] = {
        ...target,
        billing: computeBilling(
          {
            ...target.billing,
            otherDirectExpenses: nextDirect,
          },
          target.billing.grossAmount,
          target.billing.totalTestCost,
          target.billing.outsourceCost,
          expGstRate
        ),
        updatedAt: new Date().toISOString(),
      };
      saveReports(reports);
      try {
        syncInvoiceFromReport(reports[idx]);
      } catch {
        // ignore
      }
      logAuditEdit({
        entityType: 'Invoice',
        entityId: target.patient.patientId || target.id,
        field: 'Linked Direct Expense Removed',
        oldValue: `Other Direct ₹${prevDirect}`,
        newValue: `Other Direct ₹${nextDirect}`,
        editedBy: getStoredSettings().currentUser || 'Admin',
        reason: `Deleted linked expense: ${targetExpense.expenseName || targetExpense.description}`,
      });
    }
  }

  const updated = current.filter((e) => e.id !== id);
  saveStoredExpenses(updated);
  return updated;
}

/**
 * ======================= INVENTORY & REAGENT KITS =======================
 */
export const DEFAULT_INVENTORY: ReagentItem[] = [
  {
    id: 'inv-001',
    name: 'CBC Diluent & Lyse Pack (Sysmex Compatible)',
    supplier: 'MedTech Diagnostics Pune',
    batchNo: 'DL-2026-08',
    expiryDate: '2026-12-31',
    quantity: 4,
    unit: 'Bottles (20L)',
    minThreshold: 2,
    purchasePrice: 2200,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'inv-002',
    name: 'Blood Glucose Reagent Kit (GOD-POD 500ml)',
    supplier: 'Beacon Diagnostics',
    batchNo: 'GL-8890',
    expiryDate: '2026-10-15',
    quantity: 3,
    unit: 'Kits',
    minThreshold: 1,
    purchasePrice: 650,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'inv-003',
    name: 'Serum Creatinine Kit (Modified Jaffe)',
    supplier: 'Erba Mannheim',
    batchNo: 'CR-4512',
    expiryDate: '2026-11-20',
    quantity: 2,
    unit: 'Kits',
    minThreshold: 1,
    purchasePrice: 780,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'inv-004',
    name: 'SGPT / ALT Liquid Reagent (IFCC)',
    supplier: 'Coral Clinical Systems',
    batchNo: 'ALT-9931',
    expiryDate: '2026-09-30',
    quantity: 1,
    unit: 'Kits',
    minThreshold: 2, // Low stock trigger
    purchasePrice: 950,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'inv-005',
    name: 'Urine Test Strips 10 Parameter (100 Strips)',
    supplier: 'Roche Diagnostics',
    batchNo: 'UR-10P-67',
    expiryDate: '2027-02-28',
    quantity: 5,
    unit: 'Vials',
    minThreshold: 2,
    purchasePrice: 850,
    updatedAt: new Date().toISOString(),
  },
];

export function getStoredInventory(): ReagentItem[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.INVENTORY);
    const isInit = localStorage.getItem(STORE_INITIALIZED_KEY) === '1';
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) return [];
          if (parsed.length > 0) return parsed;
        } else {
          quarantineCorruptKey(STORAGE_KEYS.INVENTORY, data, 'Inventory store is not an array');
          return [];
        }
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.INVENTORY, data, String(e));
        return [];
      }
    } else if (isInit) {
      return [];
    }
  } catch (e) {
    console.error('Failed to load inventory:', e);
  }
  saveStoredInventory(DEFAULT_INVENTORY);
  return DEFAULT_INVENTORY;
}

export function saveStoredInventory(items: ReagentItem[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.INVENTORY, JSON.stringify(items));
  } catch (e) {
    console.error('Failed to save inventory:', e);
  }
}

export function addStoredInventoryItem(item: Omit<ReagentItem, 'id' | 'updatedAt'>): ReagentItem[] {
  const current = getStoredInventory();
  const newItem: ReagentItem = {
    ...item,
    id: `inv-${Date.now()}`,
    updatedAt: new Date().toISOString(),
  };
  const updated = [newItem, ...current];
  saveStoredInventory(updated);
  return updated;
}

export function updateStoredInventoryItem(item: ReagentItem): ReagentItem[] {
  const current = getStoredInventory();
  const updated = current.map((i) => (i.id === item.id ? { ...item, updatedAt: new Date().toISOString() } : i));
  saveStoredInventory(updated);
  return updated;
}

export function deleteStoredInventoryItem(id: string): ReagentItem[] {
  const current = getStoredInventory();
  const updated = current.filter((i) => i.id !== id);
  saveStoredInventory(updated);
  return updated;
}

export function isInventoryItemLowOrOut(item: ReagentItem): boolean {
  const qty = Number(item.quantity ?? 0);
  const min = Number(item.minThreshold ?? 0);
  return item.stockStatus === 'Out of Stock' || qty <= min;
}

/**
 * ======================= PRINT PAGE CONFIGURATION =======================
 */
export const DEFAULT_PRINT_PAGE_SETTINGS: PrintPageSettings = {
  pageSize: 'A4',
  orientation: 'Portrait',
  marginTopMm: 8,
  marginBottomMm: 8,
  marginLeftMm: 10,
  marginRightMm: 10,
  headerHeightMm: 20,
  footerHeightMm: 16,
  headerFontScale: 'normal',
  showHeaderDivider: true,
  showFooterDivider: true,
  showPageNumbers: true,
  pageNumberPosition: 'bottom-center',
  pageNumberFormat: 'Page X of Y',
  fontSize: 'medium',
  fontSizePt: 10.5,
  fontFamily: 'Arial',
  lineSpacing: 'normal',
  lineSpacingRatio: 1.28,
  letterSpacingPx: 0,
  textAlignment: 'left',
  reportBarcodeScale: 'large',
  billBarcodeScale: 'standard',
  barcodeValueSource: 'pid',
  showBarcodeLabel: true,
  testNameColWidthPct: 25,
  resultColWidthPct: 25,
  unitColWidthPct: 12,
  rangeColWidthPct: 38,
  flagColWidthPct: 0,
  patientDetailsOn: 'first-page',
  profileLayoutMode: 'multiple-per-page',
  showLabHeader: false,
  showPathologist: true,
  showTechnician: true,
  showQRCode: true,
  showDisclaimer: true,
  disclaimerText:
    'Laboratory results should be correlated clinically. Please contact the lab for any clarification. • Authorized Computer Generated Report',
  signatoryPosition: 'right',
  testsPerPage: 0,
  showTestNotes: false,
  showCalculatedBadge: false,
  subGroupHematology: true,
  markAddedProfileTests: true,
  reportPaymentQrEnabled: false,
  reportPaymentQrMode: 'auto',
  reportPaymentQrImageDataUrl: '',
  reportPaymentQrUpiId: '',
  reportPaymentQrPayeeName: '',
  reportPaymentQrPages: 'last-page',
  reportPaymentQrPosition: 'left',
  reportPaymentQrSizeMm: 22,
  reportPaymentQrOffsetXmm: 0,
  reportPaymentQrOffsetYmm: 0,
  reportPaymentQrTitle: 'Scan & Pay',
  reportPaymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
  reportPaymentQrShowPayeeName: true,
  reportPaymentQrShowUpiText: true,
  reportPaymentQrShowBorder: true,
  reportPaymentQrHighContrast: true,
  reportPaymentQrAutoShrink: true,
  reportPaymentQrAnchor: 'above-footer',
  footerAnchorPosition: 'bottom',
  disclaimerOffsetYmm: 0,
  printColorMode: 'bw',
};

export function getStoredPrintPageSettings(): PrintPageSettings {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.PRINT_PAGE_SETTINGS);
    if (data) {
      const parsed = JSON.parse(data);
      const merged = { ...DEFAULT_PRINT_PAGE_SETTINGS, ...parsed };
      // Upgrade previous exact factory defaults (42/16/15/27 or 27/29/11/33) to balanced 25/25/12/38
      if (
        (merged.testNameColWidthPct === 42 &&
          merged.resultColWidthPct === 16 &&
          merged.unitColWidthPct === 15 &&
          merged.rangeColWidthPct === 27) ||
        (merged.testNameColWidthPct === 27 &&
          merged.resultColWidthPct === 29 &&
          merged.unitColWidthPct === 11 &&
          merged.rangeColWidthPct === 33)
      ) {
        merged.testNameColWidthPct = 25;
        merged.resultColWidthPct = 25;
        merged.unitColWidthPct = 12;
        merged.rangeColWidthPct = 38;
      }
      return merged;
    }
  } catch (e) {
    console.error('Failed to load print page settings:', e);
  }
  return DEFAULT_PRINT_PAGE_SETTINGS;
}

export function saveStoredPrintPageSettings(settings: PrintPageSettings): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.PRINT_PAGE_SETTINGS, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save print page settings:', e);
  }
}

function formatBillPeriodPrefix(dateStr?: string): { prefix: string; numericYear: number } {
  const cleanDate = dateStr || getTodayLocalIsoDate();
  const parsedYear = parseInt(cleanDate.slice(0, 4), 10);
  const year = isNaN(parsedYear) ? new Date().getFullYear() : parsedYear;
  const parsedMonth = parseInt(cleanDate.slice(5, 7), 10);
  const month = isNaN(parsedMonth) ? new Date().getMonth() + 1 : parsedMonth;
  const settings = getStoredSettings();

  if (settings.financialYearMode === 'fy-apr-mar') {
    const startYear = month >= 4 ? year : year - 1;
    const endShort = String((startYear + 1) % 100).padStart(2, '0');
    return { prefix: `${startYear}-${endShort}`, numericYear: startYear };
  }
  return { prefix: String(year), numericYear: year };
}

export function getNextBillNumber(existingInvoices?: LabInvoice[], billDateStr?: string): string {
  try {
    const { prefix, numericYear } = formatBillPeriodPrefix(billDateStr);
    const list = existingInvoices || getStoredInvoices();
    const usedNums = new Set<number>();
    let maxNum = 0;

    list.forEach((inv) => {
      const numStr = inv.billNumber || '';
      const invPrefix = numStr.includes('/') ? numStr.split('/')[0] : String(inv.calendarYear || numericYear);
      if (invPrefix !== prefix) return;
      const parts = numStr.split('/');
      const tail = parts.length > 1 ? parts[parts.length - 1] : numStr;
      const match = tail.match(/\d+/g);
      if (match) {
        const val = parseInt(match[match.length - 1], 10);
        if (!isNaN(val) && val < 999999) {
          usedNums.add(val);
          if (val > maxNum) maxNum = val;
        }
      }
    });

    const override = getNextBillOverrideForPeriod(prefix);
    let candidate = override !== null ? Math.max(override, maxNum + 1) : maxNum + 1;
    while (usedNums.has(candidate)) {
      candidate += 1;
    }
    return `${prefix}/${candidate}`;
  } catch {
    return `${new Date().getFullYear()}/1`;
  }
}

export function getNextReceiptNumber(): string {
  try {
    const year = new Date().getFullYear();
    const key = `${STORAGE_KEYS.RECEIPT_COUNTER}_${year}`;
    const curr = parseInt(readStorageWithFallback(key) || '0', 10) || 0;
    const next = curr + 1;
    writeStorageAndShadow(key, String(next));
    return `RCPT-${year}-${String(next).padStart(4, '0')}`;
  } catch {
    return `RCPT-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
  }
}

export function getStoredInvoices(): LabInvoice[] {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.INVOICES);
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
        quarantineCorruptKey(STORAGE_KEYS.INVOICES, data, 'Invoices store is not an array');
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.INVOICES, data, String(e));
        return [];
      }
    }
  } catch (e) {
    console.error('Failed to load invoices:', e);
  }
  return [];
}

export function saveStoredInvoices(invoices: LabInvoice[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.INVOICES, JSON.stringify(invoices));
  } catch (e) {
    console.error('Failed to save invoices:', e);
  }
}

/**
 * Synchronize LabInvoice from a saved PatientLabReport (Preserves Bill No on correction per 10.4)
 */
export function syncInvoiceFromReport(
  report: PatientLabReport,
  options?: { readOnlyPreview?: boolean }
): LabInvoice {
  const currentInvoices = getStoredInvoices();
  const existingIdx = currentInvoices.findIndex((inv) => inv.reportId === report.id || inv.id === report.id);
  const existingInv = existingIdx >= 0 ? currentInvoices[existingIdx] : null;
  const isUnsavedPreview =
    Boolean(options?.readOnlyPreview) &&
    !existingInv &&
    !getStoredReports().some((r) => r.id === report.id);
  const settings = getStoredSettings();

  const billDate = report.patient.reportDate || getTodayLocalIsoDate();
  const calendarYear = parseInt(billDate.slice(0, 4), 10) || new Date().getFullYear();
  const billNo = existingInv
    ? existingInv.billNumber
    : isUnsavedPreview
    ? 'DRAFT'
    : getNextBillNumber(currentInvoices, billDate);
  if (!existingInv && !isUnsavedPreview) {
    const periodPrefix = formatBillPeriodPrefix(billDate).prefix;
    const assignedTail = extractTrailingNumericId(billNo.split('/').pop());
    const billOverride = getNextBillOverrideForPeriod(periodPrefix);
    if (billOverride !== null && assignedTail !== null && assignedTail >= billOverride) {
      setNextBillOverride(assignedTail + 1, periodPrefix);
    }
  }
  const now = new Date();

  const freshTotals = calculateReportTotals(
    report.results || [],
    report.billing.cbcPackageFee,
    report.billing.groupCbcInBilling ?? true
  );
  const reconciledBilling = computeBilling(
    report.billing,
    freshTotals.gross,
    freshTotals.totalCost,
    freshTotals.outsourceCost,
    settings.enableGst && settings.gstRate ? settings.gstRate : 0
  );
  const grossAmount = Math.round(reconciledBilling.grossAmount * 100) / 100;
  const discountAmount = Math.round((reconciledBilling.discountAmount || 0) * 100) / 100;
  const concessionAmount = Math.round((reconciledBilling.concessionAmount || 0) * 100) / 100;
  const otherCharges = Math.round((reconciledBilling.otherCharges || 0) * 100) / 100;
  const taxableSub = Math.max(0, grossAmount - discountAmount - concessionAmount + otherCharges);
  const gstAmount =
    settings.enableGst && settings.gstRate
      ? Math.round(((taxableSub * settings.gstRate) / 100) * 100) / 100
      : 0;
  const netPayable = Math.max(0, Math.round((taxableSub + gstAmount) * 100) / 100);

  // Build exact tallied items: only preserve customItemsEdited when its sum still matches the report gross
  const existingCustomSum = existingInv?.items?.reduce((s, it) => s + (Number(it.netAmount) || 0), 0) ?? 0;
  const keepCustomItems =
    Boolean(existingInv?.customItemsEdited) &&
    Boolean(existingInv?.items?.length) &&
    Math.abs(existingCustomSum - grossAmount) <= 0.5 &&
    Math.abs((existingInv?.totalAmount ?? 0) - grossAmount) <= 0.5;

  const items: BillItem[] = keepCustomItems
    ? existingInv!.items
    : (report.results || []).map((r, idx) => ({
        srNo: idx + 1,
        testId: r.testId,
        name: r.testName,
        rate: r.fee || 0,
        quantity: 1,
        discount: 0,
        netAmount: r.fee || 0,
      }));

  const existingPayments = existingInv ? [...(existingInv.paymentHistory || [])] : [];
  let totalPaidFromHistory = existingPayments.reduce((sum, p) => sum + (p.amount || 0), 0);

  // If initial report has payment and history is empty, record initial payment (supports Split Payments 11.2!)
  if (!isUnsavedPreview && existingPayments.length === 0 && report.billing.paidAmount > 0) {
    if (report.billing.splitPayments && report.billing.splitPayments.length > 0) {
      report.billing.splitPayments.forEach((sp) => {
        if (sp.amount > 0) {
          existingPayments.push({
            id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            receiptNumber: getNextReceiptNumber(),
            receiptReprintCount: 0,
            paymentDate: billDate,
            amount: sp.amount,
            paymentMode: sp.mode,
            transactionId: sp.reference || undefined,
            receivedBy: report.technicianName || settings.currentUser || 'Admin',
            notes: 'Split Payment during billing',
            createdAt: now.toISOString(),
          });
        }
      });
    } else {
      existingPayments.push({
        id: `pay-${Date.now()}`,
        receiptNumber: getNextReceiptNumber(),
        receiptReprintCount: 0,
        paymentDate: billDate,
        amount: report.billing.paidAmount,
        paymentMode: (report.billing.paymentMode === 'UPI ID / QR' ? 'UPI QR' : (report.billing.paymentMode as any)) || 'Cash',
        receivedBy: report.technicianName || settings.currentUser || 'Admin',
        notes: 'Initial Payment during billing',
        createdAt: now.toISOString(),
      });
    }
    totalPaidFromHistory = existingPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
  }

  const roundedHistoryPaid = Math.round(totalPaidFromHistory * 100) / 100;
  const roundedReportPaid = Math.round((Number(report.billing.paidAmount) || 0) * 100) / 100;
  const effectivePaid = Math.max(roundedHistoryPaid, roundedReportPaid);
  const balance = Math.max(0, Math.round((netPayable - effectivePaid) * 100) / 100);
  const status: LabInvoice['status'] =
    existingInv?.status === 'Cancelled'
      ? 'Cancelled'
      : balance === 0
      ? 'Paid'
      : effectivePaid > 0
      ? 'Partial'
      : 'Unpaid';

  // Section 10.4: Track Old vs New values if existing bill was edited
  const correctionAudit: BillCorrectionAudit[] = existingInv?.correctionAudit ? [...existingInv.correctionAudit] : [];
  if (
    existingInv &&
    (Math.abs(existingInv.totalAmount - grossAmount) > 0.01 ||
      Math.abs(existingInv.discountAmount - discountAmount) > 0.01 ||
      Math.abs(existingInv.netPayable - netPayable) > 0.01)
  ) {
    correctionAudit.unshift({
      id: `corr-${Date.now()}`,
      editedAt: now.toISOString(),
      editedBy: settings.currentUser || 'Admin',
      reason: 'Auto-tallied from updated Patient/Report tests',
      oldTotal: existingInv.totalAmount,
      newTotal: grossAmount,
      oldDiscount: existingInv.discountAmount,
      newDiscount: discountAmount,
      oldNetPayable: existingInv.netPayable,
      newNetPayable: netPayable,
    });
  }

  const invoice: LabInvoice = {
    id: report.id,
    billNumber: billNo,
    calendarYear,
    reportId: report.id,
    patientId: report.patient.patientId,
    patientName: report.patient.fullName,
    patientAge: report.patient.age,
    patientGender: report.patient.gender,
    patientContact: report.patient.contact || '',
    doctorName: report.patient.referringDoctor || 'Self',
    hideDoctorOnBill: existingInv?.hideDoctorOnBill ?? settings.hideDoctorOnBill ?? false,
    billDate,
    billTime: existingInv?.billTime || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    items,
    totalAmount: grossAmount,
    discountAmount,
    concessionAmount,
    concessionBeneficiary: report.billing.concessionBeneficiary,
    concessionReason: report.billing.concessionReason,
    overpaymentRetained:
      report.billing.overpaymentAction === 'Retained Extra'
        ? report.billing.overpaymentAmount || 0
        : 0,
    gstAmount,
    netPayable,
    paidAmount: effectivePaid,
    balanceAmount: balance,
    paymentMode: report.billing.paymentMode,
    paymentHistory: existingPayments,
    refundHistory: existingInv?.refundHistory || [],
    correctionAudit,
    deliveryHistory: existingInv?.deliveryHistory || [],
    badDebtAmount: existingInv?.badDebtAmount || report.billing.badDebtWrittenOff || 0,
    badDebtReason: existingInv?.badDebtReason || report.billing.badDebtReason,
    badDebtApprovedBy: existingInv?.badDebtApprovedBy || report.billing.badDebtApprovedBy,
    status,
    cancellationReason: existingInv?.cancellationReason,
    cancelledAt: existingInv?.cancelledAt,
    notes: report.billing.billingInstructions,
    customItemsEdited: keepCustomItems ? existingInv?.customItemsEdited : false,
    signatoryName: existingInv?.signatoryName,
    termsText: existingInv?.termsText,
    ageSexDisplay: existingInv?.ageSexDisplay,
    amountInWordsOverride: existingInv?.amountInWordsOverride,
    billGroupOverrides: existingInv?.billGroupOverrides,
  };

  if (isUnsavedPreview) {
    return invoice;
  }

  let updatedList: LabInvoice[];
  if (existingIdx >= 0) {
    updatedList = [...currentInvoices];
    updatedList[existingIdx] = invoice;
  } else {
    updatedList = [invoice, ...currentInvoices];
  }

  saveStoredInvoices(updatedList);
  return invoice;
}

/**
 * Section 10.4: In-place Bill Correction keeping same Bill Number + Full Audit Trail
 */
export function correctInvoiceWithAudit(
  invoiceId: string,
  updates: {
    discountAmount: number;
    concessionAmount?: number;
    concessionBeneficiary?: 'Staff' | 'Doctor' | 'Special Patient' | 'None';
    concessionReason?: string;
    hideDoctorOnBill?: boolean;
    reason: string;
    editedBy: string;
  }
): LabInvoice | null {
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;

  const old = all[idx];
  const billMonth = (old.billDate || '').slice(0, 7);
  if (billMonth && isAccountMonthClosed(billMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${billMonth}`);
  }

  const reports = getStoredReports();
  const linkedIdx = reports.findIndex((r) => r.id === old.reportId || r.id === invoiceId);
  const otherCharges = linkedIdx >= 0 ? Math.round((reports[linkedIdx].billing.otherCharges || 0) * 100) / 100 : 0;
  const cleanDiscount = Math.max(0, Math.round((Number(updates.discountAmount) || 0) * 100) / 100);
  const cleanConcession = Math.max(
    0,
    Math.round((Number(updates.concessionAmount ?? old.concessionAmount ?? 0) || 0) * 100) / 100
  );
  const settings = getStoredSettings();
  const activeGstRate = settings.enableGst && settings.gstRate ? settings.gstRate : 0;
  const taxableSub = Math.max(
    0,
    Math.round((old.totalAmount - cleanDiscount - cleanConcession + otherCharges) * 100) / 100
  );
  const gstAmount =
    activeGstRate > 0 ? Math.round(((taxableSub * activeGstRate) / 100) * 100) / 100 : 0;
  const newNet = Math.max(0, Math.round((taxableSub + gstAmount) * 100) / 100);
  const newBalance = Math.max(0, Math.round((newNet - old.paidAmount) * 100) / 100);
  const newStatus: LabInvoice['status'] =
    old.status === 'Cancelled' ? 'Cancelled' : newBalance === 0 ? 'Paid' : old.paidAmount > 0 ? 'Partial' : 'Unpaid';

  const auditEntry: BillCorrectionAudit = {
    id: `corr-${Date.now()}`,
    editedAt: new Date().toISOString(),
    editedBy: updates.editedBy,
    reason: updates.reason,
    oldTotal: old.totalAmount,
    newTotal: old.totalAmount,
    oldDiscount: old.discountAmount,
    newDiscount: cleanDiscount,
    oldNetPayable: old.netPayable,
    newNetPayable: newNet,
  };

  const updated: LabInvoice = {
    ...old,
    discountAmount: cleanDiscount,
    concessionAmount: cleanConcession,
    concessionBeneficiary: updates.concessionBeneficiary ?? old.concessionBeneficiary,
    concessionReason: updates.concessionReason ?? old.concessionReason,
    hideDoctorOnBill: updates.hideDoctorOnBill ?? old.hideDoctorOnBill,
    gstAmount,
    netPayable: newNet,
    balanceAmount: newBalance,
    status: newStatus,
    correctionAudit: [auditEntry, ...(old.correctionAudit || [])],
  };

  all[idx] = updated;
  saveStoredInvoices(all);

  // Sync linked PatientLabReport billing atomically (including GST!)
  if (linkedIdx >= 0) {
    const targetRep = reports[linkedIdx];
    const nextBilling = computeBilling(
      {
        ...targetRep.billing,
        discountType: 'fixed',
        discountAmount: cleanDiscount,
        concessionAmount: cleanConcession,
        concessionBeneficiary: updates.concessionBeneficiary ?? targetRep.billing.concessionBeneficiary,
        concessionReason: updates.concessionReason ?? targetRep.billing.concessionReason,
      },
      old.totalAmount,
      targetRep.billing.totalTestCost,
      targetRep.billing.outsourceCost,
      activeGstRate
    );
    reports[linkedIdx] = {
      ...targetRep,
      billing: nextBilling,
      updatedAt: new Date().toISOString(),
    };
    saveReports(reports);
  }

  logAuditEdit({
    entityType: 'Invoice',
    entityId: old.billNumber,
    field: 'Bill Correction',
    oldValue: `Net ₹${old.netPayable} (Dis ₹${old.discountAmount})`,
    newValue: `Net ₹${newNet} (Dis ₹${updates.discountAmount})`,
    editedBy: updates.editedBy,
    reason: updates.reason,
  });

  return updated;
}

export const DEFAULT_BILL_PAGE_SETUP: BillPageSetup = {
  format: 'A5',
  orientation: 'Portrait',
  widthMm: 148,
  heightMm: 210,
  autoHeight: false,
  marginTopMm: 6,
  marginRightMm: 6.5,
  marginBottomMm: 6,
  marginLeftMm: 6.5,
  fontSizePt: 9.5,
  autoSaveWordOnPrint: true,
  fontFamily: 'Arial',
  lineSpacingRatio: 1.26,
  cellPaddingScale: 0.96,
  borderStyle: 'solid',
  autoScaleToFit: true,
  showLabHeader: true,
  headerHeightMm: 0,
  footerHeightMm: 0,
  showLabTagline: true,
  showLabAddress: true,
  showLabContact: true,
  showLabEmail: false,
  showRegGstin: true,
  showBillBox: true,
  showBarcode: true,
  showDoctorName: true,
  showPatientId: true,
  showAgeSex: true,
  showAmountInWords: true,
  showPaymentMode: true,
  showPaymentStatusBadge: false,
  showTerms: true,
  globalTermsText: 'Bring this bill / PID for report collection.',
  showThankYou: true,
  thankYouText: 'Thank you for visiting!',
  showSignature: true,
  leaveBlankSignatureSpace: false,
  signatureSpaceMm: 12,
  signatoryPosition: 'right',
  signatoryLabel: 'Authorized Signatory',
  globalSignatoryName: '',
  showGlobalSignatoryName: true,
  showSignatureImage: false,
  signatureImageDataUrl: '',
  signatureImageHeightMm: 14,
  groupSubtestsOnBill: true,
  showPaymentQr: false,
  paymentQrMode: 'auto',
  paymentQrImageDataUrl: '',
  paymentQrUpiId: '',
  paymentQrPayeeName: '',
  paymentQrShowPayeeName: true,
  paymentQrIncludeAmount: true,
  paymentQrAmountBasis: 'net_payable',
  paymentQrSizeMm: 24,
  paymentQrPosition: 'bottom-left',
  paymentQrTitle: 'Scan & Pay via UPI',
  paymentQrSubtext: 'GPay • PhonePe • Paytm • BHIM',
  paymentQrShowUpiText: true,
  paymentQrShowAmountText: true,
  paymentQrShowBorder: true,
  paymentQrHighContrast: true,
};

export function getStoredBillPageSettings(): BillPageSetup {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.BILL_PAGE_SETTINGS);
    if (data) {
      const parsed = JSON.parse(data);
      return { ...DEFAULT_BILL_PAGE_SETUP, ...parsed };
    }
  } catch (e) {
    console.error('Failed to load bill page settings:', e);
  }
  return DEFAULT_BILL_PAGE_SETUP;
}

export function saveStoredBillPageSettings(settings: BillPageSetup): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.BILL_PAGE_SETTINGS, JSON.stringify(settings));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('patholab:bill-settings-updated', { detail: settings }));
    }
  } catch (e) {
    console.error('Failed to save bill page settings:', e);
  }
}

export function getStoredBillPrintOverrides(): Record<string, BillPrintOverrideSnapshot> {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.BILL_PRINT_OVERRIDES);
    if (data) {
      const parsed = JSON.parse(data);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, BillPrintOverrideSnapshot>;
      }
    }
  } catch (e) {
    console.error('Failed to load bill print overrides:', e);
  }
  return {};
}

export function getBillPrintOverride(invoiceId: string): BillPrintOverrideSnapshot | null {
  if (!invoiceId) return null;
  const all = getStoredBillPrintOverrides();
  return all[invoiceId] || null;
}

export function saveBillPrintOverride(snapshot: BillPrintOverrideSnapshot): void {
  try {
    const all = getStoredBillPrintOverrides();
    all[snapshot.invoiceId] = snapshot;
    writeStorageAndShadow(STORAGE_KEYS.BILL_PRINT_OVERRIDES, JSON.stringify(all));
  } catch (e) {
    console.error('Failed to save bill print override:', e);
  }
}

export function clearBillPrintOverride(invoiceId: string): void {
  try {
    const all = getStoredBillPrintOverrides();
    if (invoiceId in all) {
      delete all[invoiceId];
      writeStorageAndShadow(STORAGE_KEYS.BILL_PRINT_OVERRIDES, JSON.stringify(all));
    }
  } catch (e) {
    console.error('Failed to clear bill print override:', e);
  }
}

export function applyFullInvoiceEditWithAccounts(
  invoiceId: string,
  updates: {
    billNumber: string;
    billDate: string;
    patientId: string;
    patientName: string;
    ageSexText: string;
    doctorName: string;
    hideDoctorOnBill?: boolean;
    rows: Array<{ srNo: number; name: string; rate: number; qty: number; amount: number }>;
    grossAmount: number;
    discountAmount: number;
    concessionAmount: number;
    gstAmount: number;
    netPayable: number;
    paidAmount: number;
    balanceAmount: number;
    paymentMode: string;
    amountInWords: string;
    signatoryName: string;
    termsText?: string;
    reason: string;
    editedBy: string;
  }
): LabInvoice | null {
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;

  const old = all[idx];
  const oldMonth = (old.billDate || '').slice(0, 7);
  const newMonth = (updates.billDate || '').slice(0, 7);
  if (oldMonth && isAccountMonthClosed(oldMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${oldMonth}`);
  }
  if (newMonth && isAccountMonthClosed(newMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${newMonth}`);
  }

  const now = new Date();
  const cleanGross = Math.max(0, Math.round((Number(updates.grossAmount) || 0) * 100) / 100);
  const cleanDiscount = Math.max(0, Math.round((Number(updates.discountAmount) || 0) * 100) / 100);
  const cleanConcession = Math.max(0, Math.round((Number(updates.concessionAmount) || 0) * 100) / 100);
  const cleanGst = Math.max(0, Math.round((Number(updates.gstAmount) || 0) * 100) / 100);
  const cleanNet = Math.max(0, Math.round((Number(updates.netPayable) || 0) * 100) / 100);
  const cleanPaid = Math.max(0, Math.round((Number(updates.paidAmount) || 0) * 100) / 100);
  const cleanBalance = Math.max(0, Math.round((Number(updates.balanceAmount) || 0) * 100) / 100);

  const nextStatus: LabInvoice['status'] =
    old.status === 'Cancelled'
      ? 'Cancelled'
      : cleanBalance === 0
      ? 'Paid'
      : cleanPaid > 0
      ? 'Partial'
      : 'Unpaid';

  let nextPaymentHistory = [...(old.paymentHistory || [])];
  if (cleanPaid !== old.paidAmount) {
    if (cleanPaid === 0) {
      nextPaymentHistory = [];
    } else if (nextPaymentHistory.length === 1) {
      nextPaymentHistory = [
        {
          ...nextPaymentHistory[0],
          amount: cleanPaid,
          paymentDate: updates.billDate || nextPaymentHistory[0].paymentDate,
          paymentMode: (updates.paymentMode === 'UPI ID / QR' ? 'UPI QR' : updates.paymentMode) as PaymentRecord['paymentMode'],
        },
      ];
    } else {
      nextPaymentHistory = [
        {
          id: `pay-${Date.now()}`,
          receiptNumber: nextPaymentHistory[0]?.receiptNumber || getNextReceiptNumber(),
          receiptReprintCount: 0,
          paymentDate: updates.billDate || now.toISOString().slice(0, 10),
          amount: cleanPaid,
          paymentMode: (updates.paymentMode === 'UPI ID / QR' ? 'UPI QR' : updates.paymentMode) as PaymentRecord['paymentMode'],
          receivedBy: updates.editedBy,
          notes: `Adjusted in Full Bill Edit: ${updates.reason}`,
          createdAt: now.toISOString(),
        },
      ];
    }
  }

  const nextItems: BillItem[] = updates.rows.map((r, i) => ({
    srNo: r.srNo || i + 1,
    testId: old.items?.[i]?.testId || `custom-bill-row-${i + 1}`,
    name: r.name.trim() || `Item ${i + 1}`,
    rate: Number(r.rate ?? r.amount) || 0,
    quantity: Math.max(1, Number(r.qty) || 1),
    discount: 0,
    netAmount: Number(r.amount) || 0,
  }));

  const auditEntry: BillCorrectionAudit = {
    id: `corr-${Date.now()}`,
    editedAt: now.toISOString(),
    editedBy: updates.editedBy,
    reason: `Full Bill Edit (Accounts Updated): ${updates.reason}`,
    oldTotal: old.totalAmount,
    newTotal: cleanGross,
    oldDiscount: old.discountAmount,
    newDiscount: cleanDiscount,
    oldNetPayable: old.netPayable,
    newNetPayable: cleanNet,
  };

  const updated: LabInvoice = {
    ...old,
    billNumber: updates.billNumber.trim() || old.billNumber,
    billDate: updates.billDate.trim() || old.billDate,
    patientId: updates.patientId.trim() || old.patientId,
    patientName: updates.patientName.trim() || old.patientName,
    doctorName: updates.doctorName.trim() || 'Self',
    hideDoctorOnBill: updates.hideDoctorOnBill ?? old.hideDoctorOnBill,
    items: nextItems,
    totalAmount: cleanGross,
    discountAmount: cleanDiscount,
    concessionAmount: cleanConcession,
    gstAmount: cleanGst,
    netPayable: cleanNet,
    paidAmount: cleanPaid,
    balanceAmount: cleanBalance,
    paymentMode: updates.paymentMode || old.paymentMode,
    paymentHistory: nextPaymentHistory,
    status: nextStatus,
    correctionAudit: [auditEntry, ...(old.correctionAudit || [])],
    customItemsEdited: true,
    signatoryName: updates.signatoryName.trim(),
    termsText: updates.termsText?.trim() || undefined,
    ageSexDisplay: updates.ageSexText.trim() || undefined,
    amountInWordsOverride: updates.amountInWords.trim() || undefined,
  };

  all[idx] = updated;
  saveStoredInvoices(all);
  clearBillPrintOverride(invoiceId);

  const reports = getStoredReports();
  const repIdx = reports.findIndex((r) => r.id === old.reportId || r.id === invoiceId);
  if (repIdx >= 0) {
    const rep = reports[repIdx];
    const allowedBillingModes: Array<BillingDetails['paymentMode']> = [
      'Cash',
      'Google Pay',
      'PhonePe',
      'Paytm',
      'UPI ID / QR',
      'Split Payment',
      'Due / Pending',
    ];
    const resolvedBillingMode: BillingDetails['paymentMode'] = allowedBillingModes.includes(
      updates.paymentMode as BillingDetails['paymentMode']
    )
      ? (updates.paymentMode as BillingDetails['paymentMode'])
      : rep.billing.paymentMode;
    const nextBilling: BillingDetails = {
      ...rep.billing,
      billNumber: updated.billNumber,
      grossAmount: cleanGross,
      discountType: 'fixed',
      discountAmount: cleanDiscount,
      concessionAmount: cleanConcession,
      netPatientPayable: cleanNet,
      paidAmount: cleanPaid,
      balanceAmount: cleanBalance,
      paymentMode: resolvedBillingMode,
      paymentStatus: nextStatus === 'Cancelled' ? rep.billing.paymentStatus : nextStatus,
      netLabIncome: Math.round(
        (cleanNet -
          cleanGst +
          (rep.billing.overpaymentAction === 'Retained Extra' ? rep.billing.overpaymentAmount || 0 : 0) -
          (rep.billing.expenseAmount || 0) -
          (rep.billing.totalTestCost || 0) -
          (rep.billing.otherDirectExpenses || 0) -
          (rep.billing.outsourceCost || 0)) *
          100
      ) / 100,
    };
    reports[repIdx] = {
      ...rep,
      patient: {
        ...rep.patient,
        patientId: updated.patientId,
        fullName: updated.patientName,
        referringDoctor: updated.doctorName,
        reportDate: updated.billDate || rep.patient.reportDate,
      },
      billing: nextBilling,
      updatedAt: now.toISOString(),
    };
    saveReports(reports);
  }

  logAuditEdit({
    entityType: 'Invoice',
    entityId: updated.billNumber,
    field: 'Full Bill Edit (Accounts Updated)',
    oldValue: `Net ₹${old.netPayable} / Paid ₹${old.paidAmount} / Bal ₹${old.balanceAmount}`,
    newValue: `Net ₹${cleanNet} / Paid ₹${cleanPaid} / Bal ₹${cleanBalance}`,
    editedBy: updates.editedBy,
    reason: updates.reason,
  });

  return updated;
}

/**
 * Register a Partial Payment or Split Payment on a Bill/Invoice (Section 11.3 & 11.4)
 */
export function addInvoicePayment(
  invoiceId: string,
  payment: Omit<PaymentRecord, 'id' | 'createdAt' | 'receiptNumber'>
): { updatedInvoice: LabInvoice | null; allInvoices: LabInvoice[]; newReceipt?: PaymentRecord } {
  const allInvoices = getStoredInvoices();
  const index = allInvoices.findIndex((inv) => inv.id === invoiceId);
  if (index < 0) return { updatedInvoice: null, allInvoices };

  const target = allInvoices[index];
  const targetMonth = (payment.paymentDate || target.billDate || '').slice(0, 7);
  if (targetMonth && isAccountMonthClosed(targetMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${targetMonth}`);
  }
  if (target.status === 'Cancelled') {
    throw new Error('CANNOT_ADD_PAYMENT_TO_CANCELLED_BILL');
  }
  const cleanPayAmount = Math.round((Number(payment.amount) || 0) * 100) / 100;
  if (cleanPayAmount <= 0) {
    return { updatedInvoice: target, allInvoices };
  }
  const newRecord: PaymentRecord = {
    ...payment,
    amount: cleanPayAmount,
    id: `pay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    receiptNumber: getNextReceiptNumber(),
    receiptReprintCount: 0,
    createdAt: new Date().toISOString(),
  };

  const paymentHistory = [...(target.paymentHistory || []), newRecord];
  const newTotalPaid =
    Math.round(paymentHistory.reduce((sum, p) => sum + (Number(p.amount) || 0), 0) * 100) / 100;
  const newBalance = Math.max(0, Math.round((target.netPayable - newTotalPaid) * 100) / 100);
  const newStatus: LabInvoice['status'] = newBalance === 0 ? 'Paid' : newTotalPaid > 0 ? 'Partial' : 'Unpaid';

  const updatedInvoice: LabInvoice = {
    ...target,
    paidAmount: newTotalPaid,
    balanceAmount: newBalance,
    paymentHistory,
    status: newStatus,
  };

  allInvoices[index] = updatedInvoice;
  saveStoredInvoices(allInvoices);

  // Sync corresponding PatientLabReport billing
  try {
    const reports = getStoredReports();
    const repIdx = reports.findIndex((r) => r.id === target.reportId || r.id === invoiceId);
    if (repIdx >= 0) {
      reports[repIdx].billing.paidAmount = newTotalPaid;
      reports[repIdx].billing.balanceAmount = newBalance;
      reports[repIdx].billing.paymentStatus = newStatus;
      saveReports(reports);
    }
  } catch (e) {
    console.error('Failed to sync payment with report:', e);
  }

  return { updatedInvoice, allInvoices, newReceipt: newRecord };
}

/**
 * Section 11.5: Increment receipt reprint counter (marks DUPLICATE COPY)
 */
export function incrementReceiptReprint(invoiceId: string, paymentId: string): LabInvoice | null {
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;
  const inv = all[idx];
  const updatedHistory = (inv.paymentHistory || []).map((p) =>
    p.id === paymentId ? { ...p, receiptReprintCount: (p.receiptReprintCount || 0) + 1 } : p
  );
  all[idx] = { ...inv, paymentHistory: updatedHistory };
  saveStoredInvoices(all);
  return all[idx];
}

/**
 * Set receipt duplicate/reprint counter manually (allows reducing or resetting to 0)
 */
export function setReceiptReprintCount(
  invoiceId: string,
  paymentId: string,
  count: number
): LabInvoice | null {
  const safeCount = Math.max(0, Math.min(999, Math.floor(Number(count) || 0)));
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;
  const inv = all[idx];
  const updatedHistory = (inv.paymentHistory || []).map((p) =>
    p.id === paymentId ? { ...p, receiptReprintCount: safeCount } : p
  );
  all[idx] = { ...inv, paymentHistory: updatedHistory };
  saveStoredInvoices(all);
  return all[idx];
}

/**
 * Toggle BILL-ONLY grouping (Combine into 1 line vs Separate sub-tests) for a specific profile/group on one bill.
 */
export function setInvoiceBillGroupOverride(
  invoiceId: string,
  groupKey: string,
  isGrouped: boolean
): LabInvoice | null {
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;
  const inv = all[idx];
  const nextOverrides = { ...(inv.billGroupOverrides || {}), [groupKey]: isGrouped };
  all[idx] = { ...inv, billGroupOverrides: nextOverrides };
  saveStoredInvoices(all);
  return all[idx];
}

/**
 * Section 10.9: Record Bill/Report WhatsApp or Print Delivery Confirmation
 */
export function addInvoiceDeliveryRecord(
  invoiceId: string,
  delivery: Omit<DeliveryRecord, 'id' | 'sentAt'>
): LabInvoice | null {
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;
  const rec: DeliveryRecord = {
    ...delivery,
    id: `del-${Date.now()}`,
    sentAt: new Date().toISOString(),
  };
  all[idx] = {
    ...all[idx],
    deliveryHistory: [rec, ...(all[idx].deliveryHistory || [])],
  };
  saveStoredInvoices(all);
  return all[idx];
}

/**
 * Section 12.2 & 12.3: Write off Bad Debt with Owner Approval & Audit Trail
 */
export function isOwnerAuthorizedForBadDebt(role?: LabSettings['currentRole']): boolean {
  return role === 'Admin' || role === 'Super Admin' || role === 'Developer';
}

export function writeOffInvoiceBadDebt(
  invoiceId: string,
  reason: string,
  approvedBy: string,
  actorRole?: LabSettings['currentRole']
): LabInvoice | null {
  const settings = getStoredSettings();
  const effectiveRole = actorRole || settings.currentRole || 'Super Admin';
  if (!isOwnerAuthorizedForBadDebt(effectiveRole)) {
    throw new Error('OWNER_APPROVAL_REQUIRED');
  }
  const all = getStoredInvoices();
  const idx = all.findIndex((i) => i.id === invoiceId);
  if (idx < 0) return null;
  const target = all[idx];
  const billMonth = (target.billDate || '').slice(0, 7);
  if (billMonth && isAccountMonthClosed(billMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${billMonth}`);
  }
  const badDebtAmt = Math.max(0, Math.round((Number(target.balanceAmount) || 0) * 100) / 100);
  if (target.status === 'Cancelled' || badDebtAmt <= 0) {
    return target;
  }

  const updated: LabInvoice = {
    ...target,
    badDebtAmount: badDebtAmt,
    badDebtReason: reason,
    badDebtApprovedBy: approvedBy,
    notes: `${target.notes ? target.notes + ' | ' : ''}Bad Debt Write-off: ₹${badDebtAmt} (${reason})`,
  };
  all[idx] = updated;
  saveStoredInvoices(all);

  logAuditEdit({
    entityType: 'Invoice',
    entityId: target.billNumber,
    field: 'Bad Debt Write-off',
    oldValue: `Pending ₹${badDebtAmt}`,
    newValue: `Written off ₹${badDebtAmt} by ${approvedBy}`,
    editedBy: approvedBy,
    reason,
  });

  // Sync with report
  const reports = getStoredReports();
  const rIdx = reports.findIndex((r) => r.id === invoiceId);
  if (rIdx >= 0) {
    reports[rIdx].billing.badDebtWrittenOff = badDebtAmt;
    reports[rIdx].billing.badDebtReason = reason;
    reports[rIdx].billing.badDebtApprovedBy = approvedBy;
    reports[rIdx].billing.badDebtDate = new Date().toISOString().slice(0, 10);
    saveReports(reports);
  }

  return updated;
}

/**
 * PART 10.10: Monthly Account Closing & Owner-Approved Reopening
 */
export function isAccountMonthClosed(_month: string, _settings?: LabSettings): boolean {
  // Monthly account close/lock system permanently disabled so any month can always be reviewed or corrected.
  return false;
}

export function closeAccountMonth(_month: string, _closedBy: string): LabSettings {
  const settings = getStoredSettings();
  if ((settings.closedAccountMonths || []).length > 0) {
    const unlocked: LabSettings = { ...settings, closedAccountMonths: [] };
    saveSettings(unlocked);
    return unlocked;
  }
  return { ...settings, closedAccountMonths: [] };
}

export function reopenAccountMonthWithApproval(_month: string, _approvedBy: string, _reason: string): LabSettings {
  const settings = getStoredSettings();
  const next: LabSettings = {
    ...settings,
    closedAccountMonths: [],
  };
  saveSettings(next);
  return next;
}

/**
 * Section 11.7 & 12.1: Cancel a Bill / Tests and record Refund with Completed Test Charges, Expenses & Commission Adjustment
 */
export function cancelInvoiceWithRefund(
  invoiceId: string,
  reason: string,
  refundAmount?: number,
  refundMode: 'Cash' | 'Online' = 'Cash',
  extraDetails?: {
    completedTestCharges?: number;
    actualExpensesDeducted?: number;
    doctorCommissionAdjustment?: number;
    transactionRef?: string;
    recipient?: string;
    processedBy?: string;
  }
): { updatedInvoice: LabInvoice | null; allInvoices: LabInvoice[] } {
  const allInvoices = getStoredInvoices();
  const index = allInvoices.findIndex((inv) => inv.id === invoiceId);
  if (index < 0) return { updatedInvoice: null, allInvoices };

  const target = allInvoices[index];
  const billMonth = (target.billDate || '').slice(0, 7);
  if (billMonth && isAccountMonthClosed(billMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${billMonth}`);
  }
  const now = new Date().toISOString();

  let refundHistory = target.refundHistory || [];
  const cleanRefundAmount = Math.max(0, Math.round((Number(refundAmount) || 0) * 100) / 100);
  if (cleanRefundAmount > 0) {
    refundHistory = [
      ...refundHistory,
      {
        id: `ref-${Date.now()}`,
        refundReceiptNumber: `RFD-${new Date().getFullYear()}-${String(refundHistory.length + 1).padStart(3, '0')}`,
        refundDate: now.slice(0, 10),
        amount: cleanRefundAmount,
        completedTestCharges: extraDetails?.completedTestCharges || 0,
        actualExpensesDeducted: extraDetails?.actualExpensesDeducted || 0,
        doctorCommissionAdjustment: extraDetails?.doctorCommissionAdjustment || 0,
        reason,
        recipient: extraDetails?.recipient || target.patientName,
        paymentMode: refundMode,
        transactionRef: extraDetails?.transactionRef,
        processedBy: extraDetails?.processedBy || 'Owner / Admin',
        createdAt: now,
      },
    ];
  }

  const updatedInvoice: LabInvoice = {
    ...target,
    status: 'Cancelled',
    cancellationReason: reason,
    cancelledAt: now,
    refundHistory,
  };

  allInvoices[index] = updatedInvoice;
  saveStoredInvoices(allInvoices);

  // Bidirectional consistency: synchronize cancellation to linked PatientLabReport
  try {
    const reports = getStoredReports();
    const rIdx = reports.findIndex((r) => r.id === target.reportId || r.id === invoiceId);
    if (rIdx >= 0) {
      reports[rIdx] = {
        ...reports[rIdx],
        reportStatus: 'Cancelled',
        cancellationReason: reason,
        cancelledAt: now,
        cancelledBy: extraDetails?.processedBy || 'Owner / Admin',
        updatedAt: now,
      };
      saveReports(reports);
    }
  } catch (e) {
    console.error('Failed to sync cancellation to report:', e);
  }

  return { updatedInvoice, allInvoices };
}

/**
 * ======================= DOCTOR PAYMENTS & COMPREHENSIVE LEDGER (SRD 9.13, 12.4, 28) =======================
 */
export function getStoredDoctorPayments(): DoctorPayment[] {
  try {
    const data = readStorageWithFallback(STORAGE_KEYS.DOCTOR_PAYMENTS);
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
        quarantineCorruptKey(STORAGE_KEYS.DOCTOR_PAYMENTS, data, 'Doctor payments is not an array');
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.DOCTOR_PAYMENTS, data, String(e));
        return [];
      }
    }
  } catch (e) {
    console.error('Failed to load doctor payments:', e);
  }
  return [];
}

export function saveStoredDoctorPayments(payments: DoctorPayment[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.DOCTOR_PAYMENTS, JSON.stringify(payments));
  } catch (e) {
    console.error('Failed to save doctor payments:', e);
  }
}

export function addDoctorPayment(payment: Omit<DoctorPayment, 'id' | 'createdAt'>): DoctorPayment[] {
  const payMonth = (payment.paymentDate || '').slice(0, 7);
  if (payMonth && isAccountMonthClosed(payMonth)) {
    throw new Error(`ACCOUNT_MONTH_CLOSED:${payMonth}`);
  }
  const current = getStoredDoctorPayments();
  const newPayment: DoctorPayment = {
    ...payment,
    id: `docpay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
  };
  const updated = [newPayment, ...current];
  saveStoredDoctorPayments(updated);
  return updated;
}

/**
 * Section 9.13: Statement Print History Storage
 */
export function getStoredStatementHistory(): DoctorStatementPrintRecord[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.STATEMENT_HISTORY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Failed to load statement print history:', e);
  }
  return [];
}

export function saveStatementPrintRecord(
  record: Omit<DoctorStatementPrintRecord, 'id' | 'statementNumber' | 'printedAt' | 'versionType' | 'reprintCount' | 'reprintHistory' | 'previousComparison'>
): { record: DoctorStatementPrintRecord; history: DoctorStatementPrintRecord[] } {
  const existing = getStoredStatementHistory();
  const year = new Date().getFullYear();
  const sameDocMonth = existing.filter((s) => s.doctorId === record.doctorId && s.month === record.month);
  const previous = sameDocMonth.length > 0 ? sameDocMonth[0] : null;

  const versionType: 'Original' | 'Revised' = previous ? 'Revised' : 'Original';
  const statementNumber = `STMT-${year}-${String(existing.length + 1).padStart(4, '0')}`;

  const newRecord: DoctorStatementPrintRecord = {
    ...record,
    id: `stmt-${Date.now()}`,
    statementNumber,
    printedAt: new Date().toISOString(),
    versionType,
    reprintCount: 0,
    reprintHistory: [],
    previousComparison: previous
      ? {
          previousStatementNumber: previous.statementNumber,
          previousValidCharges: previous.totalValidCharges,
          previousPaymentsMade: previous.totalPaymentsMade,
          previousClosingBalance: previous.closingBalance,
        }
      : undefined,
  };

  const updated = [newRecord, ...existing];
  try {
    writeStorageAndShadow(STORAGE_KEYS.STATEMENT_HISTORY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save statement print history:', e);
  }
  return { record: newRecord, history: updated };
}

export function reprintStatementRecord(statementId: string, reprintedBy: string): DoctorStatementPrintRecord[] {
  const existing = getStoredStatementHistory();
  const updated = existing.map((rec) =>
    rec.id === statementId
      ? {
          ...rec,
          reprintCount: (rec.reprintCount || 0) + 1,
          reprintHistory: [
            ...(rec.reprintHistory || []),
            { reprintedAt: new Date().toISOString(), reprintedBy },
          ],
        }
      : rec
  );
  try {
    writeStorageAndShadow(STORAGE_KEYS.STATEMENT_HISTORY, JSON.stringify(updated));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'SAVE_STATEMENT_REPRINT_FAILED',
      messageMr: 'डॉक्टर स्टेटमेंट रीप्रिंट नोंद सेव्ह होऊ शकली नाही — कृपया जागा तपासा किंवा बॅकअप घ्या.',
      messageEn: `Failed to save statement reprint record: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
  return updated;
}

/**
 * Computes Doctor Ledger with Opening Balance, Valid Charges (excluding Uncollected Patient Balance per 12.4,
 * excluding Concessions per 10.6, excluding Overpayments per 10.7), Direct Deductions/Credits & Doctor Collected Money (28).
 */
export function computeDoctorMonthlyLedger(
  doctorName: string,
  monthStr: string, // YYYY-MM
  reports: PatientLabReport[],
  doctorPayments: DoctorPayment[]
): {
  openingBalance: number;
  monthEntries: Array<{
    date: string;
    patientName: string;
    billNumber: string;
    billAmount: number;
    validCharge: number;
    paidToDoctor: number;
    balance: number;
    entryKind?: 'patient' | 'payment' | 'deduction' | 'credit';
    statusNote?: string;
    balanceDue?: number;
    freeAmount?: number;
    discountAmount?: number;
    netPayable?: number;
    paidAmount?: number;
    doctorCollectedAmount?: number;
    overpaymentAmount?: number;
    isCancelled?: boolean;
    commissionBreakdownText?: string;
    commissionBase?: number;
    commissionRate?: number;
    labShare?: number;
  }>;
  totalValidCharges: number;
  totalPaymentsMade: number;
  closingBalance: number;
} {
  const cleanDoc = doctorName.toLowerCase().trim();
  const normMonth = (monthStr || '').trim().slice(0, 7);

  // Sort reports chronologically using normalized YYYY-MM-DD dates
  const sortedReports = [...reports].sort((a, b) =>
    normalizeLedgerDate(a.patient.reportDate || a.createdAt).localeCompare(
      normalizeLedgerDate(b.patient.reportDate || b.createdAt)
    )
  );

  let openingBalance = 0;
  const monthEntries: Array<{
    date: string;
    patientName: string;
    billNumber: string;
    billAmount: number;
    validCharge: number;
    paidToDoctor: number;
    balance: number;
    entryKind?: 'patient' | 'payment' | 'deduction' | 'credit';
    statusNote?: string;
    balanceDue?: number;
    freeAmount?: number;
    discountAmount?: number;
    netPayable?: number;
    paidAmount?: number;
    doctorCollectedAmount?: number;
    overpaymentAmount?: number;
    isCancelled?: boolean;
    commissionBreakdownText?: string;
    commissionBase?: number;
    commissionRate?: number;
    labShare?: number;
    doctorBalanceAmount?: number;
    directCreditAmount?: number;
    doctorAccountMode?: 'normal' | 'free-no-charge' | 'free-deduct-doctor' | 'lump-sum-lab' | 'lump-sum-doctor';
    lossAmount?: number;
    isFullyRefunded?: boolean;
  }> = [];

  const isTargetDocSelf = isDoctorNameSelf(cleanDoc);
  const allDoctorProfiles = getStoredDoctorProfiles();
  const currentDocProfile = allDoctorProfiles.find((d) => doesDoctorNameMatch(doctorName, d.name));
  const configuredRate = currentDocProfile?.commissionPercentage || 0;
  const invoicesByReportId = new Map<string, LabInvoice>();
  getStoredInvoices().forEach((inv) => {
    if (inv.reportId) invoicesByReportId.set(inv.reportId, inv);
    invoicesByReportId.set(inv.id, inv);
  });

  const doesPaymentMatchDoctor = (p: DoctorPayment): boolean => {
    if (currentDocProfile && p.doctorId && p.doctorId === currentDocProfile.id) {
      return true;
    }
    return doesDoctorNameMatch(doctorName, p.doctorName);
  };

  // Unified single source of truth from calculator.ts (0% default fallback when unconfigured)
  const calculateReportDoctorCharge = (r: PatientLabReport): number => {
    if (isTargetDocSelf || r.reportStatus === 'Cancelled') {
      return 0;
    }
    const res = calculateDoctorCommissionBase(r, currentDocProfile, { excludeUncollected: true });
    if (res.isSelf) return 0;
    // Net charge = commission earned minus lab receivable when doctor collected money directly
    return Math.round((res.commissionAmount - res.labReceivableFromDoctor) * 100) / 100;
  };

  // Prior months reports
  sortedReports.forEach((r) => {
    if (r.patient?.skipDoctorCommission) return;
    if (doesDoctorNameMatch(doctorName, r.patient.referringDoctor)) {
      const rDate = normalizeLedgerDate(r.patient.reportDate || r.createdAt);
      const rMonth = rDate.slice(0, 7);
      if (rMonth && rMonth < normMonth) {
        openingBalance += calculateReportDoctorCharge(r);
      }
    }
  });

  // Prior months payments & adjustments
  doctorPayments.forEach((p) => {
    if (doesPaymentMatchDoctor(p)) {
      const pDate = normalizeLedgerDate(p.paymentDate);
      const pMonth = pDate.slice(0, 7);
      if (pMonth && pMonth < normMonth) {
        if (p.entryType === 'Direct Credit') {
          openingBalance += p.amount || 0;
        } else {
          // Payment or Direct Deduction reduces payable balance
          openingBalance -= p.amount || 0;
        }
      }
    }
  });

  let runningBalance = openingBalance;
  let totalValidCharges = 0;

  // Entries within selected month
  sortedReports.forEach((r, idx) => {
    if (r.patient?.skipDoctorCommission) return;
    if (doesDoctorNameMatch(doctorName, r.patient.referringDoctor)) {
      const rDate = normalizeLedgerDate(r.patient.reportDate || r.createdAt);
      const rMonth = rDate.slice(0, 7);
      if (rMonth === normMonth) {
        const charge = calculateReportDoctorCharge(r);
        const grossAmt = Math.max(0, Number(r.billing.grossAmount) || 0);
        const discountAmt = Math.max(0, Number(r.billing.discountAmount) || 0);
        const freeAmt = Math.max(0, Number(r.billing.concessionAmount) || 0);
        const computedNetPayable =
          r.billing.netPatientPayable !== undefined && r.billing.netPatientPayable !== null
            ? Math.max(0, Number(r.billing.netPatientPayable) || 0)
            : Math.max(0, grossAmt - discountAmt - freeAmt);
        const paidAmt = Math.max(0, Number(r.billing.paidAmount) || 0);
        const doctorCollectedAmt = Math.max(0, Number(r.billing.doctorCollectedAmount) || 0);
        const totalCollectedAmt = paidAmt + doctorCollectedAmt;
        // Recompute true remaining due so even older records where doctor collected directly never show false balance
        const balanceDue = Math.max(0, Math.round((computedNetPayable - totalCollectedAmt) * 100) / 100);
        const overpayAmt = Math.max(0, Math.round((totalCollectedAmt - computedNetPayable) * 100) / 100);
        const isUnpaidOnly =
          charge === 0 &&
          balanceDue > 0 &&
          !(doctorCollectedAmt > 0);
        const isCancelled = r.reportStatus === 'Cancelled';
        // Section 12.4 math stays intact: uncollected due contributes ₹0 to payable totals,
        // while keeping the referred patient visible in the ledger & reference list with a status note.
        let statusNote = 'OK';
        if (isCancelled) {
          statusNote = 'Cancelled';
        } else if (freeAmt > 0 && computedNetPayable === 0) {
          statusNote = 'Free';
        } else if (isUnpaidOnly) {
          statusNote = 'Unpaid due';
        } else if (isTargetDocSelf) {
          statusNote = 'Self (0%)';
        } else if (charge === 0 && configuredRate === 0) {
          statusNote = '0% rate';
        }
        totalValidCharges += charge;
        runningBalance += charge;
        const linkedInv = invoicesByReportId.get(r.id);
        const commRes = !isTargetDocSelf && !isCancelled
          ? calculateDoctorCommissionBase(r, currentDocProfile, { excludeUncollected: true })
          : null;
        let commissionBreakdownText = '';
        if (commRes && !commRes.isSelf) {
          const dedParts: string[] = [];
          if (commRes.discount > 0) dedParts.push(`Disc ₹${commRes.discount}`);
          if (commRes.concession > 0) dedParts.push(`Free ₹${commRes.concession}`);
          if (commRes.directCost > 0) dedParts.push(`Cost ₹${commRes.directCost}`);
          if (commRes.otherDirectExpenses > 0) dedParts.push(`DirExp ₹${commRes.otherDirectExpenses}`);
          if (commRes.extraExpense > 0) dedParts.push(`Exp ₹${commRes.extraExpense}`);
          if (commRes.outsourceCost > 0) dedParts.push(`Outsrc ₹${commRes.outsourceCost}`);
          if (commRes.uncollectedExcluded > 0) dedParts.push(`Due ₹${commRes.uncollectedExcluded}`);
          const dedStr = dedParts.length > 0 ? ` (−${dedParts.join(', −')})` : '';
          commissionBreakdownText = `Base ₹${commRes.commissionBase}${dedStr} × ${commRes.commissionPercentage}% = ₹${commRes.grossCommissionAmount} | Lab ₹${commRes.labShare}`;
        }

        monthEntries.push({
          date: rDate,
          patientName: r.patient.fullName,
          billNumber: linkedInv?.billNumber || `${rDate.slice(0, 4)}/${idx + 1}`,
          billAmount: grossAmt,
          validCharge: charge,
          paidToDoctor: 0,
          balance: runningBalance,
          entryKind: 'patient',
          statusNote,
          balanceDue,
          freeAmount: freeAmt,
          discountAmount: discountAmt,
          netPayable: computedNetPayable,
          paidAmount: totalCollectedAmt,
          doctorCollectedAmount: doctorCollectedAmt,
          overpaymentAmount: overpayAmt,
          isCancelled,
          commissionBreakdownText: commissionBreakdownText || undefined,
          commissionBase: commRes?.commissionBase,
          commissionRate: commRes?.commissionPercentage,
          labShare: commRes?.labShare,
          doctorBalanceAmount: commRes?.doctorBalanceAmount ?? 0,
          directCreditAmount: commRes?.directCredit ?? 0,
          doctorAccountMode: commRes?.doctorAccountMode || 'normal',
          lossAmount: commRes?.lossAmount ?? 0,
          isFullyRefunded: commRes?.isFullyRefunded ?? isCancelled,
        });
      }
    }
  });

  // Doctor payments, Direct Deductions & Direct Credits within selected month
  let totalPaymentsMade = 0;
  doctorPayments.forEach((p) => {
    if (doesPaymentMatchDoctor(p)) {
      const pDate = normalizeLedgerDate(p.paymentDate);
      const pMonth = pDate.slice(0, 7);
      if (pMonth === normMonth) {
        if (p.entryType === 'Direct Credit') {
          totalValidCharges += p.amount || 0;
          runningBalance += p.amount || 0;
          monthEntries.push({
            date: pDate,
            patientName: `[Direct Credit: ${p.remarks || 'Adjustment'}]`,
            billNumber: p.reference || 'CR-ADJ',
            billAmount: 0,
            validCharge: p.amount || 0,
            paidToDoctor: 0,
            balance: runningBalance,
            entryKind: 'credit',
            statusNote: 'Credit',
          });
        } else if (p.entryType === 'Direct Deduction') {
          totalValidCharges -= p.amount || 0;
          runningBalance -= p.amount || 0;
          monthEntries.push({
            date: pDate,
            patientName: `[Direct Deduction: ${p.remarks || 'Deduction'}]`,
            billNumber: p.reference || 'DR-DED',
            billAmount: 0,
            validCharge: -(p.amount || 0),
            paidToDoctor: 0,
            balance: runningBalance,
            entryKind: 'deduction',
            statusNote: 'Deduction',
          });
        } else {
          totalPaymentsMade += p.amount || 0;
          runningBalance -= p.amount || 0;
          monthEntries.push({
            date: pDate,
            patientName: `[Payment: ${p.paymentMode}${p.transactionId ? ` - Txn: ${p.transactionId}` : ''}]`,
            billNumber: p.reference || 'PAY-REF',
            billAmount: 0,
            validCharge: 0,
            paidToDoctor: p.amount || 0,
            balance: runningBalance,
            entryKind: 'payment',
            statusNote: 'Paid',
          });
        }
      }
    }
  });

  // Sort month entries chronologically and recalculate running balance accurately
  monthEntries.sort((a, b) => a.date.localeCompare(b.date));
  let recalcBal = openingBalance;
  monthEntries.forEach((entry) => {
    recalcBal = Math.round((recalcBal + entry.validCharge - entry.paidToDoctor) * 100) / 100;
    entry.balance = recalcBal;
  });

  return {
    openingBalance: Math.round(openingBalance * 100) / 100,
    monthEntries,
    totalValidCharges: Math.round(totalValidCharges * 100) / 100,
    totalPaymentsMade: Math.round(totalPaymentsMade * 100) / 100,
    closingBalance: recalcBal,
  };
}

/**
 * ======================= SECTION 19: SIGNATORY MASTER =======================
 */
export function getStoredSignatories(): SignatoryMasterItem[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.SIGNATORY_MASTER);
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
        quarantineCorruptKey(STORAGE_KEYS.SIGNATORY_MASTER, data, 'Signatories is not an array');
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.SIGNATORY_MASTER, data, String(e));
        return [];
      }
    }
  } catch (e) {}
  const settings = getStoredSettings();
  return [
    {
      id: 'sig-tech-1',
      name: settings.technicianName || 'Pravin Pawar (DMLT, B.Sc.)',
      role: 'Lab Technician',
      designation: 'Lab Technologist',
      qualification: 'DMLT, B.Sc.',
      signatureText: settings.technicianName || 'Pravin Pawar',
      active: true,
      defaultSelected: true,
    },
    {
      id: 'sig-path-1',
      name: settings.pathologistName || 'Dr. Pravin Pawar / Consultant Pathologist',
      role: 'Pathologist',
      designation: 'Consultant Pathologist',
      qualification: settings.pathologistDegree || 'M.B.B.S., M.D. (Pathology)',
      signatureText: settings.pathologistName || 'Consultant Pathologist',
      active: true,
      defaultSelected: settings.showPathologistOnPrint !== false,
    },
  ];
}

export function saveStoredSignatories(list: SignatoryMasterItem[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.SIGNATORY_MASTER, JSON.stringify(list));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'SAVE_SIGNATORIES_FAILED',
      messageMr: 'सही/डॉक्टर माहिती (Signatories) सेव्ह होऊ शकली नाही — कृपया ड्राईव्हची जागा तपासा किंवा बॅकअप घ्या.',
      messageEn: `Failed to save signatories: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
}

/**
 * ======================= SECTION 18: MULTI-USER & PERMISSIONS =======================
 */
export function getStoredUsers(): UserAccount[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.USER_ACCOUNTS);
    if (data !== null) {
      try {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;
        quarantineCorruptKey(STORAGE_KEYS.USER_ACCOUNTS, data, 'Users store is not an array');
        return [];
      } catch (e) {
        quarantineCorruptKey(STORAGE_KEYS.USER_ACCOUNTS, data, String(e));
        return [];
      }
    }
  } catch (e) {}

  // First-run seeding: NEVER store plaintext PINs
  const ownerHash = hashPinSync('1234');
  const techHash = hashPinSync('0000');
  const seeded: UserAccount[] = [
    {
      id: 'usr-owner',
      username: 'owner',
      fullName: 'Pravin Pawar (Lab Owner)',
      role: 'Super Admin',
      pinHash: ownerHash.pinHash,
      pinSalt: ownerHash.pinSalt,
      failedAttempts: 0,
      mustChangePin: true,
      active: true,
      permissions: {
        canEditBilling: true,
        canApproveBadDebt: true,
        canReleaseUnpaidReport: true,
        canRestoreBackup: true,
        canPermanentDelete: true,
        canEditMasterSettings: true,
      },
    },
    {
      id: 'usr-tech',
      username: 'technician',
      fullName: 'Lab Staff / Technician',
      role: 'User',
      pinHash: techHash.pinHash,
      pinSalt: techHash.pinSalt,
      failedAttempts: 0,
      mustChangePin: true,
      active: true,
      permissions: {
        canEditBilling: true,
        canApproveBadDebt: false,
        canReleaseUnpaidReport: false,
        canRestoreBackup: false,
        canPermanentDelete: false,
        canEditMasterSettings: false,
      },
    },
  ];
  saveStoredUsers(seeded);
  return seeded;
}

export function saveStoredUsers(users: UserAccount[]): void {
  try {
    const sanitized = users.map((u) => {
      const copy: UserAccount = { ...u };
      if (typeof copy.pin === 'string' && copy.pin.length > 0 && (!copy.pinHash || !copy.pinSalt)) {
        const hashed = hashPinSync(copy.pin);
        copy.pinHash = hashed.pinHash;
        copy.pinSalt = hashed.pinSalt;
      }
      delete copy.pin;
      return copy;
    });
    writeStorageAndShadow(STORAGE_KEYS.USER_ACCOUNTS, JSON.stringify(sanitized));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'SAVE_USERS_FAILED',
      messageMr: 'स्टाफ लॉगिन/युजर खाते माहिती सेव्ह होऊ शकली नाही — कृपया जागा तपासा किंवा बॅकअप घ्या.',
      messageEn: `Failed to save user accounts: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
}

/**
 * ======================= SECTION 16.3: RECYCLE BIN (PERMANENT — ZERO AUTO-DELETE) =======================
 * IMMUTABLE BUILD RULE: No patient report or bill is EVER auto-deleted or expired,
 * regardless of how many days, months, or years pass.
 */
export function getStoredDeletedRecords(): DeletedRecordItem[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.RECYCLE_BIN);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (e) {}
  return [];
}

export function moveRecordToRecycleBin(item: Omit<DeletedRecordItem, 'id' | 'deletedAt'>): DeletedRecordItem[] {
  const existing = getStoredDeletedRecords();
  const entry: DeletedRecordItem = {
    ...item,
    id: `delrec-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    deletedAt: new Date().toISOString(),
  };
  const updated = [entry, ...existing];
  try {
    writeStorageAndShadow(STORAGE_KEYS.RECYCLE_BIN, JSON.stringify(updated));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'SAVE_RECYCLE_BIN_FAILED',
      messageMr: 'Recycle Bin नोंद सेव्ह होऊ शकली नाही — कृपया बॅकअप घेऊन जागा तपासा.',
      messageEn: `Failed to save Recycle Bin entry: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
  return updated;
}

export function restoreFromRecycleBin(deletedId: string): { restored: DeletedRecordItem | null; remaining: DeletedRecordItem[] } {
  const existing = getStoredDeletedRecords();
  const target = existing.find((x) => x.id === deletedId) || null;
  if (target && target.recordType === 'PatientReport' && target.payload) {
    const currentReports = getStoredReports();
    if (!currentReports.some((r) => r.id === target.payload.id)) {
      saveReports([target.payload, ...currentReports]);
      try {
        // Reactivate linked invoice if it was auto-cancelled during Recycle Bin move
        const invoices = getStoredInvoices();
        const reactivated = invoices.map((inv) => {
          if (
            (inv.reportId === target.payload.id || inv.id === target.payload.id) &&
            inv.status === 'Cancelled' &&
            inv.cancellationReason === 'Linked patient report deleted (Moved to Recycle Bin)'
          ) {
            return {
              ...inv,
              status: 'Unpaid' as const,
              cancellationReason: undefined,
              cancelledAt: undefined,
            };
          }
          return inv;
        });
        saveStoredInvoices(reactivated);
        syncInvoiceFromReport(target.payload);
      } catch {
        // ignore
      }
    }
  }
  const remaining = existing.filter((x) => x.id !== deletedId);
  try {
    writeStorageAndShadow(STORAGE_KEYS.RECYCLE_BIN, JSON.stringify(remaining));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'UPDATE_RECYCLE_BIN_FAILED',
      messageMr: 'Recycle Bin अपडेट सेव्ह होऊ शकला नाही — कृपया जागा तपासा.',
      messageEn: `Failed to update Recycle Bin: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
  return { restored: target, remaining };
}

export function permanentDeleteFromRecycleBin(deletedId: string): DeletedRecordItem[] {
  const existing = getStoredDeletedRecords();
  const remaining = existing.filter((x) => x.id !== deletedId);
  try {
    writeStorageAndShadow(STORAGE_KEYS.RECYCLE_BIN, JSON.stringify(remaining));
  } catch (e) {
    emitStorageHealthAlert({
      severity: 'error',
      code: 'DELETE_RECYCLE_BIN_FAILED',
      messageMr: 'Recycle Bin मधील बदल सेव्ह होऊ शकला नाही — कृपया जागा तपासा.',
      messageEn: `Failed to save Recycle Bin change: ${String(e instanceof Error ? e.message : e).slice(0, 80)}`,
    });
  }
  return remaining;
}

/**
 * ======================= SECTION 16.4: EDIT AUDIT TRAIL & UNDO =======================
 */
export function getStoredAuditHistory(): AuditEditHistoryItem[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.AUDIT_EDIT_HISTORY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

function computeAuditEntryHash(item: Omit<AuditEditHistoryItem, 'entryHash' | 'restored'>): string {
  return sha256HexSync(
    JSON.stringify({
      sequenceNo: item.sequenceNo,
      prevHash: item.prevHash,
      editedAt: item.editedAt,
      entityType: item.entityType,
      entityId: item.entityId,
      field: item.field,
      oldValue: item.oldValue,
      newValue: item.newValue,
      editedBy: item.editedBy,
      reason: item.reason,
    })
  );
}

export function logAuditEdit(entry: Omit<AuditEditHistoryItem, 'id' | 'editedAt'>): AuditEditHistoryItem[] {
  const existing = getStoredAuditHistory();
  const prev = existing[0];
  const sequenceNo = (prev?.sequenceNo || existing.length) + 1;
  const prevHash = prev?.entryHash || 'GENESIS';
  const editedAt = new Date().toISOString();
  const baseItem = {
    ...entry,
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    editedAt,
    sequenceNo,
    prevHash,
  };
  const item: AuditEditHistoryItem = {
    ...baseItem,
    entryHash: computeAuditEntryHash(baseItem),
  };
  const updated = [item, ...existing].slice(0, 500);
  try {
    writeStorageAndShadow(STORAGE_KEYS.AUDIT_EDIT_HISTORY, JSON.stringify(updated));
  } catch (e) {}
  return updated;
}

export function verifyAuditChainIntegrity(): { valid: boolean; total: number; brokenAtId?: string } {
  const items = getStoredAuditHistory();
  if (items.length === 0) return { valid: true, total: 0 };

  // Stored newest-first; validate entries that carry entryHash in chronological reverse
  const chronological = [...items].reverse();
  let lastValidHash: string | undefined;

  for (const item of chronological) {
    if (!item.entryHash) continue;
    const expected = computeAuditEntryHash({
      id: item.id,
      editedAt: item.editedAt,
      entityType: item.entityType,
      entityId: item.entityId,
      field: item.field,
      oldValue: item.oldValue,
      newValue: item.newValue,
      editedBy: item.editedBy,
      reason: item.reason,
      sequenceNo: item.sequenceNo,
      prevHash: item.prevHash,
    });
    if (item.entryHash !== expected) {
      return { valid: false, total: items.length, brokenAtId: item.id };
    }
    if (lastValidHash !== undefined && item.prevHash && item.prevHash !== lastValidHash) {
      return { valid: false, total: items.length, brokenAtId: item.id };
    }
    lastValidHash = item.entryHash;
  }

  return { valid: true, total: items.length };
}

export function markAuditRestored(auditId: string): AuditEditHistoryItem[] {
  const existing = getStoredAuditHistory();
  const updated = existing.map((a) => (a.id === auditId ? { ...a, restored: true } : a));
  try {
    writeStorageAndShadow(STORAGE_KEYS.AUDIT_EDIT_HISTORY, JSON.stringify(updated));
  } catch (e) {}
  return updated;
}

/**
 * ======================= SECTION 15: BACKUP VERIFICATION & HISTORY =======================
 */
export function computeDataChecksum(str: string): string {
  return `SHA-256:${sha256HexSync(str)}`;
}

function fnv1aChecksumLegacy(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 'SHA-' + (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function getStoredBackupHistory(): BackupHistoryRecord[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.BACKUP_HISTORY);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

export function saveStoredBackupHistory(history: BackupHistoryRecord[]): void {
  try {
    writeStorageAndShadow(STORAGE_KEYS.BACKUP_HISTORY, JSON.stringify(history));
  } catch (e) {}
}

export function recordBackupHistory(entry: Omit<BackupHistoryRecord, 'id' | 'timestamp'>): BackupHistoryRecord[] {
  const existing = getStoredBackupHistory();
  const rec: BackupHistoryRecord = {
    ...entry,
    id: `bkp-${Date.now()}`,
    timestamp: new Date().toISOString(),
  };
  const updated = [rec, ...existing].slice(0, 100);
  saveStoredBackupHistory(updated);
  return updated;
}

export function createEncryptedOrPlainBackupPayload(password?: string): { jsonText: string; checksum: string; sizeBytes: number } {
  if (password && password.trim().length > 0) {
    throw new Error('PASSWORD_BACKUP_REQUIRES_ASYNC_AES_GCM');
  }
  const rawObj = {
    appName: 'PathoLab Pro',
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: getStoredSettings(),
    tests: getStoredTests(),
    reports: getStoredReports(),
    invoices: getStoredInvoices(),
    inventory: getStoredInventory(),
    doctors: getStoredDoctorProfiles(),
    doctorNames: getStoredDoctors(),
    doctorPayments: getStoredDoctorPayments(),
    profiles: getStoredProfiles(),
  };
  const rawStr = JSON.stringify(rawObj, null, 2);
  const checksum = computeDataChecksum(rawStr);
  return { jsonText: rawStr, checksum, sizeBytes: rawStr.length };
}

export function decryptBackupPayload(jsonText: string, password?: string): string {
  const parsed = JSON.parse(jsonText);
  if (parsed && parsed.encrypted && parsed.payload) {
    if (!password || !password.trim()) {
      throw new Error('PASSWORD_REQUIRED');
    }
    const keyBytes = new TextEncoder().encode(password.trim());
    const bin = atob(parsed.payload);
    const dec = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      dec[i] = bin.charCodeAt(i) ^ keyBytes[i % keyBytes.length];
    }
    const decoded = new TextDecoder().decode(dec);
    if (parsed.checksum && fnv1aChecksumLegacy(decoded) !== parsed.checksum && computeDataChecksum(decoded) !== parsed.checksum) {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }
    return decoded;
  }
  return jsonText;
}

/**
 * ======================= SECTION 17: AI ACTIVITY LOGS =======================
 */
export function getStoredAiLogs(): AiActivityLogItem[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.AI_ACTIVITY_LOGS);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}
  return [];
}

export function addAiActivityLog(entry: Omit<AiActivityLogItem, 'id' | 'timestamp'>): AiActivityLogItem[] {
  const existing = getStoredAiLogs();
  const item: AiActivityLogItem = {
    ...entry,
    id: `ai-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
  };
  const updated = [item, ...existing].slice(0, 150);
  try {
    writeStorageAndShadow(STORAGE_KEYS.AI_ACTIVITY_LOGS, JSON.stringify(updated));
  } catch (e) {}
  return updated;
}

export function updateAiLogStatus(id: string, status: AiActivityLogItem['status']): AiActivityLogItem[] {
  const existing = getStoredAiLogs();
  const updated = existing.map((l) => (l.id === id ? { ...l, status } : l));
  try {
    writeStorageAndShadow(STORAGE_KEYS.AI_ACTIVITY_LOGS, JSON.stringify(updated));
  } catch (e) {}
  return updated;
}

/**
 * ======================= SECTION 23: SOFTWARE VERSION CONTROL =======================
 */
export function getStoredSoftwareVersions(): SoftwareVersionRecord[] {
  try {
    const data = localStorage.getItem(STORAGE_KEYS.SOFTWARE_VERSIONS);
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {}
  return [
    {
      versionId: 'v4.1.0-Pilot',
      label: 'PathoLab Pro v4.1.0-Pilot (Experimental Adaptive 1-Screen Workspace & Fast Keyboard Entry)',
      releasedAt: new Date().toISOString(),
      approvedBy: 'Pravin Pawar (Owner / Developer)',
      notes: 'Experimental Pilot: Per-screen Width/Scale controls, 1-Screen Entry + Test/Package Search + Billing, Tab/Enter 2-letter lookup, inline Edit/+/- shortcuts, with 1-click Classic v4.0 fallback & 100% v4.0.0 data vault preserved.',
      snapshotCreated: true,
      status: 'Pilot',
    },
    {
      versionId: 'v4.0.0-Pro',
      label: 'PathoLab Pro v4.0.0 (Preserved Stable Vault — Word .docx, pdf-lib, Lazy Folders)',
      releasedAt: new Date().toISOString(),
      approvedBy: 'Pravin Pawar (Owner / Developer)',
      notes: 'Offline .docx Reports & Bills, pdf-lib PDF assembly, Font/Line/Char Spacing + Page No & Barcode customization, Option A lazy Year/Month/Date atomic writes, Test Master profile sync with strict historical snapshot immutability.',
      snapshotCreated: true,
      status: 'Stable',
    },
    {
      versionId: 'v3.4.0-Baseline',
      label: 'PathoLab Pro v3.4.0 (Preserved Baseline Snapshot)',
      releasedAt: '2026-12-09T00:00:00.000Z',
      approvedBy: 'Pravin Pawar (Owner / Developer)',
      notes: 'Pre-v4.0.0 stable release archived safely with full pre-upgrade data snapshot preserved.',
      snapshotCreated: true,
      status: 'Stable',
    },
    {
      versionId: 'v2.9-SRD',
      label: 'PathoLab Pro v2.9 Master (SRD 9.13–30 Complete)',
      releasedAt: '2026-11-20T00:00:00.000Z',
      approvedBy: 'Pravin Pawar (Owner / Developer)',
      notes: 'Calendar-year billing, Split/Partial receipts, Doctor ledger & math tests 1-6, Inventory 14, Backup encryption & verification.',
      snapshotCreated: true,
      status: 'Stable',
    },
  ];
}

export function saveSoftwareVersion(ver: SoftwareVersionRecord): SoftwareVersionRecord[] {
  const existing = getStoredSoftwareVersions();
  const updated = [ver, ...existing];
  try {
    writeStorageAndShadow(STORAGE_KEYS.SOFTWARE_VERSIONS, JSON.stringify(updated));
  } catch (e) {}
  return updated;
}

export interface PreChangeRestorePoint {
  id: string;
  createdAt: string;
  label: string;
  actor: string;
  source: string;
  checksum: string;
  appVersion: string;
  restoredAt?: string;
  data: {
    settings: LabSettings;
    tests: TestParameter[];
    profiles: ProfilePackage[];
    doctors: DoctorProfile[];
    reportsCount: number;
  };
}

export function getPreChangeRestorePoints(): PreChangeRestorePoint[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RESTORE_POINTS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function createPreChangeRestorePoint(
  label: string,
  actor: string,
  source = 'AI Approved Action'
): PreChangeRestorePoint {
  const payload = {
    settings: getStoredSettings(),
    tests: getStoredTests(),
    profiles: getStoredProfiles(),
    doctors: getStoredDoctorProfiles(),
    reportsCount: getStoredReports().length,
  };
  const checksum = computeDataChecksum(JSON.stringify(payload));
  const point: PreChangeRestorePoint = {
    id: `rp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
    label,
    actor,
    source,
    checksum,
    appVersion: APP_VERSION,
    data: payload,
  };
  const updated = [point, ...getPreChangeRestorePoints()].slice(0, 25);
  try {
    const serialized = JSON.stringify(updated);
    writeStorageAndShadow(STORAGE_KEYS.RESTORE_POINTS, serialized);
  } catch {
    // ignore
  }
  return point;
}

export function createPreUpdateAutoSnapshot(fromVer = APP_VERSION, toVer = 'latest'): PreChangeRestorePoint {
  const pt = createPreChangeRestorePoint(
    `Pre-Update Auto Snapshot (${fromVer} -> ${toVer})`,
    getStoredSettings().currentUser || 'Owner',
    'Pre-Update Auto Snapshot'
  );
  void syncAllToShadowVault();
  return pt;
}

export function setPendingUpdateNotice(fromVer: string, toVer: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      'patholab_pending_update_notice_v1',
      JSON.stringify({ from: fromVer, to: toVer, at: new Date().toISOString() })
    );
  } catch {
    // ignore
  }
}

export function getStorageMetrics(): { usedKB: number; percentUsed: number; itemCount: number } {
  const now = Date.now();
  if (cachedStorageMetrics && now - cachedStorageMetricsAt < 15_000) {
    return cachedStorageMetrics;
  }
  try {
    if (typeof localStorage === 'undefined') {
      return { usedKB: 0, percentUsed: 0, itemCount: 0 };
    }
    let totalBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        totalBytes += (key.length + (localStorage.getItem(key)?.length || 0)) * 2;
      }
    }
    const usedKB = Math.round(totalBytes / 1024);
    const percentUsed = Math.min(100, Math.round((usedKB / 5120) * 100));
    cachedStorageMetrics = { usedKB, percentUsed, itemCount: localStorage.length };
    cachedStorageMetricsAt = now;
    return cachedStorageMetrics;
  } catch {
    return { usedKB: 0, percentUsed: 0, itemCount: 0 };
  }
}

export function restorePreChangePoint(
  pointId: string,
  includeMasters = false
): { ok: boolean; settings?: LabSettings; point?: PreChangeRestorePoint; points: PreChangeRestorePoint[] } {
  const points = getPreChangeRestorePoints();
  const target = points.find((p) => p.id === pointId);
  if (!target || !target.data?.settings) {
    return { ok: false, points };
  }
  saveSettings(target.data.settings);
  if (includeMasters) {
    if (Array.isArray(target.data.tests) && target.data.tests.length > 0) saveTests(target.data.tests);
    if (Array.isArray(target.data.profiles) && target.data.profiles.length > 0) saveStoredProfiles(target.data.profiles);
    if (Array.isArray(target.data.doctors)) saveStoredDoctorProfiles(target.data.doctors);
  }
  const restoredAt = new Date().toISOString();
  const updated = points.map((p) => (p.id === pointId ? { ...p, restoredAt } : p));
  try {
    writeStorageAndShadow(STORAGE_KEYS.RESTORE_POINTS, JSON.stringify(updated));
  } catch {
    // ignore
  }
  logAuditEdit({
    entityType: 'Settings',
    entityId: pointId,
    field: includeMasters ? 'Pre-Change Settings & Masters Rollback' : 'Pre-Change Settings Rollback',
    oldValue: 'Active Settings Before Rollback',
    newValue: `Restored "${target.label}" (${target.createdAt})`,
    editedBy: target.actor || 'Owner Rollback',
    reason: '1-Click Pre-Change Settings Recovery (Patient reports preserved intact)',
    restored: true,
  });
  return { ok: true, settings: target.data.settings, point: target, points: updated };
}

export const DEFAULT_SCREEN_LAYOUTS: ScreenLayoutPreferences = {
  registration: 'compact',
  testSelection: 'dual',
  resultEntry: 'compact',
};

export function isAdminRole(role?: LabSettings['currentRole']): boolean {
  return !role || role === 'Admin' || role === 'Super Admin' || role === 'Developer';
}

export function getEffectiveTheme(settings: LabSettings): 'light' | 'dark' | 'colorful' {
  const adminDefault = settings.theme || 'light';
  if (settings.allowUserThemeOverride === false && !isAdminRole(settings.currentRole)) {
    return adminDefault;
  }
  const userKey = `${USER_THEME_PREFIX}${(settings.currentUser || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    const val = localStorage.getItem(userKey);
    if (val === 'light' || val === 'dark' || val === 'colorful') return val;
  } catch {
    // ignore
  }
  return adminDefault;
}

export function saveUserTheme(username: string | undefined, theme: 'light' | 'dark' | 'colorful'): void {
  const userKey = `${USER_THEME_PREFIX}${(username || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    writeStorageAndShadow(userKey, theme);
  } catch {
    // ignore
  }
}

export function getEffectiveUiFontSize(settings: LabSettings): 'compact-pc' | 'normal' | 'large' | 'xlarge' {
  const adminDefault = settings.uiFontSize || 'normal';
  const userKey = `${USER_FONTSIZE_PREFIX}${(settings.currentUser || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    const val = localStorage.getItem(userKey);
    if (val === 'compact-pc' || val === 'normal' || val === 'large' || val === 'xlarge') return val;
  } catch {
    // ignore
  }
  return adminDefault;
}

export function saveUserUiFontSize(username: string | undefined, size: 'compact-pc' | 'normal' | 'large' | 'xlarge'): void {
  const userKey = `${USER_FONTSIZE_PREFIX}${(username || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    writeStorageAndShadow(userKey, size);
  } catch {
    // ignore
  }
}

export function getEffectiveScreenLayouts(settings: LabSettings): ScreenLayoutPreferences {
  const base: ScreenLayoutPreferences = { ...DEFAULT_SCREEN_LAYOUTS, ...(settings.screenLayouts || {}) };
  if (settings.allowUserLayoutOverride === false && !isAdminRole(settings.currentRole)) {
    return base;
  }
  const userKey = `${USER_LAYOUT_PREFIX}${(settings.currentUser || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    const raw = localStorage.getItem(userKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...base, ...(parsed || {}) };
    }
  } catch {
    // ignore
  }
  return base;
}

export function saveUserScreenLayouts(username: string | undefined, layouts: ScreenLayoutPreferences): void {
  const userKey = `${USER_LAYOUT_PREFIX}${(username || 'default').toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
  try {
    writeStorageAndShadow(userKey, JSON.stringify(layouts));
  } catch {
    // ignore
  }
}

export function saveDraftSession(draft: unknown): void {
  try {
    localStorage.setItem(ACTIVE_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function loadDraftSession<T = Record<string, unknown>>(): T | null {
  try {
    const raw = localStorage.getItem(ACTIVE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.patient) return parsed as T;
  } catch {
    // ignore
  }
  return null;
}

export function clearDraftSession(): void {
  try {
    localStorage.removeItem(ACTIVE_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export interface PreV400UpgradeSnapshot {
  capturedAt: string;
  fromVersion: string;
  toVersion: string;
  checksum: string;
  reportsCount: number;
  invoicesCount: number;
  testsCount: number;
  profilesCount: number;
  payload: {
    settings: LabSettings;
    printPageSettings: PrintPageSettings;
    tests: TestParameter[];
    profiles: ProfilePackage[];
    doctors: DoctorProfile[];
    reports: PatientLabReport[];
    invoices: LabInvoice[];
  };
}

/**
 * Non-destructive pre-v4.0.0 data preservation hook:
 * Runs once per installation without touching or mutating any historical reports/bills.
 */
export function ensurePreV400UpgradeSnapshot(): {
  alreadyCaptured: boolean;
  snapshot: PreV400UpgradeSnapshot | null;
} {
  try {
    if (typeof localStorage === 'undefined') {
      return { alreadyCaptured: false, snapshot: null };
    }
    const existingRaw = localStorage.getItem(PRE_V400_SNAPSHOT_KEY);
    if (localStorage.getItem(MIGRATION_V400_KEY) === '1' && existingRaw) {
      try {
        return { alreadyCaptured: true, snapshot: JSON.parse(existingRaw) as PreV400UpgradeSnapshot };
      } catch {
        // Re-capture safely if snapshot string was corrupted
      }
    }

    const settings = getStoredSettings();
    const printPageSettings = getStoredPrintPageSettings();
    const tests = getStoredTests();
    const profiles = getStoredProfiles();
    const doctors = getStoredDoctorProfiles();
    const reports = getStoredReports();
    const invoices = getStoredInvoices();

    const payload = {
      settings,
      printPageSettings,
      tests,
      profiles,
      doctors,
      reports,
      invoices,
    };

    const serializedPayload = JSON.stringify(payload);
    const checksum = computeDataChecksum(serializedPayload);
    const snapshot: PreV400UpgradeSnapshot = {
      capturedAt: new Date().toISOString(),
      fromVersion: '3.4.0',
      toVersion: APP_VERSION,
      checksum,
      reportsCount: reports.length,
      invoicesCount: invoices.length,
      testsCount: tests.length,
      profilesCount: profiles.length,
      payload,
    };

    const serializedSnapshot = JSON.stringify(snapshot);
    writeStorageAndShadow(PRE_V400_SNAPSHOT_KEY, serializedSnapshot);
    localStorage.setItem(MIGRATION_V400_KEY, '1');
    void putShadowKey(MIGRATION_V400_KEY, '1');

    // Also record a Pre-Change Restore Point + Software Version Ledger entry if absent
    createPreChangeRestorePoint(
      'Pre-v4.0.0 Upgrade Vault (v3.4.0 Data Preserved)',
      settings.currentUser || 'Owner / System',
      'v4.0.0 Non-Destructive Upgrade Guard'
    );

    const existingVers = getStoredSoftwareVersions();
    if (!existingVers.some((v) => v.versionId === 'v4.0.0-Pro')) {
      saveSoftwareVersion({
        versionId: 'v4.0.0-Pro',
        label: 'PathoLab Pro v4.0.0 (Word .docx, pdf-lib, Lazy Folders & Sync)',
        releasedAt: new Date().toISOString(),
        approvedBy: settings.currentUser || 'Owner',
        notes: `Non-destructive upgrade from v3.4.0. Preserved ${reports.length} reports & ${invoices.length} invoices intact.`,
        snapshotCreated: true,
        status: 'Active',
      });
    }

    return { alreadyCaptured: false, snapshot };
  } catch (err) {
    console.error('Pre-v4.0.0 snapshot capture failed cleanly (original data untouched):', err);
    return { alreadyCaptured: false, snapshot: null };
  }
}

export function getPreV400UpgradeSnapshot(): PreV400UpgradeSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PRE_V400_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PreV400UpgradeSnapshot;
  } catch {
    return null;
  }
}

export function restorePreV400UpgradeSnapshot(actor = 'Owner Rollback'): {
  ok: boolean;
  restoredReports: number;
  restoredInvoices: number;
  checksum?: string;
} {
  const snap = getPreV400UpgradeSnapshot();
  if (!snap || !snap.payload) {
    return { ok: false, restoredReports: 0, restoredInvoices: 0 };
  }
  const verifyChecksum = computeDataChecksum(JSON.stringify(snap.payload));
  if (verifyChecksum !== snap.checksum) {
    return { ok: false, restoredReports: 0, restoredInvoices: 0 };
  }
  saveSettings(snap.payload.settings);
  saveStoredPrintPageSettings(snap.payload.printPageSettings);
  saveTests(snap.payload.tests);
  saveStoredProfiles(snap.payload.profiles);
  saveStoredDoctorProfiles(snap.payload.doctors);
  saveReports(snap.payload.reports);
  saveStoredInvoices(snap.payload.invoices);
  logAuditEdit({
    entityType: 'Settings',
    entityId: 'v3.4.0-Snapshot',
    field: 'Pre-v4.0.0 Baseline Rollback',
    oldValue: 'v4.0.0 Active State',
    newValue: `Restored v3.4.0 Vault (${snap.reportsCount} reports, ${snap.invoicesCount} bills)`,
    editedBy: actor,
    reason: 'User initiated v3.4.0 Pre-Upgrade Snapshot Rollback',
    restored: true,
  });
  return {
    ok: true,
    restoredReports: snap.reportsCount,
    restoredInvoices: snap.invoicesCount,
    checksum: snap.checksum,
  };
}

/**
 * Non-destructive pre-v4.1.0-Pilot data preservation hook:
 * Preserves the entire v4.0.0 dataset (reports, invoices, tests, profiles, doctors, settings)
 * into localStorage + IndexedDB Shadow Vault without deleting or altering a single record.
 */
export function ensurePreV410UpgradeSnapshot(): {
  alreadyCaptured: boolean;
  snapshot: PreV400UpgradeSnapshot | null;
} {
  try {
    if (typeof localStorage === 'undefined') {
      return { alreadyCaptured: false, snapshot: null };
    }
    const existingRaw = localStorage.getItem(PRE_V410_SNAPSHOT_KEY);
    if (localStorage.getItem(MIGRATION_V410_KEY) === '1' && existingRaw) {
      try {
        return { alreadyCaptured: true, snapshot: JSON.parse(existingRaw) as PreV400UpgradeSnapshot };
      } catch {
        // Re-capture cleanly if snapshot string was corrupted
      }
    }

    const settings = getStoredSettings();
    const printPageSettings = getStoredPrintPageSettings();
    const tests = getStoredTests();
    const profiles = getStoredProfiles();
    const doctors = getStoredDoctorProfiles();
    const reports = getStoredReports();
    const invoices = getStoredInvoices();

    const payload = {
      settings,
      printPageSettings,
      tests,
      profiles,
      doctors,
      reports,
      invoices,
    };

    const serializedPayload = JSON.stringify(payload);
    const checksum = computeDataChecksum(serializedPayload);
    const snapshot: PreV400UpgradeSnapshot = {
      capturedAt: new Date().toISOString(),
      fromVersion: '4.0.0',
      toVersion: APP_VERSION,
      checksum,
      reportsCount: reports.length,
      invoicesCount: invoices.length,
      testsCount: tests.length,
      profilesCount: profiles.length,
      payload,
    };

    const serializedSnapshot = JSON.stringify(snapshot);
    writeStorageAndShadow(PRE_V410_SNAPSHOT_KEY, serializedSnapshot);
    localStorage.setItem(MIGRATION_V410_KEY, '1');
    void putShadowKey(MIGRATION_V410_KEY, '1');

    createPreChangeRestorePoint(
      'Pre-v4.1.0-Pilot Upgrade Vault (v4.0.0 Data Preserved)',
      settings.currentUser || 'Owner / System',
      'v4.1.0-Pilot Non-Destructive Upgrade Guard'
    );

    const existingVers = getStoredSoftwareVersions().map((v) =>
      v.versionId === 'v4.0.0-Pro' ? { ...v, status: 'Stable' as const, snapshotCreated: true } : v
    );
    if (!existingVers.some((v) => v.versionId === 'v4.1.0-Pilot')) {
      const updatedVers: SoftwareVersionRecord[] = [
        {
          versionId: 'v4.1.0-Pilot',
          label: 'PathoLab Pro v4.1.0-Pilot (Experimental Adaptive 1-Screen Workspace)',
          releasedAt: new Date().toISOString(),
          approvedBy: settings.currentUser || 'Owner',
          notes: `Experimental rollout from v4.0.0. Preserved ${reports.length} reports & ${invoices.length} invoices intact.`,
          snapshotCreated: true,
          status: 'Pilot',
        },
        ...existingVers,
      ];
      try {
        writeStorageAndShadow(STORAGE_KEYS.SOFTWARE_VERSIONS, JSON.stringify(updatedVers));
      } catch {
        // ignore
      }
    }

    return { alreadyCaptured: false, snapshot };
  } catch (err) {
    console.error('Pre-v4.1.0 snapshot capture failed cleanly (original data untouched):', err);
    return { alreadyCaptured: false, snapshot: null };
  }
}

export function getPreV410UpgradeSnapshot(): PreV400UpgradeSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(PRE_V410_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PreV400UpgradeSnapshot;
  } catch {
    return null;
  }
}

export function restorePreV410UpgradeSnapshot(actor = 'Owner Rollback'): {
  ok: boolean;
  restoredReports: number;
  restoredInvoices: number;
  checksum?: string;
} {
  const snap = getPreV410UpgradeSnapshot();
  if (!snap || !snap.payload) {
    return { ok: false, restoredReports: 0, restoredInvoices: 0 };
  }
  const verifyChecksum = computeDataChecksum(JSON.stringify(snap.payload));
  if (verifyChecksum !== snap.checksum) {
    return { ok: false, restoredReports: 0, restoredInvoices: 0 };
  }
  saveSettings(snap.payload.settings);
  saveStoredPrintPageSettings(snap.payload.printPageSettings);
  saveTests(snap.payload.tests);
  saveStoredProfiles(snap.payload.profiles);
  saveStoredDoctorProfiles(snap.payload.doctors);
  saveReports(snap.payload.reports);
  saveStoredInvoices(snap.payload.invoices);
  logAuditEdit({
    entityType: 'Settings',
    entityId: 'v4.0.0-Snapshot',
    field: 'Pre-v4.1.0 Baseline Rollback',
    oldValue: 'v4.1.0-Pilot Active State',
    newValue: `Restored v4.0.0 Vault (${snap.reportsCount} reports, ${snap.invoicesCount} bills)`,
    editedBy: actor,
    reason: 'User initiated v4.0.0 Pre-Upgrade Snapshot Rollback',
    restored: true,
  });
  return {
    ok: true,
    restoredReports: snap.reportsCount,
    restoredInvoices: snap.invoicesCount,
    checksum: snap.checksum,
  };
}



