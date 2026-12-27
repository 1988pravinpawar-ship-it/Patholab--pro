import { TestParameter } from '../types/pathology';

export const SHORT_TEST_NAMES: Record<string, string> = {
  'cbc-hb': 'Hb',
  'cbc-rbc': 'RBC Count',
  'cbc-wbc': 'WBC Count',
  'cbc-platelets': 'Platelet Count',
  'cbc-pcv': 'PCV (HCT)',
  'cbc-mcv': 'MCV',
  'cbc-mch': 'MCH',
  'cbc-mchc': 'MCHC',
  'cbc-rdw': 'RDW-CV',
  'cbc-rdw-cv': 'RDW-CV',
  'cbc-neutrophils': 'Neutrophils',
  'cbc-lymphocytes': 'Lymphocytes',
  'cbc-eosinophils': 'Eosinophils',
  'cbc-monocytes': 'Monocytes',
  'cbc-basophils': 'Basophils',
  'cbc-mpv': 'MPV',
  'cbc-plcc': 'P-LCC',
  'cbc-pbs-rbc': 'RBC Morphology',
  'cbc-pbs-wbc': 'WBC Morphology',
  'cbc-pbs-platelet': 'Platelet on Smear',
  'cbc-anc': 'ANC',
  'cbc-alc': 'ALC',
  'cbc-aec': 'AEC',
  'cbc-amc': 'AMC',
  'cbc-abc': 'ABC',
  'cbc-esr': 'ESR',
  'cbc-ps': 'PBS',
  'blood-group': 'Blood Group & Rh',
  'diab-fbs': 'FBS',
  'diab-ppbs': 'PPBS',
  'diab-rbs': 'RBS',
  'diab-hba1c': 'HbA1c',
  'diab-eag': 'eAG',
  'lip-chol': 'Total Cholesterol',
  'lip-trig': 'Triglycerides',
  'lip-hdl': 'HDL',
  'lip-ldl': 'LDL',
  'lip-vldl': 'VLDL',
  'lip-non-hdl': 'Non-HDL Chol',
  'lip-ratio': 'Chol / HDL Ratio',
  'kft-creat': 'Serum Creatinine',
  'kft-urea': 'Blood Urea',
  'kft-bun': 'BUN',
  'kft-bun-creat': 'BUN / Creat Ratio',
  'kft-uric': 'Serum Uric Acid',
  'kft-sodium': 'Serum Na+',
  'kft-potassium': 'Serum K+',
  'lft-tbili': 'Total Bilirubin',
  'lft-dbili': 'Direct Bilirubin',
  'lft-ibili': 'Indirect Bilirubin',
  'lft-sgpt': 'SGPT (ALT)',
  'lft-sgot': 'SGOT (AST)',
  'lft-alp': 'ALP',
  'lft-protein': 'Total Protein',
  'lft-albumin': 'Serum Albumin',
  'lft-globulin': 'Globulin',
  'lft-ag-ratio': 'A/G Ratio',
  'thy-tsh': 'TSH',
  'thy-t3': 'Total T3',
  'thy-t4': 'Total T4',
  'thy-ft3': 'FT3',
  'thy-ft4': 'FT4',
  'thy-anti-tpo': 'Anti-TPO',
  'sero-widal': 'Widal Test',
  'sero-dengue': 'Dengue NS1',
  'sero-mp': 'MP Card / Smear',
  'sero-crp': 'CRP',
  'sero-vitd': 'Vitamin D',
  'sero-vitb12': 'Vitamin B12',
  'sero-ra': 'RA Factor',
  'sero-aso': 'ASO Titre',
  'sero-vdrl': 'VDRL',
  'sero-hiv': 'HIV 1 & 2',
  'sero-hbsag': 'HBsAg',
  'sero-hcv': 'HCV',
  'urine-color': 'Urine Color',
  'urine-app': 'Urine Appearance',
  'urine-alb': 'Urine Albumin',
  'urine-sug': 'Urine Sugar',
  'urine-pus': 'Pus Cells',
  'urine-rbc': 'Urine RBC',
  'urine-epi': 'Epithelial Cells',
  'urine-casts': 'Casts',
  'urine-crystals': 'Crystals',
  'urine-bile-salts': 'Bile Salts',
  'urine-bile-pigments': 'Bile Pigments',
  'urine-upt': 'UPT (Pregnancy)',
  'urine-microalbumin': 'Microalbumin',
  'coag-bt': 'BT',
  'coag-ct': 'CT',
  'coag-pt': 'PT',
  'coag-pt-control': 'PT Control (MNPT)',
  'coag-isi': 'ISI',
  'coag-pt-ratio': 'PT Ratio',
  'coag-inr': 'PT / INR',
  'coag-aptt': 'APTT',
  'pan-amylase': 'Serum Amylase',
  'pan-lipase': 'Serum Lipase',
  'card-trop-i': 'Troponin I',
  'card-cpk-mb': 'CK-MB',
  'stool-routine': 'Stool R/M',
  'sputum-afb': 'Sputum AFB',
  'iron-serum': 'Serum Iron',
  'iron-tibc': 'TIBC',
  'iron-ferritin': 'Ferritin',
};

