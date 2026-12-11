import { APP_VERSION } from './appVersion';
import {
  sha256HexSync,
  generateRandomBytes,
  BACKUP_PBKDF2_ITERATIONS,
  timingSafeEqualHex,
} from './authCrypto';
import {
  BASE_STORAGE_KEYS,
  STANDALONE_STORAGE_KEYS,
  STORE_INITIALIZED_KEY,
  RESTORE_WAL_KEY,
  PRE_RESTORE_FALLBACK_KEY,
  PRE_RESTORE_IDB_KEY,
  USER_LAYOUT_PREFIX,
  USER_THEME_PREFIX,
  USER_FONTSIZE_PREFIX,
  getActiveTenantId,
  resolveTenantStorageKey,
  putShadowKey,
  getShadowKey,
  deleteShadowKey,
  syncAllToShadowVault,
} from './storageKeys';

export const BACKUP_SCHEMA_VERSION = '2.0';

export interface FinancialSumsSummary {
  totalReportGross: number;
  totalReportNet: number;
  totalReportPaid: number;
  totalInvoiceNet: number;
  totalInvoicePaid: number;
  totalExpenses: number;
  totalDoctorPayments: number;
}

export interface BackupMetaV2 {
  totalKeys: number;
  presentKeys: string[];
  dynamicKeys: string[];
  counts: Record<string, number>;
  financialSums: FinancialSumsSummary;
}

export interface BackupManifestV2 {
  appName: 'PathoLab Pro';
  schemaVersion: '2.0';
  appVersion: string;
  exportedAt: string;
  tenantId: string;
  checksumAlg: 'SHA-256';
  checksum: string;
  meta: BackupMetaV2;
  data: Record<string, string>;
}

export interface EncryptedBackupEnvelopeV2 {
  appName: 'PathoLab Pro';
  schemaVersion: '2.0';
  encrypted: true;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    iterations: number;
    saltB64: string;
  };
  cipher: {
    name: 'AES-256-GCM';
    ivB64: string;
  };
  checksum: string;
  createdAt: string;
  payloadB64: string;
}

export interface InspectedBackupV2 {
  sourceFormat: 'v2.0-encrypted' | 'v2.0-plain' | 'legacy-2.9-xor' | 'legacy-2.9-plain' | 'legacy-2.7-plain';
  manifest: BackupManifestV2;
  isPartialLegacy: boolean;
  missingBaseKeys: string[];
  warnings: string[];
  crossTenantMismatch: boolean;
}

