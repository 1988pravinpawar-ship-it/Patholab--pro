import { LabSettings, ProfileInterpretationOverride } from '../types/pathology';

export interface DefaultProfileInterpretation {
  key: string;
  title: string;
  method: string;
  defaultEnabled: boolean;
  text: string;
}

export interface GroupTestRef {
  testId?: string;
  testName?: string;
}

export const DEFAULT_MEDICO_LEGAL_DISCLAIMER =
  'Clinical Note & Lab Limitations: Test results must be correlated clinically by a qualified physician with history, symptoms, and other investigations. Results may be affected by biological variation, diet/fasting status, medications, sample quality (hemolysis/lipemia/clotting), or assay interference; repeat testing with a fresh sample is advised if clinically inconsistent. This report is strictly for clinical correlation and is NOT valid for medico-legal or court purposes.';

/**
 * Standard NABL / Indian reference-lab quality interpretations (modeled on clinical best practices
 * used by major Indian diagnostic networks such as Thyrocare, Metropolis, Lal PathLabs & Agilus).
 */
export const DEFAULT_PROFILE_INTERPRETATIONS: Record<string, DefaultProfileInterpretation> = {
  // --- Dedicated Single / Sub-Panel Liver Tests ---
  bilirubin: {
    key: 'bilirubin',
    title: 'Interpretation (Bilirubin)',
    method: 'Diazo (Jendrassik-Grof) / Calculated (Indirect)',
    defaultEnabled: false,
    text:
      'Total Bilirubin = Direct (Conjugated) + Indirect (Unconjugated). ' +
      'Predominant Indirect rise suggests pre-hepatic causes (hemolysis, Gilbert syndrome, resorbing hematoma) or neonatal physiological jaundice. ' +
      'Predominant Direct rise (>20–30% of Total or >0.3 mg/dL) suggests hepatocellular injury (viral/alcoholic/drug-induced hepatitis) or cholestasis/biliary obstruction (gallstones, stricture). ' +
      'Note: Sample exposure to bright light lowers bilirubin; hemolysis or lipemia may interfere. Correlate clinically and with LFT/USG if elevated.',
  },
  liver_enzymes: {
    key: 'liver_enzymes',
    title: 'Interpretation (Liver Enzymes — SGOT / SGPT)',
    method: 'IFCC Kinetic without Pyridoxal Phosphate',
    defaultEnabled: false,
    text:
      'SGPT (ALT) is relatively liver-specific; SGOT (AST) is also present in heart, skeletal muscle, kidney, and RBCs. ' +
      'Mild-to-moderate elevation (<5× ULN) is seen in fatty liver (MASLD/NAFLD), chronic viral hepatitis, or medications/alcohol. ' +
      'Marked rise (>10× ULN) suggests acute viral, ischemic, or drug-induced hepatitis. AST:ALT >2:1 often points toward alcoholic liver injury or advanced fibrosis. Correlate clinically.',
  },
  liver_proteins: {
    key: 'liver_proteins',
    title: 'Interpretation (Serum Proteins / Albumin)',
    method: 'Biuret (Total Protein) / BCG (Albumin) / Calculated',
    defaultEnabled: false,
    text:
      'Albumin reflects hepatic synthetic function and nutritional status; low levels occur in chronic liver disease, nephrotic syndrome, malabsorption, or acute-phase inflammation. ' +
      'Elevated Globulin or reversed A:G ratio (<1.0) is seen in chronic infections, autoimmune conditions, liver cirrhosis, or plasma cell disorders (correlate with serum protein electrophoresis if indicated).',
  },
  liver_cholestatic: {
    key: 'liver_cholestatic',
    title: 'Interpretation (ALP / GGT)',
    method: 'IFCC Kinetic (p-NPP / GCNA)',
    defaultEnabled: false,
    text:
      'Alkaline Phosphatase (ALP) is derived from liver (biliary tract), bone, intestine, and placenta; physiological elevation occurs during childhood growth and pregnancy. ' +
      'Concomitant rise in GGT confirms hepatobiliary/cholestatic origin (biliary obstruction, fatty liver, alcohol/drug induction). Isolated ALP rise with normal GGT suggests bone origin.',
  },
  lft: {
    key: 'lft',
    title: 'Interpretation (Liver Function Test — LFT)',
    method: 'Diazo (Jendrassik-Grof) / IFCC Kinetic / Biuret / BCG',
    defaultEnabled: false,
    text:
      'Hepatocellular pattern (predominant SGOT/SGPT rise) suggests viral, fatty, alcoholic, or drug-induced liver injury. ' +
      'Cholestatic pattern (elevated ALP/GGT with direct bilirubin) suggests biliary obstruction or intrahepatic cholestasis. ' +
      'Predominant indirect bilirubin rise suggests hemolysis or Gilbert syndrome. Reduced albumin or reversed A:G ratio reflects impaired hepatic synthesis, chronic liver disease, or poor nutrition. Correlate with clinical history, medications, and imaging (USG).',
  },

  // --- Diabetes & Glucose ---
  hba1c: {
    key: 'hba1c',
    title: 'Interpretation (HbA1c)',
    method: 'HPLC (NGSP / DCCT Standardized) / Immunoturbidimetry',
    defaultEnabled: false,
    text:
      'ADA Criteria — HbA1c (%): Normal <5.7% | Prediabetes 5.7–6.4% | Diabetes ≥6.5% (reflects average plasma glucose over the preceding 2–3 months). ' +
      'Typical target for most non-pregnant adults with diabetes is <7.0% (individualized by physician). ' +
      'Conditions altering RBC lifespan (hemolytic/iron-deficiency anemia, recent transfusion, hemoglobinopathies, CKD, pregnancy) can falsely alter HbA1c.',
  },
  glucose: {
    key: 'glucose',
    title: 'Interpretation (Blood Glucose)',
    method: 'GOD-POD / Hexokinase',
    defaultEnabled: false,
    text:
      'ADA / WHO Criteria (mg/dL) — Fasting (FBS): Normal <100 | Impaired Fasting (Prediabetes) 100–125 | Diabetes ≥126. ' +
      '2-hr Post-Prandial (PPBS): Normal <140 | Impaired Glucose Tolerance 140–199 | Diabetes ≥200. ' +
      'Random (RBS) ≥200 with classic symptoms suggests diabetes. Delayed serum separation causes falsely low values due to glycolysis.',
  },
  diabetes: {
    key: 'diabetes',
    title: 'Interpretation (Diabetes / Glucose Panel)',
    method: 'GOD-POD / Hexokinase / HPLC (NGSP)',
    defaultEnabled: false,
    text:
      'ADA / WHO Reference — Fasting Glucose: Normal <100 | Prediabetes 100–125 | Diabetes ≥126 mg/dL. ' +
      '2-hr PPBS/RBS: Normal <140 | Prediabetes 140–199 | Diabetes ≥200 mg/dL. ' +
      'HbA1c: Normal <5.7% | Prediabetes 5.7–6.4% | Diabetes ≥6.5%. ' +
      'In absence of unequivocal hyperglycemia, diagnosis should be confirmed by repeat testing. Anemia or hemoglobinopathies may affect HbA1c accuracy.',
  },

  // --- Lipid Profile ---
  cholesterol: {
    key: 'cholesterol',
    title: 'Interpretation (Cholesterol / Triglycerides)',
    method: 'Enzymatic Colorimetric (CHOD-POD / GPO-POD)',
    defaultEnabled: false,
    text:
      'NCEP ATP III Reference (mg/dL) — Total Cholesterol: Desirable <200 | Borderline High 200–239 | High ≥240. ' +
      'Triglycerides: Normal <150 | Borderline High 150–199 | High 200–499 | Very High ≥500. ' +
      'Fasting sample (9–12 hours) is recommended for accurate triglyceride measurement. Assess alongside full lipid profile and overall cardiovascular risk.',
  },
  lipid: {
    key: 'lipid',
    title: 'Interpretation (Lipid Profile)',
    method: 'Enzymatic Colorimetric / Direct Homogeneous / Calculated',
    defaultEnabled: false,
    text:
      '1. Friedewald Equation (VLDL = TG/5; LDL = Total Chol − HDL − VLDL) is not valid when Triglycerides ≥400 mg/dL (use Direct LDL). Very high Triglycerides (>500–1000 mg/dL) carry a risk of acute pancreatitis.\n' +
      '2. HDL-Cholesterol ("Good Cholesterol"): <40 mg/dL (Male) / <50 mg/dL (Female) indicates increased cardiac risk; >60 mg/dL is protective.\n' +
      '3. LDL & Non-HDL: Optimal LDL <100 mg/dL | Non-HDL Desirable <130 mg/dL. Fasting sample (9–12 hrs) is recommended for accurate triglyceride measurement.',
  },

  // --- Thyroid ---
  tsh: {
    key: 'tsh',
    title: 'Interpretation (TSH)',
    method: 'CLIA / ECLIA (3rd Generation Ultrasensitive)',
    defaultEnabled: false,
    text:
      'Elevated TSH suggests primary hypothyroidism (subclinical if FT4 is normal; overt if FT4 is low). ' +
      'Suppressed TSH suggests hyperthyroidism (confirm with Free T3 / Free T4). ' +
      'TSH exhibits diurnal variation and may be transiently affected by acute non-thyroidal illness, pregnancy (trimester-specific cutoffs apply), biotin supplements, or thyroid medications.',
  },
  thyroid: {
    key: 'thyroid',
    title: 'Interpretation (Thyroid Profile)',
    method: 'CLIA / ECLIA Immunoassay',
    defaultEnabled: false,
    text:
      'Elevated TSH with low FT4/T4 indicates primary hypothyroidism; isolated mild TSH elevation with normal FT4 suggests subclinical hypothyroidism. ' +
      'Suppressed TSH with elevated FT3/FT4 indicates hyperthyroidism. ' +
      'Trimester-specific ranges apply during pregnancy. Non-thyroidal illness, steroids, amiodarone, biotin, and thyroid replacement therapy can influence results.',
  },

  // --- Kidney / Renal ---
  creatinine: {
    key: 'creatinine',
    title: 'Interpretation (Serum Creatinine / eGFR)',
    method: 'Modified Jaffe Kinetic (IDMS-Traceable) / CKD-EPI',
    defaultEnabled: false,
    text:
      'Creatinine reflects glomerular filtration as well as muscle mass, age, sex, and hydration status. ' +
      'KDIGO eGFR (mL/min/1.73m²): G1 ≥90 | G2 60–89 | G3a 45–59 | G3b 30–44 | G4 15–29 | G5 <15. ' +
      'Dehydration, high-protein diet, or nephrotoxic drugs (NSAIDs/contrast) may acutely raise creatinine. Persistent abnormality >3 months warrants nephrology evaluation.',
  },
  urea: {
    key: 'urea',
    title: 'Interpretation (Blood Urea / BUN)',
    method: 'Urease — GLDH Kinetic',
    defaultEnabled: false,
    text:
      'Elevated Urea/BUN may occur in renal impairment (chronic or acute), dehydration, high-protein intake, GI bleeding, or catabolic states (sepsis, steroids). ' +
      'Low values can be seen in severe liver disease, malnutrition, or pregnancy. Interpret together with Serum Creatinine and clinical hydration status.',
  },
  uric_acid: {
    key: 'uric_acid',
    title: 'Interpretation (Serum Uric Acid)',
    method: 'Uricase — POD Colorimetric',
    defaultEnabled: false,
    text:
      'Hyperuricemia is associated with gout, renal uric acid stones, metabolic syndrome, high-purine diet, alcohol, reduced renal clearance, or diuretics. ' +
      'Note: During an acute gout attack, serum uric acid may appear normal or low; correlate clinically with joint symptoms.',
  },
  kft: {
    key: 'kft',
    title: 'Interpretation (Kidney Function Test — KFT / RFT)',
    method: 'Modified Jaffe (IDMS) / Urease-GLDH / Uricase',
    defaultEnabled: false,
    text:
      'KDIGO eGFR Categories (mL/min/1.73m²): G1 ≥90 | G2 60–89 | G3a 45–59 | G3b 30–44 | G4 15–29 | G5 <15. ' +
      'A BUN:Creatinine ratio >20:1 with raised urea favors pre-renal azotemia (dehydration, reduced perfusion). ' +
      'Hydration, muscle mass, diet, NSAIDs, and acute illness influence creatinine/urea. Persistent abnormalities (>3 months) or albuminuria warrant physician/nephrology follow-up.',
  },

  // --- Coagulation / Infectious / Serology ---
  coagulation: {
    key: 'coagulation',
    title: 'Interpretation (Coagulation / PT-INR)',
    method: 'Optical / Mechanical Clot Detection',
    defaultEnabled: false,
    text:
      'Normal INR: 0.8–1.2. Typical oral anticoagulant (Warfarin) target INR: 2.0–3.0 (2.5–3.5 for select mechanical heart valves). ' +
      'INR >3.5 indicates elevated bleeding risk and requires urgent clinical review. ' +
      'Pre-analytical factors such as under-filled citrate tube, hemolysis, or prolonged tourniquet time can prolong PT/INR.',
  },
  widal: {
    key: 'widal',
    title: 'Interpretation (Widal Test)',
    method: 'Slide / Tube Agglutination',
    defaultEnabled: false,
    text:
      'Single-sample Widal is a presumptive screening test only and may give false positives in endemic regions, prior enteric fever, or recent vaccination. ' +
      'A 4-fold rise in antibody titer between acute and convalescent sera (7–14 days apart) is diagnostically significant. Blood culture remains the gold standard.',
  },
  dengue: {
    key: 'dengue',
    title: 'Interpretation (Dengue)',
    method: 'Immunochromatographic Rapid Assay / ELISA',
    defaultEnabled: false,
    text:
      'NS1 antigen is usually detectable on Days 1–5 of fever; IgM typically appears around Days 4–5, while IgG indicates secondary or past exposure. ' +
      'A negative rapid card test does not exclude early dengue; correlate with platelet/hematocrit trends (CBC) and repeat testing or ELISA/PCR if suspicion persists.',
  },
  malaria: {
    key: 'malaria',
    title: 'Interpretation (Malaria)',
    method: 'Rapid Antigen Card / Peripheral Smear Microscopy',
    defaultEnabled: false,
    text:
      'Rapid antigen tests screen for P. falciparum (HRP-2) and P. vivax (pLDH) but may miss low parasitemia or non-target species. ' +
      'HRP-2 can remain positive for weeks after treated infection. Thick & thin peripheral blood smear microscopy remains the reference method for confirmation and parasite load.',
  },
  crp: {
    key: 'crp',
    title: 'Interpretation (C-Reactive Protein — CRP)',
    method: 'Immunoturbidimetry / Latex Agglutination',
    defaultEnabled: false,
    text:
      'CRP is a sensitive acute-phase marker of systemic inflammation, infection, or tissue injury (rises within 6–12 hours). ' +
      'Values <6 mg/L (or <5 mg/L depending on kit) are typically normal. Marked elevation (>50–100 mg/L) favors acute bacterial infection or severe inflammatory states; mild rises occur in viral illness or chronic inflammation.',
  },
  serology: {
    key: 'serology',
    title: 'Interpretation (Serology / Rapid Screening)',
    method: 'Immunochromatographic / Latex Agglutination',
    defaultEnabled: false,
    text:
      'Rapid/lateral-flow assays are qualitative screening tests and cannot detect infection during the early serological window period. ' +
      'Reactive or borderline results must be confirmed by standard confirmatory assays (ELISA / CLIA / Western Blot / PCR) before final diagnosis or counseling.',
  },

  // --- Iron / Vitamins / Cardiac / Pancreas ---
  ferritin: {
    key: 'ferritin',
    title: 'Interpretation (Serum Ferritin)',
    method: 'CLIA / ECLIA Immunoassay',
    defaultEnabled: false,
    text:
      'Low ferritin (<15–30 ng/mL) is the most specific indicator of depleted iron stores. ' +
      'Because ferritin is an acute-phase reactant, it may appear normal or elevated during infection, chronic inflammation, liver disease, or malignancy even in iron deficiency. Correlate with CBC indices and Iron/TIBC.',
  },
  iron: {
    key: 'iron',
    title: 'Interpretation (Iron Studies)',
    method: 'Ferrozine Colorimetric / CLIA',
    defaultEnabled: false,
    text:
      'Iron deficiency anemia typically shows low Serum Iron, low Ferritin, high TIBC, and low Transferrin Saturation (<16–20%). ' +
      'Anemia of chronic disease often shows low Iron, normal/low TIBC, and normal/high Ferritin. Correlate with CBC indices (Hb, MCV, MCH, RDW) and peripheral smear.',
  },
  vit_d: {
    key: 'vit_d',
    title: 'Interpretation (Vitamin D — 25-OH)',
    method: 'CLIA / ECLIA Chemiluminescence',
    defaultEnabled: false,
    text:
      'Endocrine Society Reference (ng/mL): Deficient <20 | Insufficient 20–29 | Sufficient 30–100 | Potential Toxicity >100. ' +
      'Low sun exposure, dark skin pigmentation, obesity, malabsorption, and CKD contribute to deficiency. Monitor periodically if on high-dose supplementation.',
  },
  vit_b12: {
    key: 'vit_b12',
    title: 'Interpretation (Vitamin B12)',
    method: 'CLIA / ECLIA Chemiluminescence',
    defaultEnabled: false,
    text:
      'Typical Reference (pg/mL): Deficient <200 | Borderline 200–300 | Normal >300. ' +
      'Deficiency may cause megaloblastic anemia, fatigue, or neuropathy (especially in vegetarian diets, elderly, metformin/PPI use, or malabsorption). Recent supplements may transiently elevate serum levels.',
  },
  vitamin: {
    key: 'vitamin',
    title: 'Interpretation (Vitamins — D & B12)',
    method: 'CLIA / ECLIA Chemiluminescence',
    defaultEnabled: false,
    text:
      'Vitamin D (25-OH): <20 ng/mL Deficient | 20–29 Insufficient | 30–100 Sufficient | >100 Potentially Toxic. ' +
      'Vitamin B12: <200 pg/mL Deficient | 200–300 Borderline | >300 Normal. ' +
      'Recent oral/injectable supplementation can elevate circulating levels; correlate with symptoms, diet, and CBC indices.',
  },
  troponin: {
    key: 'troponin',
    title: 'Interpretation (Cardiac Troponin)',
    method: 'CLIA / High-Sensitivity Immunoassay',
    defaultEnabled: false,
    text:
      'Cardiac Troponin is the preferred biomarker for myocardial injury. Interpret strictly alongside ECG, chest pain onset time, and serial trending (0 / 1–3 hrs). ' +
      'A single early normal result does not exclude acute coronary syndrome. Renal failure, sepsis, myocarditis, or PE may cause non-ischemic elevation.',
  },
  cardiac: {
    key: 'cardiac',
    title: 'Interpretation (Cardiac Markers)',
    method: 'CLIA / Immunoassay / Kinetic',
    defaultEnabled: false,
    text:
      'Troponin and CK-MB must be interpreted with ECG changes, symptom onset time, and serial measurements (0 / 1–3 hrs). ' +
      'A single normal early value does not rule out acute coronary syndrome. CKD, sepsis, or heart failure may cause mild non-ACS elevations.',
  },
  amylase_lipase: {
    key: 'amylase_lipase',
    title: 'Interpretation (Amylase / Lipase)',
    method: 'Enzymatic Colorimetric (CNPG3 / Methylresorufin)',
    defaultEnabled: false,
    text:
      'Lipase is more specific and remains elevated longer than amylase in acute pancreatitis. ' +
      'Elevation >3× upper limit of normal with compatible abdominal pain strongly supports acute pancreatitis. Mild rises may occur in renal impairment, salivary disorders, cholecystitis, or bowel pathology.',
  },
  pancreas: {
    key: 'pancreas',
    title: 'Interpretation (Pancreatic Enzymes)',
    method: 'Enzymatic Colorimetric (CNPG3)',
    defaultEnabled: false,
    text:
      'Serum Amylase/Lipase >3× upper limit of normal with typical epigastric pain supports acute pancreatitis. ' +
      'Lipase offers higher specificity than amylase. Mild elevations may occur in renal impairment, salivary gland disease, or GI pathology; correlate with imaging (USG/CT).',
  },

  // --- Urine, Electrolytes, CBC, Blood Group, ESR ---
  urine: {
    key: 'urine',
    title: 'Interpretation (Urine Examination)',
    method: 'Dipstick / Brightfield Microscopy',
    defaultEnabled: false,
    text:
      'Delayed analysis (>2 hrs at room temperature), improper mid-stream collection, or menstruation may introduce artifacts (bacteria, crystals, RBCs). ' +
      'For suspected UTI, correlate pus cells, leukocyte esterase, and nitrites with Urine Culture & Sensitivity. Early negative UPT may need repeat after 5–7 days.',
  },
  electrolytes: {
    key: 'electrolytes',
    title: 'Interpretation (Electrolytes)',
    method: 'Direct / Indirect Ion-Selective Electrode (ISE)',
    defaultEnabled: false,
    text:
      'Critical Na+/K+ values require immediate repeat verification to exclude sample hemolysis (pseudohyperkalemia), delayed serum separation, or IV fluid contamination. ' +
      'Correlate clinically with hydration status, renal function, acid-base balance, and ECG.',
  },
  cbc_hb: {
    key: 'cbc_hb',
    title: 'Interpretation (Hemoglobin)',
    method: 'SLS-Hemoglobin / Cyanmethemoglobin Photometry',
    defaultEnabled: false,
    text:
      'WHO Anemia Thresholds (g/dL): Adult Male <13.0 | Non-pregnant Female <12.0 | Pregnant Female <11.0. ' +
      'Low hemoglobin requires further evaluation with complete CBC indices (MCV, MCH, RDW), iron/vitamin studies, or peripheral blood smear.',
  },
  cbc_platelet: {
    key: 'cbc_platelet',
    title: 'Interpretation (Platelet Count)',
    method: 'Electrical Impedance / Optical Scatter',
    defaultEnabled: false,
    text:
      'Normal platelet count is typically 1.5–4.5 lakhs/µL (150,000–450,000/µL). ' +
      'Thrombocytopenia (<1.5 lakhs/µL) requires verification by peripheral blood smear microscopy to exclude EDTA-induced platelet clumping (pseudothrombocytopenia).',
  },
  cbc: {
    key: 'cbc',
    title: 'Interpretation (CBC / Hemogram)',
    method: 'Automated Impedance / Spectrophotometry / VCS',
    defaultEnabled: false,
    text:
      'WHO Anemia Hb Cutoffs (g/dL): Adult Male <13.0 | Non-pregnant Female <12.0 | Pregnant Female <11.0. ' +
      'Abnormal WBC, differential, or platelet counts (especially marked thrombocytopenia) should be confirmed by peripheral blood smear microscopy prior to clinical intervention.',
  },
  bloodgroup: {
    key: 'bloodgroup',
    title: 'Interpretation (Blood Group)',
    method: 'Slide / Tube / Gel Agglutination',
    defaultEnabled: false,
    text:
      'ABO & Rh typing is performed by standard agglutination technique. Weak D (Du) variants or discrepant forward/reverse grouping may require confirmation at a licensed blood bank prior to transfusion or antenatal prophylaxis.',
  },
  esr: {
    key: 'esr',
    title: 'Interpretation (ESR)',
    method: 'Westergren / Automated ESR',
    defaultEnabled: false,
    text:
      'ESR is a non-specific marker of inflammation that rises with age, pregnancy, anemia, infection, and autoimmune disorders. ' +
      'A normal ESR does not exclude active disease; correlate with CRP and clinical findings.',
  },
  sodium: {
    key: 'sodium',
    title: 'Interpretation (Serum Sodium)',
    method: 'Ion-Selective Electrode (ISE)',
    defaultEnabled: false,
    text:
      'Hyponatremia (<135 mEq/L) may occur with SIADH, diuretics, heart/liver/renal failure, vomiting, or excess water intake. ' +
      'Hypernatremia (>145 mEq/L) typically reflects free water loss or dehydration. Critical values (<120 or >160 mEq/L) require urgent clinical attention.',
  },
  potassium: {
    key: 'potassium',
    title: 'Interpretation (Serum Potassium)',
    method: 'Ion-Selective Electrode (ISE)',
    defaultEnabled: false,
    text:
      'Hypokalemia (<3.5 mEq/L) may result from diuretics, vomiting, diarrhea, or alkalosis. Hyperkalemia (>5.1 mEq/L) is seen in renal impairment, acidosis, or medications (ACEi/ARB, K-sparing diuretics); exclude in-vitro hemolysis. ' +
      'Critical values (<2.8 or >6.0 mEq/L) require immediate ECG/clinical review.',
  },
  chloride: {
    key: 'chloride',
    title: 'Interpretation (Serum Chloride)',
    method: 'Ion-Selective Electrode (ISE)',
    defaultEnabled: false,
    text:
      'Low chloride accompanies vomiting, metabolic alkalosis, or loop/thiazide diuretic use. Elevated chloride is seen in dehydration, diarrhea, or hyperchloremic metabolic acidosis. Interpret alongside sodium, potassium, and bicarbonate (anion gap).',
  },
  calcium: {
    key: 'calcium',
    title: 'Interpretation (Serum Calcium)',
    method: 'Arsenazo III / O-Cresolphthalein Complexone',
    defaultEnabled: false,
    text:
      'Total calcium varies with serum albumin; calculate corrected calcium when albumin is abnormal. Hypercalcemia suggests hyperparathyroidism or malignancy; hypocalcemia may indicate vitamin D deficiency, hypoparathyroidism, or CKD.',
  },
  phosphorus: {
    key: 'phosphorus',
    title: 'Interpretation (Serum Phosphorus)',
    method: 'Ammonium Molybdate UV',
    defaultEnabled: false,
    text:
      'Hyperphosphatemia occurs commonly in chronic kidney disease, hypoparathyroidism, or tumor lysis. Hypophosphatemia may result from vitamin D deficiency, hyperparathyroidism, malnutrition, or refeeding syndrome. Interpret alongside serum calcium and PTH.',
  },
  microalbumin: {
    key: 'microalbumin',
    title: 'Interpretation (Urine Microalbumin)',
    method: 'Immunoturbidimetry',
    defaultEnabled: false,
    text:
      'Urine microalbumin detects early glomerular injury in diabetes and hypertension. Persistent elevation (30–300 mg/g creatinine as uACR on ≥2 of 3 samples over 3–6 months) indicates moderately increased albuminuria. Fever, exercise, and UTI may cause transient elevation.',
  },
  upt: {
    key: 'upt',
    title: 'Interpretation (Urine Pregnancy Test / hCG)',
    method: 'Lateral Flow Immunochromatography (hCG)',
    defaultEnabled: false,
    text:
      'A positive result indicates detectable urinary hCG (usually ≥25 mIU/mL), most commonly consistent with early pregnancy. Very early gestation or diluted urine can cause false-negative results; repeat on an early-morning sample after 48–72 hours or correlate with quantitative serum Beta-hCG and ultrasound.',
  },
  ra_factor: {
    key: 'ra_factor',
    title: 'Interpretation (Rheumatoid Factor)',
    method: 'Latex Agglutination / Immunoturbidimetry',
    defaultEnabled: false,
    text:
      'RA Factor is positive in ~70–80% of rheumatoid arthritis patients but may also be elevated in chronic infections, liver disease, autoimmune conditions, and healthy elderly adults. A negative result does not rule out seronegative RA; correlate with Anti-CCP, CRP, ESR, and joint symptoms.',
  },
  aso: {
    key: 'aso',
    title: 'Interpretation (ASO Titre)',
    method: 'Latex Agglutination / Immunoturbidimetry',
    defaultEnabled: false,
    text:
      'Elevated ASO titre supports recent Group A Streptococcus infection (e.g., pharyngitis, rheumatic fever, or post-streptococcal glomerulonephritis). A rising titre in paired sera drawn 2–4 weeks apart is more diagnostic than a single result.',
  },
  stool: {
    key: 'stool',
    title: 'Interpretation (Stool Routine & Microscopy)',
    method: 'Gross Examination & Wet Mount Microscopy',
    defaultEnabled: false,
    text:
      'Evaluates consistency, mucus/blood, occult cells (RBCs/pus cells), and ova/cysts/trophozoites of intestinal parasites. Absence of parasites in a single specimen does not exclude infection; examine 3 specimens on alternate days if clinical suspicion persists.',
  },
  sputum_afb: {
    key: 'sputum_afb',
    title: 'Interpretation (Sputum for AFB)',
    method: 'Ziehl-Neelsen (ZN) Acid-Fast Stain',
    defaultEnabled: false,
    text:
      'A negative AFB smear does NOT rule out pulmonary tuberculosis because smear microscopy requires ~5,000–10,000 bacilli/mL. For higher sensitivity and rifampicin resistance testing, correlate with chest X-ray and CBNAAT/GeneXpert or MGIT culture per NTEP guidelines.',
  },
  pap_smear: {
    key: 'pap_smear',
    title: 'Interpretation (PAP Smear / Cervical Cytology)',
    method: 'Liquid-Based / Conventional Papanicolaou Stain',
    defaultEnabled: false,
    text:
      'Reported per The Bethesda System (TBS) for cervical cytology. Screening results are not definitive diagnoses; abnormal epithelial findings (ASC-US, LSIL, HSIL, or suspicious cells) require gynecologic follow-up, HPV co-testing, or colposcopy as indicated.',
  },
  fnac: {
    key: 'fnac',
    title: 'Interpretation (FNAC Cytology)',
    method: 'Fine Needle Aspiration / Giemsa & Pap Stain',
    defaultEnabled: false,
    text:
      'Cytologic impressions must be correlated with clinical examination, imaging, and microbiology. A benign or non-diagnostic aspirate does not exclude focal malignancy when strong clinical suspicion exists; repeat aspiration or biopsy may be advised.',
  },
  body_fluid: {
    key: 'body_fluid',
    title: 'Interpretation (Body Fluid Analysis)',
    method: 'Automated / Manual Cell Count & Biochemical Assay',
    defaultEnabled: false,
    text:
      'Evaluates cell count/differential, protein, glucose, LDH, and ADA to differentiate transudates from exudates and detect infection, tuberculosis, or malignancy. Interpret alongside paired serum protein/LDH (Light’s criteria for pleural fluid, SAAG for ascitic fluid) and culture.',
  },
  culture_ast: {
    key: 'culture_ast',
    title: 'Interpretation (Culture & Antibiotic Sensitivity)',
    method: 'Aerobic Culture & Kirby-Bauer / Automated AST (CLSI)',
    defaultEnabled: false,
    text:
      'S = Susceptible (standard dosing likely effective) | I = Intermediate/Susceptible Increased Exposure | R = Resistant (avoid therapy). Final antibiotic choice should consider infection site, patient age, pregnancy, renal/hepatic function, and local antibiogram.',
  },
};

