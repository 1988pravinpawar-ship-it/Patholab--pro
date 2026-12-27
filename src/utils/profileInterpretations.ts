import { LabSettings, ProfileInterpretationOverride } from '../types/pathology';

export interface DefaultProfileInterpretation {
  key: string;
  title: string;
  method: string;
  defaultEnabled: boolean;
  text: string;
}

export const DEFAULT_MEDICO_LEGAL_DISCLAIMER =
  'Clinical Note & Lab Limitations: Test results must be correlated clinically by a qualified physician with history, symptoms, and other investigations. Results may be affected by biological variation, diet/fasting status, medications, sample quality (hemolysis/lipemia/clotting), or assay interference; repeat testing with a fresh sample is advised if clinically inconsistent. This report is strictly for clinical correlation and is NOT valid for medico-legal or court purposes.';

export const DEFAULT_PROFILE_INTERPRETATIONS: Record<string, DefaultProfileInterpretation> = {
  diabetes: {
    key: 'diabetes',
    title: 'Interpretation (Diabetes / Glucose)',
    method: 'GOD-POD / Hexokinase / HPLC',
    defaultEnabled: true,
    text: 'WHO / ADA Reference: Fasting Glucose (mg/dL): Normal <100 | Impaired Fasting 100–125 | Diabetes ≥126. HbA1c (%): Normal <5.7 | Prediabetes 5.7–6.4 | Diabetes ≥6.5. PPBS/RBS ≥200 with classic symptoms suggests diabetes. Conditions affecting RBC lifespan (anemia, hemoglobinopathy) may alter HbA1c.',
  },
  lipid: {
    key: 'lipid',
    title: 'Interpretation (Lipid Profile)',
    method: 'Enzymatic Colorimetric / Direct Homogeneous',
    defaultEnabled: true,
    text: 'Standard Reference (NCEP ATP III): Total Cholesterol <200 Desirable | 200–239 Borderline | ≥240 High. LDL <100 Optimal | ≥160 High. HDL <40 (M) / <50 (F) Low. Triglycerides <150 Normal | 150–199 Borderline | ≥200 High. Fasting sample (9–12 hrs) is recommended for accurate triglycerides & LDL.',
  },
  thyroid: {
    key: 'thyroid',
    title: 'Interpretation (Thyroid Profile)',
    method: 'CLIA / ECLIA Immunoassay',
    defaultEnabled: true,
    text: 'Elevated TSH with low FT4/T4 suggests primary hypothyroidism; suppressed TSH with raised FT4/T3 suggests hyperthyroidism. Subclinical dysfunction may show isolated TSH change. Pregnancy, acute non-thyroidal illness, and biotin/thyroid medications can influence results.',
  },
  lft: {
    key: 'lft',
    title: 'Interpretation (Liver Function)',
    method: 'IFCC Kinetic / Diazo / Biuret / BCG',
    defaultEnabled: true,
    text: 'Predominant SGOT/SGPT elevation suggests hepatocellular injury; raised ALP/GGT with direct bilirubin suggests cholestasis or biliary obstruction. Low albumin or reversed A:G ratio may reflect chronic liver disease or poor nutrition. Correlate with clinical history, medications, and imaging.',
  },
  kft: {
    key: 'kft',
    title: 'Interpretation (Kidney Function)',
    method: 'Modified Jaffe / Urease / Uricase',
    defaultEnabled: true,
    text: 'KDIGO eGFR (mL/min/1.73m²): G1 ≥90 | G2 60–89 | G3a 45–59 | G3b 30–44 | G4 15–29 | G5 <15. uACR (mg/g): A1 <30 | A2 30–300 | A3 >300. Hydration status, muscle mass, diet, and acute illness affect creatinine & BUN. Persistent abnormality (>3 months) needs nephrology review.',
  },
  coagulation: {
    key: 'coagulation',
    title: 'Interpretation (Coagulation / PT-INR)',
    method: 'Optical / Mechanical Clot Detection',
    defaultEnabled: true,
    text: 'Normal INR: 0.8–1.2. Typical oral anticoagulant (Warfarin) target INR: 2.0–3.0 (higher for certain mechanical valves). INR >3.5 indicates increased bleeding risk and requires urgent physician review. INR depends on accurate Control PT (MNPT) and active reagent lot ISI.',
  },
  widal: {
    key: 'widal',
    title: 'Interpretation (Widal Test)',
    method: 'Slide / Tube Agglutination',
    defaultEnabled: true,
    text: 'Single-sample Widal is a presumptive screening test only and may show false positives due to prior infection, vaccination, or endemic exposure. A 4-fold rise in paired sera (7–14 days apart) is more significant. Blood culture remains the gold standard for enteric fever.',
  },
  dengue: {
    key: 'dengue',
    title: 'Interpretation (Dengue)',
    method: 'Immunochromatographic Rapid Assay',
    defaultEnabled: true,
    text: 'NS1 antigen is typically detectable during Days 1–5 of fever; IgM appears around Days 4–5 and IgG rises in secondary/past infection. A negative rapid card test does not exclude early dengue; repeat testing or ELISA/PCR is advised if clinical suspicion persists.',
  },
  malaria: {
    key: 'malaria',
    title: 'Interpretation (Malaria)',
    method: 'Rapid Antigen Card / Peripheral Smear',
    defaultEnabled: true,
    text: 'Rapid antigen cards screen for P. falciparum/P. vivax but may miss low parasitemia or non-target species. Thick & thin peripheral blood smear microscopy remains the reference method for confirmation, speciation, and parasite load assessment.',
  },
  serology: {
    key: 'serology',
    title: 'Interpretation (Serology / Rapid Screening)',
    method: 'Immunochromatographic / Latex Agglutination',
    defaultEnabled: true,
    text: 'Rapid/immunochromatographic tests are qualitative screening assays only and cannot detect infection during the early window period. Reactive results must be confirmed by standard confirmatory assays (ELISA / CLIA / Western Blot / PCR) before final diagnosis or counseling.',
  },
  iron: {
    key: 'iron',
    title: 'Interpretation (Iron Studies)',
    method: 'Ferrozine Colorimetric / CLIA',
    defaultEnabled: true,
    text: 'Low ferritin with low serum iron and high TIBC indicates iron deficiency. Ferritin is an acute-phase reactant and may be falsely elevated during infection, inflammation, or liver disease. Interpret together with CBC red cell indices (Hb, MCV, MCH, RDW).',
  },
  vitamin: {
    key: 'vitamin',
    title: 'Interpretation (Vitamins)',
    method: 'CLIA / ECLIA Chemiluminescence',
    defaultEnabled: true,
    text: 'Vitamin D (25-OH): <20 ng/mL Deficient | 20–29 Insufficient | 30–100 Sufficient. Vitamin B12: <200 pg/mL Low | 200–300 Borderline | >300 Normal. Recent supplementation or dietary intake may alter circulating levels; correlate with clinical symptoms.',
  },
  cardiac: {
    key: 'cardiac',
    title: 'Interpretation (Cardiac Markers)',
    method: 'CLIA / Immunoassay / Kinetic',
    defaultEnabled: true,
    text: 'Troponin and CK-MB should always be interpreted alongside ECG findings, chest pain onset time, and serial measurements (0 / 1–3 hrs). Single normal early result does not exclude acute coronary syndrome. Kidney disease or severe sepsis may cause mild troponin rise.',
  },
  pancreas: {
    key: 'pancreas',
    title: 'Interpretation (Pancreatic Enzymes)',
    method: 'Enzymatic Colorimetric / CNPG3',
    defaultEnabled: true,
    text: 'Serum Amylase/Lipase >3× upper limit of normal with typical epigastric pain supports acute pancreatitis. Mild elevations may occur in renal impairment, salivary gland disorders, or bowel pathology. Correlate with imaging (USG/CT).',
  },
  urine: {
    key: 'urine',
    title: 'Interpretation (Urine Examination)',
    method: 'Dipstick / Microscopy',
    defaultEnabled: true,
    text: 'Delayed analysis (>2 hrs at room temperature), improper mid-stream collection, or menstruation may cause artifacts (bacteria, crystals, RBCs). For suspected UTI, correlate pus cells/nitrites with Urine Culture & Sensitivity. Early negative UPT may require repeat after 5–7 days.',
  },
  electrolytes: {
    key: 'electrolytes',
    title: 'Interpretation (Electrolytes)',
    method: 'Direct / Indirect ISE',
    defaultEnabled: false,
    text: 'Critical Na+/K+ values require immediate repeat verification to exclude hemolysis (pseudohyperkalemia), delayed serum separation, or IV fluid contamination. Always correlate with hydration status, renal function, and ECG.',
  },
  cbc: {
    key: 'cbc',
    title: 'Interpretation (CBC)',
    method: 'Automated Impedance / Spectrophotometry',
    defaultEnabled: false,
    text: 'WHO Anemia Hb cutoffs (g/dL): Adult Male <13.0 | Non-pregnant Female <12.0 | Pregnant Female <11.0. Correlate WBC, DLC, and platelet flags with peripheral smear examination and clinical findings before initiating treatment.',
  },
  bloodgroup: {
    key: 'bloodgroup',
    title: 'Interpretation (Blood Group)',
    method: 'Slide / Tube Agglutination',
    defaultEnabled: false,
    text: 'ABO & Rh typing is performed by standard agglutination method. Weak D (Du) variants may require confirmation at a blood bank prior to transfusion or antenatal prophylaxis.',
  },
  esr: {
    key: 'esr',
    title: 'Interpretation (ESR)',
    method: 'Westergren / Automated ESR',
    defaultEnabled: false,
    text: 'ESR is a non-specific marker of inflammation that rises with age, pregnancy, anemia, and infection. Normal ESR does not exclude active disease; correlate with CRP and clinical evaluation.',
  },
};

