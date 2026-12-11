import { ProfilePackage, TestParameter } from '../types/pathology';
import {
  getStoredInvoices,
  getStoredProfiles,
  getStoredReports,
  logAuditEdit,
  saveStoredProfiles,
} from './storage';

export interface ProfileSyncResult {
  profiles: ProfilePackage[];
  updatedProfileIds: string[];
  updatedProfileNames: string[];
}

/**
 * Computes updated active ProfilePackages whenever a Test Master parameter is edited.
 * Strict Rule: Historical PatientLabReport and LabInvoice records are NEVER modified.
 */
export function computeSyncedProfilesForTestEdit(
  prevTest: TestParameter | undefined,
  nextTest: TestParameter,
  profiles: ProfilePackage[],
  updatedTests: TestParameter[],
  actor = 'Admin'
): ProfileSyncResult {
  const testFeeMap = new Map<string, number>();
  updatedTests.forEach((t) => {
    testFeeMap.set(t.id, Number(t.defaultFee || 0));
  });
  testFeeMap.set(nextTest.id, Number(nextTest.defaultFee || 0));

  const feeChanged = Boolean(prevTest && prevTest.defaultFee !== nextTest.defaultFee);
  const metadataChanged = Boolean(
    prevTest &&
      (prevTest.name !== nextTest.name ||
        prevTest.marathiName !== nextTest.marathiName ||
        prevTest.normalRange !== nextTest.normalRange ||
        prevTest.unit !== nextTest.unit)
  );

  const updatedProfileIds: string[] = [];
  const updatedProfileNames: string[] = [];
  const nowIso = new Date().toISOString();

  const nextProfiles = profiles.map((prof) => {
    if (prof.active === false) return prof;
    if (!Array.isArray(prof.testIds) || !prof.testIds.includes(nextTest.id)) return prof;

    const sumIndividual = prof.testIds.reduce((sum, tid) => sum + (testFeeMap.get(tid) ?? 0), 0);
    const nextIndividualRate = sumIndividual > 0 ? sumIndividual : prof.individualRate;
    const rateChanged = nextIndividualRate !== undefined && nextIndividualRate !== prof.individualRate;

    if (!feeChanged && !rateChanged && !metadataChanged) {
      return prof;
    }

    updatedProfileIds.push(prof.id);
    updatedProfileNames.push(prof.name);

    const nextDiscount =
      nextIndividualRate !== undefined
        ? Math.max(0, nextIndividualRate - Number(prof.packageRate || 0))
        : prof.discount;

    const nextVersion = (prof.version || 1) + 1;
    const prevHistory = Array.isArray(prof.versionHistory) ? prof.versionHistory : [];

    return {
      ...prof,
      individualRate: nextIndividualRate,
      discount: nextDiscount,
      version: nextVersion,
      updatedAt: nowIso,
      versionHistory: [
        {
          version: nextVersion,
          updatedAt: nowIso,
          updatedBy: actor,
          packageRate: prof.packageRate,
          testIds: [...prof.testIds],
          note: `Auto-synced from Test Master edit (${nextTest.name}: ₹${nextTest.defaultFee}, Range: ${nextTest.normalRange || '-'})`,
        },
        ...prevHistory,
      ].slice(0, 20),
    };
  });

  return {
    profiles: nextProfiles,
    updatedProfileIds,
    updatedProfileNames,
  };
}

export interface TestMasterSyncSummary {
  syncedProfilesCount: number;
  updatedProfileNames: string[];
  updatedProfiles?: ProfilePackage[];
  preservedReportsCount: number;
  preservedInvoicesCount: number;
}