function matchesAnyToken(text: string, tokens: string[]): boolean {
  return tokens.some((tk) => text.includes(tk));
}

function getCombinedTestDescriptor(tests?: GroupTestRef[]): string {
  if (!tests || tests.length === 0) return '';
  return tests
    .map((t) => `${t.testId || ''} ${t.testName || ''}`.toLowerCase())
    .join(' | ');
}

function resolveSpecificSubsetKey(
  baseKey: string,
  tests?: GroupTestRef[]
): string | null {
  if (!tests || tests.length === 0) return null;

  const perTest = tests.map((t) => `${t.testId || ''} ${t.testName || ''}`.toLowerCase());
  const allMatch = (tokens: string[]) => perTest.every((s) => matchesAnyToken(s, tokens));
  const combined = getCombinedTestDescriptor(tests);

  if (baseKey === 'lft') {
    const biliTokens = ['bilirubin', 'tbili', 'dbili', 'ibili', 't.bili', 'd.bili', 'i.bili'];
    const enzymeTokens = ['sgot', 'sgpt', 'ast', 'alt', 'transaminase'];
    const proteinTokens = ['protein', 'albumin', 'globulin', 'a:g', 'a/g', 'alb'];
    const cholTokens = ['alp', 'alkaline phosphatase', 'ggt', 'gamma'];

    if (allMatch(biliTokens)) return 'bilirubin';
    if (allMatch(enzymeTokens)) return 'liver_enzymes';
    if (allMatch(proteinTokens)) return 'liver_proteins';
    if (allMatch(cholTokens)) return 'liver_cholestatic';
    return 'lft';
  }

  if (baseKey === 'diabetes') {
    const hba1cTokens = ['hba1c', 'a1c', 'glycated', 'eag', 'avg glucose'];
    const glucoseTokens = ['fbs', 'ppbs', 'rbs', 'glucose', 'sugar', 'ogtt', 'post prandial', 'fasting'];
    if (allMatch(hba1cTokens)) return 'hba1c';
    if (allMatch(glucoseTokens)) return 'glucose';
    return 'diabetes';
  }

  if (baseKey === 'kft') {
    const creatTokens = ['creatinine', 'egfr', 'creat'];
    const ureaTokens = ['urea', 'bun'];
    const uricTokens = ['uric'];
    if (allMatch(creatTokens)) return 'creatinine';
    if (allMatch(ureaTokens)) return 'urea';
    if (allMatch(uricTokens)) return 'uric_acid';
    if (allMatch(['sodium', 'na+'])) return 'sodium';
    if (allMatch(['potassium', 'k+'])) return 'potassium';
    if (allMatch(['chloride', 'cl-'])) return 'chloride';
    if (allMatch(['calcium', 'corr-ca'])) return 'calcium';
    if (allMatch(['phosphorus', 'phosphate'])) return 'phosphorus';
    if (allMatch(['microalbumin', 'uacr'])) return 'microalbumin';
    if (allMatch(['sodium', 'potassium', 'chloride', 'na+', 'k+', 'cl-'])) return 'electrolytes';
    return 'kft';
  }

  if (baseKey === 'thyroid') {
    const hasT3T4 = matchesAnyToken(combined, ['t3', 't4', 'ft3', 'ft4', 'triiodo', 'thyroxine']);
    if (!hasT3T4 && allMatch(['tsh'])) return 'tsh';
    return 'thyroid';
  }

  if (baseKey === 'lipid') {
    const hasHdlLdl = matchesAnyToken(combined, ['hdl', 'ldl', 'vldl', 'ratio']);
    if (!hasHdlLdl && allMatch(['cholesterol', 'triglyceride', 'tg'])) return 'cholesterol';
    return 'lipid';
  }

  if (baseKey === 'serology') {
    if (allMatch(['crp', 'c-reactive', 'hs-crp'])) return 'crp';
    if (allMatch(['ra factor', 'rheumatoid', 'sero-ra'])) return 'ra_factor';
    if (allMatch(['aso', 'streptolysin', 'sero-aso'])) return 'aso';
    return 'serology';
  }

  if (baseKey === 'iron') {
    if (allMatch(['ferritin'])) return 'ferritin';
    return 'iron';
  }

  if (baseKey === 'vitamin') {
    if (allMatch(['vit d', 'vitamin d', '25-oh', 'cholecalciferol'])) return 'vit_d';
    if (allMatch(['b12', 'cobalamin'])) return 'vit_b12';
    return 'vitamin';
  }

  if (baseKey === 'cardiac') {
    if (allMatch(['troponin', 'trop'])) return 'troponin';
    return 'cardiac';
  }

  if (baseKey === 'pancreas') {
    if (allMatch(['amylase', 'lipase'])) return 'amylase_lipase';
    return 'pancreas';
  }

  if (baseKey === 'cbc') {
    if (allMatch(['hb', 'hemoglobin', 'haemoglobin'])) return 'cbc_hb';
    if (allMatch(['platelet', 'plt'])) return 'cbc_platelet';
    return 'cbc';
  }

  if (baseKey === 'stool_sputum') {
    if (allMatch(['afb', 'sputum', 'zn stain', 'tuberculosis'])) return 'sputum_afb';
    return 'stool';
  }

  if (baseKey === 'cytology') {
    if (allMatch(['pap smear', 'cervical', 'histo-pap'])) return 'pap_smear';
    if (allMatch(['fnac', 'aspiration'])) return 'fnac';
    return 'pap_smear';
  }

  if (baseKey === 'special') {
    if (allMatch(['upt', 'pregnancy', 'hcg'])) return 'upt';
    if (allMatch(['ferritin'])) return 'ferritin';
    if (allMatch(['iron', 'tibc', 'ferritin', 'transferrin'])) return 'iron';
    return null;
  }

  if (baseKey === 'general') {
    if (allMatch(['blood group', 'rh type', 'abo'])) return 'bloodgroup';
    return null;
  }

  return null;
}

