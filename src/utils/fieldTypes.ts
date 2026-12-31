import { TestParameter, TestResultValue, ParameterFieldType, PatientLabReport } from '../types/pathology';

/**
 * Standard Clinical Templates for TextArea / Microscopy Fields
 */
export const CLINICAL_TEMPLATES: Record<string, Array<{ name: string; text: string }>> = {
  // Peripheral Blood Smear
  ps: [
    {
      name: 'Normal Normocytic Normochromic Smear',
      text: 'RBCs are predominantly normocytic and normochromic with normal morphology. Total WBCs are adequate in number with normal differential distribution. Platelets are adequate on smear (approx. 1.5 - 4.0 lakhs/cumm). No hemoparasites or abnormal/blast cells seen.',
    },
    {
      name: 'Microcytic Hypochromic (Iron Deficiency Anemia)',
      text: 'RBCs show moderate-to-severe microcytosis and hypochromia with anisopoikilocytosis. Pencil cells and target cells occasionally seen. WBC count is normal. Platelets are adequate to slightly increased (reactive thrombocytosis). Picture suggestive of Iron Deficiency Anemia.',
    },
    {
      name: 'Macrocytic Anemia (Vit B12 / Folate Deficiency)',
      text: 'RBCs show marked macrocytosis with macro-ovalocytes and significant anisopoikilocytosis. Hypersegmented neutrophils (5-6 lobes) are noted. Mild leukopenia and thrombocytopenia present. Picture suggestive of Megaloblastic Anemia.',
    },
    {
      name: 'Dimorphic Anemia',
      text: 'Blood picture shows two distinct populations of red blood cells: microcytic hypochromic and macrocytic cells. Moderate anisopoikilocytosis. WBCs and Platelets are adequate.',
    },
    {
      name: 'Thrombocytopenia (Low Platelets / Dengue)',
      text: 'Platelets are markedly reduced on peripheral smear. True thrombocytopenia confirmed. RBC morphology is unremarkable. Atypical activated lymphocytes noted.',
    },
  ],

  // Urine Microscopy
  urineMicro: [
    {
      name: 'Normal Urine Microscopy',
      text: 'Pus Cells: 1 - 2 /HPF\nEpithelial Cells: 1 - 3 /HPF\nRed Blood Cells: Nil\nCasts: Absent\nCrystals: Nil\nBacteria: Not detected\nYeast Cells: Nil',
    },
    {
      name: 'Active Urinary Tract Infection (UTI)',
      text: 'Pus Cells: 15 - 25 /HPF (Clumps present)\nEpithelial Cells: 4 - 6 /HPF\nRed Blood Cells: 2 - 4 /HPF\nCasts: Occasional Leucocyte Casts\nCrystals: Absent\nBacteria: Present ++\nYeast Cells: Absent',
    },
    {
      name: 'Renal Calculus / Hematuria Picture',
      text: 'Pus Cells: 2 - 4 /HPF\nEpithelial Cells: 1 - 2 /HPF\nRed Blood Cells: 10 - 15 /HPF (Hematuria)\nCrystals: Calcium Oxalate crystals present (++)\nCasts: Nil\nBacteria: Absent',
    },
  ],

  // Stool Examination
  stool: [
    {
      name: 'Normal Stool Examination',
      text: 'Consistency: Formed / Soft\nColor: Brownish\nMucus: Absent\nOccult Blood: Negative\nPus Cells: Nil\nRed Blood Cells: Nil\nOva / Cysts / Parasites: Not detected on concentration examination.',
    },
    {
      name: 'Amoebic Dysentery (E. histolytica)',
      text: 'Consistency: Semi-formed with gross mucus\nColor: Reddish-brown\nOccult Blood: Positive\nPus Cells: 8 - 12 /HPF\nRed Blood Cells: Plenty / in clumps\nTrophozoites/Cysts of Entamoeba histolytica detected with ingested RBCs.',
    },
  ],

  // Semen Analysis
  semen: [
    {
      name: 'Normozoospermia (Normal Semen Analysis)',
      text: 'Liquefaction Time: 25 minutes\nViscosity: Normal\npH: 7.8\nSperm Concentration: 65 million/mL\nTotal Motility: 68% (Progressive: 55%, Non-progressive: 13%, Immotile: 32%)\nNormal Morphology: > 14% (Kruger criteria)\nVitality: 78% live',
    },
  ],

  // Pap Smear (Bethesda System 2014)
  papSmear: [
    {
      name: 'NILM (Negative for Intraepithelial Lesion or Malignancy)',
      text: 'Specimen Adequacy: Satisfactory for evaluation; endocervical / transformation zone component present.\nGeneral Categorization: Negative for Intraepithelial Lesion or Malignancy (NILM).\nFindings: Superficial and intermediate squamous epithelial cells seen. Mild reactive cellular changes associated with inflammation.\nImpression: Negative for Intraepithelial Lesion or Malignancy (Bethesda 2014). Routine follow-up.',
    },
    {
      name: 'NILM with Candidiasis / Bacterial Vaginosis Shift',
      text: 'Specimen Adequacy: Satisfactory for evaluation.\nOrganisms: Shift in flora suggestive of bacterial vaginosis / pseudohyphae consistent with Candida species.\nImpression: NILM with infectious organism noted; clinical correlation advised.',
    },
  ],

  // FNAC / Histopathology
  fnac: [
    {
      name: 'Benign Reactive Lymphadenitis',
      text: 'Site: Cervical Lymph Node\nMicroscopy: Moderately cellular smears showing polymorphous population of lymphoid cells (small mature lymphocytes, centrocytes, centroblasts) with tingible body macrophages in a lymphoid background.\nImpression: Reactive Lymphoid Hyperplasia. No evidence of granuloma or malignancy.',
    },
  ],

  // Body Fluids (Ascitic / Pleural / CSF)
  bodyFluid: [
    {
      name: 'Normal / Transudate Body Fluid',
      text: 'Appearance: Clear, pale straw\nCobweb Coagulum: Absent\nTotal WBC Count: < 100 cells/cumm (Predominantly lymphocytes)\nProtein: < 2.5 g/dL | Glucose: Normal | ADA: Within reference limits.\nImpression: Transudate / Unremarkable cellularity.',
    },
  ],

  // Culture & Sensitivity (AST)
  cultureAst: [
    {
      name: 'Sterile / No Bacterial Growth',
      text: 'Culture Method: Aerobic incubation at 37°C for 48 hours.\nResult: No bacterial growth obtained after 48 hours of aerobic incubation.\nNote: Clinical correlation recommended if patient is on prior antibiotics.',
    },
    {
      name: 'Significant Bacteriuria — E. coli Isolated',
      text: 'Colony Count: > 10^5 CFU/mL\nOrganism Isolated: Escherichia coli\nSensitive (S): Nitrofurantoin, Amikacin, Meropenem, Piperacillin-Tazobactam, Fosfomycin\nIntermediate (I): Cefepime\nResistant (R): Ampicillin, Ciprofloxacin, Cotrimoxazole',
    },
  ],
};

