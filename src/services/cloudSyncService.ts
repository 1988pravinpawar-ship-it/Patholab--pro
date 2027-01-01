import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  limit,
  serverTimestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType, isQuotaExceededError } from '../lib/firebase';
import {
  LabSettings,
  PatientLabReport,
  LabInvoice,
  DoctorProfile,
  DoctorPayment,
  ExpenseEntry,
  ReagentItem,
  TestParameter,
  ProfilePackage,
  PrintPageSettings,
  BillPageSetup,
  SignatoryMasterItem,
} from '../types/pathology';

export type SyncEntityType =
  | 'report'
  | 'invoice'
  | 'doctor'
  | 'doctorPayment'
  | 'expense'
  | 'inventory'
  | 'test'
  | 'profile';

export type SyncCollectionName =
  | 'reports'
  | 'invoices'
  | 'doctors'
  | 'doctorPayments'
  | 'expenses'
  | 'inventory'
  | 'tests'
  | 'profiles';

export interface CloudSyncMetaKeyMap {
  settings: LabSettings;
  printPageSettings: PrintPageSettings;
  billPageSettings: BillPageSetup;
  signatories: SignatoryMasterItem[];
}

export interface SyncStatusState {
  phase: 'idle' | 'connecting' | 'syncing' | 'live' | 'offline' | 'error' | 'quota';
  lastSyncedAt: string | null;
  errorMessage: string | null;
  counts: {
    reports: number;
    invoices: number;
    doctors: number;
    tests: number;
  };
}

const COLLECTION_TO_ENTITY: Record<SyncCollectionName, SyncEntityType> = {
  reports: 'report',
  invoices: 'invoice',
  doctors: 'doctor',
  doctorPayments: 'doctorPayment',
  expenses: 'expense',
  inventory: 'inventory',
  tests: 'test',
  profiles: 'profile',
};

const COLLECTION_LIMITS: Record<SyncCollectionName, number> = {
  reports: 400,
  invoices: 400,
  doctors: 250,
  doctorPayments: 400,
  expenses: 400,
  inventory: 250,
  tests: 500,
  profiles: 200,
};

const DEVICE_ID_KEY = 'patholab_cloud_device_id_v1';

