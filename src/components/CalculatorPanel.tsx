import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, FlaskConical, Copy, Check, Delete, RotateCcw, Search, X } from 'lucide-react';
import { safeCopyText } from '../utils/safeClipboard';

interface CalculatorPanelProps {
  language: 'mr' | 'en';
}

type CalcMode = 'regular' | 'lab';
type Op = '+' | '-' | '*' | '/' | null;

type LabProfileId =
  | 'bilirubin'
  | 'protein-ag'
  | 'pt-inr'
  | 'cbc-indices'
  | 'cbc-diff'
  | 'lipid'
  | 'kft-egfr'
  | 'hba1c'
  | 'electrolyte'
  | 'calcium'
  | 'iron'
  | 'bmi-bsa'
  | 'cbc-anemia'
  | 'cbc-retic'
  | 'cbc-platelet'
  | 'aptt'
  | 'ddimer-dic'
  | 'glucose'
  | 'homa'
  | 'lft-fibrosis'
  | 'body-fluid'
  | 'urine-kft'
  | 'urine-elec'
  | 'abg'
  | 'psa'
  | 'elec-deficit';

interface LabProfileMeta {
  id: LabProfileId;
  shortLabel: string;
  titleEn: string;
  titleMr: string;
  summaryEn: string;
  summaryMr: string;
  routine?: boolean;
  keywords: string[];
}

const LAB_PROFILES: LabProfileMeta[] = [
  {
    id: 'bilirubin',
    shortLabel: 'Bilirubin',
    titleEn: 'Bilirubin Profile',
    titleMr: 'बिलिरुबिन प्रोफाइल',
    summaryEn: 'Total & Direct → Indirect Bilirubin',
    summaryMr: 'Total आणि Direct टाका → Indirect आपोआप निघेल',
    routine: true,
    keywords: ['bilirubin', 'tbili', 'dbili', 'ibili', 'total', 'direct', 'indirect', 'lft', 'jaundice', 'बिली', 'बिलिरुबिन'],
  },
  {
    id: 'pt-inr',
    shortLabel: 'PT / INR',
    titleEn: 'PT / INR Coagulation Profile',
    titleMr: 'PT / INR प्रोफाइल',
    summaryEn: 'Patient PT, Control, ISI → Ratio, Index %, INR',
    summaryMr: 'Patient PT, Control, ISI टाका → Ratio, Index %, INR निघेल',
    routine: true,
    keywords: ['pt', 'inr', 'isi', 'mnpt', 'ratio', 'index', 'activity', 'prothrombin', 'coagulation', 'पीटी'],
  },
  {
    id: 'cbc-indices',
    shortLabel: 'CBC Indices',
    titleEn: 'CBC RBC Indices & Rule of 3',
    titleMr: 'CBC इंडायसेस (Hb, RBC, PCV)',
    summaryEn: 'Hb, RBC, PCV, RDW → MCV, MCH, MCHC, Rule of 3',
    summaryMr: 'Hb, RBC, PCV टाका → MCV, MCH, MCHC आणि Rule of 3 तपासा',
    routine: true,
    keywords: ['cbc', 'hb', 'rbc', 'pcv', 'hct', 'mcv', 'mch', 'mchc', 'rdw', 'rule of 3', 'hemoglobin', 'indices'],
  },
  {
    id: 'cbc-diff',
    shortLabel: 'CBC Diff / ANC',
    titleEn: 'WBC Differential & Absolute Counts',
    titleMr: 'CBC डिफरेंशियल (ANC, ALC, AEC)',
    summaryEn: 'WBC, Diff %, NRBC, IG → ANC, ALC, AMC, AEC, ABC, NLR',
    summaryMr: 'WBC आणि % टाका → ANC, ALC, AMC, AEC, ABC, NLR निघतील',
    routine: true,
    keywords: ['wbc', 'diff', 'neut', 'lymph', 'mono', 'eos', 'baso', 'anc', 'alc', 'amc', 'aec', 'abc', 'nrbc', 'ig', 'nlr', 'dnlr', 'lmr', 'elr', 'blr', 'plr', 'sii', 'siri', 'aisi', 'differential', 'absolute'],
  },
  {
    id: 'lipid',
    shortLabel: 'Lipid',
    titleEn: 'Lipid Profile (Friedewald)',
    titleMr: 'लिपिड प्रोफाइल',
    summaryEn: 'Chol, TG, HDL → LDL, VLDL, Non-HDL & Ratios',
    summaryMr: 'Chol, TG, HDL टाका → LDL, VLDL, Non-HDL व रेशो निघतील',
    routine: true,
    keywords: ['lipid', 'cholesterol', 'chol', 'tg', 'triglycerides', 'hdl', 'ldl', 'vldl', 'non-hdl', 'castelli', 'aip', 'लिपिड'],
  },
  {
    id: 'protein-ag',
    shortLabel: 'Protein / A:G',
    titleEn: 'Total Protein & Albumin (A:G)',
    titleMr: 'टोटल प्रोटीन व अल्ब्युमिन (A:G)',
    summaryEn: 'Total Protein, Albumin → Globulin & A:G Ratio',
    summaryMr: 'Total Protein व Albumin टाका → Globulin व A:G Ratio निघेल',
    routine: true,
    keywords: ['protein', 'albumin', 'globulin', 'a/g', 'ag ratio', 'tp', 'alb', 'lft', 'प्रोटीन'],
  },
  {
    id: 'kft-egfr',
    shortLabel: 'KFT / eGFR',
    titleEn: 'KFT, Urea / BUN & eGFR',
    titleMr: 'KFT, युरिया/BUN आणि eGFR',
    summaryEn: 'Creatinine, Urea/BUN, Age, Sex → eGFR, CrCl, Ratios',
    summaryMr: 'Creatinine, Urea/BUN, वय टाका → eGFR, CrCl व रेशो निघतील',
    routine: true,
    keywords: ['kft', 'rft', 'kidney', 'renal', 'urea', 'bun', 'creatinine', 'creat', 'egfr', 'ckd-epi', 'mdrd', 'cockcroft', 'crcl', 'schwartz', 'pediatric', 'युरिया', 'क्रिएटिनिन'],
  },
  {
    id: 'hba1c',
    shortLabel: 'HbA1c / eAG',
    titleEn: 'HbA1c, eAG & GMI',
    titleMr: 'HbA1c, eAG आणि GMI',
    summaryEn: 'NGSP % ↔ IFCC, eAG (mg/dL & mmol/L), GMI, CV%',
    summaryMr: 'HbA1c % किंवा IFCC टाका → eAG व GMI निघतील',
    routine: true,
    keywords: ['hba1c', 'a1c', 'ngsp', 'ifcc', 'eag', 'gmi', 'mean glucose', 'cv', 'diabetes', 'sugar', 'साखर'],
  },
  {
    id: 'electrolyte',
    shortLabel: 'Electrolyte',
    titleEn: 'Electrolyte & Anion Gap',
    titleMr: 'इलेक्ट्रोलाईट व Anion Gap',
    summaryEn: 'Na, K, Cl, HCO₃, Albumin, Gluc, BUN → AG, Corr Na, Osmo',
    summaryMr: 'Na, K, Cl, HCO₃ टाका → Anion Gap, रेशो व Osmolality निघेल',
    routine: true,
    keywords: ['electrolyte', 'sodium', 'na', 'potassium', 'k', 'chloride', 'cl', 'hco3', 'bicarb', 'anion gap', 'delta', 'katz', 'hillier', 'osmolality', 'osmolar gap'],
  },
  {
    id: 'calcium',
    shortLabel: 'Calcium',
    titleEn: 'Calcium & Phosphorus',
    titleMr: 'कॅल्शियम व फॉस्फरस',
    summaryEn: 'Total Ca, Albumin, pH, P → Corrected Ca, iCa, Ca×P',
    summaryMr: 'Total Ca व Albumin टाका → Corrected Ca, iCa, Ca×P निघेल',
    routine: true,
    keywords: ['calcium', 'ca', 'corrected calcium', 'payne', 'ionized', 'ica', 'phosphorus', 'ca x p', 'ph', 'कॅल्शियम'],
  },
  {
    id: 'iron',
    shortLabel: 'Iron / TIBC',
    titleEn: 'Iron Studies (TSAT %)',
    titleMr: 'आयर्न प्रोफाइल',
    summaryEn: 'Iron, TIBC, UIBC → TSAT %, Transferrin',
    summaryMr: 'Iron व TIBC/UIBC टाका → TSAT % व Transferrin निघेल',
    routine: true,
    keywords: ['iron', 'tibc', 'uibc', 'tsat', 'transferrin', 'saturation', 'ferritin', 'आयर्न'],
  },
  {
    id: 'bmi-bsa',
    shortLabel: 'BMI / BSA',
    titleEn: 'BMI & Body Surface Area',
    titleMr: 'BMI व BSA कॅल्क्युलेटर',
    summaryEn: 'Weight (kg), Height (cm) → BMI, Status, BSA',
    summaryMr: 'वजन (kg) आणि उंची (cm) टाका → BMI व BSA निघेल',
    routine: true,
    keywords: ['bmi', 'bsa', 'weight', 'height', 'mosteller', 'obesity', 'वजन', 'उंची'],
  },
  {
    id: 'cbc-anemia',
    shortLabel: 'Anemia Indices',
    titleEn: 'Thalassemia vs IDA Indices',
    titleMr: 'थॅलेसेमिया विरुद्ध लोह कमतरता इंडेक्स',
    summaryEn: 'Hb, RBC, PCV/MCV, RDW → Mentzer, Srivastava, Shine-Lal...',
    summaryMr: 'Mentzer, Srivastava, Ehsani, Ricerca, Sirdah, Shine-Lal...',
    keywords: ['mentzer', 'srivastava', 'ehsani', 'ricerca', 'sirdah', 'shine-lal', 'england-fraser', 'green-king', 'thalassemia', 'ida', 'anemia', 'cbc'],
  },
  {
    id: 'cbc-retic',
    shortLabel: 'Reticulocyte',
    titleEn: 'Reticulocyte Profile (ARC / RPI)',
    titleMr: 'रेटिक्युलोसाईट (ARC, RPI)',
    summaryEn: 'Retic %, RBC, PCV → ARC, Corrected Retic, RPI',
    summaryMr: 'Retic %, RBC व PCV टाका → ARC, Corrected Retic व RPI निघेल',
    keywords: ['retic', 'reticulocyte', 'arc', 'rpi', 'corrected retic', 'cbc'],
  },
  {
    id: 'cbc-platelet',
    shortLabel: 'Platelet Indices',
    titleEn: 'Platelet Indices (PCT / P-LCR)',
    titleMr: 'प्लेटलेट इंडायसेस (PCT, P-LCR)',
    summaryEn: 'Platelet, MPV, P-LCC, P-LCR → PCT, P-LCR, Est. P-LCC',
    summaryMr: 'Platelet, MPV व P-LCC/P-LCR टाका → PCT व इतर निघतील',
    keywords: ['platelet', 'plt', 'mpv', 'pct', 'p-lcc', 'p-lcr', 'plateletcrit', 'cbc'],
  },
  {
    id: 'aptt',
    shortLabel: 'APTT / Mix',
    titleEn: 'APTT & Mixing Study (Rosner)',
    titleMr: 'APTT व मिक्सिंग स्टडी (Rosner)',
    summaryEn: 'Patient APTT, Control, 1:1 Mix → Ratio, Rosner Index',
    summaryMr: 'Patient, Control व 1:1 Mix APTT टाका → Ratio व Rosner Index',
    keywords: ['aptt', 'ptt', 'mixing', 'rosner', 'lupus', 'inhibitor', 'coagulation'],
  },
  {
    id: 'ddimer-dic',
    shortLabel: 'D-Dimer / DIC',
    titleEn: 'Fibrinogen, D-Dimer & DIC Score',
    titleMr: 'फायब्रिनोजेन, D-Dimer व DIC स्कोअर',
    summaryEn: 'Unit converters, Age-Adjusted D-Dimer, ISTH DIC Score',
    summaryMr: 'युनिट रूपांतरण, वयानुसार D-Dimer व ISTH DIC स्कोअर',
    keywords: ['fibrinogen', 'd-dimer', 'ddimer', 'feu', 'ddu', 'dic', 'isth', 'coagulation'],
  },
  {
    id: 'glucose',
    shortLabel: 'Glucose / OGTT',
    titleEn: 'Glucose Converter, OGTT & CSF Ratio',
    titleMr: 'ग्लुकोज रूपांतरण, OGTT व CSF रेशो',
    summaryEn: 'mg/dL ↔ mmol/L ↔ g/L, Strip→Plasma, OGTT, CSF/Serum',
    summaryMr: 'mg/dL ↔ mmol/L ↔ g/L, OGTT व CSF/Serum गुणोत्तर',
    keywords: ['glucose', 'sugar', 'ogtt', 'gdm', 'csf', 'mmol', 'whole blood', 'strip', 'converter'],
  },
  {
    id: 'homa',
    shortLabel: 'HOMA-IR',
    titleEn: 'Insulin Resistance (HOMA / QUICKI)',
    titleMr: 'इन्सुलिन रेझिस्टन्स (HOMA-IR)',
    summaryEn: 'Fasting Insulin & Glucose → HOMA-IR, HOMA-B, QUICKI, G:I',
    summaryMr: 'Fasting Insulin व Glucose टाका → HOMA-IR, HOMA-B, QUICKI',
    keywords: ['homa', 'homa-ir', 'homa-b', 'quicki', 'insulin', 'g:i', 'resistance'],
  },
  {
    id: 'lft-fibrosis',
    shortLabel: 'AST/ALT & FIB-4',
    titleEn: 'Liver Ratios, Fibrosis & MELD',
    titleMr: 'लिव्हर एन्झाईम, FIB-4, APRI, MELD',
    summaryEn: 'AST, ALT, Age, Plt, TBili, INR, Cr → De Ritis, APRI, FIB-4, MELD',
    summaryMr: 'AST/ALT रेशो, APRI, FIB-4 व MELD स्कोअर',
    keywords: ['ast', 'alt', 'sgot', 'sgpt', 'de ritis', 'apri', 'fib-4', 'fib4', 'meld', 'lft', 'fibrosis'],
  },
  {
    id: 'body-fluid',
    shortLabel: 'SAAG / Fluid',
    titleEn: "Body Fluids (SAAG & Light's Criteria)",
    titleMr: "बॉडी फ्लुइड (SAAG व Light's)",
    summaryEn: 'Ascitic Albumin, Fluid Prot/LDH vs Serum → SAAG, Exudate',
    summaryMr: 'Ascitic / Pleural फ्लुइड तपासणीसाठी SAAG व Exudate/Transudate',
    keywords: ['saag', 'ascitic', 'pleural', 'fluid', 'lights', 'exudate', 'transudate', 'ldh'],
  },
  {
    id: 'urine-kft',
    shortLabel: 'Urine ACR/PCR',
    titleEn: 'Urine ACR, PCR & 24h CrCl',
    titleMr: 'युरीन ACR, PCR व 24h CrCl',
    summaryEn: 'MicroAlb, Urine Prot/Creat, 24h Vol → uACR, uPCR, CrCl',
    summaryMr: 'युरीन Albumin, Protein, Creatinine वरून uACR, uPCR, CrCl',
    keywords: ['urine', 'uacr', 'acr', 'upcr', 'pcr', 'microalb', '24h', 'clearance', 'crcl', 'युरीन'],
  },
  {
    id: 'urine-elec',
    shortLabel: 'Urine Elec.',
    titleEn: 'Urine Electrolytes (UAG, TTKG, FENa)',
    titleMr: 'युरीन इलेक्ट्रोलाईट्स (UAG, TTKG, FENa)',
    summaryEn: 'Urine Na, K, Cl, Osmo, Cr + Serum Na/K/Cr → UAG, TTKG, FENa%',
    summaryMr: 'Urine व Serum मूल्यांवरून UAG, TTKG आणि FENa%',
    keywords: ['uag', 'urine anion gap', 'ttkg', 'fena', 'urine na', 'urine k', 'urine cl'],
  },
  {
    id: 'abg',
    shortLabel: 'ABG',
    titleEn: 'ABG Acid-Base & Oxygenation',
    titleMr: 'ABG गॅस अ‍ॅनालायझर',
    summaryEn: 'pH, PaCO₂, PaO₂, HCO₃, FiO₂, SaO₂, Hb, Temp → Full ABG',
    summaryMr: 'pH, PaCO₂, PaO₂, FiO₂ टाका → संपूर्ण ABG व ऑक्सिजन कॅल्क्युलेशन',
    keywords: ['abg', 'ph', 'paco2', 'pao2', 'hco3', 'fio2', 'sao2', 'spo2', 'winters', 'base excess', 'acidosis', 'alkalosis', 'ards', 'p/f'],
  },
  {
    id: 'psa',
    shortLabel: 'PSA Ratios',
    titleEn: 'PSA Ratios (Free/Total % & Density)',
    titleMr: 'PSA रेशो (Free/Total % व Density)',
    summaryEn: 'Total PSA, Free PSA, Prostate Vol → Free %, Density',
    summaryMr: 'Total PSA, Free PSA व Prostate Volume → Free % व Density',
    keywords: ['psa', 'free psa', 'prostate', 'density', 'fpsa'],
  },
  {
    id: 'elec-deficit',
    shortLabel: 'Water / Na Deficit',
    titleEn: 'Free Water & Sodium Deficit',
    titleMr: 'Free Water व Sodium कमतरता',
    summaryEn: 'Na+, Weight, Sex, Target Na+ → FWD (L), Na Deficit (mEq)',
    summaryMr: 'Na+, वजन, लिंग, Target Na+ → FWD व Na Deficit निघेल',
    keywords: ['free water', 'fwd', 'sodium deficit', 'na deficit', 'tbw', 'electrolyte'],
  },
];