/**
 * Standard Qualitative Parameter-Specific Dropdown Options
 * STRICT RULE: One parameter's options must NEVER leak into another parameter!
 */
export const PARAMETER_DROPDOWN_OPTIONS: Record<string, string[]> = {
  // Urine Routine Chemical
  'urine-sug': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-sugar': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'diab-usl': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'diab-urine-sugar-f': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'diab-urine-sugar-pp': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-alb': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-protein': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-ketone': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-bile-salts': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-bile-pigments': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-blood': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-nitrite': ['Negative', 'Positive'],
  'urine-urobilinogen': ['Normal (0.2 - 1.0 mg/dL)', 'Increased', 'Absent'],
  'urine-leukocyte-esterase': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],

  // Urine Physical
  'urine-color': ['Pale Yellow', 'Yellow', 'Dark Yellow', 'Amber', 'Reddish', 'Straw', 'Clear', 'Smoky'],
  'urine-app': ['Clear', 'Slightly Turbid', 'Turbid', 'Hazy'],
  'urine-bacteria': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],
  'urine-yeast': ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'],

  // Blood Grouping
  'blood-group': [
    'A Positive (A+)',
    'B Positive (B+)',
    'O Positive (O+)',
    'AB Positive (AB+)',
    'A Negative (A-)',
    'B Negative (B-)',
    'O Negative (O-)',
    'AB Negative (AB-)',
  ],
  'rh-factor': ['Positive (Rh+)', 'Negative (Rh-)'],

  // Serology / Infectious Screenings
  'sero-hiv': ['Non-Reactive', 'Reactive', 'Invalid'],
  'sero-hbsag': ['Non-Reactive', 'Reactive', 'Invalid'],
  'sero-hcv': ['Non-Reactive', 'Reactive', 'Invalid'],
  'sero-vdrl': ['Non-Reactive', 'Reactive', 'Weakly Reactive'],
  'sero-pregnancy': ['Negative', 'Positive', 'Invalid'],
  'sero-dengue': ['Negative / Non-Reactive', 'Positive / Reactive', 'Equivocal', 'Invalid'],
  'sero-mp': [
    'Negative (No Parasite Seen)',
    'Positive for Plasmodium vivax (P.v)',
    'Positive for Plasmodium falciparum (P.f)',
    'Positive for Mixed (P.v + P.f)',
  ],
  'sero-widal': [
    'Negative (TO < 1:80, TH < 1:80)',
    'Positive (TO >= 1:160, TH >= 1:160)',
    'TO 1:80, TH 1:80 (Borderline)',
    'Invalid',
  ],
  'sero-ra': ['Negative (< 8.0 IU/mL)', 'Positive (>= 8.0 IU/mL)'],
  'sero-aso': ['Negative (< 200 IU/mL)', 'Positive (>= 200 IU/mL)'],
  'sero-h-pylori': ['Negative', 'Positive'],
  'sero-troponin-i': ['Negative (< 0.05 ng/mL)', 'Positive (>= 0.05 ng/mL)'],

  // CBC Peripheral Blood Smear Morphology
  'cbc-pbs-rbc': [
    'Normocytic normochromic',
    'Microcytic hypochromic',
    'Macrocytic normochromic',
    'Dimorphic picture',
    'Normocytic hypochromic',
    'Anisopoikilocytosis seen',
    'Target cells / Pencil cells seen',
    'Polychromasia seen',
  ],
  'cbc-pbs-wbc': [
    'Normal morphology / Adequate',
    'Leukopenia',
    'Leukocytosis',
    'Neutrophilia with toxic granules',
    'Lymphocytosis / Atypical lymphocytes',
    'Eosinophilia noted',
    'Shift to left noted',
    'Blasts / Immature cells seen',
  ],
  'cbc-pbs-platelet': [
    'Adequate on smear',
    'Reduced',
    'Markedly reduced',
    'Increased',
    'Giant platelets seen',
    'Platelet clumps seen',
  ],
};

