/**
 * Pure, zero-dependency CBC ordering & hematology sub-section heading helpers.
 * Kept separate from pdfReportGenerator.ts so App.tsx and ResultEntryTable.tsx
 * never pull pdf-lib into the initial startup bundle.
 */

export const CBC_CANONICAL_ORDER: string[] = [
  'cbc-hb',
  'cbc-rbc',
  'cbc-pcv',
  'cbc-mcv',
  'cbc-mch',
  'cbc-mchc',
  'cbc-rdw-cv',
  'cbc-rdw',
  'cbc-wbc',
  'cbc-neutrophils',
  'cbc-neut',
  'cbc-lymphocytes',
  'cbc-lymph',
  'cbc-monocytes',
  'cbc-mono',
  'cbc-eosinophils',
  'cbc-eos',
  'cbc-basophils',
  'cbc-baso',
  'cbc-3part-lymph',
  'cbc-3part-mid',
  'cbc-3part-gran',
  'cbc-anc',
  'cbc-alc',
  'cbc-aec',
  'cbc-amc',
  'cbc-abc',
  'cbc-platelets',
  'cbc-mpv',
  'cbc-plcc',
  'cbc-pbs-rbc',
  'cbc-pbs-wbc',
  'cbc-pbs-platelet',
  'cbc-ps',
  'cbc-esr',
  'cbc-retic',
  'cbc-rpi',
];

export function getCbcCanonicalRank(testId: string): number {
  const idx = CBC_CANONICAL_ORDER.indexOf(String(testId || '').toLowerCase());
  return idx >= 0 ? idx : 999;
}

export const BILIRUBIN_PANEL_IDS: readonly string[] = [
  'lft-tbili',
  'lft-dbili',
  'lft-ibili',
];

const BILI_ID_SET = new Set<string>(['lft-tbili', 'lft-dbili', 'lft-ibili', 'lft-total-bili', 'lft-direct-bili']);

/**
 * Whenever ANY Bilirubin test (Total, Direct, or Indirect) is selected in a test list
 * or profile, automatically expand and keep all 3 together in exact serial order:
 * Total Bilirubin → Direct Bilirubin → Indirect Bilirubin.
 */
export function expandBilirubinTestIds(testIds: string[]): string[] {
  if (!Array.isArray(testIds) || testIds.length === 0) return testIds;
  const hasAnyBili = testIds.some((id) => BILI_ID_SET.has(String(id || '').toLowerCase()));
  if (!hasAnyBili) return testIds;

  const out: string[] = [];
  const seen = new Set<string>();
  let insertedGroup = false;

  for (const rawId of testIds) {
    const idLower = String(rawId || '').toLowerCase();
    if (BILI_ID_SET.has(idLower)) {
      if (!insertedGroup) {
        for (const bid of BILIRUBIN_PANEL_IDS) {
          if (!seen.has(bid)) {
            out.push(bid);
            seen.add(bid);
          }
        }
        insertedGroup = true;
      }
      continue;
    }
    if (!seen.has(rawId)) {
      out.push(rawId);
      seen.add(rawId);
    }
  }
  return out;
}

/**
 * Orders any existing Bilirubin rows inside a result array consecutively in exact
 * serial order: Total Bilirubin → Direct Bilirubin → Indirect Bilirubin.
 */
export function ensureBilirubinSerialOrder<T extends { testId: string }>(items: T[]): T[] {
  const rank = (id: string): number => {
    const low = String(id || '').toLowerCase();
    if (low === 'lft-tbili' || low === 'lft-total-bili') return 0;
    if (low === 'lft-dbili' || low === 'lft-direct-bili') return 1;
    if (low === 'lft-ibili') return 2;
    return -1;
  };
  const indices: number[] = [];
  const biliItems: T[] = [];
  items.forEach((it, idx) => {
    if (rank(it.testId) >= 0) {
      indices.push(idx);
      biliItems.push(it);
    }
  });
  if (biliItems.length <= 1) return items;
  biliItems.sort((a, b) => rank(a.testId) - rank(b.testId));
  const out = [...items];
  // Place consecutively starting at the first bilirubin slot so nothing splits them apart
  const firstSlot = indices[0];
  const nonBili = out.filter((it) => rank(it.testId) < 0);
  const insertAt = nonBili.reduce((acc, _it, i) => (i < firstSlot ? acc + 1 : acc), 0);
  const safeInsert = Math.min(insertAt, nonBili.length);
  return [...nonBili.slice(0, safeInsert), ...biliItems, ...nonBili.slice(safeInsert)];
}