export function resolveProfileInterpretationKey(
  categoryName: string,
  testsInGroup?: GroupTestRef[]
): string {
  const c = String(categoryName || '').toLowerCase();
  let baseKey = '';

  if (c.includes('blood group') || c.includes('abo') || c.includes('rh typing')) baseKey = 'bloodgroup';
  else if (c.includes('widal')) baseKey = 'widal';
  else if (c.includes('dengue')) baseKey = 'dengue';
  else if (c.includes('malaria') || c.includes('mp ')) baseKey = 'malaria';
  else if (c.includes('coag') || c.includes('pt') || c.includes('inr') || c.includes('aptt') || c.includes('bleeding') || c.includes('clotting')) baseKey = 'coagulation';
  else if (c.includes('diab') || c.includes('glucose') || c.includes('sugar') || c.includes('hba1c')) baseKey = 'diabetes';
  else if (c.includes('lipid') || c.includes('cholesterol')) baseKey = 'lipid';
  else if (c.includes('thyroid') || c.includes('tsh')) baseKey = 'thyroid';
  else if (c.includes('bilirubin')) baseKey = 'bilirubin';
  else if (c.includes('liver') || c.includes('lft') || c.includes('hepatic')) baseKey = 'lft';
  else if (c.includes('kidney') || c.includes('renal') || c.includes('kft') || c.includes('rft')) baseKey = 'kft';
  else if (c.includes('electrolyte')) baseKey = 'electrolytes';
  else if (c.includes('iron') || c.includes('ferritin') || c.includes('anemia')) baseKey = 'iron';
  else if (c.includes('vitamin') || c.includes('vit d') || c.includes('b12')) baseKey = 'vitamin';
  else if (c.includes('cardiac') || c.includes('troponin') || c.includes('ck-mb')) baseKey = 'cardiac';
  else if (c.includes('pancrea') || c.includes('amylase') || c.includes('lipase') || c.includes('enzyme')) baseKey = 'pancreas';
  else if (c.includes('urine') || c.includes('upt') || c.includes('pregnancy')) baseKey = 'urine';
  else if (c.includes('stool') || c.includes('sputum') || c.includes('afb')) baseKey = 'stool_sputum';
  else if (c.includes('histo') || c.includes('cytolog') || c.includes('pap smear') || c.includes('fnac')) baseKey = 'cytology';
  else if (c.includes('microbiolog') || c.includes('culture') || c.includes('sensitivity')) baseKey = 'culture_ast';
  else if (c.includes('clinical pathology') || c.includes('body fluid') || c.includes('pleural') || c.includes('ascitic') || c.includes('csf')) baseKey = 'body_fluid';
  else if (c.includes('special test')) baseKey = 'special';
  else if (c.includes('general investigation')) baseKey = 'general';
  else if (c.includes('crp') && !c.includes('serolog')) baseKey = 'crp';
  else if (c.includes('serolog') || c.includes('hiv') || c.includes('hbsag') || c.includes('hcv') || c.includes('vdrl') || c.includes('crp') || c.includes('rheumatoid') || c.includes('infectious')) baseKey = 'serology';
  else if (c.includes('esr')) baseKey = 'esr';
  else if (c.includes('cbc') || c.includes('complete blood') || c.includes('haematology') || c.includes('hematology') || c.includes('hemogram')) baseKey = 'cbc';
  else baseKey = c.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';

  const specific = resolveSpecificSubsetKey(baseKey, testsInGroup);
  return specific || baseKey;
}