export function getCloudDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{4,48}$/.test(existing)) return existing;
    const created = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev_mem_${Date.now().toString(36)}`;
  }
}

function stableHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Guarantees every Firestore document ID satisfies:
 * ^[a-zA-Z0-9_\-]+$ with length 1..128 (never fails isValidId rule).
 */
export function sanitizeFirestoreDocId(rawId: string): string {
  const original = String(rawId || 'item').trim() || 'item';
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(original)) {
    return original;
  }
  const cleaned = original.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const hash = stableHash(original);
  const base = (cleaned || 'rec').slice(0, 110);
  return `${base}_${hash}`;
}

/**
 * Recursively strips undefined, functions, symbols, NaN/Infinity, and oversized
 * base64 data URLs so documents stay valid native Firestore Maps well under 1MB.
 */
export function sanitizeForFirestore<T>(value: T, depth = 0): T {
  if (depth > 12) return null as unknown as T;
  if (value === null || value === undefined) return null as unknown as T;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value === 'string') {
    // Strip massive embedded image blobs from cloud copy (local device keeps full image)
    if (value.startsWith('data:image/') && value.length > 120_000) {
      return '' as unknown as T;
    }
    if (value.length > 90_000) {
      return value.slice(0, 90_000) as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 2000)
      .filter((item) => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map((item) => sanitizeForFirestore(item, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      if (!k) continue;
      out[k] = sanitizeForFirestore(v, depth + 1);
    }
    return out as T;
  }
  return null as unknown as T;
}

export function extractRecordTimestampMs(item: unknown): number {
  if (!item || typeof item !== 'object') return 0;
  const obj = item as Record<string, unknown>;
  for (const field of ['updatedAt', 'createdAt', 'billDate', 'paymentDate', 'date']) {
    const raw = obj[field];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
    if (typeof raw === 'string' && raw.trim()) {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 0;
}

export function computeRecordFingerprint(item: unknown): string {
  try {
    return stableHash(JSON.stringify(sanitizeForFirestore(item)));
  } catch {
    return String(Date.now());
  }
}

export async function ensureLabWorkspace(user: User, labName: string): Promise<void> {
  const labId = user.uid;
  const path = `labs/${labId}`;
  const ref = doc(db, 'labs', labId);
  const safeLabName = (labName || 'Pathology Laboratory').trim().slice(0, 160) || 'Pathology Laboratory';
  const safeEmail = (user.email || 'owner@lab.local').trim().slice(0, 254);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: labId,
        ownerEmail: safeEmail,
        labName: safeLabName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      if (existingData.labName !== safeLabName || existingData.ownerEmail !== safeEmail) {
        await updateDoc(ref, {
          labName: safeLabName,
          ownerEmail: safeEmail,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    if (isQuotaExceededError(error)) throw error;
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertCloudRecord(params: {
  user: User;
  collectionName: SyncCollectionName;
  rawId: string;
  data: unknown;
  deleted?: boolean;
  knownExists?: boolean;
  updatedAtMs?: number;
}): Promise<{ docId: string; updatedAtMs: number; fingerprint: string }> {
  const { user, collectionName, rawId, data, deleted = false, knownExists, updatedAtMs } = params;
  const labId = user.uid;
  const docId = sanitizeFirestoreDocId(rawId);
  const entityType = COLLECTION_TO_ENTITY[collectionName];
  const path = `labs/${labId}/${collectionName}/${docId}`;
  const ref = doc(db, 'labs', labId, collectionName, docId);
  const deviceId = getCloudDeviceId().slice(0, 64);
  const cleanData = sanitizeForFirestore((data && typeof data === 'object' ? data : {}) as Record<string, unknown>);
  const tsMs = typeof updatedAtMs === 'number' && updatedAtMs > 0 ? updatedAtMs : Date.now();
  const fingerprint = computeRecordFingerprint(cleanData);

  try {
    let exists = Boolean(knownExists);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }
    if (!exists) {
      try {
        await setDoc(ref, {
          ownerId: labId,
          recordId: docId,
          entityType,
          deleted: Boolean(deleted),
          updatedAtMs: tsMs,
          updatedByDevice: deviceId,
          data: cleanData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        if (isQuotaExceededError(createErr)) throw createErr;
        // Another device may have created this exact record moments earlier: retry as update without touching createdAt
        const recheck = await getDoc(ref);
        if (!recheck.exists()) throw createErr;
        await updateDoc(ref, {
          deleted: Boolean(deleted),
          updatedAtMs: tsMs,
          updatedByDevice: deviceId,
          data: cleanData,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await updateDoc(ref, {
        deleted: Boolean(deleted),
        updatedAtMs: tsMs,
        updatedByDevice: deviceId,
        data: cleanData,
        updatedAt: serverTimestamp(),
      });
    }
    return { docId, updatedAtMs: tsMs, fingerprint };
  } catch (error) {
    if (isQuotaExceededError(error)) throw error;
    handleFirestoreError(error, knownExists ? OperationType.UPDATE : OperationType.WRITE, path);
  }
}

export async function upsertCloudMeta<K extends keyof CloudSyncMetaKeyMap>(params: {
  user: User;
  metaKey: K;
  data: CloudSyncMetaKeyMap[K];
  knownExists?: boolean;
}): Promise<{ fingerprint: string; updatedAtMs: number }> {
  const { user, metaKey, data, knownExists } = params;
  const labId = user.uid;
  const path = `labs/${labId}/meta/${metaKey}`;
  const ref = doc(db, 'labs', labId, 'meta', metaKey);
  const deviceId = getCloudDeviceId().slice(0, 64);
  const tsMs = Date.now();
  // Wrap arrays (e.g. signatories) inside a native Firestore map `{ items: [...] }`
  const mapPayload = Array.isArray(data)
    ? { items: sanitizeForFirestore(data) }
    : sanitizeForFirestore(data as unknown as Record<string, unknown>);
  const fingerprint = computeRecordFingerprint(mapPayload);

  try {
    let exists = Boolean(knownExists);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
    }
    if (!exists) {
      try {
        await setDoc(ref, {
          ownerId: labId,
          metaKey,
          updatedAtMs: tsMs,
          updatedByDevice: deviceId,
          data: mapPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        if (isQuotaExceededError(createErr)) throw createErr;
        const recheck = await getDoc(ref);
        if (!recheck.exists()) throw createErr;
        await updateDoc(ref, {
          updatedAtMs: tsMs,
          updatedByDevice: deviceId,
          data: mapPayload,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      await updateDoc(ref, {
        updatedAtMs: tsMs,
        updatedByDevice: deviceId,
        data: mapPayload,
        updatedAt: serverTimestamp(),
      });
    }
    return { fingerprint, updatedAtMs: tsMs };
  } catch (error) {
    if (isQuotaExceededError(error)) throw error;
    handleFirestoreError(error, knownExists ? OperationType.UPDATE : OperationType.WRITE, path);
  }
}

export interface RemoteRecordItem<T> {
  docId: string;
  rawId: string;
  deleted: boolean;
  updatedAtMs: number;
  updatedByDevice: string;
  data: T;
}

export function subscribeToSyncCollection<T extends { id?: string }>(params: {
  user: User;
  collectionName: SyncCollectionName;
  onUpdate: (items: RemoteRecordItem<T>[]) => void;
  onError: (err: unknown) => void;
}): Unsubscribe {
  const { user, collectionName, onUpdate, onError } = params;
  const labId = user.uid;
  const path = `labs/${labId}/${collectionName}`;
  const q = query(
    collection(db, 'labs', labId, collectionName),
    where('ownerId', '==', labId),
    limit(COLLECTION_LIMITS[collectionName])
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: RemoteRecordItem<T>[] = [];
      snapshot.forEach((docSnap) => {
        const raw = docSnap.data();
        const payload = (raw.data || {}) as T;
        const rawId = typeof payload.id === 'string' && payload.id ? payload.id : docSnap.id;
        items.push({
          docId: docSnap.id,
          rawId,
          deleted: Boolean(raw.deleted),
          updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0,
          updatedByDevice: typeof raw.updatedByDevice === 'string' ? raw.updatedByDevice : '',
          data: payload,
        });
      });
      onUpdate(items);
    },
    (error) => {
      if (isQuotaExceededError(error)) {
        onError(error);
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeToMetaCollection(params: {
  user: User;
  onUpdate: (meta: Partial<{
    settings: LabSettings;
    printPageSettings: PrintPageSettings;
    billPageSettings: BillPageSetup;
    signatories: SignatoryMasterItem[];
  }>, metaTimestamps: Record<string, number>, existingKeys: Set<string>) => void;
  onError: (err: unknown) => void;
}): Unsubscribe {
  const { user, onUpdate, onError } = params;
  const labId = user.uid;
  const path = `labs/${labId}/meta`;
  const q = query(
    collection(db, 'labs', labId, 'meta'),
    where('ownerId', '==', labId),
    limit(10)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const meta: Partial<{
        settings: LabSettings;
        printPageSettings: PrintPageSettings;
        billPageSettings: BillPageSetup;
        signatories: SignatoryMasterItem[];
      }> = {};
      const metaTimestamps: Record<string, number> = {};
      const existingKeys = new Set<string>();

      snapshot.forEach((docSnap) => {
        const raw = docSnap.data();
        const key = docSnap.id;
        existingKeys.add(key);
        metaTimestamps[key] = typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0;
        if (key === 'settings' && raw.data) {
          meta.settings = raw.data as LabSettings;
        } else if (key === 'printPageSettings' && raw.data) {
          meta.printPageSettings = raw.data as PrintPageSettings;
        } else if (key === 'billPageSettings' && raw.data) {
          meta.billPageSettings = raw.data as BillPageSetup;
        } else if (key === 'signatories' && raw.data && Array.isArray((raw.data as { items?: unknown[] }).items)) {
          meta.signatories = (raw.data as { items: SignatoryMasterItem[] }).items;
        }
      });

      onUpdate(meta, metaTimestamps, existingKeys);
    },
    (error) => {
      if (isQuotaExceededError(error)) {
        onError(error);
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

/**
 * Fetches existing docs once during initial login to safely merge local & cloud records
 * without deleting ANY patient, invoice, doctor, or setting from either device!
 */
export async function fetchCollectionOnce<T extends { id?: string }>(
  user: User,
  collectionName: SyncCollectionName
): Promise<Map<string, RemoteRecordItem<T>>> {
  const labId = user.uid;
  const path = `labs/${labId}/${collectionName}`;
  const out = new Map<string, RemoteRecordItem<T>>();
  try {
    const q = query(
      collection(db, 'labs', labId, collectionName),
      where('ownerId', '==', labId),
      limit(COLLECTION_LIMITS[collectionName])
    );
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const raw = docSnap.data();
      const payload = (raw.data || {}) as T;
      const rawId = typeof payload.id === 'string' && payload.id ? payload.id : docSnap.id;
      out.set(docSnap.id, {
        docId: docSnap.id,
        rawId,
        deleted: Boolean(raw.deleted),
        updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0,
        updatedByDevice: typeof raw.updatedByDevice === 'string' ? raw.updatedByDevice : '',
        data: payload,
      });
    });
    return out;
  } catch (error) {
    if (isQuotaExceededError(error)) throw error;
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllMetaOnce(user: User): Promise<Set<string>> {
  const labId = user.uid;
  const path = `labs/${labId}/meta`;
  const existing = new Set<string>();
  try {
    const q = query(collection(db, 'labs', labId, 'meta'), where('ownerId', '==', labId), limit(10));
    const snap = await getDocs(q);
    snap.forEach((d) => existing.add(d.id));
    return existing;
  } catch (error) {
    if (isQuotaExceededError(error)) throw error;
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export type SyncEntityTypesMap = {
  reports: PatientLabReport;
  invoices: LabInvoice;
  doctors: DoctorProfile;
  doctorPayments: DoctorPayment;
  expenses: ExpenseEntry;
  inventory: ReagentItem;
  tests: TestParameter;
  profiles: ProfilePackage;
};

/**
 * Merges a remote snapshot list into a local array by record ID, preserving
 * any local-only records that haven't finished uploading yet (zero data loss!).
 */
export function mergeLocalAndRemoteRecords<T extends { id: string }>(
  localList: T[],
  remoteItems: RemoteRecordItem<T>[],
  knownRemoteIds: Set<string>,
  deletedDocIds: Set<string>
): { merged: T[]; changed: boolean } {
  const byDocId = new Map<string, T>();
  const order: string[] = [];

  for (const item of localList) {
    const docId = sanitizeFirestoreDocId(item.id);
    if (!byDocId.has(docId)) {
      order.push(docId);
    }
    byDocId.set(docId, item);
  }

  let changed = false;

  for (const rem of remoteItems) {
    knownRemoteIds.add(rem.docId);
    if (rem.deleted) {
      deletedDocIds.add(rem.docId);
      if (byDocId.has(rem.docId)) {
        byDocId.delete(rem.docId);
        changed = true;
      }
      continue;
    }

    deletedDocIds.delete(rem.docId);
    const localItem = byDocId.get(rem.docId);
    if (!localItem) {
      byDocId.set(rem.docId, rem.data);
      order.push(rem.docId);
      changed = true;
      continue;
    }

    const localFp = computeRecordFingerprint(localItem);
    const remoteFp = computeRecordFingerprint(rem.data);
    if (localFp !== remoteFp) {
      const localTs = extractRecordTimestampMs(localItem);
      if (rem.updatedAtMs >= localTs) {
        byDocId.set(rem.docId, rem.data);
        changed = true;
      }
    }
  }

  if (!changed) {
    return { merged: localList, changed: false };
  }

  const merged: T[] = [];
  for (const id of order) {
    const item = byDocId.get(id);
    if (item) merged.push(item);
  }
  return { merged, changed: true };
}