export function syncTestMasterEditToProfilesAndAudit(params: {
  prevTest?: TestParameter;
  nextTest: TestParameter;
  allTests: TestParameter[];
  actor: string;
  syncProfiles: boolean;
}): TestMasterSyncSummary {
  const { prevTest, nextTest, allTests, actor, syncProfiles } = params;
  const reports = getStoredReports();
  const invoices = getStoredInvoices();

  let syncedProfilesCount = 0;
  let updatedProfileNames: string[] = [];
  let updatedProfiles: ProfilePackage[] | undefined;

  if (syncProfiles && prevTest) {
    const profiles = getStoredProfiles();
    const res = computeSyncedProfilesForTestEdit(prevTest, nextTest, profiles, allTests, actor);
    if (res.updatedProfileIds.length > 0) {
      saveStoredProfiles(res.profiles);
      syncedProfilesCount = res.updatedProfileIds.length;
      updatedProfileNames = res.updatedProfileNames;
      updatedProfiles = res.profiles;
    }
  }

  const changedFields: string[] = [];
  if (prevTest) {
    if (prevTest.name !== nextTest.name) changedFields.push(`Name: ${prevTest.name} -> ${nextTest.name}`);
    if (prevTest.normalRange !== nextTest.normalRange)
      changedFields.push(`Range: ${prevTest.normalRange} -> ${nextTest.normalRange}`);
    if (prevTest.unit !== nextTest.unit) changedFields.push(`Unit: ${prevTest.unit} -> ${nextTest.unit}`);
    if (prevTest.defaultFee !== nextTest.defaultFee)
      changedFields.push(`Fee: ₹${prevTest.defaultFee} -> ₹${nextTest.defaultFee}`);
  }

  if (changedFields.length > 0) {
    logAuditEdit({
      entityType: 'Settings',
      entityId: nextTest.id,
      field: `Test Master Sync (${nextTest.name})`,
      oldValue: prevTest ? `${prevTest.normalRange} | ${prevTest.unit} | ₹${prevTest.defaultFee}` : 'New',
      newValue: `${nextTest.normalRange} | ${nextTest.unit} | ₹${nextTest.defaultFee} (Synced ${syncedProfilesCount} active profiles; ${reports.length} past reports & ${invoices.length} bills untouched)`,
      editedBy: actor,
      reason: 'v4.0.0 Test Master Sync with strict historical immutability',
    });
  }

  return {
    syncedProfilesCount,
    updatedProfileNames,
    updatedProfiles,
    preservedReportsCount: reports.length,
    preservedInvoicesCount: invoices.length,
  };
}

/**
 * Removes a deleted Test Master ID from all ProfilePackages so orphaned IDs
 * do not leave broken rows or inflated counts/sums, while leaving historical reports untouched.
 */
export function removeDeletedTestFromProfilesAndAudit(params: {
  deletedTest: TestParameter;
  remainingTests: TestParameter[];
  actor?: string;
}): {
  profiles: ProfilePackage[];
  updatedProfileNames: string[];
} {
  const { deletedTest, remainingTests, actor = 'Admin' } = params;
  const testFeeMap = new Map<string, number>();
  remainingTests.forEach((t) => {
    testFeeMap.set(t.id, Number(t.defaultFee || 0));
  });

  const existingProfiles = getStoredProfiles();
  const updatedProfileNames: string[] = [];
  const nowIso = new Date().toISOString();

  const nextProfiles = existingProfiles.map((prof) => {
    if (!Array.isArray(prof.testIds) || !prof.testIds.includes(deletedTest.id)) {
      return prof;
    }
    const nextTestIds = prof.testIds.filter((tid) => tid !== deletedTest.id);
    const nextIndividualRate = nextTestIds.reduce((sum, tid) => sum + (testFeeMap.get(tid) ?? 0), 0);
    const nextDiscount = Math.max(0, nextIndividualRate - Number(prof.packageRate || 0));
    const nextVersion = (prof.version || 1) + 1;
    const prevHistory = Array.isArray(prof.versionHistory) ? prof.versionHistory : [];

    updatedProfileNames.push(prof.name);

    return {
      ...prof,
      testIds: nextTestIds,
      individualRate: nextIndividualRate,
      discount: nextDiscount,
      version: nextVersion,
      updatedAt: nowIso,
      versionHistory: [
        {
          version: nextVersion,
          updatedAt: nowIso,
          updatedBy: actor,
          packageRate: prof.packageRate,
          testIds: nextTestIds,
          note: `Removed deleted test "${deletedTest.name}" (${deletedTest.id})`,
        },
        ...prevHistory,
      ].slice(0, 20),
    };
  });

  if (updatedProfileNames.length > 0) {
    saveStoredProfiles(nextProfiles);
    logAuditEdit({
      entityType: 'Settings',
      entityId: deletedTest.id,
      field: `Test Master Delete Sync (${deletedTest.name})`,
      oldValue: `Included in ${updatedProfileNames.length} profile(s)`,
      newValue: `Cleaned from ${updatedProfileNames.join(', ')}`,
      editedBy: actor,
      reason: 'Removed deleted test from profiles while preserving historical patient reports',
    });
  }

  return { profiles: nextProfiles, updatedProfileNames };
}