export interface AtomicRestoreResult {
  ok: boolean;
  sourceFormat: InspectedBackupV2['sourceFormat'];
  restoredKeys: string[];
  preservedUntouchedKeys: string[];
  counts: Record<string, number>;
  financialSums: FinancialSumsSummary;
  warnings: string[];
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    bin += String.fromCharCode(...slice);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function fnv1aChecksumLegacy(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 'SHA-' + (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function safeJsonParseArray(raw: string | undefined | null): any[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function computeCountsAndSumsFromDataMap(dataMap: Record<string, string>): {
  counts: Record<string, number>;
  financialSums: FinancialSumsSummary;
} {
  const reports = safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.REPORTS]);
  const invoices = safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.INVOICES]);
  const expenses = safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.EXPENSES]);
  const docPayments = safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.DOCTOR_PAYMENTS]);

  const counts: Record<string, number> = {
    tests: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.TESTS]).length,
    profiles: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.PROFILES]).length,
    doctors: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.DOCTORS]).length,
    doctorProfiles: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.DOCTOR_PROFILES]).length,
    reports: reports.length,
    invoices: invoices.length,
    expenses: expenses.length,
    inventory: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.INVENTORY]).length,
    doctorPayments: docPayments.length,
    statementHistory: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.STATEMENT_HISTORY]).length,
    signatories: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.SIGNATORY_MASTER]).length,
    users: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.USER_ACCOUNTS]).length,
    recycleBin: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.RECYCLE_BIN]).length,
    auditHistory: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.AUDIT_EDIT_HISTORY]).length,
    backupHistory: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.BACKUP_HISTORY]).length,
    aiLogs: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.AI_ACTIVITY_LOGS]).length,
    softwareVersions: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.SOFTWARE_VERSIONS]).length,
    restorePoints: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.RESTORE_POINTS]).length,
    dailySnapshots: safeJsonParseArray(dataMap[BASE_STORAGE_KEYS.DAILY_SNAPSHOTS]).length,
  };

  const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

  const financialSums: FinancialSumsSummary = {
    totalReportGross: r2(reports.reduce((s, r) => s + (Number(r?.billing?.grossAmount) || 0), 0)),
    totalReportNet: r2(reports.reduce((s, r) => s + (Number(r?.billing?.netPatientPayable) || 0), 0)),
    totalReportPaid: r2(reports.reduce((s, r) => s + (Number(r?.billing?.paidAmount) || 0), 0)),
    totalInvoiceNet: r2(invoices.reduce((s, i) => s + (i?.status === 'Cancelled' ? 0 : (Number(i?.netPayable) || 0)), 0)),
    totalInvoicePaid: r2(invoices.reduce((s, i) => s + (Number(i?.paidAmount) || 0), 0)),
    totalExpenses: r2(expenses.reduce((s, e) => s + (Number(e?.amount) || 0), 0)),
    totalDoctorPayments: r2(docPayments.reduce((s, p) => s + (Number(p?.amount) || 0), 0)),
  };

  return { counts, financialSums };
}

function computeCanonicalManifestChecksum(manifestWithoutChecksum: Omit<BackupManifestV2, 'checksum'>): string {
  const orderedData: Record<string, string> = {};
  Object.keys(manifestWithoutChecksum.data)
    .sort()
    .forEach((k) => {
      orderedData[k] = manifestWithoutChecksum.data[k];
    });
  const canonicalPayload = JSON.stringify({
    appName: manifestWithoutChecksum.appName,
    schemaVersion: manifestWithoutChecksum.schemaVersion,
    appVersion: manifestWithoutChecksum.appVersion,
    exportedAt: manifestWithoutChecksum.exportedAt,
    tenantId: manifestWithoutChecksum.tenantId,
    checksumAlg: manifestWithoutChecksum.checksumAlg,
    meta: manifestWithoutChecksum.meta,
    data: orderedData,
  });
  return `sha256:${sha256HexSync(canonicalPayload)}`;
}

export function collectAllBackupStorageKeys(tenantId?: string): {
  data: Record<string, string>;
  presentKeys: string[];
  dynamicKeys: string[];
} {
  const activeTenant = tenantId || getActiveTenantId();
  const data: Record<string, string> = {};
  const presentKeys: string[] = [];
  const dynamicKeys: string[] = [];

  if (typeof localStorage === 'undefined') {
    return { data, presentKeys, dynamicKeys };
  }

  Object.values(BASE_STORAGE_KEYS).forEach((baseKey) => {
    const resolvedKey = resolveTenantStorageKey(baseKey, activeTenant);
    const val = localStorage.getItem(resolvedKey);
    if (val !== null) {
      data[baseKey] = val;
      presentKeys.push(baseKey);
    }
  });

  STANDALONE_STORAGE_KEYS.forEach((k) => {
    const val = localStorage.getItem(k);
    if (val !== null) {
      data[k] = val;
      presentKeys.push(k);
    }
  });

  const receiptPrefix = resolveTenantStorageKey(BASE_STORAGE_KEYS.RECEIPT_COUNTER, activeTenant) + '_';
  for (let i = 0; i < localStorage.length; i++) {
    const fullKey = localStorage.key(i);
    if (!fullKey) continue;
    let canonicalKey: string | null = null;
    if (fullKey.startsWith(receiptPrefix)) {
      const suffix = fullKey.slice(receiptPrefix.length);
      canonicalKey = `${BASE_STORAGE_KEYS.RECEIPT_COUNTER}_${suffix}`;
    } else if (
      fullKey.startsWith(USER_LAYOUT_PREFIX) ||
      fullKey.startsWith(USER_THEME_PREFIX) ||
      fullKey.startsWith(USER_FONTSIZE_PREFIX)
    ) {
      canonicalKey = fullKey;
    }

    if (canonicalKey && !(canonicalKey in data)) {
      const val = localStorage.getItem(fullKey);
      if (val !== null) {
        data[canonicalKey] = val;
        presentKeys.push(canonicalKey);
        dynamicKeys.push(canonicalKey);
      }
    }
  }

  return { data, presentKeys, dynamicKeys };
}

