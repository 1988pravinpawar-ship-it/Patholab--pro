const CANONICAL_TOKENS = new Set(
  'g/dL,mg/dL,IU/L,U/L,mEq/L,mmol/L,ng/mL,pg/mL,uIU/mL,mIU/mL,/cumm,/hpf,/HPF,mm/hr,fl,fL,pg,gm%,sec,min,CBC,WBC,RBC,TLC,DLC,ESR,PCV,MCV,MCH,MCHC,RDW,MPV,Hb,HbA1c,LFT,KFT,RFT,TFT,TSH,T3,T4,FT3,FT4,SGOT,SGPT,AST,ALT,ALP,GGT,BUN,eGFR,LDL,HDL,VLDL,HIV,HBsAg,HCV,VDRL,CRP,ASO,RA,NS1,IgM,IgG,AFB,OPD,IPD,ICU,UHID,PID,VIP,BPL,BMI,BP,DM,HTN,EDTA,SR,MLT,DMLT,MD,MBBS,Dr.,Mr.,Mrs.,Ms.'.split(',')
);

const CANONICAL_MAP = new Map<string, string>(
  Array.from(CANONICAL_TOKENS).map((t) => [t.toLowerCase(), t])
);

export function capitalizeFirstLetter(str: string): string {
  if (!str) return str;
  const trimmedStart = str.replace(/^\s+/, '');
  if (!trimmedStart || !trimmedStart.match(/^([a-z])/)) return str;
  const leadingLen = str.length - trimmedStart.length;
  return str.slice(0, leadingLen) + trimmedStart.charAt(0).toUpperCase() + trimmedStart.slice(1);
}

export const normalizeLiveInput = capitalizeFirstLetter;

export function capitalizeProperly(str: string): string {
  if (!str) return str;
  return str
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part)) return part;
      const lower = part.toLowerCase();
      if (CANONICAL_MAP.has(lower)) return CANONICAL_MAP.get(lower)!;
      return part.replace(/^([^a-zA-Z]*)([a-zA-Z])(.*)$/, (_m, prefix, first, rest) => {
        const combined = (first + rest).toLowerCase();
        if (CANONICAL_MAP.has(combined)) {
          return prefix + CANONICAL_MAP.get(combined)!;
        }
        return prefix + first.toUpperCase() + rest;
      });
    })
    .join('');
}

const SPELLING_CORRECTIONS: Record<string, string> = {
  heamoglobin: 'Hemoglobin',
  haemoglobin: 'Hemoglobin',
  haemglobin: 'Hemoglobin',
  hemglobin: 'Hemoglobin',
  hemogobin: 'Hemoglobin',
  platlet: 'Platelet',
  platlets: 'Platelets',
  plateletes: 'Platelets',
  platelate: 'Platelet',
  leucocyte: 'Leukocyte',
  leukocytes: 'Leukocytes',
  neutrophill: 'Neutrophils',
  neutrophil: 'Neutrophils',
  lymphocyte: 'Lymphocytes',
  limphocyte: 'Lymphocytes',
  eosinophil: 'Eosinophils',
  esoinophil: 'Eosinophils',
  monocyte: 'Monocytes',
  basophil: 'Basophils',
  diabetis: 'Diabetes',
  diabities: 'Diabetes',
  diabete: 'Diabetes',
  dibetes: 'Diabetes',
  shugar: 'Sugar',
  suger: 'Sugar',
  glukose: 'Glucose',
  glucse: 'Glucose',
  fastng: 'Fasting',
  postprandial: 'Post-Prandial',
  cholestrol: 'Cholesterol',
  colestrol: 'Cholesterol',
  cholesterl: 'Cholesterol',
  triglycerid: 'Triglycerides',
  triglyseride: 'Triglycerides',
  creatinin: 'Creatinine',
  cretinine: 'Creatinine',
  creatinne: 'Creatinine',
  bilirubn: 'Bilirubin',
  billirubin: 'Bilirubin',
  bilirubine: 'Bilirubin',
  protien: 'Protein',
  proten: 'Protein',
  albuimin: 'Albumin',
  albumn: 'Albumin',
  globuln: 'Globulin',
  thyriod: 'Thyroid',
  throid: 'Thyroid',
  thyrod: 'Thyroid',
  typhod: 'Typhoid',
  tyfoid: 'Typhoid',
  typhid: 'Typhoid',
  maleria: 'Malaria',
  malariya: 'Malaria',
  dengu: 'Dengue',
  dengui: 'Dengue',
  negetive: 'Negative',
  negitive: 'Negative',
  negativ: 'Negative',
  ngative: 'Negative',
  positve: 'Positive',
  postive: 'Positive',
  positiv: 'Positive',
  reacitve: 'Reactive',
  reactve: 'Reactive',
  nonreacitve: 'Non-Reactive',
  nrmal: 'Normal',
  normaly: 'Normal',
  norml: 'Normal',
  elevted: 'Elevated',
  elavated: 'Elevated',
  decrased: 'Decreased',
  decreasd: 'Decreased',
  incrased: 'Increased',
  increasd: 'Increased',
  abnorml: 'Abnormal',
  abnrmal: 'Abnormal',
  boderline: 'Borderline',
  bordrline: 'Borderline',
  suspeced: 'Suspected',
  suspectd: 'Suspected',
  adivsed: 'Advised',
  advisedd: 'Advised',
  adviced: 'Advised',
  clinicl: 'Clinical',
  correlaton: 'Correlation',
  corelation: 'Correlation',
  correltion: 'Correlation',
  microscpy: 'Microscopy',
  microscopi: 'Microscopy',
  hematolgy: 'Hematology',
  haematolgy: 'Hematology',
  biochemstry: 'Biochemistry',
  serolgy: 'Serology',
  urin: 'Urine',
  urineary: 'Urinary',
  blod: 'Blood',
  bloood: 'Blood',
  serm: 'Serum',
  plasam: 'Plasma',
  sampl: 'Sample',
  speciman: 'Specimen',
  hemolyzd: 'Hemolyzed',
  hemolysed: 'Hemolyzed',
  lipemc: 'Lipemic',
  anemiaa: 'Anemia',
  aneamia: 'Anemia',
  anaemia: 'Anemia',
  infction: 'Infection',
  infecton: 'Infection',
  inflamation: 'Inflammation',
  fevr: 'Fever',
  fevar: 'Fever',
  feaver: 'Fever',
  weekness: 'Weakness',
  weaknes: 'Weakness',
  alergi: 'Allergy',
  allrgy: 'Allergy',
  calicum: 'Calcium',
  calciun: 'Calcium',
  potasium: 'Potassium',
  sodum: 'Sodium',
  phosphatse: 'Phosphatase',
  alkalne: 'Alkaline',
  pregnency: 'Pregnancy',
  preganancy: 'Pregnancy',
  recheckd: 'Rechecked',
  confirmd: 'Confirmed',
  repated: 'Repeated',
  docter: 'Doctor',
  doktor: 'Doctor',
  pateint: 'Patient',
  patint: 'Patient',
  labrotary: 'Laboratory',
  labortory: 'Laboratory',
  patholgy: 'Pathology',
  diagnstic: 'Diagnostic',
  medicne: 'Medicine',
  folloup: 'Follow-up',
  followup: 'Follow-up',
  presnt: 'Present',
  absnt: 'Absent',
  trcae: 'Trace',
  plnty: 'Plenty',
  moderat: 'Moderate',
  sever: 'Severe',
  mildd: 'Mild',
  sufficent: 'Sufficient',
  insuffcient: 'Insufficient',
  quantity: 'Quantity',
  quantty: 'Quantity',
};

