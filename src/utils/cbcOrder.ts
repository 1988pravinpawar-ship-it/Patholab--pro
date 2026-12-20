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

export function getHematologySubSectionHeading(
  testId: string,
  testName: string,
  category: string
): string | null {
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