async function deriveAesGcmKey(password: string, salt: Uint8Array, iterations: number, usage: KeyUsage[]): Promise<CryptoKey> {
  if (typeof globalThis.crypto === 'undefined' || !globalThis.crypto.subtle) {
    throw new Error('WEBCRYPTO_REQUIRED_FOR_AES_GCM');
  }
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function exportBackupV2(options?: { password?: string }): Promise<{
  jsonText: string;
  manifest: BackupManifestV2;
  checksum: string;
  sizeBytes: number;
  encrypted: boolean;
}> {
  const tenantId = getActiveTenantId();
  const exportedAt = new Date().toISOString();
  const { data, presentKeys, dynamicKeys } = collectAllBackupStorageKeys(tenantId);
  const { counts, financialSums } = computeCountsAndSumsFromDataMap(data);

  const unsignedManifest: Omit<BackupManifestV2, 'checksum'> = {
    appName: 'PathoLab Pro',
    schemaVersion: '2.0',
    appVersion: APP_VERSION,
    exportedAt,
    tenantId,
    checksumAlg: 'SHA-256',
    meta: {
      totalKeys: presentKeys.length,
      presentKeys,
      dynamicKeys,
      counts,
      financialSums,
    },
    data,
  };

  const checksum = computeCanonicalManifestChecksum(unsignedManifest);
  const manifest: BackupManifestV2 = {
    ...unsignedManifest,
    checksum,
  };

  const password = options?.password?.trim() || '';
  if (password.length > 0) {
    const salt = generateRandomBytes(16);
    const iv = generateRandomBytes(12);
    const key = await deriveAesGcmKey(password, salt, BACKUP_PBKDF2_ITERATIONS, ['encrypt']);
    const plaintextBytes = new TextEncoder().encode(JSON.stringify(manifest));
    const encryptedBuf = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      plaintextBytes as BufferSource
    );

    const envelope: EncryptedBackupEnvelopeV2 = {
      appName: 'PathoLab Pro',
      schemaVersion: '2.0',
      encrypted: true,
      kdf: {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: BACKUP_PBKDF2_ITERATIONS,
        saltB64: bytesToBase64(salt),
      },
      cipher: {
        name: 'AES-256-GCM',
        ivB64: bytesToBase64(iv),
      },
      checksum,
      createdAt: exportedAt,
      payloadB64: bytesToBase64(new Uint8Array(encryptedBuf)),
    };
    const jsonText = JSON.stringify(envelope, null, 2);
    return {
      jsonText,
      manifest,
      checksum,
      sizeBytes: jsonText.length,
      encrypted: true,
    };
  }

  const jsonText = JSON.stringify(manifest, null, 2);
  return {
    jsonText,
    manifest,
    checksum,
    sizeBytes: jsonText.length,
    encrypted: false,
  };
}