const DICTIONARY_WORDS =
  'Hemoglobin.Platelet.Platelets.Leukocyte.Leukocytes.Neutrophils.Lymphocytes.Eosinophils.Monocytes.Basophils.Erythrocyte.Reticulocyte.Diabetes.Glucose.Fasting.Post-Prandial.Random.Cholesterol.Triglycerides.Creatinine.Bilirubin.Protein.Albumin.Globulin.Thyroid.Typhoid.Malaria.Dengue.Negative.Positive.Reactive.Non-Reactive.Normal.Abnormal.Elevated.Decreased.Increased.Borderline.Suspected.Advised.Clinical.Correlation.Microscopy.Hematology.Biochemistry.Serology.Urine.Blood.Serum.Plasma.Sample.Specimen.Hemolyzed.Lipemic.Anemia.Infection.Inflammation.Fever.Weakness.Allergy.Calcium.Potassium.Sodium.Chloride.Phosphatase.Alkaline.Pregnancy.Rechecked.Confirmed.Repeated.Doctor.Patient.Laboratory.Pathology.Diagnostic.Medicine.Follow-up.Present.Absent.Trace.Plenty.Moderate.Severe.Mild.Sufficient.Insufficient.Quantity.Examination.Investigation.Report.Result.History.Remarks.Clear.Turbid.Yellow.Pale.Acidic.Neutral.Occasional.Epithelial.Casts.Crystals.Bacteria.Jaundice.Hepatitis.Kidney.Liver.Lipid.Profile.Complete.Vitamin.Ferritin.Iron.Insulin.Amylase.Lipase.Electrolytes.Consultation.Physician.Treatment.Diet.Deficiency.Hydration'.split('.');

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const row = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const cur = row[j];
      if (a[i - 1] === b[j - 1]) {
        row[j] = prev;
      } else {
        row[j] = Math.min(prev, row[j], row[j - 1]) + 1;
      }
      prev = cur;
    }
  }
  return row[n];
}

export interface SpellingIssue {
  wrong: string;
  suggestion: string;
  index: number;
}

export function detectSpellingIssues(text: string): SpellingIssue[] {
  if (!text || text.trim().length < 3) return [];
  const issues: SpellingIssue[] = [];
  const seen = new Set<string>();
  const re = /[A-Za-z][A-Za-z-]{2,}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const word = m[0];
    const lower = word.toLowerCase();
    if (
      seen.has(lower) ||
      CANONICAL_MAP.has(lower) ||
      DICTIONARY_WORDS.some((w) => w.toLowerCase() === lower)
    ) {
      continue;
    }
    if (SPELLING_CORRECTIONS[lower]) {
      seen.add(lower);
      issues.push({ wrong: word, suggestion: SPELLING_CORRECTIONS[lower], index: m.index });
      if (issues.length >= 4) break;
    } else if (lower.length >= 4) {
      const maxDist = lower.length <= 5 ? 1 : 2;
      let best = '';
      let bestDist = 99;
      for (const candidate of DICTIONARY_WORDS) {
        const cLower = candidate.toLowerCase();
        if (cLower[0] !== lower[0]) continue;
        const d = levenshtein(lower, cLower);
        if (d > 0 && d <= maxDist && d < bestDist) {
          bestDist = d;
          best = candidate;
        }
      }
      if (best) {
        seen.add(lower);
        issues.push({ wrong: word, suggestion: best, index: m.index });
        if (issues.length >= 4) break;
      }
    }
  }
  return issues;
}

export function applySpellingFix(text: string, wrong: string, suggestion: string): string {
  const escaped = wrong.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return capitalizeFirstLetter(text.replace(new RegExp(`\\b${escaped}\\b`, 'g'), suggestion));
}
