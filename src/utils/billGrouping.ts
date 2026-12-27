import { BillingDetails, TestResultValue } from '../types/pathology';
import { getBillShortTestName } from './testDisplay';

export interface GroupedBillRow {
  srNo: number;
  name: string;
  subtext?: string;
  rate: number;
  qty: number;
  amount: number;
  groupKey?: string;
}

export interface BillGroupInfo {
  groupKey: string;
  label: string;
  memberCount: number;
  combinedAmount: number;
  isGrouped: boolean;
}

interface GroupDescriptor {
  key: string;
  label: string;
  isCbc?: boolean;
}

function classifyTestForBill(r: TestResultValue): GroupDescriptor | null {
  // 1. Explicit Profile / Package keeps its exact package name (e.g., ANC Profile, LFT, Lipid Profile, RFT, CBC)
  if (r.sourcePackageId && r.sourcePackageId.trim() !== '') {
    const rawPkgLabel = (r.sourcePackageName || '').trim() || 'Profile';
    // Only normalize to 'CBC' when the package itself IS a CBC panel (NOT when 'CBC' appears inside ANC/Fever/Full Body profiles!)
    const isPureCbcPackage = /^\s*(complete\s+blood\s+count(\s*\(\s*cbc(\s*(profile|panel|test))?\s*\))?|cbc(\s*(profile|panel|test|package))?)\s*$/i.test(rawPkgLabel);
    let normalizedLabel = isPureCbcPackage ? 'CBC' : rawPkgLabel;
    // Strip overly long parenthetical test lists on bills so the profile title stays clean and crisp
    if (!isPureCbcPackage && normalizedLabel.length > 30) {
      const stripped = normalizedLabel.replace(/\s*\([^)]{10,}\)\s*$/, '').trim();
      if (stripped.length >= 3) normalizedLabel = stripped;
    }
    return { key: `pkg:${r.sourcePackageId}`, label: normalizedLabel };
  }

  const cat = (r.category || '').trim().toLowerCase();
  const name = (r.testName || '').trim().toLowerCase();
  const id = (r.testId || '').trim().toLowerCase();

  // 2. CBC panel (keep cbc-esr separate when standalone so it never merges into CBC package pricing)
  if (
    id !== 'cbc-esr' &&
    (cat === 'complete blood count (cbc)' ||
      id.startsWith('cbc-') ||
      /\bcbc\b/.test(name) ||
      name.includes('complete blood count'))
  ) {
    return { key: 'cbc', label: 'CBC', isCbc: true };
  }

  // 3. Bilirubin T/D/I (Total / Direct / Indirect)
  if (name.includes('bilirubin') || id.includes('bili')) {
    return { key: 'bilirubin', label: 'Bilirubin T/D/I' };
  }

  // 4. Thyroid Profile (T3 / T4 / TSH / FT3 / FT4)
  if (
    cat.includes('thyroid') ||
    /\b(tsh|ft3|ft4|total t3|total t4)\b/.test(name) ||
    id.startsWith('thy-')
  ) {
    return { key: 'thyroid', label: 'Thyroid' };
  }

  // 5. Urine Routine / Microscopic Examination (keep standalone rapid/spot tests separate)
  if (
    cat === 'urine routine examination' &&
    !name.includes('pregnancy') &&
    !name.includes('upt') &&
    !name.includes('microalbumin')
  ) {
    return { key: 'urine', label: 'Urine' };
  }

  // 6. Stool Routine / Microscopic
  if ((cat.includes('stool') && name.includes('stool')) || id.startsWith('stool-')) {
    return { key: 'stool', label: 'Stool' };
  }

  // 7. Semen Analysis
  if (cat.includes('semen') || name.includes('semen') || name.includes('sperm') || id.startsWith('semen-')) {
    return { key: 'semen', label: 'Semen' };
  }

  return null;
}

function splitTotalProportionally(items: TestResultValue[], targetTotal: number): number[] {
  const safeTarget = Math.max(0, Math.round(targetTotal * 100) / 100);
  if (items.length === 0) return [];
  if (items.length === 1) return [safeTarget];

  const rawFees = items.map((t) => Math.max(0, Number(t.fee) || 0));
  const rawSum = rawFees.reduce((s, f) => s + f, 0);

  if (rawSum <= 0) {
    const base = Math.floor((safeTarget / items.length) * 100) / 100;
    const out = items.map(() => base);
    const rem = Math.round((safeTarget - base * items.length) * 100) / 100;
    out[out.length - 1] = Math.round((out[out.length - 1] + rem) * 100) / 100;
    return out;
  }

  const out: number[] = [];
  let running = 0;
  for (let i = 0; i < items.length; i++) {
    if (i === items.length - 1) {
      out.push(Math.max(0, Math.round((safeTarget - running) * 100) / 100));
    } else {
      const share = Math.round(((rawFees[i] / rawSum) * safeTarget));
      out.push(share);
      running += share;
    }
  }
  return out;
}