function buildManifestFromLegacyObject(
  legacyObj: Record<string, any>,
  normalizeReportFn?: (raw: any, idx: number) => any
): BackupManifestV2 {
  const data: Record<string, string> = {};
  if (legacyObj.settings && typeof legacyObj.settings === 'object') {
    data[BASE_STORAGE_KEYS.SETTINGS] = JSON.stringify(legacyObj.settings);
  }
  if (Array.isArray(legacyObj.tests)) {
    data[BASE_STORAGE_KEYS.TESTS] = JSON.stringify(legacyObj.tests);
  }
  if (Array.isArray(legacyObj.reports)) {
    const normalizedReports = normalizeReportFn
      ? legacyObj.reports.map((r: any, idx: number) => normalizeReportFn(r, idx))
      : legacyObj.reports;
    data[BASE_STORAGE_KEYS.REPORTS] = JSON.stringify(normalizedReports);
  }
  if (Array.isArray(legacyObj.invoices)) {
    data[BASE_STORAGE_KEYS.INVOICES] = JSON.stringify(legacyObj.invoices);
  }
  if (Array.isArray(legacyObj.inventory)) {
    data[BASE_STORAGE_KEYS.INVENTORY] = JSON.stringify(legacyObj.inventory);
  }
  if (Array.isArray(legacyObj.doctors)) {
    data[BASE_STORAGE_KEYS.DOCTOR_PROFILES] = JSON.stringify(legacyObj.doctors);
    const derivedNames = Array.isArray(legacyObj.doctorNames)
      ? legacyObj.doctorNames
      : legacyObj.doctors
          .filter((d: any) => d && d.active !== false && typeof d.name === 'string' && d.name.trim())
          .map((d: any) => d.name.trim());
    data[BASE_STORAGE_KEYS.DOCTORS] = JSON.stringify(derivedNames);
  }
  if (Array.isArray(legacyObj.doctorNames) && !data[BASE_STORAGE_KEYS.DOCTORS]) {
    data[BASE_STORAGE_KEYS.DOCTORS] = JSON.stringify(legacyObj.doctorNames);
  }
  if (Array.isArray(legacyObj.doctorPayments)) {
    data[BASE_STORAGE_KEYS.DOCTOR_PAYMENTS] = JSON.stringify(legacyObj.doctorPayments);
  }
  if (Array.isArray(legacyObj.profiles)) {
    data[BASE_STORAGE_KEYS.PROFILES] = JSON.stringify(legacyObj.profiles);
  }

  const presentKeys = Object.keys(data);
  const { counts, financialSums } = computeCountsAndSumsFromDataMap(data);
  const unsignedManifest: Omit<BackupManifestV2, 'checksum'> = {
    appName: 'PathoLab Pro',
    schemaVersion: '2.0',
    appVersion: String(legacyObj.version || '2.7'),
    exportedAt: String(legacyObj.exportedAt || legacyObj.timestamp || new Date().toISOString()),
    tenantId: 'default',
    checksumAlg: 'SHA-256',
    meta: {
      totalKeys: presentKeys.length,
      presentKeys,
      dynamicKeys: [],
      counts,
      financialSums,
    },
    data,
  };
  return {
    ...unsignedManifest,
    checksum: computeCanonicalManifestChecksum(unsignedManifest),
  };
}