/**
 * Determine the exact field type for a parameter
 */
export function getParameterFieldType(param?: Partial<TestParameter>, testName?: string, category?: string): ParameterFieldType {
  if (param?.fieldType) return param.fieldType;
  if (param?.resultType === 'Calculated') return 'Calculated';

  const n = (testName || param?.name || '').toLowerCase();
  const cat = (category || param?.category || '').toLowerCase();
  const id = (param?.id || '').toLowerCase();

  // Calculated formulas
  if (
    id.includes('indirect') ||
    id.includes('ibili') ||
    id.includes('mcv') ||
    id.includes('mchc') ||
    id.includes('mch') ||
    id.includes('rpi') ||
    id.includes('anc') ||
    id.includes('alc') ||
    id.includes('aec') ||
    id.includes('amc') ||
    id.includes('abc') ||
    id.includes('glob') ||
    id.includes('ag') ||
    id.includes('bun-creat') ||
    id.includes('urea-creat') ||
    id.includes('egfr') ||
    id.includes('uacr') ||
    id.includes('upcr') ||
    id.includes('anion-gap') ||
    id.includes('corr-ca') ||
    id.includes('osmolality') ||
    id.includes('creat-clearance') ||
    id.includes('chol-hdl') ||
    id.includes('lip-ratio') ||
    id.includes('non-hdl') ||
    id.includes('vldl') ||
    id.includes('eag') ||
    id === 'kft-bun' ||
    id === 'lip-ldl' ||
    n.includes('indirect bilirubin') ||
    n.includes('globulin') ||
    n.includes('a/g ratio') ||
    n.includes('mcv') ||
    n.includes('mchc') ||
    n.includes('mch') ||
    n.includes('egfr') ||
    n.includes('uacr') ||
    n.includes('upcr') ||
    n.includes('anion gap') ||
    n.includes('corrected')
  ) {
    return 'Calculated';
  }

  // Text Area / Microscopy
  if (
    n.includes('peripheral smear') ||
    n.includes('smear comment') ||
    n.includes('microscopy findings') ||
    n.includes('other findings') ||
    n.includes('semen comment') ||
    n.includes('histopathology') ||
    n.includes('microscopic examination')
  ) {
    return 'TextArea';
  }

  // Peripheral Blood Smear qualitative morphology fields
  if (
    id.includes('pbs') ||
    n.includes('rbc morphology') ||
    n.includes('wbc morphology') ||
    n.includes('platelet on smear')
  ) {
    return 'Dropdown';
  }

  // Blood Group
  if (n.includes('blood group') || n.includes('रक्तगट')) {
    return 'Dropdown';
  }

  // Qualitative urine chemical
  if (
    (cat.includes('urine') || id.includes('urine')) &&
    (n.includes('sugar') ||
      n.includes('glucose') ||
      n.includes('protein') ||
      n.includes('albumin') ||
      n.includes('ketone') ||
      n.includes('bile') ||
      n.includes('blood') ||
      n.includes('nitrite') ||
      n.includes('color') ||
      n.includes('appearance') ||
      n.includes('bacteria'))
  ) {
    return 'Dropdown';
  }

  // Positive / Negative Screenings
  if (
    id.includes('hiv') ||
    id.includes('hbsag') ||
    id.includes('hcv') ||
    id.includes('widal') ||
    id.includes('dengue') ||
    id.includes('malaria') ||
    id.includes('pregnancy') ||
    id.includes('vdrl') ||
    n.includes('hiv') ||
    n.includes('hbsag') ||
    n.includes('anti-hcv') ||
    n.includes('dengue ns1') ||
    n.includes('malaria parasite') ||
    n.includes('pregnancy test') ||
    n.includes('widal')
  ) {
    return 'Positive/Negative';
  }

  // Text Range / cell counts like 1-2 /HPF
  if (
    (cat.includes('urine') && (n.includes('pus') || n.includes('epithelial') || n.includes('rbc') || n.includes('casts') || n.includes('crystals'))) ||
    n.includes('rh type') ||
    n.includes('organism')
  ) {
    return 'Text';
  }

  // Default is Numeric for standard blood investigations
  return 'Numeric';
}