export function resolveProfileInterpretationKey(categoryName: string): string {
  const c = String(categoryName || '').toLowerCase();
  if (c.includes('blood group') || c.includes('abo') || c.includes('rh typing')) return 'bloodgroup';
  if (c.includes('widal')) return 'widal';
  if (c.includes('dengue')) return 'dengue';
  if (c.includes('malaria') || c.includes('mp ')) return 'malaria';
  if (c.includes('coag') || c.includes('pt') || c.includes('inr') || c.includes('aptt') || c.includes('bleeding') || c.includes('clotting')) return 'coagulation';
  if (c.includes('diab') || c.includes('glucose') || c.includes('sugar') || c.includes('hba1c')) return 'diabetes';
  if (c.includes('lipid') || c.includes('cholesterol')) return 'lipid';
  if (c.includes('thyroid') || c.includes('tsh')) return 'thyroid';
  if (c.includes('liver') || c.includes('lft') || c.includes('hepatic') || c.includes('bilirubin')) return 'lft';
  if (c.includes('kidney') || c.includes('renal') || c.includes('kft') || c.includes('rft')) return 'kft';
  if (c.includes('electrolyte')) return 'electrolytes';
  if (c.includes('iron') || c.includes('ferritin') || c.includes('anemia')) return 'iron';
  if (c.includes('vitamin') || c.includes('vit d') || c.includes('b12')) return 'vitamin';
  if (c.includes('cardiac') || c.includes('troponin') || c.includes('ck-mb')) return 'cardiac';
  if (c.includes('pancrea') || c.includes('amylase') || c.includes('lipase') || c.includes('enzyme')) return 'pancreas';
  if (c.includes('urine') || c.includes('upt') || c.includes('pregnancy')) return 'urine';
  if (c.includes('serolog') || c.includes('hiv') || c.includes('hbsag') || c.includes('hcv') || c.includes('vdrl') || c.includes('crp') || c.includes('rheumatoid') || c.includes('infectious')) return 'serology';
  if (c.includes('esr')) return 'esr';
  if (c.includes('cbc') || c.includes('complete blood') || c.includes('haematology') || c.includes('hematology') || c.includes('hemogram')) return 'cbc';
  return c.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
}