export async function inspectBackupPayloadV2(
  jsonText: string,
  options?: { password?: string; normalizeReportFn?: (raw: any, idx: number) => any }
): Promise<InspectedBackupV2> {
  let parsed: any;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('INVALID_BACKUP_JSON');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_BACKUP_SCHEMA');
  }

  const currentTenant = getActiveTenantId();
  const warnings: string[] = [];

  // 1. v2.0 Encrypted (PBKDF2 + AES-256-GCM)
  if (parsed.schemaVersion === '2.0' && parsed.encrypted === true && parsed.payloadB64) {
    const password = options?.password?.trim() || '';
    if (!password) {
      throw new Error('PASSWORD_REQUIRED');
    }
    if (parsed.cipher?.name !== 'AES-256-GCM' || parsed.kdf?.name !== 'PBKDF2') {
      throw new Error('UNSUPPORTED_ENCRYPTION_SCHEME');
    }

    let decryptedManifestText = '';
    try {
      const salt = base64ToBytes(parsed.kdf.saltB64);
      const iv = base64ToBytes(parsed.cipher.ivB64);
      const ciphertext = base64ToBytes(parsed.payloadB64);
      const iterations = Math.max(1000, Number(parsed.kdf.iterations) || BACKUP_PBKDF2_ITERATIONS);
      const key = await deriveAesGcmKey(password, salt, iterations, ['decrypt']);
      const plainBuf = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        ciphertext as BufferSource
      );
      decryptedManifestText = new TextDecoder().decode(plainBuf);
    } catch {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }

    let manifest: BackupManifestV2;
    try {
      manifest = JSON.parse(decryptedManifestText);
    } catch {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }

    if (!manifest || manifest.schemaVersion !== '2.0' || !manifest.data || typeof manifest.data !== 'object') {
      throw new Error('INVALID_BACKUP_SCHEMA');
    }

    const { checksum: providedChecksum, ...unsignedPart } = manifest;
    const expectedChecksum = computeCanonicalManifestChecksum(unsignedPart);
    if (!providedChecksum || !timingSafeEqualHex(providedChecksum, expectedChecksum)) {
      throw new Error('CHECKSUM_MISMATCH');
    }
    if (parsed.checksum && !timingSafeEqualHex(parsed.checksum, expectedChecksum)) {
      throw new Error('CHECKSUM_MISMATCH');
    }

    const missingBaseKeys = Object.values(BASE_STORAGE_KEYS).filter((k) => !(k in manifest.data));
    const crossTenantMismatch = Boolean(manifest.tenantId && manifest.tenantId !== currentTenant);
    if (crossTenantMismatch) {
      warnings.push(
        `बॅकअप Tenant ID "${manifest.tenantId}" सध्याच्या लॅब Tenant "${currentTenant}" पेक्षा वेगळा आहे.`
      );
    }

    return {
      sourceFormat: 'v2.0-encrypted',
      manifest,
      isPartialLegacy: false,
      missingBaseKeys,
      warnings,
      crossTenantMismatch,
    };
  }

  // 2. Legacy v2.9 OFFLINE-XOR-B64 (Read-only backward compatibility)
  if (parsed.encrypted === true && parsed.algorithm === 'OFFLINE-XOR-B64' && parsed.payload) {
    const password = options?.password?.trim() || '';
    if (!password) {
      throw new Error('PASSWORD_REQUIRED');
    }
    let decoded = '';
    try {
      const keyBytes = new TextEncoder().encode(password);
      const binBytes = base64ToBytes(parsed.payload);
      const dec = new Uint8Array(binBytes.length);
      for (let i = 0; i < binBytes.length; i++) {
        dec[i] = binBytes[i] ^ keyBytes[i % keyBytes.length];
      }
      decoded = new TextDecoder().decode(dec);
    } catch {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }

    if (parsed.checksum && fnv1aChecksumLegacy(decoded) !== parsed.checksum) {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }

    let innerLegacy: any;
    try {
      innerLegacy = JSON.parse(decoded);
    } catch {
      throw new Error('INVALID_PASSWORD_OR_CORRUPT');
    }
    const manifest = buildManifestFromLegacyObject(innerLegacy, options?.normalizeReportFn);
    const missingBaseKeys = Object.values(BASE_STORAGE_KEYS).filter((k) => !(k in manifest.data));
    warnings.push(
      `हा जुना v2.9-XOR बॅकअप आहे (${manifest.meta.totalKeys} स्टोअर्स). उर्वरित ${missingBaseKeys.length} स्टोअर्स सुरक्षितपणे कायम ठेवले जातील.`
    );
    return {
      sourceFormat: 'legacy-2.9-xor',
      manifest,
      isPartialLegacy: true,
      missingBaseKeys,
      warnings,
      crossTenantMismatch: false,
    };
  }

  // 3. v2.0 Plain Manifest
  if (parsed.schemaVersion === '2.0' && parsed.data && typeof parsed.data === 'object') {
    const manifest = parsed as BackupManifestV2;
    const { checksum: providedChecksum, ...unsignedPart } = manifest;
    const expectedChecksum = computeCanonicalManifestChecksum(unsignedPart);
    if (!providedChecksum || !timingSafeEqualHex(providedChecksum, expectedChecksum)) {
      throw new Error('CHECKSUM_MISMATCH');
    }
    const missingBaseKeys = Object.values(BASE_STORAGE_KEYS).filter((k) => !(k in manifest.data));
    const crossTenantMismatch = Boolean(manifest.tenantId && manifest.tenantId !== currentTenant);
    if (crossTenantMismatch) {
      warnings.push(
        `बॅकअप Tenant ID "${manifest.tenantId}" सध्याच्या लॅब Tenant "${currentTenant}" पेक्षा वेगळा आहे.`
      );
    }
    return {
      sourceFormat: 'v2.0-plain',
      manifest,
      isPartialLegacy: false,
      missingBaseKeys,
      warnings,
      crossTenantMismatch,
    };
  }

  // 4. Legacy v2.7 / v2.9 Plain JSON
  const hasSettings = parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings);
  const hasTests = Array.isArray(parsed.tests);
  const hasReports = Array.isArray(parsed.reports);
  if (hasSettings || hasTests || hasReports) {
    const manifest = buildManifestFromLegacyObject(parsed, options?.normalizeReportFn);
    const hasExtendedKeys = Array.isArray(parsed.invoices) || Array.isArray(parsed.inventory) || Array.isArray(parsed.doctors);
    const missingBaseKeys = Object.values(BASE_STORAGE_KEYS).filter((k) => !(k in manifest.data));
    warnings.push(
      `हा जुना ${hasExtendedKeys ? 'v2.9' : 'v2.7'} फॉरमॅट बॅकअप आहे (${manifest.meta.totalKeys} स्टोअर्स). विद्यमान अन्य डेटा पुसला जाणार नाही.`
    );
    return {
      sourceFormat: hasExtendedKeys ? 'legacy-2.9-plain' : 'legacy-2.7-plain',
      manifest,
      isPartialLegacy: true,
      missingBaseKeys,
      warnings,
      crossTenantMismatch: false,
    };
  }

  throw new Error('INVALID_BACKUP_SCHEMA');
}