export const TEST_SEARCH_KEYWORDS: Record<string, string> = {
  'cbc-hb': 'hemoglobin haemoglobin hb blood',
  'cbc-rbc': 'total rbc red blood cells erythrocytes',
  'cbc-wbc': 'total wbc count tlc white blood cells leucocytes',
  'cbc-pcv': 'pcv packed cell volume hematocrit hct',
  'cbc-mcv': 'mcv mean corpuscular volume',
  'cbc-mch': 'mch mean corpuscular hemoglobin hb',
  'cbc-mchc': 'mchc mean corpuscular hemoglobin concentration',
  'cbc-rdw-cv': 'rdw rdw-cv red cell distribution width anisocytosis',
  'cbc-basophils': 'basophils baso dlc differential leucocyte count',
  'cbc-mpv': 'mpv mean platelet volume indices',
  'cbc-plcc': 'plcc p-lcc platelet large cell count indices',
  'cbc-pbs-rbc': 'rbc morphology peripheral blood smear normocytic microcytic',
  'cbc-pbs-wbc': 'wbc morphology peripheral blood smear leukopenia leukocytosis',
  'cbc-pbs-platelet': 'platelet on smear morphology reduced adequate',
  'cbc-esr': 'esr erythrocyte sedimentation rate',
  'cbc-ps': 'pbs peripheral blood smear examination morphology',
  'diab-fbs': 'fasting blood sugar fbs glucose',
  'diab-ppbs': 'post prandial blood sugar ppbs meal glucose',
  'diab-rbs': 'random blood sugar rbs glucose',
  'diab-hba1c': 'hba1c glycated hemoglobin 3 months',
  'lip-hdl': 'hdl cholesterol good',
  'lip-ldl': 'ldl cholesterol bad',
  'lip-vldl': 'vldl cholesterol',
  'kft-sodium': 'sodium na+ electrolytes',
  'kft-potassium': 'potassium k+ electrolytes',
  'lft-sgpt': 'sgpt alt alanine aminotransferase liver',
  'lft-sgot': 'sgot ast aspartate aminotransferase liver',
  'lft-alp': 'alkaline phosphatase alp liver',
  'thy-tsh': 'tsh thyroid stimulating hormone',
  'thy-t3': 'total t3 triiodothyronine thyroid',
  'thy-t4': 'total t4 thyroxine thyroid',
  'thy-ft3': 'free t3 ft3 thyroid',
  'thy-ft4': 'free t4 ft4 thyroid',
  'sero-widal': 'widal typhoid fever',
  'sero-mp': 'malaria parasite mp card smear',
  'sero-crp': 'crp c-reactive protein inflammation',
  'sero-ra': 'ra factor rheumatoid arthritis',
  'sero-aso': 'aso titre anti-streptolysin o',
  'sero-vdrl': 'vdrl rpr syphilis screening',
  'sero-hiv': 'hiv 1 2 antibody screening rapid triline',
  'sero-hbsag': 'hbsag hepatitis b surface antigen',
  'sero-hcv': 'hcv hepatitis c antibody',
  'urine-upt': 'upt urine pregnancy test card',
  'coag-bt': 'bleeding time bt',
  'coag-ct': 'clotting time ct',
  'coag-pt': 'prothrombin time pt',
  'coag-pt-control': 'pt control mnpt mean normal prothrombin time',
  'coag-isi': 'isi international sensitivity index reagent thromboplastin',
  'coag-pt-ratio': 'pt ratio test control prothrombin',
  'coag-inr': 'pt inr international normalized ratio',
  'coag-aptt': 'aptt ptt activated partial thromboplastin time',
  'stool-routine': 'stool routine microscopic examination',
  'sputum-afb': 'sputum afb tuberculosis zn stain tb',
  'iron-tibc': 'tibc total iron binding capacity',
};

const CUSTOM_DISPLAY_NAMES_KEY = 'patholab_custom_display_test_names_v1';