export interface ResolvedProfileInterpretation {
  key: string;
  title: string;
  method: string;
  enabled: boolean;
  text: string;
  defaultEnabled: boolean;
  defaultText: string;
  defaultMethod: string;
  defaultTitle: string;
  source: 'report' | 'settings' | 'default' | 'none';
}

export function resolveProfileInterpretation(
  categoryName: string,
  settings?: LabSettings,
  reportOverrides?: Record<string, ProfileInterpretationOverride>,
  testsInGroup?: GroupTestRef[]
): ResolvedProfileInterpretation {
  const key = resolveProfileInterpretationKey(categoryName, testsInGroup);
  const def = DEFAULT_PROFILE_INTERPRETATIONS[key];
  const defaultTitle = def?.title || `Interpretation (${String(categoryName || '').trim()})`;
  const defaultMethod = def?.method || '';
  const defaultEnabled = def?.defaultEnabled ?? false;
  const defaultText = def?.text ?? '';

  const repOv = reportOverrides?.[key];
  const setOv = settings?.profileInterpretationOverrides?.[key];

  if (repOv) {
    return {
      key,
      title: repOv.title !== undefined && repOv.title.trim() ? repOv.title : setOv?.title?.trim() ? setOv.title : defaultTitle,
      method: repOv.method !== undefined ? repOv.method : setOv?.method !== undefined ? setOv.method : defaultMethod,
      enabled: Boolean(repOv.enabled),
      text: repOv.text ?? setOv?.text ?? defaultText,
      defaultEnabled,
      defaultText,
      defaultMethod,
      defaultTitle,
      source: 'report',
    };
  }

  if (setOv) {
    return {
      key,
      title: setOv.title !== undefined && setOv.title.trim() ? setOv.title : defaultTitle,
      method: setOv.method !== undefined ? setOv.method : defaultMethod,
      enabled: Boolean(setOv.enabled),
      text: setOv.text ?? defaultText,
      defaultEnabled,
      defaultText,
      defaultMethod,
      defaultTitle,
      source: 'settings',
    };
  }

  return {
    key,
    title: defaultTitle,
    method: defaultMethod,
    enabled: defaultEnabled,
    text: defaultText,
    defaultEnabled,
    defaultText,
    defaultMethod,
    defaultTitle,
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
