export interface ParsedResultItem {
  rawName: string;
  matchedTestId?: string;
  testName: string;
  marathiName: string;
  value: string;
  unit?: string;
  normalRange?: string;
  category: string;
}

// Canonical test aliases mapping machine abbreviations to standardized test IDs
const TEST_ALIASES: Record<string, { id: string; name: string; marathiName: string; category: string; unit: string; range: string }> = {
  // Hemoglobin
  hb: { id: 'cbc-hb', name: 'Hemoglobin (Hb)', marathiName: 'हिमोग्लोबिन (Hb)', category: 'Complete Blood Count (CBC)', unit: 'g/dL', range: '13.0 - 17.0 (M) / 12.0 - 15.0 (F)' },
  hgb: { id: 'cbc-hb', name: 'Hemoglobin (Hb)', marathiName: 'हिमोग्लोबिन (Hb)', category: 'Complete Blood Count (CBC)', unit: 'g/dL', range: '13.0 - 17.0 (M) / 12.0 - 15.0 (F)' },
  hemoglobin: { id: 'cbc-hb', name: 'Hemoglobin (Hb)', marathiName: 'हिमोग्लोबिन (Hb)', category: 'Complete Blood Count (CBC)', unit: 'g/dL', range: '13.0 - 17.0 (M) / 12.0 - 15.0 (F)' },
  
  // RBC
  rbc: { id: 'cbc-rbc', name: 'Total RBC Count', marathiName: 'एकूण तांबड्या पेशी (RBC)', category: 'Complete Blood Count (CBC)', unit: 'mill/cumm', range: '4.5 - 5.9 (M) / 4.0 - 5.2 (F)' },
  
  // WBC / TLC
  wbc: { id: 'cbc-wbc', name: 'Total WBC Count (TLC)', marathiName: 'एकूण पांढऱ्या पेशी (WBC)', category: 'Complete Blood Count (CBC)', unit: '/cumm', range: '4,000 - 11,000' },
  tlc: { id: 'cbc-wbc', name: 'Total WBC Count (TLC)', marathiName: 'एकूण पांढऱ्या पेशी (WBC)', category: 'Complete Blood Count (CBC)', unit: '/cumm', range: '4,000 - 11,000' },
  
  // Platelets
  plt: { id: 'cbc-platelets', name: 'Platelet Count', marathiName: 'प्लेटलेट्स संख्या (Platelets)', category: 'Complete Blood Count (CBC)', unit: '/cumm', range: '1,50,000 - 4,50,000' },
  platelet: { id: 'cbc-platelets', name: 'Platelet Count', marathiName: 'प्लेटलेट्स संख्या (Platelets)', category: 'Complete Blood Count (CBC)', unit: '/cumm', range: '1,50,000 - 4,50,000' },
  platelets: { id: 'cbc-platelets', name: 'Platelet Count', marathiName: 'प्लेटलेट्स संख्या (Platelets)', category: 'Complete Blood Count (CBC)', unit: '/cumm', range: '1,50,000 - 4,50,000' },
  
  // PCV / Hematocrit
  pcv: { id: 'cbc-pcv', name: 'PCV / Packed Cell Volume', marathiName: 'पीसीव्ही (Hematocrit)', category: 'Complete Blood Count (CBC)', unit: '%', range: '40.0 - 50.0 (M) / 36.0 - 46.0 (F)' },
  hct: { id: 'cbc-pcv', name: 'PCV / Packed Cell Volume', marathiName: 'पीसीव्ही (Hematocrit)', category: 'Complete Blood Count (CBC)', unit: '%', range: '40.0 - 50.0 (M) / 36.0 - 46.0 (F)' },
  
  // MCV, MCH, MCHC, RDW-CV
  mcv: { id: 'cbc-mcv', name: 'MCV (Mean Corpuscular Volume)', marathiName: 'एमसीव्ही (MCV)', category: 'Complete Blood Count (CBC)', unit: 'fL', range: '80.0 - 100.0' },
  mch: { id: 'cbc-mch', name: 'MCH (Mean Corpuscular Hemoglobin)', marathiName: 'एमसीएच (MCH)', category: 'Complete Blood Count (CBC)', unit: 'pg', range: '27.0 - 32.0' },
  mchc: { id: 'cbc-mchc', name: 'MCHC (Mean Corpuscular Hb Conc.)', marathiName: 'एमसीएचसी (MCHC)', category: 'Complete Blood Count (CBC)', unit: 'g/dL', range: '32.0 - 36.0' },
  rdw: { id: 'cbc-rdw-cv', name: 'RDW-CV', marathiName: 'आरडीडब्ल्यू-सीव्ही (RDW-CV)', category: 'Complete Blood Count (CBC)', unit: '%', range: '11.6 - 15.0' },
  rdwcv: { id: 'cbc-rdw-cv', name: 'RDW-CV', marathiName: 'आरडीडब्ल्यू-सीव्ही (RDW-CV)', category: 'Complete Blood Count (CBC)', unit: '%', range: '11.6 - 15.0' },

  // Platelet Indices
  mpv: { id: 'cbc-mpv', name: 'MPV (Mean Platelet Volume)', marathiName: 'एमपीव्ही (MPV - सरासरी प्लेटलेट आकार)', category: 'Complete Blood Count (CBC)', unit: 'fL', range: '9.0 - 13.0' },

  // DLC
  neu: { id: 'cbc-neutrophils', name: 'Neutrophils', marathiName: 'न्यूट्रोफिल्स (Neutrophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '40 - 70' },
  neutrophils: { id: 'cbc-neutrophils', name: 'Neutrophils', marathiName: 'न्यूट्रोफिल्स (Neutrophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '40 - 70' },
  lym: { id: 'cbc-lymphocytes', name: 'Lymphocytes', marathiName: 'लिम्फोसाइट्स (Lymphocytes)', category: 'Complete Blood Count (CBC)', unit: '%', range: '20 - 45' },
  lymphocytes: { id: 'cbc-lymphocytes', name: 'Lymphocytes', marathiName: 'लिम्फोसाइट्स (Lymphocytes)', category: 'Complete Blood Count (CBC)', unit: '%', range: '20 - 45' },
  mon: { id: 'cbc-monocytes', name: 'Monocytes', marathiName: 'मोनोसाइट्स (Monocytes)', category: 'Complete Blood Count (CBC)', unit: '%', range: '2 - 8' },
  monocytes: { id: 'cbc-monocytes', name: 'Monocytes', marathiName: 'मोनोसाइट्स (Monocytes)', category: 'Complete Blood Count (CBC)', unit: '%', range: '2 - 8' },
  eos: { id: 'cbc-eosinophils', name: 'Eosinophils', marathiName: 'इओसिनोफिल्स (Eosinophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '1 - 6' },
  eosinophils: { id: 'cbc-eosinophils', name: 'Eosinophils', marathiName: 'इओसिनोफिल्स (Eosinophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '1 - 6' },
  bas: { id: 'cbc-basophils', name: 'Basophils', marathiName: 'बेसोफिल्स (Basophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '0 - 2' },
  baso: { id: 'cbc-basophils', name: 'Basophils', marathiName: 'बेसोफिल्स (Basophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '0 - 2' },
  basophils: { id: 'cbc-basophils', name: 'Basophils', marathiName: 'बेसोफिल्स (Basophils)', category: 'Complete Blood Count (CBC)', unit: '%', range: '0 - 2' },

  // Peripheral Blood Smear & ESR
  rbcmorphology: { id: 'cbc-pbs-rbc', name: 'RBC Morphology', marathiName: 'आरबीसी मॉर्फोलॉजी (RBC Morphology)', category: 'Complete Blood Count (CBC)', unit: '-', range: 'Normocytic normochromic' },
  wbcmorphology: { id: 'cbc-pbs-wbc', name: 'WBC Morphology', marathiName: 'डब्ल्यूबीसी मॉर्फोलॉजी (WBC Morphology)', category: 'Complete Blood Count (CBC)', unit: '-', range: 'Normal morphology / Adequate' },
  plateletonsmear: { id: 'cbc-pbs-platelet', name: 'Platelet on Smear', marathiName: 'प्लेटलेट स्मिअर (Platelet on Smear)', category: 'Complete Blood Count (CBC)', unit: '-', range: 'Adequate on smear' },
  plateletmorphology: { id: 'cbc-pbs-platelet', name: 'Platelet on Smear', marathiName: 'प्लेटलेट स्मिअर (Platelet on Smear)', category: 'Complete Blood Count (CBC)', unit: '-', range: 'Adequate on smear' },
  esr: { id: 'cbc-esr', name: 'ESR (Erythrocyte Sedimentation Rate)', marathiName: 'ईएसआर (ESR)', category: 'Haematology / ESR', unit: 'mm/1st hr', range: '0 - 15 (M) / 0 - 20 (F)' },

  // Glucose
  fbs: { id: 'diab-fbs', name: 'Fasting Blood Sugar (FBS)', marathiName: 'फास्टिंग ब्लड शुगर (उपाशीपोटी)', category: 'Diabetes / Glucose', unit: 'mg/dL', range: '70 - 99' },
  glucose_f: { id: 'diab-fbs', name: 'Fasting Blood Sugar (FBS)', marathiName: 'फास्टिंग ब्लड शुगर (उपाशीपोटी)', category: 'Diabetes / Glucose', unit: 'mg/dL', range: '70 - 99' },
  ppbs: { id: 'diab-ppbs', name: 'Post Prandial Blood Sugar (PPBS)', marathiName: 'पोस्ट प्रँडिअल शुगर (जेवणानंतर)', category: 'Diabetes / Glucose', unit: 'mg/dL', range: '< 140' },
  glucose_pp: { id: 'diab-ppbs', name: 'Post Prandial Blood Sugar (PPBS)', marathiName: 'पोस्ट प्रँडिअल शुगर (जेवणानंतर)', category: 'Diabetes / Glucose', unit: 'mg/dL', range: '< 140' },
  rbs: { id: 'diab-rbs', name: 'Random Blood Sugar (RBS)', marathiName: 'रँडम ब्लड शुगर (RBS)', category: 'Diabetes / Glucose', unit: 'mg/dL', range: '70 - 140' },
  hba1c: { id: 'diab-hba1c', name: 'HbA1c (Glycated Hemoglobin)', marathiName: 'एचबीए१सी (३ महिन्यांची सरासरी साखर)', category: 'Diabetes / Glucose', unit: '%', range: '< 5.7' },

  // Kidney
  creatinine: { id: 'kft-creat', name: 'Serum Creatinine', marathiName: 'सिरम क्रिएटिनिन (Creatinine)', category: 'Kidney Function Test (KFT)', unit: 'mg/dL', range: '0.7 - 1.3 (M) / 0.6 - 1.1 (F)' },
  urea: { id: 'kft-urea', name: 'Blood Urea', marathiName: 'ब्लड युरिया (Blood Urea)', category: 'Kidney Function Test (KFT)', unit: 'mg/dL', range: '15 - 40' },
  uric_acid: { id: 'kft-uric', name: 'Serum Uric Acid', marathiName: 'युरिक ॲसिड (Uric Acid)', category: 'Kidney Function Test (KFT)', unit: 'mg/dL', range: '3.5 - 7.2 (M) / 2.6 - 6.0 (F)' },

  // Liver
  bilirubin: { id: 'lft-tbili', name: 'Bilirubin - Total', marathiName: 'एकूण बिलीरुबिन (कावीळ चाचणी)', category: 'Liver Function Test (LFT)', unit: 'mg/dL', range: '0.2 - 1.2' },
  sgpt: { id: 'lft-sgpt', name: 'SGPT / ALT (Alanine Aminotransferase)', marathiName: 'एसजीपीटी (SGPT/ALT)', category: 'Liver Function Test (LFT)', unit: 'U/L', range: '0 - 45' },
  alt: { id: 'lft-sgpt', name: 'SGPT / ALT (Alanine Aminotransferase)', marathiName: 'एसजीपीटी (SGPT/ALT)', category: 'Liver Function Test (LFT)', unit: 'U/L', range: '0 - 45' },
  sgot: { id: 'lft-sgot', name: 'SGOT / AST (Aspartate Aminotransferase)', marathiName: 'एसजीओटी (SGOT/AST)', category: 'Liver Function Test (LFT)', unit: 'U/L', range: '0 - 40' },
  ast: { id: 'lft-sgot', name: 'SGOT / AST (Aspartate Aminotransferase)', marathiName: 'एसजीओटी (SGOT/AST)', category: 'Liver Function Test (LFT)', unit: 'U/L', range: '0 - 40' },

  // Lipid
  cholesterol: { id: 'lip-chol', name: 'Total Cholesterol', marathiName: 'एकूण कोलेस्ट्रॉल (Total Cholesterol)', category: 'Lipid Profile', unit: 'mg/dL', range: '< 200' },
  triglycerides: { id: 'lip-trig', name: 'Triglycerides', marathiName: 'ट्रायग्लिसराईड्स (Triglycerides)', category: 'Lipid Profile', unit: 'mg/dL', range: '< 150' },
  hdl: { id: 'lip-hdl', name: 'HDL Cholesterol (Good Chol)', marathiName: 'एचडीएल - चांगले कोलेस्ट्रॉल', category: 'Lipid Profile', unit: 'mg/dL', range: '> 40 (M) / > 50 (F)' },
  ldl: { id: 'lip-ldl', name: 'LDL Cholesterol (Bad Chol)', marathiName: 'एलडीएल - घातक कोलेस्ट्रॉल', category: 'Lipid Profile', unit: 'mg/dL', range: '< 100' },

  // Thyroid
  tsh: { id: 'thy-tsh', name: 'TSH (Thyroid Stimulating Hormone)', marathiName: 'टीएसएच (TSH - थायरॉईड संप्रेरक)', category: 'Thyroid Profile', unit: 'µIU/mL', range: '0.4 - 4.5' },
};

/**
 * Parses raw text, CSV, TSV, or machine log files from hematology/biochemistry analyzers
 */
export function parseMachineResultFile(fileContent: string): ParsedResultItem[] {
  const lines = fileContent.split(/\r?\n/);
  const parsedItems: ParsedResultItem[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Check CSV, TSV, colon separated, or equal separated lines
    // e.g. "Hb,12.5,g/dL" or "WBC: 8400" or "Platelets\t250000"
    let testPart = '';
    let valPart = '';
    let unitPart = '';

    if (trimmed.includes(',')) {
      const parts = trimmed.split(',').map((p) => p.trim());
      testPart = parts[0] || '';
      valPart = parts[1] || '';
      unitPart = parts[2] || '';
    } else if (trimmed.includes('\t')) {
      const parts = trimmed.split('\t').map((p) => p.trim());
      testPart = parts[0] || '';
      valPart = parts[1] || '';
      unitPart = parts[2] || '';
    } else if (trimmed.includes(':')) {
      const parts = trimmed.split(':').map((p) => p.trim());
      testPart = parts[0] || '';
      valPart = parts[1] || '';
    } else if (trimmed.includes('=')) {
      const parts = trimmed.split('=').map((p) => p.trim());
      testPart = parts[0] || '';
      valPart = parts[1] || '';
    } else {
      // Space separated e.g. "HGB 13.4 g/dL"
      const match = trimmed.match(/^([A-Za-z0-9_-]+)\s+([0-9.,]+|\b(?:Positive|Negative|Reactive|Non-Reactive)\b)\s*(.*)$/i);
      if (match) {
        testPart = match[1];
        valPart = match[2];
        unitPart = match[3];
      }
    }

    if (!testPart || !valPart) continue;

    const normalizedKey = testPart.toLowerCase().replace(/[^a-z0-9]/g, '');
    const matched = TEST_ALIASES[normalizedKey];

    if (matched) {
      parsedItems.push({
        rawName: testPart,
        matchedTestId: matched.id,
        testName: matched.name,
        marathiName: matched.marathiName,
        value: valPart,
        unit: unitPart || matched.unit,
        normalRange: matched.range,
        category: matched.category,
      });
    } else {
      // Custom test extracted from file
      parsedItems.push({
        rawName: testPart,
        testName: testPart,
        marathiName: testPart,
        value: valPart,
        unit: unitPart,
        category: 'Imported Tests',
      });
    }
  }

  return parsedItems;
}
