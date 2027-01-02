import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  User,
} from 'firebase/auth';
import { auth, googleProvider, isQuotaExceededError, getQuotaUpgradeUrl } from '../lib/firebase';
import {
  SyncCollectionName,
  SyncStatusState,
  ensureLabWorkspace,
  fetchCollectionOnce,
  fetchAllMetaOnce,
  upsertCloudRecord,
  upsertCloudMeta,
  subscribeToSyncCollection,
  subscribeToMetaCollection,
  mergeLocalAndRemoteRecords,
  sanitizeFirestoreDocId,
  computeRecordFingerprint,
  extractRecordTimestampMs,
} from '../services/cloudSyncService';
import {
  AccessLockPolicy,
  DEFAULT_OWNER_EMAIL,
  readCachedAccessPolicy,
  checkCloudAccessForUser,
  saveCloudAccessPolicy,
  isEmailAuthorizedForPolicy,
} from '../services/accessLockService';
import {
  getStoredSettings,
  saveSettings,
  getStoredTests,
  saveTests,
  getStoredReports,
  saveReports,
  getStoredInvoices,
  saveStoredInvoices,
  getStoredDoctorProfiles,
  saveStoredDoctorProfiles,
  getStoredDoctorPayments,
  saveStoredDoctorPayments,
  getStoredExpenses,
  saveStoredExpenses,
  getStoredInventory,
  saveStoredInventory,
  getStoredProfiles,
  saveStoredProfiles,
  getStoredPrintPageSettings,
  saveStoredPrintPageSettings,
  getStoredBillPageSettings,
  saveStoredBillPageSettings,
  getStoredSignatories,
  saveStoredSignatories,
} from '../utils/storage';
import {
  LabSettings,
  TestParameter,
  PatientLabReport,
  LabInvoice,
  DoctorProfile,
  DoctorPayment,
  ExpenseEntry,
  ReagentItem,
  ProfilePackage,
  PrintPageSettings,
  BillPageSetup,
  SignatoryMasterItem,
} from '../types/pathology';

export const CLOUD_SYNC_REMOTE_EVENT = 'patholab-cloud-remote-applied';

export interface RemoteAppliedPayload {
  collections: SyncCollectionName[];
  metaKeys: string[];
}

interface CloudSyncContextValue {
  authReady: boolean;
  user: User | null;
  status: SyncStatusState;
  quotaUpgradeUrl: string | null;
  accessPolicy: AccessLockPolicy;
  isAccessAllowed: boolean;
  isAccessChecking: boolean;
  canManageAccessPolicy: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithRedirectGoogle: () => Promise<void>;
  switchGoogleAccount: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  syncNow: () => Promise<void>;
  notifyLocalChange: () => void;
  updateAccessPolicy: (params: { lockEnabled: boolean; allowedEmail: string }) => Promise<AccessLockPolicy>;
}

const DEFAULT_STATUS: SyncStatusState = {
  phase: 'idle',
  lastSyncedAt: null,
  errorMessage: null,
  counts: { reports: 0, invoices: 0, doctors: 0, tests: 0 },
};

const DEFAULT_ACCESS_POLICY: AccessLockPolicy = {
  lockEnabled: false,
  allowedEmail: DEFAULT_OWNER_EMAIL,
  updatedAtMs: 0,
  source: 'default',
};

const CloudSyncContext = createContext<CloudSyncContextValue>({
  authReady: false,
  user: null,
  status: DEFAULT_STATUS,
  quotaUpgradeUrl: null,
  accessPolicy: DEFAULT_ACCESS_POLICY,
  isAccessAllowed: true,
  isAccessChecking: false,
  canManageAccessPolicy: false,
  signInWithGoogle: async () => {},
  signInWithRedirectGoogle: async () => {},
  switchGoogleAccount: async () => {},
  signOutCloud: async () => {},
  syncNow: async () => {},
  notifyLocalChange: () => {},
  updateAccessPolicy: async () => DEFAULT_ACCESS_POLICY,
});

export const useCloudSync = () => useContext(CloudSyncContext);