/**
 * Get parameter-specific dropdown options strictly for that parameter
 */
export function getParameterDropdownOptions(param?: Partial<TestParameter>, testName?: string): string[] {
  if (param?.dropdownOptions && param.dropdownOptions.length > 0) {
    return param.dropdownOptions;
  }

  const id = (param?.id || '').toLowerCase();
  const n = (testName || param?.name || '').toLowerCase();

  // Match by id first
  for (const key in PARAMETER_DROPDOWN_OPTIONS) {
    if (id.includes(key)) {
      return PARAMETER_DROPDOWN_OPTIONS[key];
    }
  }

  // Match by name
  if (n.includes('blood group') || n.includes('रक्तगट')) return PARAMETER_DROPDOWN_OPTIONS['blood-group'];
  if (n.includes('sugar') || n.includes('glucose')) return PARAMETER_DROPDOWN_OPTIONS['urine-sugar'];
  if (n.includes('albumin') || n.includes('protein')) return PARAMETER_DROPDOWN_OPTIONS['urine-alb'];
  if (n.includes('ketone')) return PARAMETER_DROPDOWN_OPTIONS['urine-ketone'];
  if (n.includes('bile salt')) return PARAMETER_DROPDOWN_OPTIONS['urine-bile-salts'];
  if (n.includes('bile pigment')) return PARAMETER_DROPDOWN_OPTIONS['urine-bile-pigments'];
  if (n.includes('color') || n.includes('colour')) return PARAMETER_DROPDOWN_OPTIONS['urine-color'];
  if (n.includes('appearance')) return PARAMETER_DROPDOWN_OPTIONS['urine-app'];
  if (n.includes('bacteria')) return PARAMETER_DROPDOWN_OPTIONS['urine-bacteria'];
  if (n.includes('hiv')) return PARAMETER_DROPDOWN_OPTIONS['sero-hiv'];
  if (n.includes('hbsag')) return PARAMETER_DROPDOWN_OPTIONS['sero-hbsag'];
  if (n.includes('hcv')) return PARAMETER_DROPDOWN_OPTIONS['sero-hcv'];
  if (n.includes('dengue')) return PARAMETER_DROPDOWN_OPTIONS['sero-dengue'];
  if (n.includes('malaria')) return PARAMETER_DROPDOWN_OPTIONS['sero-mp'];
  if (n.includes('widal') || n.includes('typhoid')) return PARAMETER_DROPDOWN_OPTIONS['sero-widal'];
  if (n.includes('pregnancy')) return PARAMETER_DROPDOWN_OPTIONS['sero-pregnancy'];
  if (n.includes('vdrl')) return PARAMETER_DROPDOWN_OPTIONS['sero-vdrl'];

  return ['Negative', 'Positive', 'Invalid'];
}