/**
 * Builds BILL-ONLY rows with smart sub-test grouping (CBC, Bilirubin T/D/I,
 * Thyroid, Urine, Stool, Semen, and any Profile/Package such as LFT, RFT, Lipid).
 * Never alters medical report results, and always preserves exact bill totals.
 */
export function buildGroupedBillRows(params: {
  results: TestResultValue[];
  billing: Partial<BillingDetails>;
  defaultGroupSubtests?: boolean;
  groupOverrides?: Record<string, boolean>;
}): { rows: GroupedBillRow[]; groups: BillGroupInfo[] } {
  const {
    results = [],
    billing = {},
    defaultGroupSubtests = true,
    groupOverrides = {},
  } = params;

  const groupCbcInBilling = billing.groupCbcInBilling ?? true;
  const cbcPackageFee = billing.cbcPackageFee !== undefined ? billing.cbcPackageFee : 350;

  // Bucket tests preserving order of first appearance
  const bucketMap = new Map<string, { label: string; isCbc: boolean; tests: TestResultValue[] }>();
  const orderedTokens: Array<{ type: 'group'; key: string } | { type: 'single'; test: TestResultValue }> = [];

  for (const r of results) {
    const desc = classifyTestForBill(r);
    if (!desc) {
      orderedTokens.push({ type: 'single', test: r });
      continue;
    }
    const existing = bucketMap.get(desc.key);
    if (existing) {
      existing.tests.push(r);
    } else {
      bucketMap.set(desc.key, {
        label: desc.label,
        isCbc: Boolean(desc.isCbc),
        tests: [r],
      });
      orderedTokens.push({ type: 'group', key: desc.key });
    }
  }

  const rows: GroupedBillRow[] = [];
  const groups: BillGroupInfo[] = [];
  let srNo = 1;

  for (const token of orderedTokens) {
    if (token.type === 'single') {
      const t = token.test;
      const amt = Math.round((Number(t.fee) || 0) * 100) / 100;
      rows.push({
        srNo: srNo++,
        name: getBillShortTestName(t.testId, t.testName),
        rate: amt,
        qty: 1,
        amount: amt,
      });
      continue;
    }

    const bucket = bucketMap.get(token.key);
    if (!bucket || bucket.tests.length === 0) continue;

    // Single test in a category renders cleanly as its own row (e.g., standalone TSH or Hb)
    if (bucket.tests.length === 1) {
      const t = bucket.tests[0];
      const amt = Math.round((Number(t.fee) || 0) * 100) / 100;
      rows.push({
        srNo: srNo++,
        name: getBillShortTestName(t.testId, t.testName),
        rate: amt,
        qty: 1,
        amount: amt,
      });
      continue;
    }

    const rawMemberSum =
      Math.round(bucket.tests.reduce((s, t) => s + (Number(t.fee) || 0), 0) * 100) / 100;
    const hasPackageOwnedMember = bucket.tests.some((t) => Boolean(t.sourcePackageId));
    const isCbcPackagePriced =
      bucket.isCbc && !hasPackageOwnedMember && groupCbcInBilling && bucket.tests.length > 1;
    const combinedAmount = isCbcPackagePriced ? cbcPackageFee : rawMemberSum;

    const override = groupOverrides[token.key];
    const isGrouped = override !== undefined ? override : defaultGroupSubtests;

    groups.push({
      groupKey: token.key,
      label: bucket.label,
      memberCount: bucket.tests.length,
      combinedAmount,
      isGrouped,
    });

    if (isGrouped) {
      rows.push({
        srNo: srNo++,
        name: bucket.label,
        rate: combinedAmount,
        qty: 1,
        amount: combinedAmount,
        groupKey: token.key,
      });
    } else {
      const amounts = isCbcPackagePriced
        ? splitTotalProportionally(bucket.tests, combinedAmount)
        : bucket.tests.map((t) => Math.round((Number(t.fee) || 0) * 100) / 100);
      bucket.tests.forEach((t, idx) => {
        const amt = amounts[idx] ?? 0;
        rows.push({
          srNo: srNo++,
          name: getBillShortTestName(t.testId, t.testName),
          rate: amt,
          qty: 1,
          amount: amt,
          groupKey: token.key,
        });
      });
    }
  }

  return { rows, groups };
}