const ALL_COLLECTIONS: SyncCollectionName[] = [
  'reports',
  'invoices',
  'doctors',
  'doctorPayments',
  'expenses',
  'inventory',
  'tests',
  'profiles',
];

function readLocalCollection(name: SyncCollectionName): Array<{ id: string }> {
  switch (name) {
    case 'reports':
      return getStoredReports();
    case 'invoices':
      return getStoredInvoices();
    case 'doctors':
      return getStoredDoctorProfiles();
    case 'doctorPayments':
      return getStoredDoctorPayments();
    case 'expenses':
      return getStoredExpenses();
    case 'inventory':
      return getStoredInventory();
    case 'tests':
      return getStoredTests();
    case 'profiles':
      return getStoredProfiles();
  }
}

function writeLocalCollection(name: SyncCollectionName, items: Array<{ id: string }>): void {
  switch (name) {
    case 'reports':
      saveReports(items as PatientLabReport[]);
      break;
    case 'invoices':
      saveStoredInvoices(items as LabInvoice[]);
      break;
    case 'doctors':
      saveStoredDoctorProfiles(items as DoctorProfile[]);
      break;
    case 'doctorPayments':
      saveStoredDoctorPayments(items as DoctorPayment[]);
      break;
    case 'expenses':
      saveStoredExpenses(items as ExpenseEntry[]);
      break;
    case 'inventory':
      saveStoredInventory(items as ReagentItem[]);
      break;
    case 'tests':
      saveTests(items as TestParameter[]);
      break;
    case 'profiles':
      saveStoredProfiles(items as ProfilePackage[]);
      break;
  }
}

function dispatchRemoteApplied(collections: SyncCollectionName[], metaKeys: string[]) {
  try {
    window.dispatchEvent(
      new CustomEvent<RemoteAppliedPayload>(CLOUD_SYNC_REMOTE_EVENT, {
        detail: { collections, metaKeys },
      })
    );
  } catch {
    // non-fatal
  }
}