/**
 * Find previous result for a patient & parameter for reference lookup
 */
export function findPreviousResultForParameter(
  patientIdOrName: string,
  testId: string,
  testName: string,
  currentReportId: string,
  allReports: PatientLabReport[]
): { value: string; date: string; reportId: string } | null {
  if (!patientIdOrName || !allReports || allReports.length === 0) return null;

  const cleanQuery = patientIdOrName.toLowerCase().trim();
  const cleanTestName = testName.toLowerCase().trim();

  // Filter historical reports matching patient
  const patientHistory = allReports.filter((r) => {
    if (r.id === currentReportId) return false;
    const p = r.patient;
    return (
      (p.patientId && p.patientId.toLowerCase() === cleanQuery) ||
      (p.fullName && p.fullName.toLowerCase().trim() === cleanQuery)
    );
  });

  if (patientHistory.length === 0) return null;

  // Sort latest first
  patientHistory.sort((a, b) => {
    const da = a.patient.reportDate || a.createdAt;
    const db = b.patient.reportDate || b.createdAt;
    return db.localeCompare(da);
  });

  for (const rep of patientHistory) {
    const match = rep.results.find(
      (r) => r.testId === testId || r.testName.toLowerCase().trim() === cleanTestName
    );
    if (match && match.result && match.result.trim() !== '') {
      return {
        value: match.result,
        date: rep.patient.reportDate || rep.createdAt.slice(0, 10),
        reportId: rep.id,
      };
    }
  }

  return null;
}

export type CbcDiffRole =
  | 'neut'
  | 'lymph5'
  | 'eos'
  | 'mono'
  | 'baso'
  | 'lymph3'
  | 'mid3'
  | 'gran3';

/**
 * Identify whether a result row is a 5-part or 3-part CBC Differential Count percentage field.
 * Explicitly excludes absolute counts (ANC/ALC/AEC/AMC/ABC).
 */
