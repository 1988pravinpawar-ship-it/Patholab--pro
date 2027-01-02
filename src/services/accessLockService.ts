import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db } from '../lib/firebase';

export const DEFAULT_OWNER_EMAIL = '1988pravinpawar@gmail.com';
const ACCESS_LOCK_STORAGE_KEY = 'patholab_access_lock_v2';

export interface AccessLockPolicy {
  lockEnabled: boolean;
  allowedEmail: string;
  updatedAtMs: number;
  source: 'default' | 'local' | 'cloud';
}

export interface AccessCheckResult {
  policy: AccessLockPolicy;
  authorized: boolean;
  canManagePolicy: boolean;
  offlineFallback: boolean;
}

export function normalizeEmail(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const cleaned = normalizeEmail(email);
  if (cleaned.length < 5 || cleaned.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned);
}

export function getDefaultAccessPolicy(): AccessLockPolicy {
  return {
    lockEnabled: false,
    allowedEmail: DEFAULT_OWNER_EMAIL,
    updatedAtMs: 0,
    source: 'default',
  };
}

export function readCachedAccessPolicy(): AccessLockPolicy {
  try {
    const raw = localStorage.getItem(ACCESS_LOCK_STORAGE_KEY);
    if (!raw) return getDefaultAccessPolicy();
    const parsed = JSON.parse(raw) as Partial<AccessLockPolicy>;
    const lockEnabled = typeof parsed.lockEnabled === 'boolean' ? parsed.lockEnabled : false;
    const allowedEmail =
      typeof parsed.allowedEmail === 'string' && isValidEmail(parsed.allowedEmail)
        ? normalizeEmail(parsed.allowedEmail)
        : DEFAULT_OWNER_EMAIL;
    return {
      lockEnabled,
      allowedEmail,
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : 0,
      source: 'local',
    };
  } catch {
    return getDefaultAccessPolicy();
  }
}

export function writeCachedAccessPolicy(policy: AccessLockPolicy): void {
  try {
    const safe: AccessLockPolicy = {
      lockEnabled: Boolean(policy.lockEnabled),
      allowedEmail: isValidEmail(policy.allowedEmail)
        ? normalizeEmail(policy.allowedEmail)
        : DEFAULT_OWNER_EMAIL,
      updatedAtMs: policy.updatedAtMs || Date.now(),
      source: policy.source,
    };
    localStorage.setItem(ACCESS_LOCK_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // non-fatal
  }
}

export function isEmailAuthorizedForPolicy(
  email: string | null | undefined,
  policy: AccessLockPolicy
): boolean {
  if (!policy.lockEnabled) return true;
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  if (normalized === DEFAULT_OWNER_EMAIL) return true;
  return normalized === normalizeEmail(policy.allowedEmail);
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return code.includes('permission-denied') || msg.includes('missing or insufficient permissions');
}

function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return code.includes('unavailable') || msg.includes('client is offline') || msg.includes('network');
}

/**
 * Checks Firestore's zero-leak access policy for the currently signed-in verified user:
 * 1) Reads non-PII /appConfig/accessGate (contains only lockEnabled bool).
 * 2) Attempts to read owner-only /appConfig/accessPolicy (blocked for unauthorized emails
 *    so the allowedEmail address is never leaked to non-authorized Google accounts).
 */