export function getHematologySubSectionHeading(
  testId: string,
  testName: string,
  category: string
): string | null {
  const idLowerCheck = String(testId || '').toLowerCase();
  const nameLowerCheck = String(testName || '').toLowerCase().trim();
  if (
    BILI_ID_SET.has(idLowerCheck) ||
    /\bbilirubin\b/.test(nameLowerCheck)
  ) {
    return 'BILIRUBIN';
  }

  // Stool Examination structured sub-headings
  if (idLowerCheck.startsWith('stool-macro-')) return 'MACROSCOPIC EXAMINATION';
  if (idLowerCheck.startsWith('stool-chem-')) return 'CHEMICAL EXAMINATION';
  if (idLowerCheck.startsWith('stool-micro-')) return 'MICROSCOPIC EXAMINATION';

  // Semen Analysis structured sub-headings
  if (idLowerCheck.startsWith('semen-gen-')) return 'GENERAL EXAMINATION';
  if (idLowerCheck.startsWith('semen-chem-')) return 'CHEMICAL EXAMINATION';
  if (idLowerCheck.startsWith('semen-micro-')) return 'MICROSCOPIC EXAMINATION';
  if (idLowerCheck.startsWith('semen-other-')) return 'OTHER CONSTITUENTS';

  const catLower = String(category || '').toLowerCase();
  if (
    !catLower.includes('cbc') &&
    !catLower.includes('haematology') &&
    !catLower.includes('hematology') &&
    !catLower.includes('blood count')
  ) {
    return null;
  }
  const idLower = String(testId || '').toLowerCase();
  const nameLower = String(testName || '').toLowerCase().trim();

  // Check Peripheral Blood Smear FIRST so pbs-rbc/pbs-wbc/pbs-platelet never match generic RBC/WBC/Platelet rules
  if (
    idLower.includes('pbs') ||
    idLower === 'cbc-ps' ||
    idLower.includes('smear') ||
    nameLower.includes('morphology') ||
    nameLower.includes('peripheral blood smear') ||
    nameLower.includes('on smear')
  ) {
    return 'PERIPHERAL BLOOD SMEAR';
  }

  if (
    idLower.includes('pcv') ||
    idLower.includes('mcv') ||
    idLower.includes('mch') ||
    idLower.includes('rdw') ||
    nameLower.includes('hematocrit') ||
    nameLower.includes('hct') ||
    nameLower.includes('mcv') ||
    nameLower.includes('mch') ||
    nameLower.includes('rdw')
  ) {
    return 'RBC INDICES';
  }
  if (
    idLower === 'cbc-wbc' ||
    nameLower.includes('total wbc') ||
    nameLower.includes('tlc') ||
    nameLower === 'wbc count' ||
    nameLower === 'wbc'
  ) {
    return 'LEUCOCYTE COUNT';
  }
  if (
    idLower.includes('neut') ||
    idLower.includes('lymph') ||
    idLower.includes('mono') ||
    idLower.includes('eos') ||
    idLower.includes('baso') ||
    idLower.includes('3part') ||
    idLower.includes('anc') ||
    idLower.includes('alc') ||
    idLower.includes('aec') ||
    idLower.includes('amc') ||
    idLower.includes('abc') ||
    nameLower.includes('neutrophil') ||
    nameLower.includes('lymphocyte') ||
    nameLower.includes('monocyte') ||
    nameLower.includes('eosinophil') ||
    nameLower.includes('basophil')
  ) {
    return 'DIFFERENTIAL LEUCOCYTE COUNT';
  }
  // Check Platelet Indices BEFORE Platelet Count
  if (
    idLower.includes('mpv') ||
    idLower.includes('plcc') ||
    idLower.includes('pdw') ||
    idLower.includes('pct') ||
    nameLower.includes('mpv') ||
    nameLower.includes('p-lcc') ||
    nameLower.includes('platelet large') ||
    nameLower.includes('pdw') ||
    nameLower.includes('plateletcrit')
  ) {
    return 'PLATELET INDICES';
  }
  if (idLower.includes('platelet') || nameLower.includes('platelet')) {
    return 'PLATELET COUNT';
  }
  if (idLower.includes('esr') || nameLower.includes('sedimentation')) {
    return 'ERYTHROCYTE SEDIMENTATION RATE';
  }
  return null;
}