export const CloudSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<SyncStatusState>(DEFAULT_STATUS);
  const [quotaUpgradeUrl, setQuotaUpgradeUrl] = useState<string | null>(null);
  const [accessPolicy, setAccessPolicy] = useState<AccessLockPolicy>(() => readCachedAccessPolicy());
  const [isAccessAllowed, setIsAccessAllowed] = useState(() => !readCachedAccessPolicy().lockEnabled);
  const [isAccessChecking, setIsAccessChecking] = useState(false);
  const [canManageAccessPolicy, setCanManageAccessPolicy] = useState(false);

  const isApplyingRemoteRef = useRef(false);
  const isPushingRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const workspaceReadyUidRef = useRef<string | null>(null);
  const bootstrapCompleteUidRef = useRef<string | null>(null);

  const lastSyncedHashesRef = useRef<Record<SyncCollectionName, Map<string, string>>>({
    reports: new Map(),
    invoices: new Map(),
    doctors: new Map(),
    doctorPayments: new Map(),
    expenses: new Map(),
    inventory: new Map(),
    tests: new Map(),
    profiles: new Map(),
  });
  const knownRemoteIdsRef = useRef<Record<SyncCollectionName, Set<string>>>({
    reports: new Set(),
    invoices: new Set(),
    doctors: new Set(),
    doctorPayments: new Set(),
    expenses: new Set(),
    inventory: new Set(),
    tests: new Set(),
    profiles: new Set(),
  });
  const deletedDocIdsRef = useRef<Record<SyncCollectionName, Set<string>>>({
    reports: new Set(),
    invoices: new Set(),
    doctors: new Set(),
    doctorPayments: new Set(),
    expenses: new Set(),
    inventory: new Set(),
    tests: new Set(),
    profiles: new Set(),
  });
  const metaHashesRef = useRef<Record<string, string>>({});
  const metaKnownExistsRef = useRef<Set<string>>(new Set());
  const metaTimestampsRef = useRef<Record<string, number>>({});

  const resetCaches = useCallback(() => {
    ALL_COLLECTIONS.forEach((c) => {
      lastSyncedHashesRef.current[c].clear();
      knownRemoteIdsRef.current[c].clear();
      deletedDocIdsRef.current[c].clear();
    });
    metaHashesRef.current = {};
    metaKnownExistsRef.current.clear();
    metaTimestampsRef.current = {};
    workspaceReadyUidRef.current = null;
    bootstrapCompleteUidRef.current = null;
  }, []);

  const refreshCounts = useCallback(() => {
    setStatus((prev) => ({
      ...prev,
      counts: {
        reports: getStoredReports().length,
        invoices: getStoredInvoices().length,
        doctors: getStoredDoctorProfiles().length,
        tests: getStoredTests().length,
      },
    }));
  }, []);

  const handleSyncError = useCallback((err: unknown) => {
    if (isQuotaExceededError(err)) {
      setQuotaUpgradeUrl(getQuotaUpgradeUrl());
      setStatus((prev) => ({
        ...prev,
        phase: 'quota',
        errorMessage: 'Free daily cloud quota reached. Sync will resume automatically after reset (midnight Pacific).',
      }));
      return;
    }
    const msg = err instanceof Error ? err.message : String(err);
    setStatus((prev) => ({
      ...prev,
      phase: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error',
      errorMessage: msg.length > 220 ? `${msg.slice(0, 220)}…` : msg,
    }));
  }, []);

  const pushLocalDiffsToCloud = useCallback(
    async (activeUser: User, forceFullCheck = false) => {
      if (!activeUser.emailVerified || !isAccessAllowed || isApplyingRemoteRef.current || isPushingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus((prev) => ({ ...prev, phase: 'offline' }));
        return;
      }

      isPushingRef.current = true;
      setStatus((prev) => ({ ...prev, phase: 'syncing', errorMessage: null }));

      try {
        const settings = getStoredSettings();
        if (workspaceReadyUidRef.current !== activeUser.uid) {
          await ensureLabWorkspace(activeUser, settings.labName || 'Pathology Laboratory');
          workspaceReadyUidRef.current = activeUser.uid;
        }

        // Push only changed/new records per subcollection (never overwrites other devices' unrelated entries!)
        for (const col of ALL_COLLECTIONS) {
          const localItems = readLocalCollection(col);
          const hashMap = lastSyncedHashesRef.current[col];
          const knownIds = knownRemoteIdsRef.current[col];
          const deletedIds = deletedDocIdsRef.current[col];
          const presentDocIds = new Set<string>();

          for (const item of localItems) {
            const docId = sanitizeFirestoreDocId(item.id);
            presentDocIds.add(docId);
            const fp = computeRecordFingerprint(item);
            if (!forceFullCheck && hashMap.get(docId) === fp) continue;
            if (hashMap.get(docId) === fp && knownIds.has(docId) && !deletedIds.has(docId)) continue;

            const exists = knownIds.has(docId);
            const res = await upsertCloudRecord({
              user: activeUser,
              collectionName: col,
              rawId: item.id,
              data: item,
              deleted: false,
              knownExists: exists,
              updatedAtMs: Math.max(Date.now(), extractRecordTimestampMs(item)),
            });
            knownIds.add(res.docId);
            deletedIds.delete(res.docId);
            hashMap.set(res.docId, res.fingerprint);
          }

          // Detect genuine local deletions (only for records that were previously synced to cloud)
          if (col === 'reports' || col === 'invoices' || col === 'doctors' || col === 'doctorPayments' || col === 'expenses' || col === 'inventory') {
            for (const syncedDocId of Array.from(hashMap.keys())) {
              if (!presentDocIds.has(syncedDocId) && knownIds.has(syncedDocId) && !deletedIds.has(syncedDocId)) {
                await upsertCloudRecord({
                  user: activeUser,
                  collectionName: col,
                  rawId: syncedDocId,
                  data: { id: syncedDocId },
                  deleted: true,
                  knownExists: true,
                  updatedAtMs: Date.now(),
                });
                deletedIds.add(syncedDocId);
                hashMap.delete(syncedDocId);
              }
            }
          }
        }

        // Sync compact meta documents only when changed
        const metaEntries: Array<{
          key: 'settings' | 'printPageSettings' | 'billPageSettings' | 'signatories';
          data: LabSettings | PrintPageSettings | BillPageSetup | SignatoryMasterItem[];
        }> = [
          { key: 'settings', data: settings },
          { key: 'printPageSettings', data: getStoredPrintPageSettings() },
          { key: 'billPageSettings', data: getStoredBillPageSettings() },
          { key: 'signatories', data: getStoredSignatories() },
        ];

        for (const entry of metaEntries) {
          const payloadForHash = Array.isArray(entry.data) ? { items: entry.data } : entry.data;
          const fp = computeRecordFingerprint(payloadForHash);
          if (metaHashesRef.current[entry.key] === fp) continue;
          const exists = metaKnownExistsRef.current.has(entry.key);
          const res = await upsertCloudMeta({
            user: activeUser,
            metaKey: entry.key,
            data: entry.data as never,
            knownExists: exists,
          });
          metaKnownExistsRef.current.add(entry.key);
          metaHashesRef.current[entry.key] = res.fingerprint;
          metaTimestampsRef.current[entry.key] = res.updatedAtMs;
          try {
            const raw = JSON.parse(localStorage.getItem('patholab_meta_local_ts_v1') || '{}') as Record<string, number>;
            raw[entry.key] = res.updatedAtMs;
            localStorage.setItem('patholab_meta_local_ts_v1', JSON.stringify(raw));
          } catch {
            // non-fatal
          }
        }

        setQuotaUpgradeUrl(null);
        setStatus({
          phase: 'live',
          lastSyncedAt: new Date().toISOString(),
          errorMessage: null,
          counts: {
            reports: getStoredReports().length,
            invoices: getStoredInvoices().length,
            doctors: getStoredDoctorProfiles().length,
            tests: getStoredTests().length,
          },
        });
      } catch (err) {
        handleSyncError(err);
      } finally {
        isPushingRef.current = false;
      }
    },
    [handleSyncError, isAccessAllowed]
  );

  const schedulePush = useCallback(() => {
    const activeUser = auth.currentUser;
    if (
      !activeUser ||
      !activeUser.emailVerified ||
      !isAccessAllowed ||
      bootstrapCompleteUidRef.current !== activeUser.uid ||
      isApplyingRemoteRef.current
    ) {
      return;
    }
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
    }
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      void pushLocalDiffsToCloud(activeUser, false);
    }, 1200);
  }, [pushLocalDiffsToCloud, isAccessAllowed]);

  // Handle redirect sign-in result (when browser blocked popup and redirected instead)
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      handleSyncError(err);
    });
  }, [handleSyncError]);

  // Listen for auth state & verify email access policy before unlocking app or syncing
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setUser(fbUser);
      if (!fbUser) {
        const cached = readCachedAccessPolicy();
        setAccessPolicy(cached);
        setIsAccessAllowed(!cached.lockEnabled);
        setCanManageAccessPolicy(false);
        setIsAccessChecking(false);
        setAuthReady(true);
        resetCaches();
        setStatus({
          phase: 'idle',
          lastSyncedAt: null,
          errorMessage: null,
          counts: {
            reports: getStoredReports().length,
            invoices: getStoredInvoices().length,
            doctors: getStoredDoctorProfiles().length,
            tests: getStoredTests().length,
          },
        });
        return;
      }

      setIsAccessChecking(true);
      setAuthReady(true);
      const result = await checkCloudAccessForUser(fbUser);
      if (!active) return;
      setAccessPolicy(result.policy);
      setIsAccessAllowed(result.authorized);
      setCanManageAccessPolicy(result.canManagePolicy);
      setIsAccessChecking(false);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [resetCaches]);

  // Online/offline listeners
  useEffect(() => {
    const handleOnline = () => {
      if (auth.currentUser?.emailVerified) {
        schedulePush();
      }
    };
    const handleOffline = () => {
      if (auth.currentUser) {
        setStatus((prev) => ({ ...prev, phase: 'offline' }));
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [schedulePush]);

  // Main real-time sync bootstrap + live onSnapshot listeners (strictly gated on authReady && verified && authorized user!)
  const uid = user?.uid;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !user || isAccessChecking || !isAccessAllowed) return;

    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const bootstrapAndSubscribe = async () => {
      setStatus((prev) => ({ ...prev, phase: 'connecting', errorMessage: null }));
      try {
        const localSettings = getStoredSettings();
        await ensureLabWorkspace(user, localSettings.labName || 'Pathology Laboratory');
        if (cancelled) return;
        workspaceReadyUidRef.current = user.uid;

        // 1. One-time merge snapshot before subscribing so existing PC & mobile records are BOTH preserved
        const existingMeta = await fetchAllMetaOnce(user);
        existingMeta.forEach((k) => metaKnownExistsRef.current.add(k));

        const initialUpdatedCols: SyncCollectionName[] = [];
        for (const col of ALL_COLLECTIONS) {
          const remoteMap = await fetchCollectionOnce<{ id: string }>(user, col);
          if (cancelled) return;
          const remoteList = Array.from(remoteMap.values());
          const knownIds = knownRemoteIdsRef.current[col];
          const deletedIds = deletedDocIdsRef.current[col];
          const hashMap = lastSyncedHashesRef.current[col];

          remoteList.forEach((rem) => {
            knownIds.add(rem.docId);
            if (rem.deleted) {
              deletedIds.add(rem.docId);
            } else {
              hashMap.set(rem.docId, computeRecordFingerprint(rem.data));
            }
          });

          const localList = readLocalCollection(col);
          const { merged, changed } = mergeLocalAndRemoteRecords(localList, remoteList, knownIds, deletedIds);
          if (changed) {
            isApplyingRemoteRef.current = true;
            try {
              writeLocalCollection(col, merged);
              initialUpdatedCols.push(col);
            } finally {
              window.setTimeout(() => {
                isApplyingRemoteRef.current = false;
              }, 80);
            }
          }
        }

        if (initialUpdatedCols.length > 0) {
          dispatchRemoteApplied(initialUpdatedCols, []);
        }

        // 2. Mark initial fetch complete & push any local-only records up to cloud right away
        bootstrapCompleteUidRef.current = user.uid;
        await pushLocalDiffsToCloud(user, false);
        if (cancelled) return;

        // 3. Attach live onSnapshot listeners for simultaneous PC + mobile real-time sync
        for (const col of ALL_COLLECTIONS) {
          const unsub = subscribeToSyncCollection<{ id: string }>({
            user,
            collectionName: col,
            onUpdate: (remoteItems) => {
              if (cancelled) return;
              const knownIds = knownRemoteIdsRef.current[col];
              const deletedIds = deletedDocIdsRef.current[col];
              const hashMap = lastSyncedHashesRef.current[col];

              remoteItems.forEach((rem) => {
                knownIds.add(rem.docId);
                if (rem.deleted) {
                  deletedIds.add(rem.docId);
                  hashMap.delete(rem.docId);
                } else {
                  hashMap.set(rem.docId, computeRecordFingerprint(rem.data));
                }
              });

              const localList = readLocalCollection(col);
              const { merged, changed } = mergeLocalAndRemoteRecords(localList, remoteItems, knownIds, deletedIds);
              if (changed) {
                isApplyingRemoteRef.current = true;
                try {
                  writeLocalCollection(col, merged);
                  dispatchRemoteApplied([col], []);
                } finally {
                  window.setTimeout(() => {
                    isApplyingRemoteRef.current = false;
                  }, 80);
                }
              }

              setStatus((prev) => ({
                ...prev,
                phase: 'live',
                lastSyncedAt: new Date().toISOString(),
                errorMessage: null,
                counts: {
                  reports: col === 'reports' ? merged.length : prev.counts.reports,
                  invoices: col === 'invoices' ? merged.length : prev.counts.invoices,
                  doctors: col === 'doctors' ? merged.length : prev.counts.doctors,
                  tests: col === 'tests' ? merged.length : prev.counts.tests,
                },
              }));
            },
            onError: handleSyncError,
          });
          unsubs.push(unsub);
        }

        const metaUnsub = subscribeToMetaCollection({
          user,
          onUpdate: (meta, timestamps, existingKeys) => {
            if (cancelled) return;
            existingKeys.forEach((k) => metaKnownExistsRef.current.add(k));
            const appliedKeys: string[] = [];

            isApplyingRemoteRef.current = true;
            try {
              const localTsRaw = (() => {
                try {
                  return JSON.parse(localStorage.getItem('patholab_meta_local_ts_v1') || '{}') as Record<string, number>;
                } catch {
                  return {} as Record<string, number>;
                }
              })();
              const getKnownTs = (key: string) =>
                Math.max(metaTimestampsRef.current[key] || 0, localTsRaw[key] || 0);
              const setKnownTs = (key: string, ts: number) => {
                metaTimestampsRef.current[key] = ts;
                localTsRaw[key] = ts;
                try {
                  localStorage.setItem('patholab_meta_local_ts_v1', JSON.stringify(localTsRaw));
                } catch {
                  // non-fatal
                }
              };

              if (meta.settings && (timestamps.settings || 0) > getKnownTs('settings')) {
                const current = getStoredSettings();
                const merged: LabSettings = {
                  ...current,
                  ...meta.settings,
                  // Preserve device-local unified print settings if cloud copy doesn't have them
                  unifiedPrintControl: meta.settings.unifiedPrintControl || current.unifiedPrintControl,
                };
                const fp = computeRecordFingerprint(meta.settings);
                if (fp !== metaHashesRef.current.settings) {
                  saveSettings(merged);
                  metaHashesRef.current.settings = fp;
                  setKnownTs('settings', timestamps.settings || Date.now());
                  appliedKeys.push('settings');
                }
              }
              if (meta.printPageSettings && (timestamps.printPageSettings || 0) > getKnownTs('printPageSettings')) {
                const current = getStoredPrintPageSettings();
                const merged: PrintPageSettings = {
                  ...current,
                  ...meta.printPageSettings,
                  reportPaymentQrImageDataUrl:
                    meta.printPageSettings.reportPaymentQrImageDataUrl || current.reportPaymentQrImageDataUrl,
                };
                const fp = computeRecordFingerprint(meta.printPageSettings);
                if (fp !== metaHashesRef.current.printPageSettings) {
                  saveStoredPrintPageSettings(merged);
                  metaHashesRef.current.printPageSettings = fp;
                  setKnownTs('printPageSettings', timestamps.printPageSettings || Date.now());
                  appliedKeys.push('printPageSettings');
                }
              }
              if (meta.billPageSettings && (timestamps.billPageSettings || 0) > getKnownTs('billPageSettings')) {
                const current = getStoredBillPageSettings();
                const merged: BillPageSetup = {
                  ...current,
                  ...meta.billPageSettings,
                  paymentQrImageDataUrl:
                    meta.billPageSettings.paymentQrImageDataUrl || current.paymentQrImageDataUrl,
                  signatureImageDataUrl:
                    meta.billPageSettings.signatureImageDataUrl || current.signatureImageDataUrl,
                };
                const fp = computeRecordFingerprint(meta.billPageSettings);
                if (fp !== metaHashesRef.current.billPageSettings) {
                  saveStoredBillPageSettings(merged);
                  metaHashesRef.current.billPageSettings = fp;
                  setKnownTs('billPageSettings', timestamps.billPageSettings || Date.now());
                  appliedKeys.push('billPageSettings');
                }
              }
              if (meta.signatories && (timestamps.signatories || 0) > getKnownTs('signatories')) {
                const fp = computeRecordFingerprint({ items: meta.signatories });
                if (fp !== metaHashesRef.current.signatories) {
                  saveStoredSignatories(meta.signatories);
                  metaHashesRef.current.signatories = fp;
                  setKnownTs('signatories', timestamps.signatories || Date.now());
                  appliedKeys.push('signatories');
                }
              }
            } finally {
              window.setTimeout(() => {
                isApplyingRemoteRef.current = false;
              }, 80);
            }

            if (appliedKeys.length > 0) {
              dispatchRemoteApplied([], appliedKeys);
            }
          },
          onError: handleSyncError,
        });
        unsubs.push(metaUnsub);
        refreshCounts();
      } catch (err) {
        if (!cancelled) {
          handleSyncError(err);
        }
      }
    };

    void bootstrapAndSubscribe();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => {
        try {
          u();
        } catch {
          // ignore
        }
      });
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
    };
  }, [authReady, uid, emailVerified, user, isAccessChecking, isAccessAllowed, pushLocalDiffsToCloud, handleSyncError, refreshCounts]);

  const formatAuthErrorMessage = (err: unknown): string => {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    const raw = err instanceof Error ? err.message : String(err);
    if (code === 'auth/popup-blocked') {
      return 'ब्राउझरने लॉगिन पॉपअप बंद केले आहे. कृपया खालील "थेट लॉगिन करा" बटण दाबा किंवा ब्राउझरमध्ये Pop-ups ला Allow करा.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'या लिंकच्या डोमेनला Firebase Authentication मध्ये अद्याप परवानगी दिलेली नाही (Authorized Domains).';
    }
    if (code === 'auth/network-request-failed') {
      return 'इंटरनेट कनेक्शनमध्ये अडचण आली. कृपया नेट तपासून पुन्हा प्रयत्न करा.';
    }
    return raw.length > 220 ? `${raw.slice(0, 220)}…` : raw;
  };

  const signInWithRedirectGoogle = useCallback(async () => {
    setStatus((prev) => ({ ...prev, phase: 'connecting', errorMessage: null }));
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setStatus((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: formatAuthErrorMessage(err),
      }));
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setStatus((prev) => ({ ...prev, phase: 'connecting', errorMessage: null }));
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setStatus((prev) => ({ ...prev, phase: 'idle', errorMessage: null }));
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          setStatus((prev) => ({
            ...prev,
            phase: 'error',
            errorMessage: formatAuthErrorMessage(redirErr),
          }));
          return;
        }
      }
      setStatus((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: formatAuthErrorMessage(err),
      }));
    }
  }, []);

  const switchGoogleAccount = useCallback(async () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    setStatus((prev) => ({ ...prev, phase: 'connecting', errorMessage: null }));
    try {
      await signOut(auth);
      resetCaches();
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setStatus((prev) => ({ ...prev, phase: 'idle', errorMessage: null }));
        return;
      }
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          setStatus((prev) => ({
            ...prev,
            phase: 'error',
            errorMessage: formatAuthErrorMessage(redirErr),
          }));
          return;
        }
      }
      setStatus((prev) => ({
        ...prev,
        phase: 'error',
        errorMessage: formatAuthErrorMessage(err),
      }));
    }
  }, [resetCaches]);

  const signOutCloud = useCallback(async () => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
    await signOut(auth);
    resetCaches();
  }, [resetCaches]);

  const syncNow = useCallback(async () => {
    if (!auth.currentUser || !isAccessAllowed) return;
    await pushLocalDiffsToCloud(auth.currentUser, true);
  }, [pushLocalDiffsToCloud, isAccessAllowed]);

  const updateAccessPolicy = useCallback(
    async (params: { lockEnabled: boolean; allowedEmail: string }) => {
      if (!auth.currentUser) {
        throw new Error('Please sign in with Google first.');
      }
      const updated = await saveCloudAccessPolicy({
        user: auth.currentUser,
        lockEnabled: params.lockEnabled,
        allowedEmail: params.allowedEmail,
      });
      setAccessPolicy(updated);
      setIsAccessAllowed(isEmailAuthorizedForPolicy(auth.currentUser.email, updated));
      return updated;
    },
    []
  );

  return (
    <CloudSyncContext.Provider
      value={{
        authReady,
        user,
        status,
        quotaUpgradeUrl,
        accessPolicy,
        isAccessAllowed,
        isAccessChecking,
        canManageAccessPolicy,
        signInWithGoogle,
        signInWithRedirectGoogle,
        switchGoogleAccount,
        signOutCloud,
        syncNow,
        notifyLocalChange: schedulePush,
        updateAccessPolicy,
      }}
    >
      {children}
    </CloudSyncContext.Provider>
  );
};