function captureCurrentFullSnapshot(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return snapshot;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key !== RESTORE_WAL_KEY && key !== PRE_RESTORE_FALLBACK_KEY) {
      const val = localStorage.getItem(key);
      if (val !== null) snapshot[key] = val;
    }
  }
  return snapshot;
}

function restoreFullSnapshotToLocalStorage(snapshot: Record<string, string>): string[] {
  if (typeof localStorage === 'undefined') return [];
  const keysToClear: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (
      key &&
      key !== RESTORE_WAL_KEY &&
      key !== PRE_RESTORE_FALLBACK_KEY &&
      !key.startsWith('patholab_corrupt_quarantine_') &&
      !(key in snapshot)
    ) {
      keysToClear.push(key);
    }
  }
  keysToClear.forEach((k) => localStorage.removeItem(k));
  const restored: string[] = [];
  Object.entries(snapshot).forEach(([k, v]) => {
    localStorage.setItem(k, v);
    restored.push(k);
  });
  return restored;
}

export async function atomicRestoreFromBackup(
  jsonText: string,
  options?: {
    password?: string;
    normalizeReportFn?: (raw: any, idx: number) => any;
    targetTenantId?: string;
    onSuccessAudit?: (summary: AtomicRestoreResult) => void;
    _testFailAfterWriteCount?: number;
  }
): Promise<AtomicRestoreResult> {
  // Step 1: Parse, decrypt (if encrypted) & verify SHA-256 strictly in memory
  const inspected = await inspectBackupPayloadV2(jsonText, {
    password: options?.password,
    normalizeReportFn: options?.normalizeReportFn,
  });

  // Step 2: Validate schema, collection types & integrity rules before touching storage
  const { manifest, isPartialLegacy, sourceFormat, warnings } = inspected;
  const targetTenant = options?.targetTenantId || getActiveTenantId();

  if (manifest.data[BASE_STORAGE_KEYS.TESTS] && !Array.isArray(safeJsonParseArrayOrNull(manifest.data[BASE_STORAGE_KEYS.TESTS]))) {
    throw new Error('INVALID_BACKUP_COLLECTION:tests');
  }
  if (manifest.data[BASE_STORAGE_KEYS.REPORTS] && !Array.isArray(safeJsonParseArrayOrNull(manifest.data[BASE_STORAGE_KEYS.REPORTS]))) {
    throw new Error('INVALID_BACKUP_COLLECTION:reports');
  }
  if (manifest.data[BASE_STORAGE_KEYS.USER_ACCOUNTS]) {
    const users = safeJsonParseArrayOrNull(manifest.data[BASE_STORAGE_KEYS.USER_ACCOUNTS]);
    if (!Array.isArray(users) || !users.some((u: any) => u && u.active !== false)) {
      throw new Error('NO_ACTIVE_USER_IN_BACKUP');
    }
  }

  // Step 3: Snapshot ALL current keys + write Crash-Recovery WAL flag
  const preRestoreSnapshot = captureCurrentFullSnapshot();
  const snapshotSerialized = JSON.stringify(preRestoreSnapshot);
  await putShadowKey(PRE_RESTORE_IDB_KEY, snapshotSerialized);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(PRE_RESTORE_FALLBACK_KEY, snapshotSerialized);
    } catch {
      // If quota tight, IDB holds the snapshot; continue cleanly
    }
    localStorage.setItem(
      RESTORE_WAL_KEY,
      JSON.stringify({
        startedAt: new Date().toISOString(),
        targetChecksum: manifest.checksum,
        sourceFormat,
      })
    );
  }

  const restoredKeys: string[] = [];
  const preservedUntouchedKeys: string[] = [];

  try {
    // Step 4: Write keys sequentially
    const entries = Object.entries(manifest.data);

    // Build exact localStorage key map
    const mappedWrites: Array<{ storageKey: string; canonicalKey: string; value: string }> = [];
    for (const [canonicalKey, value] of entries) {
      if (typeof value !== 'string') continue;
      let storageKey = canonicalKey;
      const isBaseKey = (Object.values(BASE_STORAGE_KEYS) as string[]).includes(canonicalKey);
      if (isBaseKey) {
        storageKey = resolveTenantStorageKey(canonicalKey, targetTenant);
      } else if (canonicalKey.startsWith(BASE_STORAGE_KEYS.RECEIPT_COUNTER + '_')) {
        const suffix = canonicalKey.slice(BASE_STORAGE_KEYS.RECEIPT_COUNTER.length + 1);
        storageKey = resolveTenantStorageKey(BASE_STORAGE_KEYS.RECEIPT_COUNTER, targetTenant) + '_' + suffix;
      }
      mappedWrites.push({ storageKey, canonicalKey, value });
    }

    if (typeof localStorage !== 'undefined') {
      if (!isPartialLegacy) {
        // For full v2.0 restore, preserve untouched dynamic/unrelated keys? Actually clear base keys not in v2.0 backup so deleted stores stay deleted cleanly
        Object.values(BASE_STORAGE_KEYS).forEach((baseKey) => {
          if (!(baseKey in manifest.data)) {
            localStorage.removeItem(resolveTenantStorageKey(baseKey, targetTenant));
          }
        });
      } else {
        Object.values(BASE_STORAGE_KEYS).forEach((baseKey) => {
          if (!(baseKey in manifest.data)) {
            const existing = localStorage.getItem(resolveTenantStorageKey(baseKey, targetTenant));
            if (existing !== null) preservedUntouchedKeys.push(baseKey);
          }
        });
      }

      for (let i = 0; i < mappedWrites.length; i++) {
        if (options?._testFailAfterWriteCount !== undefined && i >= options._testFailAfterWriteCount) {
          throw new Error('SIMULATED_MID_RESTORE_FAILURE');
        }
        const item = mappedWrites[i];
        localStorage.setItem(item.storageKey, item.value);
        restoredKeys.push(item.canonicalKey);
      }
      localStorage.setItem(STORE_INITIALIZED_KEY, '1');
    }

    // Step 5: Verify written counts & financial sums read back accurately from localStorage
    if (typeof localStorage !== 'undefined') {
      const readBackMap: Record<string, string> = {};
      for (const item of mappedWrites) {
        const actual = localStorage.getItem(item.storageKey);
        if (actual !== item.value) {
          throw new Error(`VERIFY_WRITE_MISMATCH:${item.canonicalKey}`);
        }
        readBackMap[item.canonicalKey] = actual;
      }
      const verified = computeCountsAndSumsFromDataMap(readBackMap);
      if (
        verified.counts.reports !== manifest.meta.counts.reports ||
        verified.financialSums.totalReportNet !== manifest.meta.financialSums.totalReportNet ||
        verified.financialSums.totalInvoiceNet !== manifest.meta.financialSums.totalInvoiceNet
      ) {
        throw new Error('VERIFY_TOTALS_MISMATCH');
      }
    }

    // Success: clear WAL & fallback snapshot, sync shadow vault
    await syncAllToShadowVault();
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RESTORE_WAL_KEY);
      localStorage.removeItem(PRE_RESTORE_FALLBACK_KEY);
    }
    await deleteShadowKey(PRE_RESTORE_IDB_KEY);

    const summary: AtomicRestoreResult = {
      ok: true,
      sourceFormat,
      restoredKeys,
      preservedUntouchedKeys,
      counts: manifest.meta.counts,
      financialSums: manifest.meta.financialSums,
      warnings,
    };
    options?.onSuccessAudit?.(summary);
    return summary;
  } catch (err) {
    // Immediate atomic rollback from Step 3 snapshot
    restoreFullSnapshotToLocalStorage(preRestoreSnapshot);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(RESTORE_WAL_KEY);
      localStorage.removeItem(PRE_RESTORE_FALLBACK_KEY);
    }
    await deleteShadowKey(PRE_RESTORE_IDB_KEY);
    const reason = err instanceof Error ? err.message : 'Restore failed';
    throw new Error(`ATOMIC_RESTORE_ROLLED_BACK:${reason}`);
  }
}