export function classifyCbcDiffRole(
  item: Pick<TestResultValue, 'testId' | 'testName'>
): CbcDiffRole | null {
  const id = (item.testId || '').toLowerCase();
  const name = (item.testName || '').toLowerCase();
  const combined = `${id} ${name}`;
  if (
    combined.includes('anc') ||
    combined.includes('alc') ||
    combined.includes('aec') ||
    combined.includes('amc') ||
    combined.includes('abc') ||
    combined.includes('absolute')
  ) {
    return null;
  }
  // Check 3-part first so "lymph%" is not confused with 5-part "lympho"
  if (combined.includes('lymph%') || combined.includes('cbc-3part-lymph')) return 'lymph3';
  if (combined.includes('mid%') || combined.includes('cbc-3part-mid')) return 'mid3';
  if (combined.includes('gran%') || combined.includes('cbc-3part-gran')) return 'gran3';

  if (combined.includes('neutro') || combined.includes('cbc-neut')) return 'neut';
  if (combined.includes('lympho') || combined.includes('cbc-lymph')) return 'lymph5';
  if (combined.includes('eosino') || combined.includes('cbc-eos')) return 'eos';
  if (combined.includes('mono') || combined.includes('cbc-mono')) return 'mono';
  if (combined.includes('baso') || combined.includes('cbc-baso')) return 'baso';
  return null;
}

/**
 * Auto-calculate Eosinophils = 100 - (Neutrophils + Lymphocytes + Monocytes).
 * Basophils is intentionally excluded from auto-calculation so when Basophils
 * needs to be entered, the operator manually adjusts the differential total to 100%.
 * Runs ONLY when the edited row is Neutrophils, Lymphocytes, or Monocytes,
 * so direct manual edits to Eosinophils or Basophils are never overwritten.
 */
export function autoCalculateCbcEosinophils(
  results: TestResultValue[],
  editedIndex: number,
  testMasters?: TestParameter[],
  _gender?: 'Male' | 'Female' | 'Other',
  _ageYears?: number
): TestResultValue[] {
  const editedRow = results[editedIndex];
  if (!editedRow) return results;
  const role = classifyCbcDiffRole(editedRow);
  if (role !== 'neut' && role !== 'lymph5' && role !== 'mono') {
    return results;
  }

  const findIndexByRole = (target: CbcDiffRole) =>
    results.findIndex((r) => classifyCbcDiffRole(r) === target);

  const parseNumAt = (idx: number): number | null => {
    if (idx < 0) return null;
    const raw = (results[idx]?.result || '').trim();
    if (!raw || raw === '-') return null;
    const num = parseFloat(raw.replace(/,/g, ''));
    return isNaN(num) ? null : num;
  };

  const eosIdx = findIndexByRole('eos');
  if (eosIdx < 0) return results;

  const neut = parseNumAt(findIndexByRole('neut'));
  const lymph = parseNumAt(findIndexByRole('lymph5'));
  const mono = parseNumAt(findIndexByRole('mono'));

  if (neut === null || lymph === null || mono === null) {
    return results;
  }
  if (neut < 0 || lymph < 0 || mono < 0) {
    return results;
  }

  const enteredSum = Math.round((neut + lymph + mono) * 10) / 10;
  const computedEos = Math.round((100 - enteredSum) * 10) / 10;

  const eosRow = results[eosIdx];
  const eosMaster = testMasters?.find((m) => m.id === eosRow.testId);
  const minNormal = eosMaster?.minNormal ?? 1;
  const maxNormal = eosMaster?.maxNormal ?? 6;

  let nextStatus: TestResultValue['status'] = 'normal';
  let warning: string | undefined = undefined;
  if (computedEos < 0) {
    nextStatus = 'critical';
    warning = `N+L+M ची बेरीज ${enteredSum}% आहे (१००% पेक्षा जास्त)! इओसिनोफिल्स ऋण (${computedEos}%) झाले आहे — कृपया आकडे तपासा.`;
  } else if (computedEos > maxNormal) {
    nextStatus = 'high';
  } else if (computedEos < minNormal) {
    nextStatus = 'low';
  }

  const next = [...results];
  next[eosIdx] = {
    ...eosRow,
    result: String(computedEos),
    numericResult: computedEos,
    status: nextStatus,
    calculationWarning: warning,
  };
  return next;
}