export interface ResolvedProfileInterpretation {
  key: string;
  title: string;
  method: string;
  enabled: boolean;
  text: string;
  defaultEnabled: boolean;
  defaultText: string;
  source: 'report' | 'settings' | 'default' | 'none';
}

export function resolveProfileInterpretation(
  categoryName: string,
  settings?: LabSettings,
  reportOverrides?: Record<string, ProfileInterpretationOverride>
): ResolvedProfileInterpretation {
  const key = resolveProfileInterpretationKey(categoryName);
  const def = DEFAULT_PROFILE_INTERPRETATIONS[key];
  const fallbackTitle = def?.title || `Interpretation (${String(categoryName || '').trim()})`;
  const method = def?.method || '';
  const defaultEnabled = def?.defaultEnabled ?? false;
  const defaultText = def?.text ?? '';

  const repOv = reportOverrides?.[key];
  if (repOv) {
    return {
      key,
      title: fallbackTitle,
      method,
      enabled: Boolean(repOv.enabled),
      text: repOv.text ?? defaultText,
      defaultEnabled,
      defaultText,
      source: 'report',
    };
  }

  const setOv = settings?.profileInterpretationOverrides?.[key];
  if (setOv) {
    return {
      key,
      title: fallbackTitle,
      method,
      enabled: Boolean(setOv.enabled),
      text: setOv.text ?? defaultText,
      defaultEnabled,
      defaultText,
      source: 'settings',
    };
  }

  return {
    key,
    title: fallbackTitle,
    method,
    enabled: defaultEnabled,
    text: defaultText,
    defaultEnabled,
    defaultText,
    source: def ? 'default' : 'none',
  };
}

export function getCombinedPageInterpKey(pageNumber: number): string {
  return `__combined_page_${Math.max(1, Math.floor(pageNumber || 1))}`;
}

export function isPageInterpretationsCombined(
  pageNumber: number,
  reportOverrides?: Record<string, ProfileInterpretationOverride>
): boolean {
  return Boolean(reportOverrides?.[getCombinedPageInterpKey(pageNumber)]?.enabled);
}