interface HistoryEntry {
  expr: string;
  result: string;
}

function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) return 'Error';
  if (Math.abs(num) === 0) return '0';
  if (Math.abs(num) >= 1e12 || (Math.abs(num) < 1e-8 && num !== 0)) {
    return num.toPrecision(8).replace(/\.?0+$/, '');
  }
  const rounded = Math.round(num * 1e10) / 1e10;
  return String(rounded);
}

function applyBinaryOp(left: number, right: number, op: Exclude<Op, null>): number {
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? NaN : left / right;
  }
}

function opSymbol(op: Op): string {
  if (op === '*') return '×';
  if (op === '/') return '÷';
  if (op === '-') return '−';
  return op || '';
}

function parsePosNum(raw: string): number | null {
  const n = parseFloat(raw);
  return raw.trim() !== '' && Number.isFinite(n) ? n : null;
}

export const CalculatorPanel: React.FC<CalculatorPanelProps> = ({ language }) => {
  const isMr = language === 'mr';
  const [mode, setMode] = useState<CalcMode>('regular');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // ================= 1. REGULAR (CASIO-STYLE) STATE =================
  const [display, setDisplay] = useState<string>('0');
  const [accumulator, setAccumulator] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<Op>(null);
  const [waitingForOperand, setWaitingForOperand] = useState<boolean>(true);
  const [expression, setExpression] = useState<string>('');
  const [memory, setMemory] = useState<number>(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  const inputDigit = useCallback((digit: string) => {
    setDisplay((prev) => {
      if (waitingForOperand || prev === 'Error') {
        setWaitingForOperand(false);
        return digit;
      }
      if (prev === '0') return digit;
      if (prev.replace('-', '').replace('.', '').length >= 14) return prev;
      return prev + digit;
    });
  }, [waitingForOperand]);

  const inputDot = useCallback(() => {
    if (waitingForOperand || display === 'Error') {
      setDisplay('0.');
      setWaitingForOperand(false);
      return;
    }
    if (!display.includes('.')) {
      setDisplay((prev) => prev + '.');
    }
  }, [display, waitingForOperand]);

  const clearEntry = useCallback(() => {
    setDisplay('0');
    setWaitingForOperand(true);
  }, []);

  const allClear = useCallback(() => {
    setDisplay('0');
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(true);
    setExpression('');
  }, []);

  const backspace = useCallback(() => {
    if (waitingForOperand || display === 'Error') return;
    setDisplay((prev) => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) {
        setWaitingForOperand(true);
        return '0';
      }
      return prev.slice(0, -1);
    });
  }, [display, waitingForOperand]);

  const toggleSign = useCallback(() => {
    if (display === '0' || display === 'Error') return;
    setDisplay((prev) => (prev.startsWith('-') ? prev.slice(1) : '-' + prev));
  }, [display]);

  const applyOperator = useCallback((nextOp: Exclude<Op, null>) => {
    const inputVal = parseFloat(display);
    if (!Number.isFinite(inputVal)) return;

    if (accumulator === null) {
      setAccumulator(inputVal);
      setExpression(`${formatCalcNumber(inputVal)} ${opSymbol(nextOp)}`);
    } else if (pendingOp && !waitingForOperand) {
      const res = applyBinaryOp(accumulator, inputVal, pendingOp);
      const formatted = formatCalcNumber(res);
      setDisplay(formatted);
      setAccumulator(Number.isFinite(res) ? res : null);
      setExpression(Number.isFinite(res) ? `${formatted} ${opSymbol(nextOp)}` : '');
    } else {
      setExpression(`${formatCalcNumber(accumulator)} ${opSymbol(nextOp)}`);
    }
    setPendingOp(nextOp);
    setWaitingForOperand(true);
  }, [accumulator, display, pendingOp, waitingForOperand]);

  const calculateEquals = useCallback(() => {
    const inputVal = parseFloat(display);
    if (!Number.isFinite(inputVal) || accumulator === null || !pendingOp) return;
    const exprText = `${formatCalcNumber(accumulator)} ${opSymbol(pendingOp)} ${formatCalcNumber(inputVal)}`;
    const res = applyBinaryOp(accumulator, inputVal, pendingOp);
    const formatted = formatCalcNumber(res);
    setDisplay(formatted);
    setExpression(`${exprText} =`);
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(true);
    setHistory((prev) => [{ expr: exprText, result: formatted }, ...prev].slice(0, 15));
  }, [accumulator, display, pendingOp]);

  const applyPercent = useCallback(() => {
    const current = parseFloat(display);
    if (!Number.isFinite(current)) return;
    const pctVal =
      accumulator !== null && (pendingOp === '+' || pendingOp === '-')
        ? (accumulator * current) / 100
        : current / 100;
    setDisplay(formatCalcNumber(pctVal));
    setWaitingForOperand(false);
  }, [accumulator, display, pendingOp]);

  const applySqrt = useCallback(() => {
    const current = parseFloat(display);
    if (!Number.isFinite(current) || current < 0) {
      setDisplay('Error');
      setWaitingForOperand(true);
      return;
    }
    const res = formatCalcNumber(Math.sqrt(current));
    setExpression(`√(${formatCalcNumber(current)})`);
    setDisplay(res);
    setWaitingForOperand(true);
    setHistory((prev) => [{ expr: `√(${formatCalcNumber(current)})`, result: res }, ...prev].slice(0, 15));
  }, [display]);

  const memClear = () => setMemory(0);
  const memRecall = () => {
    setDisplay(formatCalcNumber(memory));
    setWaitingForOperand(false);
  };
  const memAdd = () => {
    const n = parseFloat(display);
    if (Number.isFinite(n)) setMemory((m) => m + n);
  };
  const memSub = () => {
    const n = parseFloat(display);
    if (Number.isFinite(n)) setMemory((m) => m - n);
  };

  useEffect(() => {
    if (mode !== 'regular') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        inputDot();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        applyOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        applyPercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        calculateEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        clearEntry();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyOperator, applyPercent, backspace, calculateEquals, clearEntry, inputDigit, inputDot, mode]);

  const copyValue = (key: string, value: string) => {
    void safeCopyText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1200);
  };

  // ================= 2. PROFILE-BASED LAB CALCULATOR STATE =================
  const [selectedProfile, setSelectedProfile] = useState<LabProfileId>('bilirubin');
  const [profileSearch, setProfileSearch] = useState('');
  const [showAllProfiles, setShowAllProfiles] = useState(false);

  // CBC
  const [hb, setHb] = useState('');
  const [rbc, setRbc] = useState('');
  const [pcv, setPcv] = useState('');
  const [mcvIn, setMcvIn] = useState('');
  const [rdw, setRdw] = useState('');
  const [rdwSd, setRdwSd] = useState('');
  const [wbc, setWbc] = useState('');
  const [nrbcPer100, setNrbcPer100] = useState('');
  const [igPct, setIgPct] = useState('');
  const [plt, setPlt] = useState('');
  const [mpv, setMpv] = useState('');
  const [pLcc, setPLcc] = useState('');
  const [pLcrIn, setPLcrIn] = useState('');
  const [neut, setNeut] = useState('');
  const [lymph, setLymph] = useState('');
  const [mono, setMono] = useState('');
  const [eos, setEos] = useState('');
  const [baso, setBaso] = useState('');
  const [retic, setRetic] = useState('');

  // Electrolyte & Calcium
  const [na, setNa] = useState('');
  const [kVal, setKVal] = useState('');
  const [cl, setCl] = useState('');
  const [hco3, setHco3] = useState('');
  const [elAlb, setElAlb] = useState('4.0');
  const [elGluc, setElGluc] = useState('');
  const [elBun, setElBun] = useState('');
  const [elUrea, setElUrea] = useState('');
  const [ca, setCa] = useState('');
  const [measIca, setMeasIca] = useState('');
  const [elPh, setElPh] = useState('7.40');
  const [phos, setPhos] = useState('');
  const [measOsmo, setMeasOsmo] = useState('');
  const [elWt, setElWt] = useState('70');
  const [elGender, setElGender] = useState<'Male' | 'Female'>('Male');
  const [targetNa, setTargetNa] = useState('135');
  const [elUNa, setElUNa] = useState('');
  const [elUK, setElUK] = useState('');
  const [elUCl, setElUCl] = useState('');
  const [elUOsmo, setElUOsmo] = useState('');
  const [elSCr, setElSCr] = useState('');
  const [elUCr, setElUCr] = useState('');

  // ABG
  const [abgPh, setAbgPh] = useState('');
  const [abgPaco2, setAbgPaco2] = useState('');
  const [abgPao2, setAbgPao2] = useState('');
  const [abgHco3In, setAbgHco3In] = useState('');
  const [abgFio2, setAbgFio2] = useState('21');
  const [abgSao2, setAbgSao2] = useState('98');
  const [abgHb, setAbgHb] = useState('13');
  const [abgAge, setAbgAge] = useState('45');
  const [abgMap, setAbgMap] = useState('');
  const [abgTemp, setAbgTemp] = useState('37.0');

  // Coagulation
  const [ptPatient, setPtPatient] = useState('');
  const [ptControl, setPtControl] = useState('12.5');
  const [isi, setIsi] = useState('1.0');
  const [mnptList, setMnptList] = useState('');
  const [apttPatient, setApttPatient] = useState('');
  const [apttControl, setApttControl] = useState('30.0');
  const [apttMix, setApttMix] = useState('');
  const [fibGl, setFibGl] = useState('');
  const [fibMg, setFibMg] = useState('');
  const [ddFeuNg, setDdFeuNg] = useState('');
  const [ddFeuUg, setDdFeuUg] = useState('');
  const [ddDduNg, setDdDduNg] = useState('');
  const [coagAge, setCoagAge] = useState('');
  const [dicPlt, setDicPlt] = useState('');

  // Glucose & HbA1c
  const [hba1c, setHba1c] = useState('');
  const [ifccIn, setIfccIn] = useState('');
  const [meanGluc, setMeanGluc] = useState('');
  const [glucSd, setGlucSd] = useState('');
  const [glucMg, setGlucMg] = useState('100');
  const [glucMmol, setGlucMmol] = useState('5.55');
  const [glucGl, setGlucGl] = useState('1.00');
  const [wbGluc, setWbGluc] = useState('');
  const [ogttF, setOgttF] = useState('');
  const [ogtt1h, setOgtt1h] = useState('');
  const [ogtt2h, setOgtt2h] = useState('');
  const [csfGluc, setCsfGluc] = useState('');
  const [serumGlucCsf, setSerumGlucCsf] = useState('');
  const [fastInsulin, setFastInsulin] = useState('');
  const [fastGluc, setFastGluc] = useState('');

  // Lipid
  const [chol, setChol] = useState('');
  const [trig, setTrig] = useState('');
  const [hdl, setHdl] = useState('');

  // LFT & Fluids
  const [tbili, setTbili] = useState('');
  const [dbili, setDbili] = useState('');
  const [tp, setTp] = useState('');
  const [alb, setAlb] = useState('');
  const [ast, setAst] = useState('');
  const [alt, setAlt] = useState('');
  const [astUln, setAstUln] = useState('40');
  const [lftAge, setLftAge] = useState('45');
  const [lftPlt, setLftPlt] = useState('');
  const [meldInr, setMeldInr] = useState('');
  const [meldCr, setMeldCr] = useState('');
  const [ascAlb, setAscAlb] = useState('');
  const [flProt, setFlProt] = useState('');
  const [flLdh, setFlLdh] = useState('');
  const [srLdh, setSrLdh] = useState('');
  const [srLdhUln, setSrLdhUln] = useState('250');

  // KFT & Urine
  const [urea, setUrea] = useState('');
  const [bun, setBun] = useState('');
  const [creat, setCreat] = useState('');
  const [kftAge, setKftAge] = useState('45');
  const [kftWt, setKftWt] = useState('70');
  const [kftHt, setKftHt] = useState('120');
  const [kftGender, setKftGender] = useState<'Male' | 'Female'>('Male');
  const [microAlb, setMicroAlb] = useState('');
  const [uProt, setUProt] = useState('');
  const [uCreat, setUCreat] = useState('');
  const [uVol24, setUVol24] = useState('');

  // Iron, PSA, BMI/BSA
  const [serumIron, setSerumIron] = useState('');
  const [tibc, setTibc] = useState('');
  const [uibc, setUibc] = useState('');
  const [totalPsa, setTotalPsa] = useState('');
  const [freePsa, setFreePsa] = useState('');
  const [prosVol, setProsVol] = useState('');
  const [wtKg, setWtKg] = useState('70');
  const [htCm, setHtCm] = useState('170');

  const trimmedSearch = profileSearch.trim().toLowerCase();
  const matchingProfiles = useMemo(() => {
    if (!trimmedSearch) {
      return showAllProfiles ? LAB_PROFILES : LAB_PROFILES.filter((p) => p.routine);
    }
    return LAB_PROFILES.filter(
      (p) =>
        p.shortLabel.toLowerCase().includes(trimmedSearch) ||
        p.titleEn.toLowerCase().includes(trimmedSearch) ||
        p.titleMr.toLowerCase().includes(trimmedSearch) ||
        p.summaryEn.toLowerCase().includes(trimmedSearch) ||
        p.summaryMr.toLowerCase().includes(trimmedSearch) ||
        p.keywords.some((k) => k.toLowerCase().includes(trimmedSearch))
    );
  }, [trimmedSearch, showAllProfiles]);

  const activeMeta = useMemo(
    () => LAB_PROFILES.find((p) => p.id === selectedProfile) || LAB_PROFILES[0],
    [selectedProfile]
  );

  // Clean result row that shows: Title + Formula/Steps + Clinical Note + Big Answer + Copy button
  const renderCalcCardRow = (
    key: string,
    label: string,
    valText: string,
    unit: string,
    formula?: string,
    note?: string,
    warn?: boolean,
    highlight?: boolean
  ) => {
    const hasVal = valText !== '—' && valText !== 'Invalid';
    return (
      <div
        key={key}
        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
          warn
            ? 'bg-rose-50 border-rose-300 text-[#991B1B]'
            : highlight && hasVal
              ? 'bg-[#EFF6FF] border-[#1D4ED8]/45 text-[#152230]'
              : hasVal
                ? 'bg-[#F0FDFA] border-[#0F766E]/35 text-[#152230]'
                : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155]'
        }`}
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-xs font-extrabold leading-tight">{label}</div>
          {formula && (
            <div className="text-[10px] font-mono text-[#475569] leading-tight break-words">
              {formula}
            </div>
          )}
          {note && (
            <div className={`text-[10px] font-bold leading-tight ${warn ? 'text-[#991B1B]' : 'text-[#0F766E]'}`}>
              {note}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right">
            <span className={`font-mono font-black tabular-nums ${hasVal ? 'text-base' : 'text-sm text-slate-400'}`}>
              {valText}
            </span>
            {unit && hasVal && (
              <span className="ml-1 text-[10px] font-bold text-[#475569]">{unit}</span>
            )}
          </div>
          {hasVal && !warn && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => copyValue(key, valText)}
              className="pl-btn-tactile p-1.5 bg-white hover:bg-[#E2E8F0] border border-[#94A3B8] rounded-lg text-[#152230] cursor-pointer"
              title={isMr ? 'व्हॅल्यू कॉपी करा' : 'Copy value'}
            >
              {copiedKey === key ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  // ==================== DERIVED CALCULATIONS (ALL PRESERVED) ====================
  // 1. CBC
  const hbN = parsePosNum(hb);
  const rbcN = parsePosNum(rbc);
  const pcvN = parsePosNum(pcv);
  const rdwN = parsePosNum(rdw);
  const rdwSdN = parsePosNum(rdwSd);
  const calcMcv = pcvN !== null && rbcN !== null && rbcN > 0 ? (pcvN * 10) / rbcN : null;
  const effMcv = parsePosNum(mcvIn) ?? calcMcv;
  const calcMch = hbN !== null && rbcN !== null && rbcN > 0 ? (hbN * 10) / rbcN : null;
  const mchcNum = hbN !== null && pcvN !== null && pcvN > 0 ? (hbN * 100) / pcvN : null;
  const estPcv = hbN !== null ? hbN * 3 : null;
  const estRbc = hbN !== null ? hbN / 3 : null;
  const estHb = pcvN !== null ? pcvN / 3 : null;
  const rule3Diff = estPcv !== null && pcvN !== null ? Math.abs(pcvN - estPcv) : null;
  const estRdwSd = effMcv !== null && rdwN !== null ? (rdwN * effMcv) / 100 : null;
  const estRdwCv = effMcv !== null && effMcv > 0 && rdwSdN !== null ? (rdwSdN / effMcv) * 100 : null;

  const rawWbcN = parsePosNum(wbc);
  const nrbcN = parsePosNum(nrbcPer100);
  const corrWbcNum = rawWbcN !== null && nrbcN !== null && nrbcN >= 0 ? (rawWbcN * 100) / (nrbcN + 100) : null;
  const effWbc = corrWbcNum ?? rawWbcN;
  const igPctN = parsePosNum(igPct);
  const absIg = effWbc !== null && igPctN !== null ? Math.round((effWbc * igPctN) / 100) : null;
  const absNrbc = effWbc !== null && nrbcN !== null ? Math.round((effWbc * nrbcN) / 100) : null;

  const pltN = parsePosNum(plt);
  const mpvN = parsePosNum(mpv);
  const pLccN = parsePosNum(pLcc);
  const pLcrInN = parsePosNum(pLcrIn);
  const neutN = parsePosNum(neut);
  const lymphN = parsePosNum(lymph);
  const monoN = parsePosNum(mono);
  const eosN = parsePosNum(eos);
  const basoN = parsePosNum(baso);
  const reticN = parsePosNum(retic);

  const diffParts = [neutN, lymphN, monoN, eosN, basoN].filter((x): x is number => x !== null);
  const diffSum = diffParts.length > 0 ? diffParts.reduce((a, b) => a + b, 0) + (igPctN ?? 0) : null;

  const ancNum = effWbc !== null && neutN !== null ? (effWbc * neutN) / 100 : null;
  const alcNum = effWbc !== null && lymphN !== null ? (effWbc * lymphN) / 100 : null;
  const amcNum = effWbc !== null && monoN !== null ? (effWbc * monoN) / 100 : null;
  const aecNum = effWbc !== null && eosN !== null ? (effWbc * eosN) / 100 : null;
  const abcNum = effWbc !== null && basoN !== null ? (effWbc * basoN) / 100 : null;
  const fmtAbsNote = (n: number | null) => (n !== null ? `${(n / 1000).toFixed(2)} ×10³/µL` : undefined);

  const nlr = neutN !== null && lymphN !== null && lymphN > 0 ? (neutN / lymphN).toFixed(2) : '—';
  const dnlr = effWbc !== null && ancNum !== null && effWbc - ancNum > 0 ? (ancNum / (effWbc - ancNum)).toFixed(2) : '—';
  const lmr = lymphN !== null && monoN !== null && monoN > 0 ? (lymphN / monoN).toFixed(2) : '—';
  const elr = eosN !== null && lymphN !== null && lymphN > 0 ? (eosN / lymphN).toFixed(3) : '—';
  const blr = basoN !== null && lymphN !== null && lymphN > 0 ? (basoN / lymphN).toFixed(3) : '—';
  const plr = pltN !== null && alcNum !== null && alcNum > 0 ? (pltN / alcNum).toFixed(1) : '—';
  const pltK = pltN !== null ? (pltN > 2000 ? pltN / 1000 : pltN) : null;
  const sii = pltK !== null && ancNum !== null && alcNum !== null && alcNum > 0 ? Math.round((pltK * ancNum) / alcNum).toString() : '—';
  const siri = ancNum !== null && amcNum !== null && alcNum !== null && alcNum > 0 ? (((ancNum / 1000) * (amcNum / 1000)) / (alcNum / 1000)).toFixed(2) : '—';
  const aisi = pltK !== null && ancNum !== null && amcNum !== null && alcNum !== null && alcNum > 0
    ? Math.round(((ancNum / 1000) * (amcNum / 1000) * pltK) / (alcNum / 1000)).toString()
    : '—';

  const mentzer = effMcv !== null && rbcN !== null && rbcN > 0 ? effMcv / rbcN : null;
  const mentzerNote = mentzer === null ? undefined : mentzer < 13 ? (isMr ? '<13: थॅलेसेमिया शक्यता' : '<13: Favors Thalassemia trait') : (isMr ? '>13: लोह कमतरता शक्यता' : '>13: Favors Iron deficiency');
  const shineLal = effMcv !== null && calcMch !== null ? ((effMcv * effMcv * calcMch) / 100).toFixed(0) : '—';
  const engFraser = effMcv !== null && hbN !== null && rbcN !== null ? (effMcv - 5 * hbN - rbcN - 3.4).toFixed(1) : '—';
  const greenKing = effMcv !== null && rdwN !== null && hbN !== null && hbN > 0 ? ((effMcv * effMcv * rdwN) / (hbN * 100)).toFixed(1) : '—';
  const srivastava = calcMch !== null && rbcN !== null && rbcN > 0 ? calcMch / rbcN : null;
  const ehsani = effMcv !== null && rbcN !== null ? effMcv - 10 * rbcN : null;
  const ricerca = rdwN !== null && rbcN !== null && rbcN > 0 ? rdwN / rbcN : null;
  const sirdah = effMcv !== null && rbcN !== null && hbN !== null ? effMcv - rbcN - 3 * hbN : null;

  const pctVal = pltK !== null && mpvN !== null ? ((pltK * mpvN) / 10000).toFixed(3) : '—';
  const pLcrVal = pLccN !== null && pltK !== null && pltK > 0 ? ((pLccN / pltK) * 100).toFixed(1) : '—';
  const estPLcc = pLcrInN !== null && pltK !== null ? ((pLcrInN / 100) * pltK).toFixed(1) : '—';

  const arcVal = reticN !== null && rbcN !== null ? (reticN * rbcN * 10).toFixed(1) : '—';
  const corrRetic = reticN !== null && pcvN !== null && pcvN > 0 ? reticN * (pcvN / 45) : null;
  const rpiMat = pcvN !== null ? (pcvN >= 35 ? 1.0 : pcvN >= 25 ? 1.5 : pcvN >= 15 ? 2.0 : 2.5) : 1.0;
  const rpi = corrRetic !== null ? (corrRetic / rpiMat).toFixed(2) : '—';

  // 2. Electrolyte & Calcium
  const naN = parsePosNum(na);
  const kN = parsePosNum(kVal);
  const clN = parsePosNum(cl);
  const hco3N = parsePosNum(hco3);
  const elAlbN = parsePosNum(elAlb);
  const elGlucN = parsePosNum(elGluc);
  const elBunN = parsePosNum(elBun);
  const elUreaN = parsePosNum(elUrea);
  const elEffBun = elBunN !== null ? elBunN : elUreaN !== null ? elUreaN / 2.1428 : null;
  const caN = parsePosNum(ca);
  const measIcaN = parsePosNum(measIca);
  const elPhN = parsePosNum(elPh);
  const phosN = parsePosNum(phos);
  const measOsmoN = parsePosNum(measOsmo);
  const elWtN = parsePosNum(elWt);
  const targetNaN = parsePosNum(targetNa);
  const elUNaN = parsePosNum(elUNa);
  const elUKN = parsePosNum(elUK);
  const elUClN = parsePosNum(elUCl);
  const elUOsmoN = parsePosNum(elUOsmo);
  const elSCrN = parsePosNum(elSCr);
  const elUCrN = parsePosNum(elUCr);

  const agNum = naN !== null && clN !== null && hco3N !== null ? naN - (clN + hco3N) : null;
  const agKNum = naN !== null && kN !== null && clN !== null && hco3N !== null ? naN + kN - (clN + hco3N) : null;
  const corrAgNum = agNum !== null && elAlbN !== null ? agNum + 2.5 * (4.0 - elAlbN) : null;
  const effAgForDelta = corrAgNum ?? agNum;
  const deltaGap = effAgForDelta !== null ? effAgForDelta - 12 : null;
  const deltaRatio =
    deltaGap !== null && hco3N !== null && 24 - hco3N !== 0 ? deltaGap / (24 - hco3N) : null;
  const deltaNote =
    deltaRatio === null || (hco3N !== null && hco3N >= 24)
      ? undefined
      : deltaRatio < 1
      ? '<1: HAGMA + Non-AG acidosis'
      : deltaRatio <= 2
      ? '1–2: Pure HAGMA'
      : '>2: HAGMA + Metabolic Alkalosis';

  const naKRatio = naN !== null && kN !== null && kN > 0 ? (naN / kN).toFixed(1) : '—';
  const naClRatio = naN !== null && clN !== null && clN > 0 ? (naN / clN).toFixed(2) : '—';
  const clNaRatio = clN !== null && naN !== null && naN > 0 ? (clN / naN).toFixed(2) : '—';
  const corrCl = clN !== null && naN !== null && naN > 0 ? (clN * (140 / naN)).toFixed(1) : '—';
  const corrNaKatz = naN !== null && elGlucN !== null ? (naN + 0.016 * (elGlucN - 100)).toFixed(1) : '—';
  const corrNaHillier = naN !== null && elGlucN !== null ? (naN + 0.024 * (elGlucN - 100)).toFixed(1) : '—';
  const calcOsmoNum =
    naN !== null && elGlucN !== null && elEffBun !== null ? 2 * naN + elGlucN / 18 + elEffBun / 2.8 : null;
  const osmoGap = measOsmoN !== null && calcOsmoNum !== null ? (measOsmoN - calcOsmoNum).toFixed(1) : '—';

  const tbw = elWtN !== null ? elWtN * (elGender === 'Male' ? 0.6 : 0.5) : null;
  const fwd = tbw !== null && naN !== null && naN > 140 ? (tbw * (naN / 140 - 1)).toFixed(2) : '—';
  const naDeficit = tbw !== null && naN !== null && targetNaN !== null && targetNaN > naN
    ? Math.round(tbw * (targetNaN - naN)).toString()
    : '—';

  const corrCaNum = caN !== null && elAlbN !== null ? caN + 0.8 * (4.0 - elAlbN) : null;
  const estIcaMg = corrCaNum !== null ? corrCaNum * 0.5 : null;
  const estIcaMmol = estIcaMg !== null ? estIcaMg * 0.25 : null;
  const icaAt74 =
    measIcaN !== null && elPhN !== null ? (measIcaN * Math.pow(10, -0.24 * (7.4 - elPhN))).toFixed(2) : '—';
  const caPhosProd = caN !== null && phosN !== null ? (caN * phosN).toFixed(1) : '—';

  const uagNum = elUNaN !== null && elUKN !== null && elUClN !== null ? elUNaN + elUKN - elUClN : null;
  const effSOsmo = measOsmoN ?? calcOsmoNum;
  const ttkg =
    elUKN !== null && kN !== null && kN > 0 && effSOsmo !== null && elUOsmoN !== null && elUOsmoN > 0
      ? ((elUKN * effSOsmo) / (kN * elUOsmoN)).toFixed(1)
      : '—';
  const fenaNum =
    elUNaN !== null && elSCrN !== null && naN !== null && elUCrN !== null && naN > 0 && elUCrN > 0
      ? ((elUNaN * elSCrN) / (naN * elUCrN)) * 100
      : null;

  // 3. ABG
  const abgPhN = parsePosNum(abgPh);
  const abgPaco2N = parsePosNum(abgPaco2);
  const abgPao2N = parsePosNum(abgPao2);
  const abgHco3InN = parsePosNum(abgHco3In);
  const abgFio2N = parsePosNum(abgFio2);
  const abgSao2N = parsePosNum(abgSao2);
  const abgHbN = parsePosNum(abgHb);
  const abgAgeN = parsePosNum(abgAge);
  const abgMapN = parsePosNum(abgMap);
  const abgTempN = parsePosNum(abgTemp);

  const calcHco3Hh =
    abgPhN !== null && abgPaco2N !== null && abgPaco2N > 0
      ? 0.03 * abgPaco2N * Math.pow(10, abgPhN - 6.1)
      : null;
  const effAbgHco3 = abgHco3InN ?? calcHco3Hh;
  const hIon = abgPhN !== null ? Math.pow(10, 9 - abgPhN) : null;
  const tco2 = effAbgHco3 !== null && abgPaco2N !== null ? (effAbgHco3 + 0.03 * abgPaco2N).toFixed(1) : '—';
  const beEcf =
    effAbgHco3 !== null && abgPhN !== null
      ? (0.9287 * (effAbgHco3 - 24.4 + 14.83 * (abgPhN - 7.4))).toFixed(1)
      : '—';
  const beBlood =
    effAbgHco3 !== null && abgPhN !== null && abgHbN !== null
      ? ((1 - 0.014 * abgHbN) * (effAbgHco3 - 24.8 + (7.7 + 1.43 * abgHbN) * (abgPhN - 7.4))).toFixed(1)
      : '—';
  const estSbc = effAbgHco3 !== null && abgPaco2N !== null ? (effAbgHco3 + 0.08 * (40 - abgPaco2N)).toFixed(1) : '—';

  let acidBaseLabel = '—';
  let acidBaseWarn = false;
  if (abgPhN !== null && (abgPaco2N !== null || effAbgHco3 !== null)) {
    const pLow = abgPhN < 7.35;
    const pHigh = abgPhN > 7.45;
    const co2High = abgPaco2N !== null && abgPaco2N > 45;
    const co2Low = abgPaco2N !== null && abgPaco2N < 35;
    const hco3Low = effAbgHco3 !== null && effAbgHco3 < 22;
    const hco3High = effAbgHco3 !== null && effAbgHco3 > 26;
    if (pLow) {
      acidBaseWarn = true;
      if (co2High && hco3Low) acidBaseLabel = 'Mixed Acidosis (Resp + Met)';
      else if (co2High) acidBaseLabel = 'Respiratory Acidosis';
      else if (hco3Low) acidBaseLabel = 'Metabolic Acidosis';
      else acidBaseLabel = 'Acidemia';
    } else if (pHigh) {
      acidBaseWarn = true;
      if (co2Low && hco3High) acidBaseLabel = 'Mixed Alkalosis (Resp + Met)';
      else if (co2Low) acidBaseLabel = 'Respiratory Alkalosis';
      else if (hco3High) acidBaseLabel = 'Metabolic Alkalosis';
      else acidBaseLabel = 'Alkalemia';
    } else {
      acidBaseLabel =
        co2High || co2Low || hco3Low || hco3High
          ? 'Normal pH (Compensated / Mixed)'
          : 'Normal Acid-Base';
    }
  }

  const wintersMid = effAbgHco3 !== null ? 1.5 * effAbgHco3 + 8 : null;
  const metAlkPaco2 = effAbgHco3 !== null ? 0.7 * effAbgHco3 + 20 : null;
  const respAcAcute = abgPaco2N !== null && abgPaco2N > 40 ? (24 + 0.1 * (abgPaco2N - 40)).toFixed(1) : '—';
  const respAcChronic = abgPaco2N !== null && abgPaco2N > 40 ? (24 + 0.35 * (abgPaco2N - 40)).toFixed(1) : '—';
  const respAlkAcute = abgPaco2N !== null && abgPaco2N < 40 ? (24 - 0.2 * (40 - abgPaco2N)).toFixed(1) : '—';
  const respAlkChronic = abgPaco2N !== null && abgPaco2N < 40 ? (24 - 0.4 * (40 - abgPaco2N)).toFixed(1) : '—';

  const fio2Frac = abgFio2N !== null && abgFio2N > 0 ? abgFio2N / 100 : null;
  const pao2Alv = fio2Frac !== null && abgPaco2N !== null ? fio2Frac * 713 - abgPaco2N / 0.8 : null;
  const aaGradNum = pao2Alv !== null && abgPao2N !== null ? pao2Alv - abgPao2N : null;
  const expAa = abgAgeN !== null ? (abgAgeN / 4 + 4).toFixed(1) : '—';
  const pfRatioNum = abgPao2N !== null && fio2Frac !== null && fio2Frac > 0 ? abgPao2N / fio2Frac : null;
  const pfNote =
    pfRatioNum === null
      ? undefined
      : pfRatioNum > 400
      ? 'Normal (>400)'
      : pfRatioNum > 300
      ? 'Mild Hypoxemia'
      : pfRatioNum > 200
      ? 'Mild ARDS (201–300)'
      : pfRatioNum > 100
      ? 'Moderate ARDS (101–200)'
      : 'Severe ARDS (≤100)';
  const sfRatio = abgSao2N !== null && fio2Frac !== null && fio2Frac > 0 ? Math.round(abgSao2N / fio2Frac).toString() : '—';
  const aARatio = abgPao2N !== null && pao2Alv !== null && pao2Alv > 0 ? (abgPao2N / pao2Alv).toFixed(2) : '—';
  const oiVal = abgFio2N !== null && abgMapN !== null && abgPao2N !== null && abgPao2N > 0
    ? ((abgFio2N * abgMapN) / abgPao2N).toFixed(1)
    : '—';
  const cao2 =
    abgHbN !== null && abgSao2N !== null && abgPao2N !== null
      ? (1.34 * abgHbN * (abgSao2N / 100) + 0.003 * abgPao2N).toFixed(1)
      : '—';
  const phTempCorr =
    abgPhN !== null && abgTempN !== null ? (abgPhN - 0.0147 * (abgTempN - 37)).toFixed(3) : '—';
  const paco2TempCorr =
    abgPaco2N !== null && abgTempN !== null
      ? (abgPaco2N * Math.pow(10, 0.019 * (abgTempN - 37))).toFixed(1)
      : '—';

  // 4. Coagulation
  const ptPatN = parsePosNum(ptPatient);
  const ptCtlN = parsePosNum(ptControl);
  const isiN = parsePosNum(isi);
  const mnptNums = mnptList
    .split(/[\s,;]+/)
    .map((s) => parseFloat(s))
    .filter((n) => Number.isFinite(n) && n > 0);
  const geoMnpt =
    mnptNums.length > 0
      ? Math.pow(mnptNums.reduce((acc, v) => acc * v, 1), 1 / mnptNums.length).toFixed(2)
      : '—';

  const ptRatioNum = ptPatN !== null && ptCtlN !== null && ptCtlN > 0 ? ptPatN / ptCtlN : null;
  const inrNum = ptRatioNum !== null && isiN !== null && isiN > 0 ? Math.pow(ptRatioNum, isiN) : null;
  const ptActivityPct = ptRatioNum !== null && ptRatioNum > 0 ? Math.min(150, Math.round(100 / ptRatioNum)) : null;

  const apttPatN = parsePosNum(apttPatient);
  const apttCtlN = parsePosNum(apttControl);
  const apttMixN = parsePosNum(apttMix);
  const apttRatio = apttPatN !== null && apttCtlN !== null && apttCtlN > 0 ? (apttPatN / apttCtlN).toFixed(2) : '—';
  const rosnerNum =
    apttMixN !== null && apttCtlN !== null && apttPatN !== null && apttPatN > 0
      ? ((apttMixN - apttCtlN) / apttPatN) * 100
      : null;
  const rosnerNote =
    rosnerNum === null
      ? undefined
      : rosnerNum < 12
      ? '<12%: Factor Deficiency'
      : rosnerNum <= 15
      ? '12–15%: Borderline'
      : '>15%: Inhibitor (Lupus AC / Factor VIII Ab)';

  const coagAgeN = parsePosNum(coagAge);
  const ageAdjDdimer = coagAgeN !== null ? (coagAgeN > 50 ? Math.round(coagAgeN * 10) : 500).toString() : '—';

  const ddFeuNgN = parsePosNum(ddFeuNg);
  const fibGlN = parsePosNum(fibGl);
  const dicPltN = parsePosNum(dicPlt);
  let dicScore: number | null = null;
  if (dicPltN !== null && ddFeuNgN !== null && ptPatN !== null && ptCtlN !== null && fibGlN !== null) {
    const pltK2 = dicPltN > 2000 ? dicPltN / 1000 : dicPltN;
    const pPts = pltK2 < 50 ? 2 : pltK2 < 100 ? 1 : 0;
    const dPts = ddFeuNgN >= 4000 ? 3 : ddFeuNgN >= 1000 ? 2 : 0;
    const ptDiff = ptPatN - ptCtlN;
    const ptPts = ptDiff >= 6 ? 2 : ptDiff >= 3 ? 1 : 0;
    const fPts = fibGlN < 1.0 ? 1 : 0;
    dicScore = pPts + dPts + ptPts + fPts;
  }

  // 5. Glucose & HbA1c
  const a1cN = parsePosNum(hba1c);
  const eagMgNum = a1cN !== null && a1cN > 3 ? 28.7 * a1cN - 46.7 : null;
  const eagMmolNum = a1cN !== null && a1cN > 3 ? 1.5944 * a1cN - 2.594 : null;
  const a1cBand =
    a1cN === null
      ? undefined
      : a1cN < 5.7
      ? 'Normal (<5.7%)'
      : a1cN <= 6.4
      ? 'Prediabetes (5.7–6.4%)'
      : 'Diabetes (≥6.5%)';
  const meanGlucN = parsePosNum(meanGluc);
  const glucSdN = parsePosNum(glucSd);
  const estA1cFromMean = meanGlucN !== null ? ((meanGlucN + 46.7) / 28.7).toFixed(1) : '—';
  const gmiVal = meanGlucN !== null ? (3.31 + 0.02392 * meanGlucN).toFixed(1) : '—';
  const glucCv =
    glucSdN !== null && meanGlucN !== null && meanGlucN > 0 ? (glucSdN / meanGlucN) * 100 : null;

  const wbGlucN = parsePosNum(wbGluc);
  const estPlasmaGluc = wbGlucN !== null ? (wbGlucN * 1.12).toFixed(0) : '—';
  const ogttFN = parsePosNum(ogttF);
  const ogtt1N = parsePosNum(ogtt1h);
  const ogtt2N = parsePosNum(ogtt2h);
  let ogttInterp = '—';
  if (ogttFN !== null || ogtt1N !== null || ogtt2N !== null) {
    if ((ogttFN !== null && ogttFN >= 126) || (ogtt2N !== null && ogtt2N >= 200)) ogttInterp = 'Diabetes Mellitus Range';
    else if ((ogttFN !== null && ogttFN >= 100) || (ogtt2N !== null && ogtt2N >= 140)) ogttInterp = 'Prediabetes (IFG / IGT)';
    else ogttInterp = 'Normal Glucose Tolerance';
  }
  const gdmFlag =
    (ogttFN !== null && ogttFN >= 92) ||
    (ogtt1N !== null && ogtt1N >= 180) ||
    (ogtt2N !== null && ogtt2N >= 153);

  const csfGlucN = parsePosNum(csfGluc);
  const srGlucCsfN = parsePosNum(serumGlucCsf);
  const csfRatioNum = csfGlucN !== null && srGlucCsfN !== null && srGlucCsfN > 0 ? csfGlucN / srGlucCsfN : null;

  const fInsN = parsePosNum(fastInsulin);
  const fGlucN = parsePosNum(fastGluc);
  const homaIr = fInsN !== null && fGlucN !== null ? ((fInsN * fGlucN) / 405).toFixed(2) : '—';
  const fGlucMmol = fGlucN !== null ? fGlucN / 18.0182 : null;
  const homaB = fInsN !== null && fGlucMmol !== null && fGlucMmol > 3.5 ? ((20 * fInsN) / (fGlucMmol - 3.5)).toFixed(1) : '—';
  const quicki = fInsN !== null && fGlucN !== null && fInsN > 0 && fGlucN > 0 ? (1 / (Math.log10(fInsN) + Math.log10(fGlucN))).toFixed(3) : '—';
  const giRatio = fInsN !== null && fInsN > 0 && fGlucN !== null ? (fGlucN / fInsN).toFixed(1) : '—';

  // 6. Lipid
  const cholN = parsePosNum(chol);
  const trigN = parsePosNum(trig);
  const hdlN = parsePosNum(hdl);
  const tgInvalid = trigN !== null && trigN >= 400;
  const vldlNum = trigN !== null && !tgInvalid ? trigN / 5 : null;
  const ldlNum = cholN !== null && hdlN !== null && vldlNum !== null ? cholN - hdlN - vldlNum : null;
  const tgHdlRatio = trigN !== null && hdlN !== null && hdlN > 0 ? (trigN / hdlN).toFixed(2) : '—';
  const aip = trigN !== null && hdlN !== null && trigN > 0 && hdlN > 0 ? Math.log10((trigN / 88.57) / (hdlN / 38.67)).toFixed(2) : '—';

  // 7. LFT & Fluids
  const tbN = parsePosNum(tbili);
  const dbN = parsePosNum(dbili);
  const tpN = parsePosNum(tp);
  const albN = parsePosNum(alb);
  const astN = parsePosNum(ast);
  const altN = parsePosNum(alt);
  const astUlnN = parsePosNum(astUln);
  const lftAgeN = parsePosNum(lftAge);
  const lftPltN = parsePosNum(lftPlt);
  const ibNum = tbN !== null && dbN !== null && tbN >= dbN ? tbN - dbN : null;
  const globNum = tpN !== null && albN !== null && tpN >= albN ? tpN - albN : null;
  const agVal = globNum !== null && globNum > 0 && albN !== null ? (albN / globNum).toFixed(2) : '—';
  const deRitis = astN !== null && altN !== null && altN > 0 ? (astN / altN).toFixed(2) : '—';
  const pltThou = lftPltN !== null ? (lftPltN > 2000 ? lftPltN / 1000 : lftPltN) : null;
  const apri = astN !== null && astUlnN !== null && astUlnN > 0 && pltThou !== null && pltThou > 0
    ? (((astN / astUlnN) / pltThou) * 100).toFixed(2)
    : '—';
  const fib4 = lftAgeN !== null && astN !== null && altN !== null && altN > 0 && pltThou !== null && pltThou > 0
    ? ((lftAgeN * astN) / (pltThou * Math.sqrt(altN))).toFixed(2)
    : '—';
  const meldInrN = parsePosNum(meldInr);
  const meldCrN = parsePosNum(meldCr);
  const meldScore =
    tbN !== null && meldInrN !== null && meldCrN !== null
      ? Math.round(
          3.78 * Math.log(Math.max(1, tbN)) +
            11.2 * Math.log(Math.max(1, meldInrN)) +
            9.57 * Math.log(Math.min(4, Math.max(1, meldCrN))) +
            6.43
        ).toString()
      : '—';
  const ascAlbN = parsePosNum(ascAlb);
  const saagNum = albN !== null && ascAlbN !== null ? albN - ascAlbN : null;
  const flProtN = parsePosNum(flProt);
  const flLdhN = parsePosNum(flLdh);
  const srLdhN = parsePosNum(srLdh);
  const srLdhUlnN = parsePosNum(srLdhUln);
  const lProtRatio = flProtN !== null && tpN !== null && tpN > 0 ? flProtN / tpN : null;
  const lLdhRatio = flLdhN !== null && srLdhN !== null && srLdhN > 0 ? flLdhN / srLdhN : null;
  const lightsExudate =
    (lProtRatio !== null && lProtRatio > 0.5) ||
    (lLdhRatio !== null && lLdhRatio > 0.6) ||
    (flLdhN !== null && srLdhUlnN !== null && flLdhN > (2 / 3) * srLdhUlnN);

  // 8. KFT & Urine
  const ureaN = parsePosNum(urea);
  const bunN = parsePosNum(bun);
  const creatN = parsePosNum(creat);
  const ageN = parsePosNum(kftAge);
  const kftWtN = parsePosNum(kftWt);
  const kftHtN = parsePosNum(kftHt);
  const effBun = bunN !== null ? bunN : ureaN !== null ? ureaN / 2.1428 : null;
  const effUrea = ureaN !== null ? ureaN : bunN !== null ? bunN * 2.1428 : null;
  const ucRatio = effUrea !== null && creatN !== null && creatN > 0 ? (effUrea / creatN).toFixed(1) : '—';
  const bcRatio = effBun !== null && creatN !== null && creatN > 0 ? (effBun / creatN).toFixed(1) : '—';

  let egfrCkd = '—';
  let egfrStage = '';
  let egfrMdrd = '—';
  if (creatN !== null && creatN > 0 && ageN !== null && ageN >= 18) {
    const isF = kftGender === 'Female';
    const kappa = isF ? 0.7 : 0.9;
    const alpha = isF ? -0.241 : -0.302;
    const mult = isF ? 1.012 : 1.0;
    const ratio = creatN / kappa;
    const val = Math.round(
      142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, ageN) * mult
    );
    egfrCkd = String(val);
    egfrStage = val >= 90 ? 'G1 (Normal)' : val >= 60 ? 'G2 (Mild)' : val >= 45 ? 'G3a' : val >= 30 ? 'G3b' : val >= 15 ? 'G4' : 'G5 (Failure)';
    egfrMdrd = String(Math.round(175 * Math.pow(creatN, -1.154) * Math.pow(ageN, -0.203) * (isF ? 0.742 : 1)));
  }
  const cgCrCl = creatN !== null && creatN > 0 && ageN !== null && ageN < 140 && kftWtN !== null && kftWtN > 0
    ? Math.round((((140 - ageN) * kftWtN) / (72 * creatN)) * (kftGender === 'Female' ? 0.85 : 1)).toString()
    : '—';
  const schwartzEgfr = creatN !== null && creatN > 0 && kftHtN !== null && kftHtN > 0
    ? Math.round((0.413 * kftHtN) / creatN).toString()
    : '—';

  const mAlbN = parsePosNum(microAlb);
  const uProtN = parsePosNum(uProt);
  const uCreatN = parsePosNum(uCreat);
  const uVolN = parsePosNum(uVol24);
  const uacrNum = mAlbN !== null && uCreatN !== null && uCreatN > 0 ? (mAlbN / uCreatN) * 100 : null;
  const uacrStage = uacrNum === null ? '' : uacrNum < 30 ? 'A1 (Normal)' : uacrNum <= 300 ? 'A2 (Micro)' : 'A3 (Macro)';
  const upcrVal = uProtN !== null && uCreatN !== null && uCreatN > 0 ? (uProtN / uCreatN).toFixed(2) : '—';
  const crClVal = uCreatN !== null && uVolN !== null && uVolN > 0 && creatN !== null && creatN > 0
    ? ((uCreatN * uVolN) / (creatN * 1440)).toFixed(1)
    : '—';

  // 9. Iron, PSA, BMI/BSA
  const ironN = parsePosNum(serumIron);
  const tibcN = parsePosNum(tibc);
  const uibcN = parsePosNum(uibc);
  const effTibc = tibcN ?? (ironN !== null && uibcN !== null ? ironN + uibcN : null);
  const effUibc = uibcN ?? (tibcN !== null && ironN !== null ? Math.max(0, tibcN - ironN) : null);
  const tsat = ironN !== null && effTibc !== null && effTibc > 0 ? ((ironN / effTibc) * 100).toFixed(1) : '—';
  const estTransferrin = effTibc !== null ? (0.7 * effTibc).toFixed(1) : '—';

  const tPsaN = parsePosNum(totalPsa);
  const fPsaN = parsePosNum(freePsa);
  const pVolN = parsePosNum(prosVol);
  const freePsaPct = fPsaN !== null && tPsaN !== null && tPsaN > 0 ? ((fPsaN / tPsaN) * 100).toFixed(1) : '—';
  const psaDensity = tPsaN !== null && pVolN !== null && pVolN > 0 ? (tPsaN / pVolN).toFixed(3) : '—';

  const wtN = parsePosNum(wtKg);
  const htN = parsePosNum(htCm);
  const bmiNum = wtN !== null && htN !== null && htN > 0 ? wtN / Math.pow(htN / 100, 2) : null;
  const bmiStatus = bmiNum === null ? '' : bmiNum < 18.5 ? (isMr ? 'कमी वजन' : 'Underweight') : bmiNum < 25 ? (isMr ? 'सामान्य' : 'Normal') : bmiNum < 30 ? (isMr ? 'जास्त वजन' : 'Overweight') : (isMr ? 'लठ्ठपणा' : 'Obese');
  const bsa = wtN !== null && htN !== null && wtN > 0 && htN > 0 ? Math.sqrt((htN * wtN) / 3600).toFixed(2) : '—';

  const clearSelectedProfile = () => {
    switch (selectedProfile) {
      case 'bilirubin':
        setTbili(''); setDbili('');
        break;
      case 'protein-ag':
        setTp(''); setAlb('');
        break;
      case 'pt-inr':
        setPtPatient(''); setPtControl('12.5'); setIsi('1.0'); setMnptList('');
        break;
      case 'cbc-indices':
        setHb(''); setRbc(''); setPcv(''); setMcvIn(''); setRdw(''); setRdwSd('');
        break;
      case 'cbc-diff':
        setWbc(''); setNrbcPer100(''); setIgPct(''); setPlt('');
        setNeut(''); setLymph(''); setMono(''); setEos(''); setBaso('');
        break;
      case 'cbc-anemia':
        setHb(''); setRbc(''); setPcv(''); setMcvIn(''); setRdw('');
        break;
      case 'cbc-retic':
        setRetic(''); setRbc(''); setPcv('');
        break;
      case 'cbc-platelet':
        setPlt(''); setMpv(''); setPLcc(''); setPLcrIn('');
        break;
      case 'aptt':
        setApttPatient(''); setApttControl('30.0'); setApttMix('');
        break;
      case 'ddimer-dic':
        setFibGl(''); setFibMg(''); setDdFeuNg(''); setDdFeuUg(''); setDdDduNg('');
        setCoagAge(''); setDicPlt(''); setPtPatient(''); setPtControl('12.5');
        break;
      case 'lipid':
        setChol(''); setTrig(''); setHdl('');
        break;
      case 'kft-egfr':
        setUrea(''); setBun(''); setCreat(''); setKftAge('45'); setKftWt('70'); setKftHt('120');
        break;
      case 'urine-kft':
        setMicroAlb(''); setUProt(''); setUCreat(''); setUVol24(''); setCreat('');
        break;
      case 'hba1c':
        setHba1c(''); setIfccIn(''); setMeanGluc(''); setGlucSd('');
        break;
      case 'glucose':
        setGlucMg(''); setGlucMmol(''); setGlucGl(''); setWbGluc('');
        setOgttF(''); setOgtt1h(''); setOgtt2h(''); setCsfGluc(''); setSerumGlucCsf('');
        break;
      case 'homa':
        setFastInsulin(''); setFastGluc('');
        break;
      case 'electrolyte':
        setNa(''); setKVal(''); setCl(''); setHco3(''); setElAlb('4.0');
        setElGluc(''); setElBun(''); setElUrea(''); setMeasOsmo('');
        break;
      case 'calcium':
        setCa(''); setElAlb('4.0'); setMeasIca(''); setElPh('7.40'); setPhos('');
        break;
      case 'elec-deficit':
        setNa(''); setElWt('70'); setTargetNa('135');
        break;
      case 'urine-elec':
        setElUNa(''); setElUK(''); setElUCl(''); setElUOsmo(''); setElSCr(''); setElUCr('');
        setNa(''); setKVal(''); setMeasOsmo('');
        break;
      case 'lft-fibrosis':
        setAst(''); setAlt(''); setAstUln('40'); setLftAge('45'); setLftPlt('');
        setTbili(''); setMeldInr(''); setMeldCr('');
        break;
      case 'body-fluid':
        setAlb(''); setAscAlb(''); setTp(''); setFlProt(''); setFlLdh(''); setSrLdh(''); setSrLdhUln('250');
        break;
      case 'abg':
        setAbgPh(''); setAbgPaco2(''); setAbgPao2(''); setAbgHco3In(''); setAbgMap('');
        break;
      case 'iron':
        setSerumIron(''); setTibc(''); setUibc('');
        break;
      case 'psa':
        setTotalPsa(''); setFreePsa(''); setProsVol('');
        break;
      case 'bmi-bsa':
        setWtKg(''); setHtCm('');
        break;
    }
  };

  const inputCls =
    'w-full min-h-[38px] px-2.5 py-1.5 bg-white border-2 border-[#94A3B8] focus:border-[#0F766E] rounded-xl text-sm font-mono font-bold text-[#152230] focus:outline-hidden focus:ring-2 focus:ring-[#0F766E]/30';
  const labelCls = 'block text-[11px] font-extrabold text-[#1E293B] mb-1 truncate';
  const subLabelCls = 'text-[10px] font-black uppercase tracking-wide text-[#0F766E] pt-1';

  return (
    <div className="space-y-2.5 text-[#152230]">
      {/* 1-CLICK GIANT MODE SWITCHER */}
      <div
        className="grid grid-cols-2 gap-2 p-1 bg-[#DCE2E9] rounded-xl border-2 border-[#7C8B9E]"
        role="tablist"
        aria-label={isMr ? 'कॅल्क्युलेटर प्रकार निवडा' : 'Switch Calculator Mode'}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'regular'}
          onClick={() => setMode('regular')}
          title={isMr ? 'बेरीज, वजाबाकी, गुणाकार, भागाकारासाठी साधे कॅल्क्युलेटर' : 'Open standard calculator for everyday arithmetic'}
          className={`pl-btn-tactile min-h-[42px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
            mode === 'regular'
              ? 'bg-[#0F766E] text-white border-[#0A4F49]'
              : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
          }`}
        >
          <Calculator className="w-4 h-4 shrink-0" />
          <span className="truncate">{isMr ? 'साधे कॅल्क्युलेटर' : 'Regular Calculator'}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === 'lab'}
          onClick={() => setMode('lab')}
          title={isMr ? 'लॅब चाचण्यांसाठी ऑटोमॅटिक सूत्र कॅल्क्युलेटर उघडा' : 'Open profile-based laboratory formula calculator'}
          className={`pl-btn-tactile min-h-[42px] px-2 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 border cursor-pointer ${
            mode === 'lab'
              ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
              : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
          }`}
        >
          <FlaskConical className="w-4 h-4 shrink-0" />
          <span className="truncate">{isMr ? 'लॅब सूत्रे' : 'Lab Formulas'}</span>
        </button>
      </div>

      {/* ==================== MODE 1: REGULAR CASIO CALCULATOR ==================== */}
      {mode === 'regular' && (
        <div className="space-y-2">
          <div className="p-3 bg-[#E9F0EA] border-2 border-[#64748B] rounded-xl shadow-inner text-right">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#334155] min-h-[16px]">
              <div className="flex items-center gap-1.5">
                {memory !== 0 && (
                  <span className="px-1.5 py-0.2 bg-[#152230] text-white rounded text-[10px] font-mono">
                    M={formatCalcNumber(memory)}
                  </span>
                )}
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowHistory((s) => !s)}
                  className="px-1.5 py-0.5 rounded bg-white/80 hover:bg-white border border-[#94A3B8] text-[10px] font-extrabold text-[#152230] cursor-pointer"
                >
                  {showHistory ? (isMr ? 'हिस्ट्री लपवा' : 'Hide Tape') : `${isMr ? 'हिस्ट्री' : 'Tape'} (${history.length})`}
                </button>
              </div>
              <span className="font-mono text-[#475569] truncate max-w-[60%]">{expression || '\u00A0'}</span>
            </div>

            <div className="flex items-end justify-end gap-2 mt-1">
              <div className="font-mono font-black text-2xl sm:text-3xl text-[#0F172A] tracking-tight tabular-nums break-all leading-tight" aria-live="polite">
                {display}
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => copyValue('calc-main', display)}
                className="pl-btn-tactile p-1.5 bg-white hover:bg-[#F1F5F9] border border-[#64748B] rounded-lg text-[#152230] cursor-pointer shrink-0"
                title={isMr ? 'उत्तर कॉपी करा' : 'Copy result'}
              >
                {copiedKey === 'calc-main' ? <Check className="w-3.5 h-3.5 text-[#0F766E]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {showHistory && (
            <div className="max-h-28 overflow-y-auto bg-white border border-[#94A3B8] rounded-lg p-1.5 space-y-1">
              {history.length === 0 ? (
                <div className="text-center text-[11px] text-[#64748B] py-1.5">
                  {isMr ? 'अजून कोणताही हिशोब नाही.' : 'No calculations yet.'}
                </div>
              ) : (
                history.map((h, i) => (
                  <button
                    key={`${h.expr}-${i}`}
                    type="button"
                    onClick={() => {
                      setDisplay(h.result);
                      setWaitingForOperand(false);
                    }}
                    className="w-full px-2 py-1 rounded hover:bg-[#EFF6FF] flex items-center justify-between text-xs font-mono cursor-pointer text-left"
                  >
                    <span className="text-[#475569] truncate mr-2">{h.expr} =</span>
                    <span className="font-black text-[#0F766E] shrink-0">{h.result}</span>
                  </button>
                ))
              )}
            </div>
          )}

          <div className="grid grid-cols-5 gap-1.5">
            {[
              { lbl: 'MC', fn: memClear },
              { lbl: 'MR', fn: memRecall },
              { lbl: 'M+', fn: memAdd },
              { lbl: 'M−', fn: memSub },
              { lbl: '√', fn: applySqrt },
            ].map((b) => (
              <button
                key={b.lbl}
                type="button"
                tabIndex={-1}
                onClick={b.fn}
                className="pl-btn-tactile min-h-[34px] rounded-lg bg-[#E7ECF2] hover:bg-[#D7E0EA] border border-[#7C8B9E] text-xs font-extrabold text-[#152230] cursor-pointer"
              >
                {b.lbl}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button type="button" tabIndex={-1} onClick={allClear} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#FEE2E2] hover:bg-[#FECACA] border border-[#DC2626] text-sm font-black text-[#991B1B] cursor-pointer">AC</button>
            <button type="button" tabIndex={-1} onClick={clearEntry} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#B45309] text-sm font-black text-[#78350F] cursor-pointer">C</button>
            <button type="button" tabIndex={-1} onClick={backspace} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#E7ECF2] hover:bg-[#D7E0EA] border border-[#64748B] text-[#152230] flex items-center justify-center cursor-pointer" title="Backspace"><Delete className="w-4 h-4" /></button>
            <button type="button" tabIndex={-1} onClick={() => applyOperator('/')} className="pl-btn-tactile min-h-[42px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">÷</button>

            {['7', '8', '9'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('*')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">×</button>

            {['4', '5', '6'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('-')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">−</button>

            {['1', '2', '3'].map((d) => (
              <button key={d} type="button" tabIndex={-1} onClick={() => inputDigit(d)} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">{d}</button>
            ))}
            <button type="button" tabIndex={-1} onClick={() => applyOperator('+')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#DBEAFE] hover:bg-[#BFDBFE] border border-[#1D4ED8] text-lg font-black text-[#1E3A8A] cursor-pointer">+</button>

            <button type="button" tabIndex={-1} onClick={toggleSign} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] border border-[#64748B] text-sm font-black text-[#152230] cursor-pointer">+/−</button>
            <button type="button" tabIndex={-1} onClick={() => inputDigit('0')} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-lg font-black font-mono text-[#152230] cursor-pointer">0</button>
            <button type="button" tabIndex={-1} onClick={inputDot} className="pl-btn-tactile min-h-[44px] rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-xl font-black text-[#152230] cursor-pointer">.</button>
            <button type="button" tabIndex={-1} onClick={applyPercent} className="pl-btn-tactile min-h-[44px] rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#B45309] text-base font-black text-[#78350F] cursor-pointer">%</button>

            <button type="button" tabIndex={-1} onClick={calculateEquals} className="col-span-4 pl-btn-tactile min-h-[46px] rounded-xl bg-[#0F766E] hover:bg-[#0D625B] border border-[#0A4F49] text-xl font-black text-white cursor-pointer">=</button>
          </div>

          <div className="text-[11px] font-semibold text-[#475569] text-center">
            {isMr ? 'कीबोर्ड NumPad ने थेट आकडे व +, −, *, /, Enter वापरता येतात.' : 'Use keyboard NumPad directly for 0-9, +, −, *, /, %, Enter.'}
          </div>
        </div>
      )}

      {/* ==================== MODE 2: CLEAN PROFILE-BASED LAB CALCULATOR ==================== */}
      {mode === 'lab' && (
        <div className="space-y-2.5">
          {/* 1. Search Bar + Profile Selector */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#475569] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={profileSearch}
              onChange={(e) => setProfileSearch(e.target.value)}
              placeholder={
                isMr
                  ? 'प्रोफाइल / टेस्ट शोधा (उदा. Bilirubin, PT INR, CBC, Lipid)...'
                  : 'Search profile / test (e.g. Bilirubin, PT INR, CBC, Lipid)...'
              }
              className="w-full min-h-[38px] pl-8 pr-8 py-1.5 bg-white border-2 border-[#64748B] focus:border-[#1D4ED8] rounded-xl text-xs sm:text-sm font-bold text-[#152230] focus:outline-hidden focus:ring-2 focus:ring-[#1D4ED8]/25"
            />
            {profileSearch && (
              <button
                type="button"
                onClick={() => setProfileSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-[#E2E8F0] text-[#475569] cursor-pointer"
                title={isMr ? 'सर्च साफ करा' : 'Clear search'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 2. Routine Shortcut Buttons (or filtered search results) */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              {matchingProfiles.map((prof) => {
                const isActive = prof.id === selectedProfile;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setSelectedProfile(prof.id);
                      if (profileSearch) setProfileSearch('');
                    }}
                    className={`pl-btn-tactile min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                      isActive
                        ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                        : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    {prof.shortLabel}
                  </button>
                );
              })}

              {!trimmedSearch && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowAllProfiles((prev) => !prev)}
                  title={
                    showAllProfiles
                      ? isMr
                        ? 'फक्त नेहमी लागणारे १२ प्रोफाइल दाखवा'
                        : 'Show only the 12 routine lab profiles'
                      : isMr
                      ? 'सर्व लॅब सूत्र प्रोफाइल दाखवा'
                      : 'Show all available lab formula profiles'
                  }
                  className="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold border border-dashed border-[#0F766E] text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] cursor-pointer"
                >
                  {showAllProfiles
                    ? isMr
                      ? 'फक्त नेहमीचे दाखवा'
                      : 'Routine Only'
                    : isMr
                      ? `+ सर्व (${LAB_PROFILES.length})`
                      : `+ All (${LAB_PROFILES.length})`}
                </button>
              )}
            </div>

            {trimmedSearch && matchingProfiles.length === 0 && (
              <div className="text-center text-xs font-semibold text-[#64748B] py-2 bg-white border border-dashed border-[#CBD5E1] rounded-xl">
                {isMr ? 'कोणतेही प्रोफाइल सापडले नाही. दुसरे नाव शोधा.' : 'No matching profile found.'}
              </div>
            )}
          </div>

          {/* 3. SINGLE FOCUSED SELECTED PROFILE CARD — ONLY THAT PROFILE'S INPUTS & OUTPUTS */}
          <div className="bg-white border-2 border-[#1D4ED8]/40 rounded-2xl overflow-hidden shadow-xs">
            {/* Card Header */}
            <div className="px-3 py-2 bg-[#EFF6FF] border-b border-[#BFDBFE] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black text-[#1E3A8A] truncate">
                  {isMr ? activeMeta.titleMr : activeMeta.titleEn}
                </div>
                <div className="text-[10px] font-bold text-[#334155] truncate">
                  {isMr ? activeMeta.summaryMr : activeMeta.summaryEn}
                </div>
              </div>
              <button
                type="button"
                onClick={clearSelectedProfile}
                title={isMr ? 'या प्रोफाइलमधील भरलेले सर्व आकडे साफ करा' : 'Clear all entered values in this profile'}
                className="shrink-0 px-2 py-1 rounded-lg bg-white hover:bg-rose-50 border border-[#94A3B8] hover:border-rose-300 text-[11px] font-extrabold text-[#334155] hover:text-[#991B1B] flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {isMr ? 'साफ' : 'Clear'}
              </button>
            </div>

            <div className="p-3 space-y-3">
              {/* ---- BILIRUBIN ---- */}
              {selectedProfile === 'bilirubin' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div>
                      <label className={labelCls}>Total Bilirubin (mg/dL)</label>
                      <input type="number" step="0.01" value={tbili} onChange={(e) => setTbili(e.target.value)} className={inputCls} placeholder="उदा. 2.8" />
                    </div>
                    <div>
                      <label className={labelCls}>Direct Bilirubin (mg/dL)</label>
                      <input type="number" step="0.01" value={dbili} onChange={(e) => setDbili(e.target.value)} className={inputCls} placeholder="उदा. 0.9" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className={subLabelCls}>{isMr ? 'कॅल्क्युलेट झालेला रिझल्ट' : 'Calculated Result'}</div>
                    {renderCalcCardRow(
                      'ibili',
                      'Indirect Bilirubin',
                      ibNum !== null ? ibNum.toFixed(2) : '—',
                      'mg/dL',
                      tbN !== null && dbN !== null
                        ? tbN >= dbN
                          ? `Total − Direct = ${tbN} − ${dbN} = ${ibNum!.toFixed(2)}`
                          : isMr
                            ? 'Total हा Direct पेक्षा जास्त असावा!'
                            : 'Total must be ≥ Direct!'
                        : 'Total Bilirubin − Direct Bilirubin',
                      ibNum !== null ? (ibNum <= 0.8 ? 'Normal: 0.2–0.8 mg/dL' : 'High Indirect Bilirubin') : undefined,
                      tbN !== null && dbN !== null && tbN < dbN,
                      true
                    )}
                  </div>
                </>
              )}

              {/* ---- PROTEIN / A:G ---- */}
              {selectedProfile === 'protein-ag' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div>
                      <label className={labelCls}>Total Protein (g/dL)</label>
                      <input type="number" step="0.01" value={tp} onChange={(e) => setTp(e.target.value)} className={inputCls} placeholder="उदा. 7.2" />
                    </div>
                    <div>
                      <label className={labelCls}>Serum Albumin (g/dL)</label>
                      <input type="number" step="0.01" value={alb} onChange={(e) => setAlb(e.target.value)} className={inputCls} placeholder="उदा. 4.2" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className={subLabelCls}>{isMr ? 'कॅल्क्युलेट झालेले रिझल्ट्स' : 'Calculated Results'}</div>
                    {renderCalcCardRow(
                      'glob',
                      'Globulin',
                      globNum !== null ? globNum.toFixed(2) : '—',
                      'g/dL',
                      tpN !== null && albN !== null && tpN >= albN
                        ? `Total Protein − Albumin = ${tpN} − ${albN} = ${globNum!.toFixed(2)}`
                        : 'Total Protein − Albumin',
                      'Normal: 2.0–3.5 g/dL',
                      tpN !== null && albN !== null && tpN < albN,
                      true
                    )}
                    {renderCalcCardRow(
                      'ag',
                      'A / G Ratio',
                      agVal,
                      'Ratio',
                      albN !== null && globNum !== null && globNum > 0
                        ? `Albumin ÷ Globulin = ${albN} ÷ ${globNum.toFixed(2)} = ${agVal}`
                        : 'Albumin ÷ Globulin',
                      'Normal: 1.0–2.2'
                    )}
                  </div>
                </>
              )}

              {/* ---- PT / INR ---- */}
              {selectedProfile === 'pt-inr' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div>
                      <label className={labelCls}>Patient PT (s)</label>
                      <input type="number" step="0.1" value={ptPatient} onChange={(e) => setPtPatient(e.target.value)} className={inputCls} placeholder="14.5" />
                    </div>
                    <div>
                      <label className={labelCls}>Control/MNPT</label>
                      <input type="number" step="0.1" value={ptControl} onChange={(e) => setPtControl(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>ISI Value</label>
                      <input type="number" step="0.01" value={isi} onChange={(e) => setIsi(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className={subLabelCls}>{isMr ? 'कॅल्क्युलेट झालेले रिझल्ट्स' : 'Calculated Results'}</div>
                    {renderCalcCardRow(
                      'pt-ratio',
                      'PT Ratio',
                      ptRatioNum !== null ? ptRatioNum.toFixed(2) : '—',
                      'Ratio',
                      ptPatN !== null && ptCtlN !== null && ptCtlN > 0
                        ? `Patient ÷ Control = ${ptPatN} ÷ ${ptCtlN} = ${ptRatioNum!.toFixed(2)}`
                        : 'Patient PT ÷ Control PT'
                    )}
                    {renderCalcCardRow(
                      'pt-pct',
                      'PT Index / Activity % (est.)',
                      ptActivityPct !== null ? String(ptActivityPct) : '—',
                      '%',
                      ptRatioNum !== null
                        ? `(100 ÷ PT Ratio) = 100 ÷ ${ptRatioNum.toFixed(2)} = ${ptActivityPct}%`
                        : '100 ÷ PT Ratio'
                    )}
                    {renderCalcCardRow(
                      'inr',
                      'INR (Final)',
                      inrNum !== null ? inrNum.toFixed(2) : '—',
                      'INR',
                      ptRatioNum !== null && isiN !== null
                        ? `(${ptRatioNum.toFixed(2)})^${isiN} = ${inrNum!.toFixed(2)}`
                        : '(Patient PT ÷ Control PT)^ISI',
                      inrNum !== null
                        ? inrNum <= 1.2
                          ? 'Normal (0.8–1.2)'
                          : inrNum <= 3.0
                            ? 'Therapeutic (2.0–3.0)'
                            : 'High bleeding risk!'
                        : undefined,
                      inrNum !== null && inrNum > 3.5,
                      true
                    )}
                  </div>
                  <div className="border-t border-[#E2E8F0] pt-2 space-y-1.5">
                    <label className={labelCls}>
                      {isMr ? 'MNPT Geometric Mean मदतनीस (ऐच्छिक)' : 'MNPT Geometric Mean Helper (optional)'}
                    </label>
                    <input
                      type="text"
                      value={mnptList}
                      onChange={(e) => setMnptList(e.target.value)}
                      className={inputCls}
                      placeholder="12.1, 12.4, 12.8, 13.0"
                    />
                    {mnptNums.length > 0 && renderCalcCardRow('geo-mnpt', 'Calculated MNPT', geoMnpt, 'sec', `Geometric mean of ${mnptNums.length} normal PTs`)}
                  </div>
                </>
              )}

              {/* ---- CBC INDICES & RULE OF 3 ---- */}
              {selectedProfile === 'cbc-indices' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Hb (g/dL)</label><input type="number" step="0.1" value={hb} onChange={(e) => setHb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>RBC (mill)</label><input type="number" step="0.01" value={rbc} onChange={(e) => setRbc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>PCV (%)</label><input type="number" step="0.1" value={pcv} onChange={(e) => setPcv(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>MCV (opt)</label><input type="number" step="0.1" value={mcvIn} onChange={(e) => setMcvIn(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>RDW-CV (%)</label><input type="number" step="0.1" value={rdw} onChange={(e) => setRdw(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>RDW-SD (fL)</label><input type="number" step="0.1" value={rdwSd} onChange={(e) => setRdwSd(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    <div className={subLabelCls}>RBC Indices</div>
                    {renderCalcCardRow('mcv', 'MCV', calcMcv !== null ? calcMcv.toFixed(1) : '—', 'fL', pcvN !== null && rbcN !== null && rbcN > 0 ? `(PCV × 10) ÷ RBC = (${pcvN} × 10) ÷ ${rbcN}` : '(PCV × 10) ÷ RBC', 'Normal: 80–100 fL', false, true)}
                    {renderCalcCardRow('mch', 'MCH', calcMch !== null ? calcMch.toFixed(1) : '—', 'pg', hbN !== null && rbcN !== null && rbcN > 0 ? `(Hb × 10) ÷ RBC = (${hbN} × 10) ÷ ${rbcN}` : '(Hb × 10) ÷ RBC', 'Normal: 27–33 pg', false, true)}
                    {renderCalcCardRow('mchc', 'MCHC', mchcNum !== null ? mchcNum.toFixed(1) : '—', 'g/dL', hbN !== null && pcvN !== null && pcvN > 0 ? `(Hb × 100) ÷ PCV = (${hbN} × 100) ÷ ${pcvN}` : '(Hb × 100) ÷ PCV', 'Normal: 32–36 g/dL', false, true)}
                    <div className={subLabelCls}>Rule of 3 Check & RDW</div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {renderCalcCardRow('est-pcv', 'Est. PCV (Hb × 3)', estPcv !== null ? estPcv.toFixed(1) : '—', '%', hbN !== null ? `${hbN} × 3 = ${estPcv!.toFixed(1)}` : 'Hb × 3', rule3Diff !== null && rule3Diff > 3 ? 'PCV mismatch! Check sample/reading.' : undefined, rule3Diff !== null && rule3Diff > 3)}
                      {renderCalcCardRow('est-rbc', 'Est. RBC (Hb ÷ 3)', estRbc !== null ? estRbc.toFixed(2) : '—', 'mill', hbN !== null ? `${hbN} ÷ 3` : 'Hb ÷ 3')}
                      {renderCalcCardRow('est-hb', 'Est. Hb (PCV ÷ 3)', estHb !== null ? estHb.toFixed(1) : '—', 'g/dL', pcvN !== null ? `${pcvN} ÷ 3` : 'PCV ÷ 3')}
                      {renderCalcCardRow('rdw-sd-est', 'Est. RDW-SD', estRdwSd !== null ? estRdwSd.toFixed(1) : '—', 'fL', '(RDW-CV × MCV) ÷ 100')}
                      {renderCalcCardRow('rdw-cv-est', 'Est. RDW-CV', estRdwCv !== null ? estRdwCv.toFixed(1) : '—', '%', '(RDW-SD ÷ MCV) × 100')}
                    </div>
                  </div>
                </>
              )}

              {/* ---- CBC DIFFERENTIAL & ABSOLUTE COUNTS ---- */}
              {selectedProfile === 'cbc-diff' && (
                <>
                  <div className="space-y-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className={labelCls}>WBC (/cumm)</label><input type="number" value={wbc} onChange={(e) => setWbc(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>NRBC /100 WBC</label><input type="number" step="0.1" value={nrbcPer100} onChange={(e) => setNrbcPer100(e.target.value)} className={inputCls} placeholder="opt" /></div>
                      <div><label className={labelCls}>IG (%)</label><input type="number" step="0.1" value={igPct} onChange={(e) => setIgPct(e.target.value)} className={inputCls} placeholder="opt" /></div>
                      <div><label className={labelCls}>Platelet (for PLR/SII)</label><input type="number" value={plt} onChange={(e) => setPlt(e.target.value)} className={inputCls} placeholder="/cumm or K" /></div>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      <div><label className={labelCls}>Neut%</label><input type="number" value={neut} onChange={(e) => setNeut(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Lym%</label><input type="number" value={lymph} onChange={(e) => setLymph(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Mono%</label><input type="number" value={mono} onChange={(e) => setMono(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Eos%</label><input type="number" value={eos} onChange={(e) => setEos(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Baso%</label><input type="number" value={baso} onChange={(e) => setBaso(e.target.value)} className={inputCls} /></div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {diffSum !== null && renderCalcCardRow('diffsum', 'Differential Sum Check', diffSum.toFixed(1), '%', 'Neut + Lym + Mono + Eos + Baso (+IG)', Math.abs(diffSum - 100) > 1 ? 'Total should be 100%!' : 'OK (100%)', Math.abs(diffSum - 100) > 1)}
                    {renderCalcCardRow('cwbc', 'Corrected WBC (NRBC)', corrWbcNum !== null ? Math.round(corrWbcNum).toString() : '—', '/cumm', '(WBC × 100) ÷ (NRBC + 100)', fmtAbsNote(corrWbcNum))}
                    {renderCalcCardRow('anc', 'Absolute Neutrophil (ANC)', ancNum !== null ? Math.round(ancNum).toString() : '—', '/cumm', '(WBC × Neut%) ÷ 100', fmtAbsNote(ancNum), false, true)}
                    {renderCalcCardRow('alc', 'Absolute Lymphocyte (ALC)', alcNum !== null ? Math.round(alcNum).toString() : '—', '/cumm', '(WBC × Lym%) ÷ 100', fmtAbsNote(alcNum), false, true)}
                    {renderCalcCardRow('amc', 'Absolute Monocyte (AMC)', amcNum !== null ? Math.round(amcNum).toString() : '—', '/cumm', '(WBC × Mono%) ÷ 100', fmtAbsNote(amcNum))}
                    {renderCalcCardRow('aec', 'Absolute Eosinophil (AEC)', aecNum !== null ? Math.round(aecNum).toString() : '—', '/cumm', '(WBC × Eos%) ÷ 100', fmtAbsNote(aecNum))}
                    {renderCalcCardRow('abc', 'Absolute Basophil (ABC)', abcNum !== null ? Math.round(abcNum).toString() : '—', '/cumm', '(WBC × Baso%) ÷ 100', fmtAbsNote(abcNum))}
                    {renderCalcCardRow('aig', 'Absolute Imm. Gran. (IG#)', absIg !== null ? String(absIg) : '—', '/cumm', '(WBC × IG%) ÷ 100', fmtAbsNote(absIg))}
                    {renderCalcCardRow('anrbc', 'Absolute NRBC (NRBC#)', absNrbc !== null ? String(absNrbc) : '—', '/cumm', '(WBC × NRBC) ÷ 100', fmtAbsNote(absNrbc))}
                    <div className={subLabelCls}>Inflammatory Ratios</div>
                    {renderCalcCardRow('nlr', 'NLR (Neut / Lymph)', nlr, 'Ratio', 'Neut% ÷ Lym%')}
                    {renderCalcCardRow('dnlr', 'dNLR', dnlr, 'Ratio', 'ANC ÷ (WBC − ANC)')}
                    {renderCalcCardRow('lmr', 'LMR (Lymph / Mono)', lmr, 'Ratio', 'Lym% ÷ Mono%')}
                    {renderCalcCardRow('elr', 'ELR (Eos / Lymph)', elr, 'Ratio', 'Eos% ÷ Lym%')}
                    {renderCalcCardRow('blr', 'BLR (Baso / Lymph)', blr, 'Ratio', 'Baso% ÷ Lym%')}
                    {renderCalcCardRow('plr', 'PLR (Platelet / ALC)', plr, 'Ratio', 'Platelet ÷ ALC')}
                    {renderCalcCardRow('sii', 'SII (Plt × ANC / ALC)', sii, 'Idx')}
                    {renderCalcCardRow('siri', 'SIRI (ANC × AMC / ALC)', siri, 'Idx')}
                    {renderCalcCardRow('aisi', 'AISI / PIV', aisi, 'Idx', 'ANC × AMC × Plt ÷ ALC')}
                  </div>
                </>
              )}

              {/* ---- ANEMIA / THALASSEMIA INDICES ---- */}
              {selectedProfile === 'cbc-anemia' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Hb (g/dL)</label><input type="number" step="0.1" value={hb} onChange={(e) => setHb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>RBC (mill)</label><input type="number" step="0.01" value={rbc} onChange={(e) => setRbc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>PCV (%)</label><input type="number" step="0.1" value={pcv} onChange={(e) => setPcv(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>MCV (opt)</label><input type="number" step="0.1" value={mcvIn} onChange={(e) => setMcvIn(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2"><label className={labelCls}>RDW-CV (%)</label><input type="number" step="0.1" value={rdw} onChange={(e) => setRdw(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('mentzer', 'Mentzer Index', mentzer !== null ? mentzer.toFixed(1) : '—', '', 'MCV ÷ RBC', mentzerNote, false, true)}
                    {renderCalcCardRow('sriv', 'Srivastava Index', srivastava !== null ? srivastava.toFixed(2) : '—', '', 'MCH ÷ RBC', srivastava !== null ? (srivastava < 3.8 ? '<3.8: Thalassemia' : '>3.8: IDA') : undefined)}
                    {renderCalcCardRow('ehsani', 'Ehsani Index', ehsani !== null ? ehsani.toFixed(1) : '—', '', 'MCV − (10 × RBC)', ehsani !== null ? (ehsani < 15 ? '<15: Thalassemia' : '>15: IDA') : undefined)}
                    {renderCalcCardRow('ricerca', 'Ricerca Index', ricerca !== null ? ricerca.toFixed(2) : '—', '', 'RDW ÷ RBC', ricerca !== null ? (ricerca < 4.4 ? '<4.4: Thalassemia' : '>4.4: IDA') : undefined)}
                    {renderCalcCardRow('sirdah', 'Sirdah Index', sirdah !== null ? sirdah.toFixed(1) : '—', '', 'MCV − RBC − (3 × Hb)', sirdah !== null ? (sirdah < 27 ? '<27: Thalassemia' : '>27: IDA') : undefined)}
                    {renderCalcCardRow('shine', 'Shine-Lal Index', shineLal, '', '(MCV² × MCH) ÷ 100')}
                    {renderCalcCardRow('eng', 'England-Fraser Index', engFraser, '', 'MCV − (5 × Hb) − RBC − 3.4')}
                    {renderCalcCardRow('gk', 'Green-King Index', greenKing, '', '(MCV² × RDW) ÷ (Hb × 100)')}
                  </div>
                </>
              )}

              {/* ---- RETICULOCYTE ---- */}
              {selectedProfile === 'cbc-retic' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Retic (%)</label><input type="number" step="0.1" value={retic} onChange={(e) => setRetic(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>RBC (mill)</label><input type="number" step="0.01" value={rbc} onChange={(e) => setRbc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>PCV (%)</label><input type="number" step="0.1" value={pcv} onChange={(e) => setPcv(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('arc', 'Absolute Retic (ARC)', arcVal, '×10³/µL', 'Retic% × RBC × 10', 'Normal: 25–100', false, true)}
                    {renderCalcCardRow('cretic', 'Corrected Retic Count', corrRetic !== null ? corrRetic.toFixed(2) : '—', '%', 'Retic% × (PCV ÷ 45)')}
                    {renderCalcCardRow('rpi', 'RPI (Retic Prod. Index)', rpi, 'Idx', `Corrected Retic ÷ MF (${rpiMat.toFixed(1)})`)}
                  </div>
                </>
              )}

              {/* ---- PLATELET INDICES ---- */}
              {selectedProfile === 'cbc-platelet' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Platelet (/cumm or K)</label><input type="number" value={plt} onChange={(e) => setPlt(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>MPV (fL)</label><input type="number" step="0.1" value={mpv} onChange={(e) => setMpv(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>P-LCC (10⁹/L)</label><input type="number" step="1" value={pLcc} onChange={(e) => setPLcc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>P-LCR (% opt)</label><input type="number" step="0.1" value={pLcrIn} onChange={(e) => setPLcrIn(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('pct', 'PCT (Plateletcrit)', pctVal, '%', '(Plt in K × MPV) ÷ 10000', undefined, false, true)}
                    {renderCalcCardRow('plcr', 'P-LCR (from P-LCC)', pLcrVal, '%', '(P-LCC ÷ Plt in K) × 100')}
                    {renderCalcCardRow('plcc-est', 'Est. P-LCC (from P-LCR%)', estPLcc, '10⁹/L', '(P-LCR% ÷ 100) × Plt in K')}
                  </div>
                </>
              )}

              {/* ---- APTT & MIXING STUDY ---- */}
              {selectedProfile === 'aptt' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Patient APTT (s)</label><input type="number" step="0.1" value={apttPatient} onChange={(e) => setApttPatient(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Normal Pool (s)</label><input type="number" step="0.1" value={apttControl} onChange={(e) => setApttControl(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>1:1 Mix (s)</label><input type="number" step="0.1" value={apttMix} onChange={(e) => setApttMix(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('aptt-ratio', 'APTT Ratio', apttRatio, 'Ratio', 'Patient APTT ÷ Normal Pool', undefined, false, true)}
                    {renderCalcCardRow('rosner', 'Rosner Mixing Index', rosnerNum !== null ? rosnerNum.toFixed(1) : '—', '%', '[(Mix − Control) ÷ Patient] × 100', rosnerNote)}
                  </div>
                </>
              )}

              {/* ---- FIBRINOGEN / D-DIMER / DIC ---- */}
              {selectedProfile === 'ddimer-dic' && (
                <>
                  <div className="space-y-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelCls}>Fibrinogen (g/L)</label>
                        <input
                          type="number" step="0.01" value={fibGl}
                          onChange={(e) => {
                            const raw = e.target.value; setFibGl(raw);
                            const n = parseFloat(raw); setFibMg(Number.isFinite(n) ? (n * 100).toFixed(0) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Fibrinogen (mg/dL)</label>
                        <input
                          type="number" step="1" value={fibMg}
                          onChange={(e) => {
                            const raw = e.target.value; setFibMg(raw);
                            const n = parseFloat(raw); setFibGl(Number.isFinite(n) ? (n / 100).toFixed(2) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className={labelCls}>ng/mL FEU</label>
                        <input
                          type="number" value={ddFeuNg}
                          onChange={(e) => {
                            const raw = e.target.value; setDdFeuNg(raw);
                            const n = parseFloat(raw);
                            setDdFeuUg(Number.isFinite(n) ? (n / 1000).toFixed(3) : '');
                            setDdDduNg(Number.isFinite(n) ? (n / 2).toFixed(0) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>µg/mL FEU</label>
                        <input
                          type="number" step="0.01" value={ddFeuUg}
                          onChange={(e) => {
                            const raw = e.target.value; setDdFeuUg(raw);
                            const n = parseFloat(raw);
                            setDdFeuNg(Number.isFinite(n) ? (n * 1000).toFixed(0) : '');
                            setDdDduNg(Number.isFinite(n) ? (n * 500).toFixed(0) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>ng/mL DDU</label>
                        <input
                          type="number" value={ddDduNg}
                          onChange={(e) => {
                            const raw = e.target.value; setDdDduNg(raw);
                            const n = parseFloat(raw);
                            setDdFeuNg(Number.isFinite(n) ? (n * 2).toFixed(0) : '');
                            setDdFeuUg(Number.isFinite(n) ? (n / 500).toFixed(3) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className={labelCls}>Age (for D-Dimer cutoff)</label><input type="number" value={coagAge} onChange={(e) => setCoagAge(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Platelet (for DIC)</label><input type="number" value={dicPlt} onChange={(e) => setDicPlt(e.target.value)} className={inputCls} placeholder="/cumm or K" /></div>
                      <div><label className={labelCls}>Patient PT (s, DIC)</label><input type="number" step="0.1" value={ptPatient} onChange={(e) => setPtPatient(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Control PT (s, DIC)</label><input type="number" step="0.1" value={ptControl} onChange={(e) => setPtControl(e.target.value)} className={inputCls} /></div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('dd-age', 'Age-Adjusted D-Dimer Cutoff', ageAdjDdimer, 'ng/mL FEU', coagAgeN !== null && coagAgeN > 50 ? `${coagAgeN} × 10` : 'Age ≤50 → 500 ng/mL')}
                    {renderCalcCardRow('dic', 'ISTH Overt DIC Score (0–8)', dicScore !== null ? String(dicScore) : '—', 'Pts', 'Plt + D-Dimer + PT diff + Fibrinogen', dicScore !== null ? (dicScore >= 5 ? '≥5: Compatible with Overt DIC' : '<5: Non-Overt DIC') : 'Needs Plt, D-Dimer, PT, Ctrl, Fib', dicScore !== null && dicScore >= 5, true)}
                  </div>
                </>
              )}

              {/* ---- LIPID PROFILE ---- */}
              {selectedProfile === 'lipid' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Total Chol</label><input type="number" value={chol} onChange={(e) => setChol(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Triglycerides</label><input type="number" value={trig} onChange={(e) => setTrig(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>HDL</label><input type="number" value={hdl} onChange={(e) => setHdl(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('vldl', 'VLDL', tgInvalid ? 'Invalid' : vldlNum !== null ? vldlNum.toFixed(1) : '—', 'mg/dL', trigN !== null && !tgInvalid ? `TG ÷ 5 = ${trigN} ÷ 5` : 'TG ÷ 5', tgInvalid ? 'TG ≥ 400: Direct LDL आवश्यक' : undefined, tgInvalid)}
                    {renderCalcCardRow('ldl', 'LDL (Friedewald)', tgInvalid ? 'Invalid' : ldlNum !== null && ldlNum >= 0 ? ldlNum.toFixed(1) : '—', 'mg/dL', cholN !== null && hdlN !== null && vldlNum !== null ? `${cholN} − ${hdlN} − ${vldlNum.toFixed(1)}` : 'Total Chol − HDL − (TG ÷ 5)', tgInvalid ? 'TG ≥ 400 साठी अमान्य' : undefined, tgInvalid, true)}
                    {renderCalcCardRow('non-hdl', 'Non-HDL Cholesterol', cholN !== null && hdlN !== null ? (cholN - hdlN).toFixed(1) : '—', 'mg/dL', 'Total Chol − HDL')}
                    {renderCalcCardRow('chol-hdl', 'Chol / HDL (Castelli I)', cholN !== null && hdlN !== null && hdlN > 0 ? (cholN / hdlN).toFixed(2) : '—', 'Ratio', 'Total Chol ÷ HDL')}
                    {renderCalcCardRow('ldl-hdl', 'LDL / HDL (Castelli II)', !tgInvalid && ldlNum !== null && ldlNum >= 0 && hdlN !== null && hdlN > 0 ? (ldlNum / hdlN).toFixed(2) : '—', 'Ratio', 'LDL ÷ HDL')}
                    {renderCalcCardRow('tg-hdl', 'TG / HDL Ratio', tgHdlRatio, 'Ratio', 'TG ÷ HDL')}
                    {renderCalcCardRow('aip', 'Atherogenic Index (AIP)', aip, 'Idx', 'log₁₀(TG/88.57 ÷ HDL/38.67)')}
                  </div>
                </>
              )}

              {/* ---- KFT / UREA-BUN / eGFR ---- */}
              {selectedProfile === 'kft-egfr' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Serum Creat</label><input type="number" step="0.01" value={creat} onChange={(e) => setCreat(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urea (mg/dL)</label><input type="number" step="0.1" value={urea} onChange={(e) => setUrea(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>BUN (opt)</label><input type="number" step="0.1" value={bun} onChange={(e) => setBun(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Age (yrs)</label><input type="number" value={kftAge} onChange={(e) => setKftAge(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Weight (kg)</label><input type="number" value={kftWt} onChange={(e) => setKftWt(e.target.value)} className={inputCls} /></div>
                    <div>
                      <label className={labelCls}>Gender</label>
                      <select value={kftGender} onChange={(e) => setKftGender(e.target.value as 'Male' | 'Female')} className={inputCls}>
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>
                    <div className="col-span-3"><label className={labelCls}>Child Height (cm — Bedside Schwartz)</label><input type="number" value={kftHt} onChange={(e) => setKftHt(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('egfr-ckd', 'eGFR (CKD-EPI 2021)', egfrCkd, 'mL/min', 'Age, Sex & Serum Creatinine', egfrStage, false, true)}
                    {renderCalcCardRow('bun-urea', ureaN !== null ? 'BUN (from Urea)' : 'Urea (from BUN)', ureaN !== null ? (ureaN / 2.1428).toFixed(1) : bunN !== null ? (bunN * 2.1428).toFixed(1) : '—', 'mg/dL', ureaN !== null ? `${ureaN} ÷ 2.1428` : bunN !== null ? `${bunN} × 2.1428` : 'Urea ÷ 2.1428 = BUN')}
                    {renderCalcCardRow('uc-ratio', 'Urea / Creat Ratio', ucRatio, 'Ratio', 'Urea ÷ Creat')}
                    {renderCalcCardRow('bc-ratio', 'BUN / Creat Ratio', bcRatio, 'Ratio', 'BUN ÷ Creat')}
                    {renderCalcCardRow('egfr-mdrd', 'eGFR (MDRD)', egfrMdrd, 'mL/min')}
                    {renderCalcCardRow('cg-crcl', 'Cockcroft-Gault CrCl', cgCrCl, 'mL/min', '[(140 − Age) × Wt] ÷ (72 × Cr)')}
                    {renderCalcCardRow('schwartz', 'Pediatric eGFR (Schwartz)', schwartzEgfr, 'mL/min', '(0.413 × Height) ÷ Creat')}
                  </div>
                </>
              )}

              {/* ---- URINE ACR / PCR / 24h CrCl ---- */}
              {selectedProfile === 'urine-kft' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>MicroAlb (mg/L)</label><input type="number" value={microAlb} onChange={(e) => setMicroAlb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine Protein</label><input type="number" value={uProt} onChange={(e) => setUProt(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine Creat</label><input type="number" value={uCreat} onChange={(e) => setUCreat(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>24h Urine Vol (mL)</label><input type="number" value={uVol24} onChange={(e) => setUVol24(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2"><label className={labelCls}>Serum Creat (for 24h CrCl)</label><input type="number" step="0.01" value={creat} onChange={(e) => setCreat(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('uacr', 'uACR', uacrNum !== null ? uacrNum.toFixed(1) : '—', 'mg/g', '(MicroAlb ÷ Urine Creat) × 100', uacrStage, false, true)}
                    {renderCalcCardRow('upcr', 'uPCR', upcrVal, 'mg/mg', 'Urine Protein ÷ Urine Creat')}
                    {renderCalcCardRow('crcl', '24h Creatinine Clearance', crClVal, 'mL/min', '(Urine Cr × 24h Vol) ÷ (Serum Cr × 1440)')}
                  </div>
                </>
              )}

              {/* ---- HbA1c / eAG / GMI ---- */}
              {selectedProfile === 'hba1c' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div>
                      <label className={labelCls}>HbA1c NGSP (%)</label>
                      <input
                        type="number" step="0.1" value={hba1c}
                        onChange={(e) => {
                          const raw = e.target.value; setHba1c(raw);
                          const n = parseFloat(raw);
                          setIfccIn(Number.isFinite(n) && n > 2.15 ? (10.929 * (n - 2.15)).toFixed(1) : '');
                        }}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>IFCC (mmol/mol)</label>
                      <input
                        type="number" step="0.1" value={ifccIn}
                        onChange={(e) => {
                          const raw = e.target.value; setIfccIn(raw);
                          const n = parseFloat(raw);
                          setHba1c(Number.isFinite(n) ? (0.09148 * n + 2.152).toFixed(2) : '');
                        }}
                        className={inputCls}
                      />
                    </div>
                    <div><label className={labelCls}>Mean Glucose (mg/dL)</label><input type="number" value={meanGluc} onChange={(e) => setMeanGluc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Glucose SD (for CV%)</label><input type="number" value={glucSd} onChange={(e) => setGlucSd(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('eag-mg', 'eAG (Estimated Avg. Glucose)', eagMgNum !== null ? Math.round(eagMgNum).toString() : '—', 'mg/dL', a1cN !== null ? `(28.7 × ${a1cN}) − 46.7` : '(28.7 × HbA1c) − 46.7', a1cBand, false, true)}
                    {renderCalcCardRow('eag-mm', 'eAG (mmol/L)', eagMmolNum !== null ? eagMmolNum.toFixed(1) : '—', 'mmol/L', '(1.5944 × HbA1c) − 2.594')}
                    {renderCalcCardRow('rev-a1c', 'Est. HbA1c from Mean Gluc', estA1cFromMean, '%', '(Mean Gluc + 46.7) ÷ 28.7')}
                    {renderCalcCardRow('gmi', 'GMI (Glucose Mgmt Ind.)', gmiVal, '%', '3.31 + (0.02392 × Mean Gluc)')}
                    {renderCalcCardRow('g-cv', 'Glycemic Variability (CV%)', glucCv !== null ? glucCv.toFixed(1) : '—', '%', '(SD ÷ Mean Gluc) × 100', glucCv !== null ? (glucCv <= 36 ? '≤36%: Stable' : '>36%: Unstable') : undefined)}
                  </div>
                </>
              )}

              {/* ---- GLUCOSE CONVERTER / OGTT / CSF ---- */}
              {selectedProfile === 'glucose' && (
                <>
                  <div className="space-y-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className={labelCls}>mg/dL</label>
                        <input
                          type="number" step="0.1" value={glucMg}
                          onChange={(e) => {
                            const raw = e.target.value; setGlucMg(raw);
                            const n = parseFloat(raw);
                            setGlucMmol(Number.isFinite(n) ? (n / 18.0182).toFixed(2) : '');
                            setGlucGl(Number.isFinite(n) ? (n / 100).toFixed(2) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>mmol/L</label>
                        <input
                          type="number" step="0.01" value={glucMmol}
                          onChange={(e) => {
                            const raw = e.target.value; setGlucMmol(raw);
                            const n = parseFloat(raw);
                            const mg = n * 18.0182;
                            setGlucMg(Number.isFinite(n) ? mg.toFixed(1) : '');
                            setGlucGl(Number.isFinite(n) ? (mg / 100).toFixed(2) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>g/L</label>
                        <input
                          type="number" step="0.01" value={glucGl}
                          onChange={(e) => {
                            const raw = e.target.value; setGlucGl(raw);
                            const n = parseFloat(raw);
                            const mg = n * 100;
                            setGlucMg(Number.isFinite(n) ? mg.toFixed(1) : '');
                            setGlucMmol(Number.isFinite(n) ? (mg / 18.0182).toFixed(2) : '');
                          }}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div><label className={labelCls}>Whole Blood / Strip (mg/dL)</label><input type="number" value={wbGluc} onChange={(e) => setWbGluc(e.target.value)} className={inputCls} /></div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <div><label className={labelCls}>OGTT Fasting</label><input type="number" value={ogttF} onChange={(e) => setOgttF(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>OGTT 1 hr</label><input type="number" value={ogtt1h} onChange={(e) => setOgtt1h(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>OGTT 2 hr</label><input type="number" value={ogtt2h} onChange={(e) => setOgtt2h(e.target.value)} className={inputCls} /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div><label className={labelCls}>CSF Glucose</label><input type="number" value={csfGluc} onChange={(e) => setCsfGluc(e.target.value)} className={inputCls} /></div>
                      <div><label className={labelCls}>Paired Serum Glucose</label><input type="number" value={serumGlucCsf} onChange={(e) => setSerumGlucCsf(e.target.value)} className={inputCls} /></div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('pl-est', 'Est. Plasma from Strip', estPlasmaGluc, 'mg/dL', 'Whole Blood × 1.12')}
                    {renderCalcCardRow('ogtt-res', 'OGTT Interpretation', ogttInterp, '', undefined, gdmFlag ? 'GDM threshold met (IADPSG)' : undefined, ogttInterp === 'Diabetes Mellitus Range', true)}
                    {renderCalcCardRow('csf-r', 'CSF / Serum Glucose Ratio', csfRatioNum !== null ? csfRatioNum.toFixed(2) : '—', 'Ratio', 'CSF ÷ Serum Glucose', csfRatioNum !== null ? (csfRatioNum < 0.4 ? '<0.4: Low (Bacterial?)' : 'Normal ≈ 0.6') : undefined, csfRatioNum !== null && csfRatioNum < 0.4)}
                  </div>
                </>
              )}

              {/* ---- HOMA-IR ---- */}
              {selectedProfile === 'homa' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Fasting Insulin (µU/mL)</label><input type="number" step="0.1" value={fastInsulin} onChange={(e) => setFastInsulin(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Fasting Glucose (mg/dL)</label><input type="number" value={fastGluc} onChange={(e) => setFastGluc(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('homa', 'HOMA-IR', homaIr, 'Idx', '(Insulin × Glucose) ÷ 405', undefined, false, true)}
                    {renderCalcCardRow('homab', 'HOMA-B', homaB, '%', '(20 × Insulin) ÷ (Gluc mmol − 3.5)')}
                    {renderCalcCardRow('quicki', 'QUICKI', quicki, 'Idx', '1 ÷ (log Insulin + log Glucose)')}
                    {renderCalcCardRow('gir', 'G : I Ratio', giRatio, '', 'Glucose ÷ Insulin')}
                  </div>
                </>
              )}

              {/* ---- ELECTROLYTE & ANION GAP ---- */}
              {selectedProfile === 'electrolyte' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Na+ (mmol/L)</label><input type="number" step="0.1" value={na} onChange={(e) => setNa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>K+ (mmol/L)</label><input type="number" step="0.1" value={kVal} onChange={(e) => setKVal(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Cl− (mmol/L)</label><input type="number" step="0.1" value={cl} onChange={(e) => setCl(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>HCO₃− (mmol/L)</label><input type="number" step="0.1" value={hco3} onChange={(e) => setHco3(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Albumin (g/dL)</label><input type="number" step="0.1" value={elAlb} onChange={(e) => setElAlb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Glucose (mg/dL)</label><input type="number" value={elGluc} onChange={(e) => setElGluc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>BUN (mg/dL)</label><input type="number" step="0.1" value={elBun} onChange={(e) => setElBun(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urea (opt)</label><input type="number" step="0.1" value={elUrea} onChange={(e) => setElUrea(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Meas. Osmo</label><input type="number" value={measOsmo} onChange={(e) => setMeasOsmo(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('agap', 'Anion Gap', agNum !== null ? agNum.toFixed(1) : '—', 'mmol/L', 'Na − (Cl + HCO₃)', 'Normal: 8–12', false, true)}
                    {renderCalcCardRow('agapk', 'Anion Gap (+K)', agKNum !== null ? agKNum.toFixed(1) : '—', 'mmol/L', '(Na + K) − (Cl + HCO₃)', 'Normal: 12–16')}
                    {renderCalcCardRow('corr-ag', 'Albumin-Corrected AG', corrAgNum !== null ? corrAgNum.toFixed(1) : '—', 'mmol/L', 'AG + 2.5 × (4.0 − Albumin)')}
                    {renderCalcCardRow('dgap', 'Delta Gap', deltaGap !== null ? deltaGap.toFixed(1) : '—', 'mmol/L', 'Corr AG − 12')}
                    {renderCalcCardRow('dratio', 'Delta Ratio', deltaRatio !== null && Number.isFinite(deltaRatio) ? deltaRatio.toFixed(2) : '—', 'Ratio', 'ΔAG ÷ (24 − HCO₃)', deltaNote)}
                    {renderCalcCardRow('na-k', 'Na / K Ratio', naKRatio, '', 'Na ÷ K')}
                    {renderCalcCardRow('na-cl', 'Na / Cl Ratio', naClRatio, '', 'Na ÷ Cl')}
                    {renderCalcCardRow('cl-na', 'Cl / Na Ratio', clNaRatio, '', 'Cl ÷ Na')}
                    {renderCalcCardRow('corr-cl', 'Corrected Chloride', corrCl, 'mmol/L', 'Cl × (140 ÷ Na)')}
                    {renderCalcCardRow('corr-na', 'Corrected Na (Katz, gluc ≤400)', corrNaKatz, 'mmol/L', 'Na + 0.016 × (Gluc − 100)')}
                    {renderCalcCardRow('corr-na2', 'Corrected Na (Hillier, gluc >400)', corrNaHillier, 'mmol/L', 'Na + 0.024 × (Gluc − 100)')}
                    {renderCalcCardRow('osmo', 'Serum Osmolality (calc)', calcOsmoNum !== null ? calcOsmoNum.toFixed(1) : '—', 'mOsm/kg', '2×Na + Gluc/18 + BUN/2.8')}
                    {renderCalcCardRow('osmo-gap', 'Osmolar Gap', osmoGap, 'mOsm/kg', 'Measured − Calculated', 'Normal <10')}
                  </div>
                </>
              )}

              {/* ---- CALCIUM & PHOSPHORUS ---- */}
              {selectedProfile === 'calcium' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Total Ca (mg/dL)</label><input type="number" step="0.1" value={ca} onChange={(e) => setCa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Albumin (g/dL)</label><input type="number" step="0.1" value={elAlb} onChange={(e) => setElAlb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Phosphorus (mg/dL)</label><input type="number" step="0.1" value={phos} onChange={(e) => setPhos(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Meas iCa (mmol/L)</label><input type="number" step="0.01" value={measIca} onChange={(e) => setMeasIca(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2"><label className={labelCls}>pH (for iCa normalization)</label><input type="number" step="0.01" value={elPh} onChange={(e) => setElPh(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('corr-ca', 'Corrected Calcium (Payne)', corrCaNum !== null ? corrCaNum.toFixed(2) : '—', 'mg/dL', caN !== null && elAlbN !== null ? `${caN} + 0.8 × (4.0 − ${elAlbN})` : 'Ca + 0.8 × (4.0 − Albumin)', undefined, false, true)}
                    {renderCalcCardRow('est-ica', 'Est. Ionized Ca (~50%)', estIcaMmol !== null ? estIcaMmol.toFixed(2) : '—', 'mmol/L', 'Corr Ca × 0.5 × 0.25', estIcaMg !== null ? `≈ ${estIcaMg.toFixed(2)} mg/dL` : undefined)}
                    {renderCalcCardRow('ica-74', 'iCa Normalized to pH 7.40', icaAt74, 'mmol/L')}
                    {renderCalcCardRow('cap', 'Ca × P Product', caPhosProd, 'mg²/dL²', 'Total Ca × Phosphorus', 'Target <55')}
                  </div>
                </>
              )}

              {/* ---- FREE WATER & SODIUM DEFICIT ---- */}
              {selectedProfile === 'elec-deficit' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Patient Na+ (mmol/L)</label><input type="number" step="0.1" value={na} onChange={(e) => setNa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Target Na+</label><input type="number" value={targetNa} onChange={(e) => setTargetNa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Weight (kg)</label><input type="number" value={elWt} onChange={(e) => setElWt(e.target.value)} className={inputCls} /></div>
                    <div>
                      <label className={labelCls}>Sex (TBW)</label>
                      <select value={elGender} onChange={(e) => setElGender(e.target.value as 'Male' | 'Female')} className={inputCls}>
                        <option value="Male">Male (0.6)</option>
                        <option value="Female">Female (0.5)</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('fwd', 'Free Water Deficit (Na >140)', fwd, 'L', 'TBW × (Na ÷ 140 − 1)', undefined, false, true)}
                    {renderCalcCardRow('na-def', 'Sodium Deficit (Na < Target)', naDeficit, 'mEq', 'TBW × (Target Na − Na)')}
                  </div>
                </>
              )}

              {/* ---- URINE ELECTROLYTES ---- */}
              {selectedProfile === 'urine-elec' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Urine Na</label><input type="number" value={elUNa} onChange={(e) => setElUNa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine K</label><input type="number" value={elUK} onChange={(e) => setElUK(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine Cl</label><input type="number" value={elUCl} onChange={(e) => setElUCl(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine Osmo</label><input type="number" value={elUOsmo} onChange={(e) => setElUOsmo(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum Creat</label><input type="number" step="0.01" value={elSCr} onChange={(e) => setElSCr(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Urine Creat</label><input type="number" value={elUCr} onChange={(e) => setElUCr(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum Na</label><input type="number" step="0.1" value={na} onChange={(e) => setNa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum K</label><input type="number" step="0.1" value={kVal} onChange={(e) => setKVal(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum Osmo</label><input type="number" value={measOsmo} onChange={(e) => setMeasOsmo(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('uag', 'Urine Anion Gap', uagNum !== null ? uagNum.toFixed(1) : '—', 'mmol/L', 'UNa + UK − UCl', uagNum !== null ? (uagNum < 0 ? 'Negative: GI loss' : 'Positive: Renal (RTA)') : undefined, false, true)}
                    {renderCalcCardRow('ttkg', 'TTKG', ttkg, 'Ratio', '(UK × Serum Osmo) ÷ (SK × Urine Osmo)')}
                    {renderCalcCardRow('fena', 'FENa %', fenaNum !== null ? fenaNum.toFixed(2) : '—', '%', '(UNa × SCr) ÷ (SNa × UCr) × 100', fenaNum !== null ? (fenaNum < 1 ? '<1%: Prerenal' : '>2%: Intrinsic') : undefined)}
                  </div>
                </>
              )}

              {/* ---- LIVER ENZYMES & FIBROSIS ---- */}
              {selectedProfile === 'lft-fibrosis' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>AST/SGOT</label><input type="number" value={ast} onChange={(e) => setAst(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>ALT/SGPT</label><input type="number" value={alt} onChange={(e) => setAlt(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>AST ULN</label><input type="number" value={astUln} onChange={(e) => setAstUln(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Age (yrs)</label><input type="number" value={lftAge} onChange={(e) => setLftAge(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2"><label className={labelCls}>Platelet (/cumm or K)</label><input type="number" value={lftPlt} onChange={(e) => setLftPlt(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>TBili (MELD)</label><input type="number" step="0.01" value={tbili} onChange={(e) => setTbili(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>INR (MELD)</label><input type="number" step="0.01" value={meldInr} onChange={(e) => setMeldInr(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Creat (MELD)</label><input type="number" step="0.01" value={meldCr} onChange={(e) => setMeldCr(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('deritis', 'AST / ALT (De Ritis)', deRitis, 'Ratio', 'AST ÷ ALT', undefined, false, true)}
                    {renderCalcCardRow('apri', 'APRI Score', apri, 'Score', '[(AST ÷ ULN) ÷ Plt(K)] × 100')}
                    {renderCalcCardRow('fib4', 'FIB-4 Index', fib4, 'Score', '(Age × AST) ÷ (Plt(K) × √ALT)', '<1.3 Low | >2.67 High')}
                    {renderCalcCardRow('meld', 'MELD Score', meldScore, 'Pts', '3.78 ln(Bili) + 11.2 ln(INR) + 9.57 ln(Cr) + 6.43')}
                  </div>
                </>
              )}

              {/* ---- BODY FLUIDS (SAAG & LIGHT'S) ---- */}
              {selectedProfile === 'body-fluid' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Serum Albumin</label><input type="number" step="0.01" value={alb} onChange={(e) => setAlb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Ascitic Albumin</label><input type="number" step="0.01" value={ascAlb} onChange={(e) => setAscAlb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum Total Protein</label><input type="number" step="0.01" value={tp} onChange={(e) => setTp(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Fluid Protein</label><input type="number" step="0.01" value={flProt} onChange={(e) => setFlProt(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Serum LDH</label><input type="number" value={srLdh} onChange={(e) => setSrLdh(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Fluid LDH</label><input type="number" value={flLdh} onChange={(e) => setFlLdh(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-2"><label className={labelCls}>Serum LDH ULN</label><input type="number" value={srLdhUln} onChange={(e) => setSrLdhUln(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('saag', 'SAAG', saagNum !== null ? saagNum.toFixed(2) : '—', 'g/dL', 'Serum Albumin − Ascitic Albumin', saagNum !== null ? (saagNum >= 1.1 ? '≥1.1: Portal HTN' : '<1.1: Non-portal') : undefined, false, true)}
                    {renderCalcCardRow('l-prot', 'Fluid / Serum Protein', lProtRatio !== null ? lProtRatio.toFixed(2) : '—', 'Ratio', 'Fluid Prot ÷ Serum Prot', lProtRatio !== null && lProtRatio > 0.5 ? '>0.5: Exudate' : undefined)}
                    {renderCalcCardRow('l-ldh', 'Fluid / Serum LDH', lLdhRatio !== null ? lLdhRatio.toFixed(2) : '—', 'Ratio', 'Fluid LDH ÷ Serum LDH', lightsExudate ? "Light's: EXUDATE" : lLdhRatio !== null || lProtRatio !== null ? "Light's: TRANSUDATE" : undefined)}
                  </div>
                </>
              )}

              {/* ---- ABG ---- */}
              {selectedProfile === 'abg' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>pH</label><input type="number" step="0.01" value={abgPh} onChange={(e) => setAbgPh(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>PaCO₂ (mmHg)</label><input type="number" step="0.1" value={abgPaco2} onChange={(e) => setAbgPaco2(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>PaO₂ (mmHg)</label><input type="number" step="0.1" value={abgPao2} onChange={(e) => setAbgPao2(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>HCO₃⁻ (opt)</label><input type="number" step="0.1" value={abgHco3In} onChange={(e) => setAbgHco3In(e.target.value)} className={inputCls} placeholder="Auto" /></div>
                    <div><label className={labelCls}>FiO₂ (%)</label><input type="number" value={abgFio2} onChange={(e) => setAbgFio2(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>SaO₂/SpO₂ (%)</label><input type="number" step="0.1" value={abgSao2} onChange={(e) => setAbgSao2(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Hb (g/dL)</label><input type="number" step="0.1" value={abgHb} onChange={(e) => setAbgHb(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Age (yrs)</label><input type="number" value={abgAge} onChange={(e) => setAbgAge(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Temp (°C)</label><input type="number" step="0.1" value={abgTemp} onChange={(e) => setAbgTemp(e.target.value)} className={inputCls} /></div>
                    <div className="col-span-3"><label className={labelCls}>MAP (cmH₂O, opt for OI)</label><input type="number" step="0.1" value={abgMap} onChange={(e) => setAbgMap(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('abg-interp', 'Primary Interpretation', acidBaseLabel, '', undefined, undefined, acidBaseWarn, true)}
                    {renderCalcCardRow('abg-hco3', 'Calc. HCO₃⁻ (HH)', calcHco3Hh !== null ? calcHco3Hh.toFixed(1) : '—', 'mmol/L')}
                    {renderCalcCardRow('abg-hion', 'Hydrogen Ion [H⁺]', hIon !== null ? hIon.toFixed(1) : '—', 'nmol/L')}
                    {renderCalcCardRow('abg-tco2', 'Total CO₂ (TCO₂)', tco2, 'mmol/L')}
                    {renderCalcCardRow('abg-beecf', 'Base Excess (BE-ecf)', beEcf, 'mmol/L', undefined, 'Normal: −2 to +2')}
                    {renderCalcCardRow('abg-beb', 'Base Excess of Blood (BE-B)', beBlood, 'mmol/L')}
                    {renderCalcCardRow('abg-sbc', 'Est. Standard HCO₃⁻ (SBC)', estSbc, 'mmol/L')}
                    <div className={subLabelCls}>Compensation Rules</div>
                    {renderCalcCardRow('winters', "Winter's PaCO₂ (Met. Acidosis)", wintersMid !== null ? `${(wintersMid - 2).toFixed(1)}–${(wintersMid + 2).toFixed(1)}` : '—', 'mmHg', '1.5 × HCO₃ + 8 ± 2')}
                    {renderCalcCardRow('metalk', 'Exp. PaCO₂ (Met. Alkalosis)', metAlkPaco2 !== null ? `${(metAlkPaco2 - 5).toFixed(1)}–${(metAlkPaco2 + 5).toFixed(1)}` : '—', 'mmHg', '0.7 × HCO₃ + 20 ± 5')}
                    <div className="grid grid-cols-2 gap-1.5">
                      {renderCalcCardRow('ra-a', 'Acute Resp. Acid.', respAcAcute, 'HCO₃')}
                      {renderCalcCardRow('ra-c', 'Chronic Resp. Acid.', respAcChronic, 'HCO₃')}
                      {renderCalcCardRow('rk-a', 'Acute Resp. Alk.', respAlkAcute, 'HCO₃')}
                      {renderCalcCardRow('rk-c', 'Chronic Resp. Alk.', respAlkChronic, 'HCO₃')}
                    </div>
                    <div className={subLabelCls}>Oxygenation & Temp Correction</div>
                    {renderCalcCardRow('pf', 'P/F Ratio', pfRatioNum !== null ? Math.round(pfRatioNum).toString() : '—', '', 'PaO₂ ÷ (FiO₂ ÷ 100)', pfNote, pfRatioNum !== null && pfRatioNum <= 200)}
                    {renderCalcCardRow('sf', 'S/F Ratio', sfRatio, '', 'SpO₂ ÷ (FiO₂ ÷ 100)')}
                    {renderCalcCardRow('pao2-alv', 'Alveolar O₂ (PAO₂)', pao2Alv !== null ? pao2Alv.toFixed(1) : '—', 'mmHg')}
                    {renderCalcCardRow('aa', 'A–a Gradient', aaGradNum !== null ? aaGradNum.toFixed(1) : '—', 'mmHg', `Exp. for age: ${expAa} mmHg`)}
                    {renderCalcCardRow('aA', 'a / A Ratio', aARatio, 'Ratio', 'Normal >0.75')}
                    {renderCalcCardRow('oi', 'Oxygenation Index (OI)', oiVal, 'Idx')}
                    {renderCalcCardRow('cao2', 'Arterial O₂ Content (CaO₂)', cao2, 'mL/dL')}
                    <div className="grid grid-cols-2 gap-1.5">
                      {renderCalcCardRow('ph-t', 'Temp-Corr pH', phTempCorr, '')}
                      {renderCalcCardRow('co2-t', 'Temp-Corr PaCO₂', paco2TempCorr, 'mmHg')}
                    </div>
                  </div>
                </>
              )}

              {/* ---- IRON / TIBC ---- */}
              {selectedProfile === 'iron' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Iron (µg/dL)</label><input type="number" value={serumIron} onChange={(e) => setSerumIron(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>TIBC</label><input type="number" value={tibc} onChange={(e) => setTibc(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>UIBC (opt)</label><input type="number" value={uibc} onChange={(e) => setUibc(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('tsat', 'Transferrin Sat (TSAT)', tsat, '%', '(Iron ÷ TIBC) × 100', 'Normal: 20–50%', false, true)}
                    {renderCalcCardRow('tibc-out', 'TIBC', effTibc !== null ? effTibc.toFixed(1) : '—', 'µg/dL', 'Iron + UIBC')}
                    {renderCalcCardRow('uibc-out', 'UIBC', effUibc !== null ? effUibc.toFixed(1) : '—', 'µg/dL', 'TIBC − Iron')}
                    {renderCalcCardRow('transf', 'Est. Transferrin', estTransferrin, 'mg/dL', '0.7 × TIBC')}
                  </div>
                </>
              )}

              {/* ---- PSA RATIOS ---- */}
              {selectedProfile === 'psa' && (
                <>
                  <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Total PSA</label><input type="number" step="0.01" value={totalPsa} onChange={(e) => setTotalPsa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Free PSA</label><input type="number" step="0.01" value={freePsa} onChange={(e) => setFreePsa(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Prostate Vol (cc)</label><input type="number" step="0.1" value={prosVol} onChange={(e) => setProsVol(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('fpsa', 'Free / Total PSA %', freePsaPct, '%', '(Free PSA ÷ Total PSA) × 100', undefined, false, true)}
                    {renderCalcCardRow('psad', 'PSA Density', psaDensity, 'ng/mL/cc', 'Total PSA ÷ Prostate Volume')}
                  </div>
                </>
              )}

              {/* ---- BMI & BSA ---- */}
              {selectedProfile === 'bmi-bsa' && (
                <>
                  <div className="grid grid-cols-2 gap-2 p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl">
                    <div><label className={labelCls}>Weight (kg)</label><input type="number" step="0.1" value={wtKg} onChange={(e) => setWtKg(e.target.value)} className={inputCls} /></div>
                    <div><label className={labelCls}>Height (cm)</label><input type="number" step="0.1" value={htCm} onChange={(e) => setHtCm(e.target.value)} className={inputCls} /></div>
                  </div>
                  <div className="space-y-1.5">
                    {renderCalcCardRow('bmi', 'BMI', bmiNum !== null ? bmiNum.toFixed(1) : '—', 'kg/m²', wtN !== null && htN !== null && htN > 0 ? `${wtN} ÷ (${(htN / 100).toFixed(2)})²` : 'Weight ÷ (Height in m)²', bmiStatus, false, true)}
                    {renderCalcCardRow('bsa', 'BSA (Mosteller)', bsa, 'm²', '√[(Height × Weight) ÷ 3600]')}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