function safeJsonParseArrayOrNull(raw: string): any[] | null {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function recoverInterruptedRestoreIfNeeded(): Promise<{
  recovered: boolean;
  restoredKeyCount: number;
}> {
  try {
    if (typeof localStorage === 'undefined') {
      return { recovered: false, restoredKeyCount: 0 };
    }
    const wal = localStorage.getItem(RESTORE_WAL_KEY);
    if (!wal) {
      return { recovered: false, restoredKeyCount: 0 };
    }
    const snapshotRaw =
      (await getShadowKey(PRE_RESTORE_IDB_KEY)) || localStorage.getItem(PRE_RESTORE_FALLBACK_KEY);
    if (!snapshotRaw) {
      localStorage.removeItem(RESTORE_WAL_KEY);
      return { recovered: false, restoredKeyCount: 0 };
    }
    const snapshot = JSON.parse(snapshotRaw) as Record<string, string>;
    const restored = restoreFullSnapshotToLocalStorage(snapshot);
    localStorage.removeItem(RESTORE_WAL_KEY);
    localStorage.removeItem(PRE_RESTORE_FALLBACK_KEY);
    await deleteShadowKey(PRE_RESTORE_IDB_KEY);
    await syncAllToShadowVault();
    return { recovered: true, restoredKeyCount: restored.length };
  } catch {
    return { recovered: false, restoredKeyCount: 0 };
  }
}