/**
 * Validate Differential Count sum in CBC
 * Supports 5-part (Neutrophils + Lymphocytes + Eosinophils + Monocytes + Basophils)
 * and 3-part (Lymph% + Mid% + Gran%) separately without mixing.
 * STRICT RULE: Differential sum MUST equal exactly 100% (NO 98-102% tolerance)
 * and no component may be negative.
 */
export function validateCbcDifferentialCount(results: TestResultValue[]): {
  isDifferentialPresent: boolean;
  mode?: '5-part' | '3-part' | 'mixed';
  totalPercentage: number;
  isExact100: boolean;
  hasNegativeValue: boolean;
  filledCount: number;
  shouldBlockFinalization: boolean;
  warning?: string;
} {
  const getValByRole = (targetRole: CbcDiffRole): number | null => {
    const found = results.find((r) => classifyCbcDiffRole(r) === targetRole);
    if (!found || !found.result || found.result.trim() === '' || found.result.trim() === '-') return null;
    const num = parseFloat(found.result.replace(/,/g, ''));
    return isNaN(num) ? null : num;
  };

  // 5-part components
  const neut = getValByRole('neut');
  const lymph5 = getValByRole('lymph5');
  const eosino = getValByRole('eos');
  const mono = getValByRole('mono');
  const baso = getValByRole('baso');

  // 3-part components (strictly separate from 5-part)
  const lymph3 = getValByRole('lymph3');
  const mid3 = getValByRole('mid3');
  const gran3 = getValByRole('gran3');

  const fivePartVals = [neut, lymph5, eosino, mono, baso].filter((v) => v !== null) as number[];
  const threePartVals = [lymph3, mid3, gran3].filter((v) => v !== null) as number[];
  const hasNegative = [...fivePartVals, ...threePartVals].some((v) => v < 0);

  if (fivePartVals.length >= 2 && threePartVals.length >= 2) {
    return {
      isDifferentialPresent: true,
      mode: 'mixed',
      totalPercentage: 0,
      isExact100: false,
      hasNegativeValue: hasNegative,
      filledCount: fivePartVals.length + threePartVals.length,
      shouldBlockFinalization: true,
      warning: '३-पार्ट (Lymph%/Mid%/Gran%) आणि ५-पार्ट (Neut/Lymph/Eos/Mono/Baso) डिफरेंशियल एकाच वेळी मिसळले आहेत — कृपया एकच योग्य पद्धत वापरा.',
    };
  }

  if (threePartVals.length > 0 && fivePartVals.length === 0) {
    const sum3 = threePartVals.reduce((s, v) => s + v, 0);
    const rounded3 = Math.round(sum3 * 10) / 10;
    if (hasNegative) {
      return {
        isDifferentialPresent: true,
        mode: '3-part',
        totalPercentage: rounded3,
        isExact100: false,
        hasNegativeValue: true,
        filledCount: threePartVals.length,
        shouldBlockFinalization: true,
        warning: `३-पार्ट डिफरेंशियलमध्ये ऋण (-) मूल्य आढळले आहे — कृपया दुरुस्त करा (एकूण बेरीज ${rounded3}%).`,
      };
    }
    if (rounded3 > 100 || (threePartVals.length === 3 && rounded3 !== 100)) {
      return {
        isDifferentialPresent: true,
        mode: '3-part',
        totalPercentage: rounded3,
        isExact100: false,
        hasNegativeValue: false,
        filledCount: threePartVals.length,
        shouldBlockFinalization: true,
        warning: `३-पार्ट डिफरेंशियल बेरीज ${rounded3}% आहे — ती तंतोतंत १००% असणे आवश्यक आहे.`,
      };
    }
    if (threePartVals.length < 3) {
      return {
        isDifferentialPresent: false,
        mode: '3-part',
        totalPercentage: rounded3,
        isExact100: true,
        hasNegativeValue: false,
        filledCount: threePartVals.length,
        shouldBlockFinalization: false,
      };
    }
    return {
      isDifferentialPresent: true,
      mode: '3-part',
      totalPercentage: rounded3,
      isExact100: true,
      hasNegativeValue: false,
      filledCount: threePartVals.length,
      shouldBlockFinalization: false,
    };
  }

  const countNonNull5 = fivePartVals.length;
  const sum5 = (neut || 0) + (lymph5 || 0) + (eosino || 0) + (mono || 0) + (baso || 0);
  const rounded5 = Math.round(sum5 * 10) / 10;

  if (countNonNull5 === 0) {
    return {
      isDifferentialPresent: false,
      totalPercentage: 0,
      isExact100: true,
      hasNegativeValue: false,
      filledCount: 0,
      shouldBlockFinalization: false,
    };
  }

  if (hasNegative) {
    return {
      isDifferentialPresent: true,
      mode: '5-part',
      totalPercentage: rounded5,
      isExact100: false,
      hasNegativeValue: true,
      filledCount: countNonNull5,
      shouldBlockFinalization: true,
      warning: `डिफरेंशियल काउंटमध्ये ऋण (-) मूल्य आहे (बेरीज ${rounded5}%). कृपया १००% च्या आत वैध आकडे टाका — सेव्ह/प्रिंट लॉक आहे.`,
    };
  }

  if (rounded5 > 100) {
    return {
      isDifferentialPresent: true,
      mode: '5-part',
      totalPercentage: rounded5,
      isExact100: false,
      hasNegativeValue: false,
      filledCount: countNonNull5,
      shouldBlockFinalization: true,
      warning: `डिफरेंशियल पेशींची बेरीज ${rounded5}% झाली आहे (१००% पेक्षा जास्त)! १००% होईपर्यंत सेव्ह/प्रिंट लॉक आहे.`,
    };
  }

  if (countNonNull5 < 3) {
    return {
      isDifferentialPresent: false,
      mode: '5-part',
      totalPercentage: rounded5,
      isExact100: true,
      hasNegativeValue: false,
      filledCount: countNonNull5,
      shouldBlockFinalization: false,
    };
  }

  if (rounded5 !== 100) {
    return {
      isDifferentialPresent: true,
      mode: '5-part',
      totalPercentage: rounded5,
      isExact100: false,
      hasNegativeValue: false,
      filledCount: countNonNull5,
      shouldBlockFinalization: true,
      warning: `डिफरेंशियल पेशींची बेरीज ${rounded5}% आहे — ती तंतोतंत १००% असणे आवश्यक आहे. १००% होईपर्यंत सेव्ह/प्रिंट लॉक आहे.`,
    };
  }

  return {
    isDifferentialPresent: true,
    mode: '5-part',
    totalPercentage: rounded5,
    isExact100: true,
    hasNegativeValue: false,
    filledCount: countNonNull5,
    shouldBlockFinalization: false,
  };
}

/**
 * Validate Bilirubin logic: Direct Bilirubin must be <= Total Bilirubin
 */
export function validateBilirubinLogic(results: TestResultValue[]): {
  isValid: boolean;
  warning?: string;
} {
  const totalBili = results.find((r) => {
    const n = (r.testName + ' ' + r.testId).toLowerCase();
    return n.includes('bili') && n.includes('total') && !n.includes('direct');
  });

  const directBili = results.find((r) => {
    const n = (r.testName + ' ' + r.testId).toLowerCase();
    return n.includes('bili') && n.includes('direct') && !n.includes('indirect');
  });

  if (!totalBili?.result || !directBili?.result) {
    return { isValid: true };
  }

  const totVal = parseFloat(totalBili.result.replace(/,/g, ''));
  const dirVal = parseFloat(directBili.result.replace(/,/g, ''));

  if (!isNaN(totVal) && !isNaN(dirVal) && dirVal > totVal) {
    return {
      isValid: false,
      warning: `डायरेक्ट बिलीरुबिन (${dirVal}) हे टोटल बिलीरुबिन (${totVal}) पेक्षा जास्त असू शकत नाही. कृपया व्हॅल्यू तपासून घ्या.`,
    };
  }

  return { isValid: true };
}