export async function checkCloudAccessForUser(user: User): Promise<AccessCheckResult> {
  const cached = readCachedAccessPolicy();
  const userEmail = normalizeEmail(user.email);

  if (!user.emailVerified || !userEmail) {
    return {
      policy: cached,
      authorized: false,
      canManagePolicy: false,
      offlineFallback: false,
    };
  }

  let gateLockEnabled: boolean | null = null;
  try {
    const gateSnap = await getDoc(doc(db, 'appConfig', 'accessGate'));
    if (gateSnap.exists()) {
      const gateData = gateSnap.data() as { lockEnabled?: unknown };
      if (typeof gateData.lockEnabled === 'boolean') {
        gateLockEnabled = gateData.lockEnabled;
      }
    }
  } catch (err) {
    if (isNetworkOfflineError(err)) {
      const authorized = isEmailAuthorizedForPolicy(userEmail, cached);
      return {
        policy: cached,
        authorized,
        canManagePolicy: authorized,
        offlineFallback: true,
      };
    }
  }

  // Try reading owner-only accessPolicy doc (succeeds ONLY if caller is primary owner or allowedEmail)
  try {
    const policySnap = await getDoc(doc(db, 'appConfig', 'accessPolicy'));
    if (policySnap.exists()) {
      const data = policySnap.data() as {
        lockEnabled?: unknown;
        allowedEmail?: unknown;
      };
      const resolvedPolicy: AccessLockPolicy = {
        lockEnabled: typeof data.lockEnabled === 'boolean' ? data.lockEnabled : gateLockEnabled ?? true,
        allowedEmail:
          typeof data.allowedEmail === 'string' && isValidEmail(data.allowedEmail)
            ? normalizeEmail(data.allowedEmail)
            : DEFAULT_OWNER_EMAIL,
        updatedAtMs: Date.now(),
        source: 'cloud',
      };
      writeCachedAccessPolicy(resolvedPolicy);
      return {
        policy: resolvedPolicy,
        authorized: true,
        canManagePolicy: true,
        offlineFallback: false,
      };
    }

    // No cloud policy doc created yet -> default lock applies (only primary owner can enter/configure)
    if (gateLockEnabled === false) {
      const openPolicy: AccessLockPolicy = {
        lockEnabled: false,
        allowedEmail: cached.allowedEmail || DEFAULT_OWNER_EMAIL,
        updatedAtMs: Date.now(),
        source: 'cloud',
      };
      writeCachedAccessPolicy(openPolicy);
      return {
        policy: openPolicy,
        authorized: true,
        canManagePolicy: userEmail === DEFAULT_OWNER_EMAIL,
        offlineFallback: false,
      };
    }

    const defaultPolicy = getDefaultAccessPolicy();
    const isOwner = userEmail === DEFAULT_OWNER_EMAIL;
    if (isOwner) {
      writeCachedAccessPolicy(defaultPolicy);
    }
    return {
      policy: isOwner ? defaultPolicy : { lockEnabled: true, allowedEmail: '', updatedAtMs: Date.now(), source: 'cloud' },
      authorized: isOwner,
      canManagePolicy: isOwner,
      offlineFallback: false,
    };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      // Caller is NOT in accessPolicy; check non-PII gate flag
      if (gateLockEnabled === false) {
        const openPolicy: AccessLockPolicy = {
          lockEnabled: false,
          allowedEmail: cached.allowedEmail || DEFAULT_OWNER_EMAIL,
          updatedAtMs: Date.now(),
          source: 'cloud',
        };
        writeCachedAccessPolicy(openPolicy);
        return {
          policy: openPolicy,
          authorized: true,
          canManagePolicy: false,
          offlineFallback: false,
        };
      }
      // Locked and caller is not authorized (do NOT expose owner email)
      return {
        policy: { lockEnabled: true, allowedEmail: '', updatedAtMs: Date.now(), source: 'cloud' },
        authorized: false,
        canManagePolicy: false,
        offlineFallback: false,
      };
    }

    // Network/offline fallback using cached policy
    const authorized = isEmailAuthorizedForPolicy(userEmail, cached);
    return {
      policy: cached,
      authorized,
      canManagePolicy: authorized,
      offlineFallback: true,
    };
  }
}

/**
 * Atomically updates both /appConfig/accessPolicy and non-PII /appConfig/accessGate.
 */
export async function saveCloudAccessPolicy(params: {
  user: User;
  lockEnabled: boolean;
  allowedEmail: string;
}): Promise<AccessLockPolicy> {
  const cleanedEmail = normalizeEmail(params.allowedEmail);
  if (!isValidEmail(cleanedEmail)) {
    throw new Error('Invalid email address format.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'appConfig', 'accessPolicy'), {
    lockEnabled: Boolean(params.lockEnabled),
    allowedEmail: cleanedEmail,
    updatedByUid: params.user.uid,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'appConfig', 'accessGate'), {
    lockEnabled: Boolean(params.lockEnabled),
    updatedByUid: params.user.uid,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();

  const updated: AccessLockPolicy = {
    lockEnabled: Boolean(params.lockEnabled),
    allowedEmail: cleanedEmail,
    updatedAtMs: Date.now(),
    source: 'cloud',
  };
  writeCachedAccessPolicy(updated);
  return updated;
}
