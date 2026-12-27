import { PatientInfo, PatientLabReport } from '../types/pathology';

/**
 * Pure, zero-dependency helpers for simple numeric UHID formatting
 * and family-safe repeat-patient matching (never merging purely on shared mobile).
 */

export function formatNumericUhid(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  // Match legacy "UHID-0001", "UHID 12", "#0004", or pure numeric "12"
  const stripped = clean.replace(/^(uhid[\s\-_:]*|#\s*)/i, '').trim();
  if (/^\d+$/.test(stripped)) {
    const n = parseInt(stripped, 10);
    return Number.isFinite(n) && n >= 0 ? String(n) : stripped;
  }
  return clean;
}

export function normalizeNameForUhidMatch(name?: string): string {
  return String(name || '')
    .toLowerCase()
    .replace(/^(mr\.?|mrs\.?|ms\.?|miss|smt\.?|shri\.?|master|mast\.?|baby\s+of|b\/o|dr\.?|श्री\.?|सौ\.?|कु\.?|डॉ\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMobileLast10(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

/**
 * True ONLY when two records appear to belong to the exact same person
 * (matching normalized name PLUS either matching 10-digit mobile OR matching age + gender).
 * Never returns true solely on a shared mobile number (common across family members).
 */
export function isSamePersonPatient(
  a?: Partial<PatientInfo> | null,
  b?: Partial<PatientInfo> | null
): boolean {
  if (!a || !b) return false;
  const nameA = normalizeNameForUhidMatch(a.fullName);
  const nameB = normalizeNameForUhidMatch(b.fullName);
  if (nameA.length < 3 || nameB.length < 3 || nameA !== nameB) return false;

  const mobA = normalizeMobileLast10(a.contact);
  const mobB = normalizeMobileLast10(b.contact);
  if (mobA && mobB && mobA === mobB) return true;

  const ageA = String(a.age ?? '').trim();
  const ageB = String(b.age ?? '').trim();
  const unitA = String(a.ageUnit || 'years').toLowerCase();
  const unitB = String(b.ageUnit || 'years').toLowerCase();
  const genA = String(a.gender || '').toLowerCase();
  const genB = String(b.gender || '').toLowerCase();

  if (ageA && ageB && ageA === ageB && unitA === unitB && genA && genB && genA === genB) {
    return true;
  }

  return false;
}

export interface FamilyMemberMatch {
  patient: PatientInfo;
  latestReport: PatientLabReport;
  uhidDisplay: string;
  reportCount: number;
  lastDate: string;
}

export interface UhidPatientMatchResult {
  samePersonReports: PatientLabReport[];
  samePersonPrimaryUhid: string;
  familySameMobileMembers: FamilyMemberMatch[];
  sameNameOtherMembers: FamilyMemberMatch[];
}

export function findUhidMatchesForForm(
  current: Partial<PatientInfo>,
  savedReports: PatientLabReport[]
): UhidPatientMatchResult {
  const empty: UhidPatientMatchResult = {
    samePersonReports: [],
    samePersonPrimaryUhid: '',
    familySameMobileMembers: [],
    sameNameOtherMembers: [],
  };
  if (!savedReports || savedReports.length === 0) return empty;

  const currPid = String(current.patientId || '').trim();
  const currNameNorm = normalizeNameForUhidMatch(current.fullName);
  const currMob = normalizeMobileLast10(current.contact);

  const others = savedReports
    .filter((r) => String(r.patient?.patientId || '').trim() !== currPid)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const samePersonReports: PatientLabReport[] = [];
  const familyMap = new Map<string, FamilyMemberMatch>();
  const sameNameOtherMap = new Map<string, FamilyMemberMatch>();

  for (const rep of others) {
    const p = rep.patient;
    if (!p) continue;
    const pNameNorm = normalizeNameForUhidMatch(p.fullName);
    const pMob = normalizeMobileLast10(p.contact);
    const pUhid = formatNumericUhid(p.uhid);
    const repDate = p.reportDate || (rep.createdAt || '').slice(0, 10);

    if (currNameNorm.length >= 3 && isSamePersonPatient(current, p)) {
      samePersonReports.push(rep);
      continue;
    }

    // Family member sharing same 10-digit mobile number (different name)
    if (currMob && pMob && currMob === pMob && pNameNorm !== currNameNorm) {
      const fKey = pUhid ? `u:${pUhid}` : `n:${pNameNorm}`;
      const existing = familyMap.get(fKey);
      if (existing) {
        existing.reportCount += 1;
      } else {
        familyMap.set(fKey, {
          patient: p,
          latestReport: rep,
          uhidDisplay: pUhid,
          reportCount: 1,
          lastDate: repDate,
        });
      }
      continue;
    }

    // Same name only (different mobile & missing/different age/gender) -> do NOT auto-merge, show cautiously
    if (currNameNorm.length >= 3 && pNameNorm === currNameNorm) {
      const sKey = pUhid ? `u:${pUhid}` : `m:${pMob || p.patientId}`;
      const existing = sameNameOtherMap.get(sKey);
      if (existing) {
        existing.reportCount += 1;
      } else {
        sameNameOtherMap.set(sKey, {
          patient: p,
          latestReport: rep,
          uhidDisplay: pUhid,
          reportCount: 1,
          lastDate: repDate,
        });
      }
    }
  }

  // Prefer the oldest (original) non-empty UHID among exact same-person reports so patient keeps their lifelong UHID
  let primaryUhid = '';
  for (let i = samePersonReports.length - 1; i >= 0; i -= 1) {
    const u = formatNumericUhid(samePersonReports[i].patient?.uhid);
    if (u) {
      primaryUhid = u;
      break;
    }
  }

  return {
    samePersonReports,
    samePersonPrimaryUhid: primaryUhid,
    familySameMobileMembers: Array.from(familyMap.values()).slice(0, 6),
    sameNameOtherMembers: Array.from(sameNameOtherMap.values()).slice(0, 4),
  };
}

/**
 * Resolves a stable grouping key so all reports & bills belonging to the same patient
 * appear together in Patient History.
 * - Uses normalized numeric UHID when available.
 * - Falls back to normalized name + 10-digit mobile for legacy records without UHID.
 */
export function getPatientHistoryGroupKey(patient?: Partial<PatientInfo> | null): string {
  const uhid = formatNumericUhid(patient?.uhid);
  if (uhid) return `uhid:${uhid}`;
  const nameNorm = normalizeNameForUhidMatch(patient?.fullName);
  const mob = normalizeMobileLast10(patient?.contact);
  if (nameNorm && mob) return `nm:${nameNorm}|${mob}`;
  if (nameNorm) return `name:${nameNorm}|${String(patient?.age || '').trim()}|${String(patient?.gender || '').toLowerCase()}`;
  return `pid:${String(patient?.patientId || '').trim()}`;
}