export function getCustomDisplayTestNames(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CUSTOM_DISPLAY_NAMES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCustomDisplayTestName(testId: string, newName: string): void {
  if (typeof window === 'undefined' || !testId) return;
  try {
    const map = getCustomDisplayTestNames();
    const trimmed = newName.trim();
    if (trimmed) {
      map[testId] = trimmed;
    } else {
      delete map[testId];
    }
    window.localStorage.setItem(CUSTOM_DISPLAY_NAMES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getDisplayTestName(
  testId?: string,
  fullName?: string,
  useShortNames: boolean = true
): string {
  const clean = String(fullName || '').trim();
  const id = String(testId || '').trim();
  if (id) {
    const customMap = getCustomDisplayTestNames();
    if (customMap[id] && customMap[id].trim()) {
      return customMap[id].trim();
    }
  }
  if (!useShortNames) return clean;
  if (id && SHORT_TEST_NAMES[id]) return SHORT_TEST_NAMES[id];
  const lower = clean.toLowerCase();
  if (/^hemoglobin\s*\(hb\)$/i.test(clean)) return 'Hb';
  if (/^total wbc count/i.test(clean)) return 'WBC Count';
  if (/^total rbc count/i.test(clean)) return 'RBC Count';
  if (/^pcv\s*\/\s*packed cell volume/i.test(clean)) return 'PCV (HCT)';
  if (/^mcv\s*\(/i.test(clean)) return 'MCV';
  if (/^esr\s*\(/i.test(clean)) return 'ESR';
  if (/^peripheral blood smear/i.test(clean)) return 'PBS';
  if (/^fasting blood sugar/i.test(clean)) return 'FBS';
  if (/^post prandial blood sugar/i.test(clean)) return 'PPBS';
  if (/^random blood sugar/i.test(clean)) return 'RBS';
  if (/^hba1c\s*\(/i.test(clean)) return 'HbA1c';
  if (/^sgpt\s*\/\s*alt/i.test(clean)) return 'SGPT (ALT)';
  if (/^sgot\s*\/\s*ast/i.test(clean)) return 'SGOT (AST)';
  if (/^alkaline phosphatase/i.test(clean)) return 'ALP';
  if (/^tsh\s*\(/i.test(clean)) return 'TSH';
  if (/^crp\s*\(/i.test(clean)) return 'CRP';
  if (/^bleeding time/i.test(clean)) return 'BT';
  if (/^clotting time/i.test(clean)) return 'CT';
  if (/^prothrombin time/i.test(clean)) return 'PT';
  if (/^pt\s*\/\s*inr\s*\(/i.test(clean)) return 'PT / INR';
  if (/^aptt\s*\(/i.test(clean)) return 'APTT';
  if (/^hiv 1 & 2/i.test(clean)) return 'HIV 1 & 2';
  if (/^hbsag\s*\(/i.test(clean)) return 'HBsAg';
  if (/^hcv\s*\(/i.test(clean)) return 'HCV';
  if (/^vdrl\s*\//i.test(clean)) return 'VDRL';
  if (/^ra factor\s*\(/i.test(clean)) return 'RA Factor';
  if (/^aso titre\s*\(/i.test(clean)) return 'ASO Titre';
  if (/^urine pregnancy test/i.test(clean)) return 'UPT (Pregnancy)';
  if (/^tibc\s*\(/i.test(clean)) return 'TIBC';
  if (lower.startsWith('free t3')) return 'FT3';
  if (lower.startsWith('free t4')) return 'FT4';
  if (lower.startsWith('total t3')) return 'Total T3';
  if (lower.startsWith('total t4')) return 'Total T4';
  return clean;
}

export function getBillShortTestName(testId?: string, fullName?: string): string {
  const short = getDisplayTestName(testId, fullName, true);
  if (!short) return '';
  // Strip verbose parenthetical scientific expansions (>14 chars inside parens) unless already concise acronym
  const stripped = short.replace(/\s*\([^)]{15,}\)/g, '').trim();
  const compact = stripped || short;
  return compact.length > 42 ? `${compact.slice(0, 40).trim()}…` : compact;
}

export function matchesTestSearch(test: TestParameter, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const shortLower = SHORT_TEST_NAMES[test.id]?.toLowerCase() || '';
  const kwLower = TEST_SEARCH_KEYWORDS[test.id] || '';
  return (
    test.name.toLowerCase().includes(q) ||
    test.marathiName.toLowerCase().includes(q) ||
    test.category.toLowerCase().includes(q) ||
    test.id.toLowerCase().includes(q) ||
    shortLower.includes(q) ||
    kwLower.includes(q)
  );
}
