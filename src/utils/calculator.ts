import { TestParameter, TestResultValue, BillingDetails, PatientLabReport, DoctorProfile } from '../types/pathology';

export function parsePatientAgeYears(
  age?: number | string,
  ageUnit: 'years' | 'months' | 'days' = 'years'
): number | undefined {
  if (age === undefined || age === null || age === '') return undefined;
  const num = typeof age === 'number' ? age : parseFloat(String(age).trim());
  if (isNaN(num) || num < 0) return undefined;
  if (ageUnit === 'months') return Math.round((num / 12) * 100) / 100;
  if (ageUnit === 'days') return Math.round((num / 365) * 1000) / 1000;
  return num;
}

export function validateNumericInputValue(
  valueStr: string,
  testParam?: Partial<TestParameter>
): { isValid: boolean; error?: string; numericValue?: number } {
  const clean = (valueStr || '').trim();
  if (!clean || clean === '-' || clean === '—') {
    return { isValid: true };
  }
  const stripped = clean.replace(/^[<>]=?\s*/, '').replace(/,/g, '');
  const numeric = parseFloat(stripped);
  if (isNaN(numeric) || !/^-?\d+(?:\.\d+)?$/.test(stripped)) {
    return {
      isValid: false,
      error: 'अवैध अंकीय व्हॅल्यू (फक्त वैध संख्या किंवा < / > मर्यादा लिहा)',
    };
  }
  if (numeric < 0 && !testParam?.allowNegativeValue) {
    return {
      isValid: false,
      error: 'या चाचणीसाठी ऋण (Negative) संख्या अनुमत नाही',
      numericValue: numeric,
    };
  }
  if (testParam?.minAllowedValue !== undefined && numeric < testParam.minAllowedValue) {
    return {
      isValid: false,
      error: `किमान अनुमत मर्यादा ${testParam.minAllowedValue} पेक्षा कमी आहे`,
      numericValue: numeric,
    };
  }
  if (testParam?.maxAllowedValue !== undefined && numeric > testParam.maxAllowedValue) {
    return {
      isValid: false,
      error: `कमाल अनुमत मर्यादा ${testParam.maxAllowedValue} पेक्षा जास्त आहे`,
      numericValue: numeric,
    };
  }
  return { isValid: true, numericValue: numeric };
}

export function resolveReferenceBounds(
  testParam?: Partial<TestParameter>,
  gender: 'Male' | 'Female' | 'Other' = 'Male',
  ageYears?: number
): { min?: number; max?: number; range?: string } {
  if (!testParam) return {};
  let min = testParam.minNormal;
  let max = testParam.maxNormal;
  let range = testParam.normalRange;

  // Age-specific ranges take precedence when patient age matches a configured band
  if (ageYears !== undefined && Array.isArray(testParam.ageSpecific) && testParam.ageSpecific.length > 0) {
    const matched = testParam.ageSpecific.find(
      (b) => ageYears >= b.minAgeYears && ageYears <= b.maxAgeYears
    );
    if (matched) {
      return {
        min: matched.min !== undefined ? matched.min : min,
        max: matched.max !== undefined ? matched.max : max,
        range: matched.range || range,
      };
    }
  }

  // Pediatric / children fallback when age < 18
  if (ageYears !== undefined && ageYears < 18 && testParam.genderSpecific?.children) {
    const ch = testParam.genderSpecific.children;
    if (ch.min !== undefined) min = ch.min;
    if (ch.max !== undefined) max = ch.max;
    if (ch.range) range = ch.range;
    return { min, max, range };
  }

  if (testParam.genderSpecific) {
    if (gender === 'Male' && testParam.genderSpecific.male) {
      if (testParam.genderSpecific.male.min !== undefined) min = testParam.genderSpecific.male.min;
      if (testParam.genderSpecific.male.max !== undefined) max = testParam.genderSpecific.male.max;
      if (testParam.genderSpecific.male.range) range = testParam.genderSpecific.male.range;
    } else if (gender === 'Female' && testParam.genderSpecific.female) {
      if (testParam.genderSpecific.female.min !== undefined) min = testParam.genderSpecific.female.min;
      if (testParam.genderSpecific.female.max !== undefined) max = testParam.genderSpecific.female.max;
      if (testParam.genderSpecific.female.range) range = testParam.genderSpecific.female.range;
    }
  }

  return { min, max, range };
}

export function isParameterRangeConfigured(
  testParam?: Partial<TestParameter>,
  gender: 'Male' | 'Female' | 'Other' = 'Male',
  ageYears?: number
): boolean {
  if (!testParam) return false;
  if (testParam.normalRangeBlank) return true;
  const resolved = resolveReferenceBounds(testParam, gender, ageYears);
  if (
    resolved.min !== undefined ||
    resolved.max !== undefined ||
    testParam.criticalLow !== undefined ||
    testParam.criticalHigh !== undefined
  ) {
    return true;
  }
  const cleanRange = (resolved.range || '').trim();
  return (
    cleanRange !== '' &&
    cleanRange !== '-' &&
    cleanRange !== '—' &&
    !cleanRange.toLowerCase().includes('requires laboratory configuration')
  );
}

export function evaluateResultStatus(
  valueStr: string,
  testParam?: TestParameter,
  gender: 'Male' | 'Female' | 'Other' = 'Male',
  ageYears?: number
): 'normal' | 'high' | 'low' | 'critical' | 'pending' {
  if (!valueStr) return 'pending';
  const cleanVal = valueStr.trim();
  if (cleanVal === '' || cleanVal === '-' || cleanVal === '—') {
    return 'pending';
  }

  // Blood Group (ABO & Rh typing) is a classification, never an abnormal High/Low flag
  if (
    testParam?.id === 'blood-group' ||
    /\b(blood\s*group|abo|rh\s*typ)/i.test(`${testParam?.category || ''} ${testParam?.name || ''}`)
  ) {
    return 'normal';
  }

  // Invalid assay/strip results must never be reported as 'normal'
  if (/\binvalid\b/i.test(cleanVal)) {
    return 'pending';
  }

  // Qualitative checks: evaluate NORMAL/NEGATIVE patterns BEFORE LOW/HIGH patterns
  // so 'Non-Reactive', 'Not Detected', and 'Normocytic normochromic' are never misclassified as abnormal.
  const negativeRegex =
    /\b(non[- ]?reactive|not detected|negative|nil|absent|normal|normocytic\s+normochromic|adequate\s+on\s+smear|normal\s+morphology|adequate\s+count|no parasite seen|no ova|no cyst)\b|निगेटिव्ह|सामान्य/i;
  const lowQualitativeRegex =
    /\b(leukopenia|leucopenia|reduced|markedly\s+reduced|decreased|thrombocytopenia|pancytopenia|neutropenia|lymphopenia)\b/i;
  const positiveRegex =
    /\b(reactive|positive|detected|present|seen|weakly reactive|equivocal|trace|microcytic|macrocytic|hypochromic|dimorphic|anisocytosis|poikilocytosis|anisopoikilocytosis|polychromasia|leukocytosis|leucocytosis|neutrophilia|lymphocytosis|eosinophilia|monocytosis|thrombocytosis|toxic\s+granules|shift\s+to\s+left|left\s+shift|blasts|atypical|clumps|giant\s+platelets|immature\s+cells)\b|पॉझिटिव्ह|^[1-4]\+$|^\+{1,4}$/i;

  if (negativeRegex.test(cleanVal)) {
    return 'normal';
  }
  if (lowQualitativeRegex.test(cleanVal)) {
    return 'low';
  }
  if (positiveRegex.test(cleanVal)) {
    return 'high';
  }

  // Parse numeric (supports optional <, >, <=, >= inequalities)
  const stripped = cleanVal.replace(/^[<>]=?\s*/, '').replace(/,/g, '');
  const numeric = parseFloat(stripped);
  if (isNaN(numeric)) {
    return 'normal';
  }

  if (numeric < 0 && !testParam?.allowNegativeValue) {
    return 'normal';
  }

  if (!testParam || testParam.normalRangeBlank) {
    return 'normal';
  }

  const { min, max } = resolveReferenceBounds(testParam, gender, ageYears);

  // If no numeric thresholds or critical limits are configured, do NOT invent ranges or false flags
  if (
    min === undefined &&
    max === undefined &&
    testParam.criticalLow === undefined &&
    testParam.criticalHigh === undefined
  ) {
    return 'normal';
  }

  if (min !== undefined && max !== undefined && numeric >= min && numeric <= max) {
    return 'normal';
  }
  if (min !== undefined && max === undefined && numeric >= min) {
    return 'normal';
  }
  if (min === undefined && max !== undefined && numeric <= max) {
    return 'normal';
  }

  // Only fire critical alerts when value is outside the configured normal range (or when no normal bound covers that side)
  if (testParam.criticalLow !== undefined && (min === undefined || testParam.criticalLow < min) && numeric <= testParam.criticalLow) {
    return 'critical';
  }
  if (testParam.criticalHigh !== undefined && (max === undefined || testParam.criticalHigh > max) && numeric >= testParam.criticalHigh) {
    return 'critical';
  }

  if (min !== undefined && numeric < min) {
    return 'low';
  }
  if (max !== undefined && numeric > max) {
    return 'high';
  }

  return 'normal';
}

export function getGenderFilteredNormalRange(
  rawRange: string,
  gender: 'Male' | 'Female' | 'Other' = 'Male',
  ageOrYears?: number | string,
  testMaster?: TestParameter
): string {
  const ageYears =
    typeof ageOrYears === 'number'
      ? ageOrYears
      : ageOrYears && !isNaN(parseFloat(String(ageOrYears)))
        ? parseFloat(String(ageOrYears))
        : undefined;

  if (testMaster?.normalRangeBlank) {
    return '';
  }
  if (testMaster) {
    if (ageYears !== undefined && Array.isArray(testMaster.ageSpecific) && testMaster.ageSpecific.length > 0) {
      const matched = testMaster.ageSpecific.find(
        (b) => ageYears >= b.minAgeYears && ageYears <= b.maxAgeYears
      );
      if (matched?.range) return matched.range.trim();
    }
    if (ageYears !== undefined && ageYears < 18 && testMaster.genderSpecific?.children?.range) {
      return testMaster.genderSpecific.children.range.trim();
    }
  }

  const gKey = gender === 'Female' ? 'female' : 'male';
  if (testMaster?.genderSpecific) {
    const specific = gKey === 'female' ? testMaster.genderSpecific.female?.range : testMaster.genderSpecific.male?.range;
    if (specific && specific.trim() !== '') {
      return specific
        .replace(/^(M|Male|F|Female)\s*[:\-–]\s*/i, '')
        .replace(/\((M|F|Male|Female)\)/gi, '')
        .trim();
    }
  }
  const clean = String(rawRange || '').trim();
  if (!clean) return 'Reference range requires laboratory configuration';
  const collapsed = clean.replace(/\s+/g, ' ').trim();
  const segments = collapsed.split(/\s*(?:\||;|\/|\n)\s*/).filter(Boolean);
  if (segments.length > 1) {
    const isFemaleSeg = (s: string) => /\b(female|fem|women|f)\b|\(f\)|^f\s*[:\-–]/i.test(s);
    const isMaleSeg = (s: string) => /\b(male|men|m)\b|\(m\)|^m\s*[:\-–]/i.test(s) && !isFemaleSeg(s);
    const fSegs = segments.filter(isFemaleSeg);
    const mSegs = segments.filter(isMaleSeg);
    if (gKey === 'female' && fSegs.length > 0) {
      return fSegs[0]
        .replace(/^(?:Female|Fem|F)\s*[:\-–]\s*/i, '')
        .replace(/\s*\(?(?:Female|Fem|F)\)?$/i, '')
        .trim();
    }
    if (gKey === 'male' && mSegs.length > 0) {
      return mSegs[0]
        .replace(/^(?:Male|M)\s*[:\-–]\s*/i, '')
        .replace(/\s*\(?(?:Male|M)\)?$/i, '')
        .trim();
    }
  }
  const inlineMatch =
    gKey === 'female'
      ? collapsed.match(/(?:Female|Fem|F)\s*[:\-–]\s*([^,;|/]+)/i)
      : collapsed.match(/(?:Male|M)\s*[:\-–]\s*([^,;|/]+)/i);
  if (inlineMatch && inlineMatch[1]) {
    return inlineMatch[1].replace(/\((M|F|Male|Female)\)/gi, '').trim();
  }
  const parenMatches = collapsed.match(/([^/|;]+)\s*\(\s*(Male|Female|M|F)\s*\)/gi);
  if (parenMatches && parenMatches.length > 1) {
    const hit = parenMatches.find((seg) =>
      gKey === 'female' ? /\(\s*(Female|F)\s*\)/i.test(seg) : /\(\s*(Male|M)\s*\)/i.test(seg)
    );
    if (hit) {
      return hit.replace(/\(\s*(Male|Female|M|F)\s*\)/gi, '').trim();
    }
  }
  return collapsed;
}

export function autoComputeMedicalRatios(
  currentResults: TestResultValue[],
  gender: 'Male' | 'Female' | 'Other' = 'Male',
  ageYears?: number
): { updatedResults: TestResultValue[]; newCalculationsCount: number } {
  const map = new Map<string, TestResultValue>();
  currentResults.forEach((r) => map.set(r.testId, { ...r }));

  let count = 0;

  const getNum = (...ids: string[]): number | null => {
    for (const id of ids) {
      const item = map.get(id);
      if (item && item.result && item.result.trim() !== '' && item.result.trim() !== '-') {
        const stripped = item.result.trim().replace(/,/g, '');
        const n = parseFloat(stripped);
        if (!isNaN(n)) return n;
      }
    }
    return null;
  };

  const hasAny = (...ids: string[]): boolean => ids.some((id) => map.has(id));

  const setOrUpdate = (
    id: string,
    name: string,
    marathiName: string,
    category: string,
    val: number,
    unit: string,
    normalRange: string,
    minNormal?: number,
    maxNormal?: number,
    decimals: number = 1,
    customNote?: string,
    createIfMissing: boolean = true
  ) => {
    if (!isFinite(val)) return;
    const factor = Math.pow(10, decimals);
    const rounded = decimals === 0 ? Math.round(val) : Math.round(val * factor) / factor;
    const strVal = decimals > 0 ? rounded.toFixed(decimals).replace(/\.0+$/, (m) => (decimals === 2 && m === '.00' ? '' : m)) : rounded.toString();
    const displayVal = decimals > 0 ? rounded.toFixed(decimals) : rounded.toString();
    const existing = map.get(id);
    if (!existing && !createIfMissing) return;

    let status: 'normal' | 'high' | 'low' = 'normal';
    if (minNormal !== undefined && rounded < minNormal) status = 'low';
    if (maxNormal !== undefined && rounded > maxNormal) status = 'high';

    if (existing) {
      const preservedPrint = existing.printIncluded !== undefined ? existing.printIncluded : true;
      const changed =
        existing.result !== displayVal ||
        !existing.isCalculated ||
        existing.calculationWarning !== undefined ||
        (customNote !== undefined && existing.customNote !== customNote);
      if (changed) {
        existing.result = displayVal;
        existing.numericResult = rounded;
        existing.status = status;
        existing.fieldType = 'Calculated';
        existing.isCalculated = true;
        existing.calculationWarning = undefined;
        existing.decimalPlaces = decimals;
        existing.printIncluded = preservedPrint;
        if (customNote !== undefined) {
          existing.customNote = customNote;
        } else if (existing.customNote?.includes('ऑटो-कॅल्क्युलेटेड')) {
          existing.customNote = '';
        }
        count++;
      } else if (existing.printIncluded === undefined) {
        existing.printIncluded = true;
      }
      // Keep clean strVal fallback unused
      void strVal;
    } else {
      map.set(id, {
        testId: id,
        testName: name,
        marathiName,
        category,
        result: displayVal,
        numericResult: rounded,
        unit,
        normalRange,
        status,
        fee: 0,
        fieldType: 'Calculated',
        isCalculated: true,
        decimalPlaces: decimals,
        printIncluded: true,
        customNote: customNote || '',
        indicationsNotes: 'Calculated using clinical formulas.',
      });
      count++;
    }
  };

  const clearInvalidComputed = (id: string, warning: string) => {
    const existing = map.get(id);
    if (existing) {
      if (existing.result !== '' || existing.calculationWarning !== warning) {
        existing.result = '';
        existing.numericResult = null;
        existing.status = 'pending';
        existing.fieldType = 'Calculated';
        existing.isCalculated = true;
        existing.calculationWarning = warning;
        existing.printIncluded = existing.printIncluded !== undefined ? existing.printIncluded : false;
        count++;
      }
    }
  };

  // 1. CBC Red Cell Indices (RBC > 0, PCV > 0)
  const hb = getNum('cbc-hb');
  const rbc = getNum('cbc-rbc');
  const pcv = getNum('cbc-pcv');

  if (pcv !== null && rbc !== null && rbc > 0) {
    setOrUpdate('cbc-mcv', 'MCV', 'MCV', 'Complete Blood Count (CBC)', (pcv * 10) / rbc, 'fL', '80.0 - 100.0', 80.0, 100.0, 1);
  }
  if (hb !== null && rbc !== null && rbc > 0) {
    setOrUpdate('cbc-mch', 'MCH', 'MCH', 'Complete Blood Count (CBC)', (hb * 10) / rbc, 'pg', '27.0 - 32.0', 27.0, 32.0, 1);
  }
  if (hb !== null && pcv !== null && pcv > 0) {
    setOrUpdate('cbc-mchc', 'MCHC', 'MCHC', 'Complete Blood Count (CBC)', (hb * 100) / pcv, 'g/dL', '32.0 - 36.0', 32.0, 36.0, 1);
  }

  // 2. CBC Absolute Counts — update ONLY if explicitly added to the report (never inject extra rows into CBC)
  const wbc = getNum('cbc-wbc');
  if (wbc !== null && wbc > 0) {
    const neut = getNum('cbc-neutrophils', 'cbc-neut');
    const lymph = getNum('cbc-lymphocytes', 'cbc-lymph');
    const eos = getNum('cbc-eosinophils', 'cbc-eos');
    const mono = getNum('cbc-monocytes', 'cbc-mono');
    const baso = getNum('cbc-basophils', 'cbc-baso');

    if (neut !== null && neut >= 0 && hasAny('cbc-anc')) {
      setOrUpdate('cbc-anc', 'ANC (Absolute Neutrophil Count)', 'ANC (न्युट्रोफिल संख्या)', 'Complete Blood Count (CBC)', (wbc * neut) / 100, '/cumm', '2000 - 7000', 2000, 7000, 0, undefined, false);
    }
    if (lymph !== null && lymph >= 0 && hasAny('cbc-alc')) {
      setOrUpdate('cbc-alc', 'ALC (Absolute Lymphocyte Count)', 'ALC (लिम्फोसाइट संख्या)', 'Complete Blood Count (CBC)', (wbc * lymph) / 100, '/cumm', '1000 - 3000', 1000, 3000, 0, undefined, false);
    }
    if (eos !== null && eos >= 0 && hasAny('cbc-aec')) {
      setOrUpdate('cbc-aec', 'AEC (Absolute Eosinophil Count)', 'AEC (इओसिनोफिल संख्या)', 'Complete Blood Count (CBC)', (wbc * eos) / 100, '/cumm', '20 - 500', 20, 500, 0, undefined, false);
    }
    if (mono !== null && mono >= 0 && hasAny('cbc-amc')) {
      setOrUpdate('cbc-amc', 'AMC (Absolute Monocyte Count)', 'AMC (मोनोसाइट संख्या)', 'Complete Blood Count (CBC)', (wbc * mono) / 100, '/cumm', '200 - 1000', 200, 1000, 0, undefined, false);
    }
    if (baso !== null && baso >= 0 && hasAny('cbc-abc')) {
      setOrUpdate('cbc-abc', 'ABC (Absolute Basophil Count)', 'ABC (बेसोफिल संख्या)', 'Complete Blood Count (CBC)', (wbc * baso) / 100, '/cumm', '0 - 200', 0, 200, 0, undefined, false);
    }
  }

  // 3. Reticulocyte Production Index (RPI): update ONLY if explicitly added
  const retic = getNum('cbc-retic');
  if (retic !== null && retic >= 0 && pcv !== null && pcv > 0 && hasAny('cbc-rpi')) {
    const maturationFactor = pcv >= 35 ? 1.0 : pcv >= 25 ? 1.5 : pcv >= 15 ? 2.0 : 2.5;
    const rpi = (retic * (pcv / 45)) / maturationFactor;
    setOrUpdate(
      'cbc-rpi',
      'Reticulocyte Production Index (RPI)',
      'रेटिक्युलोसाइट प्रॉडक्शन इंडेक्स (RPI)',
      'Complete Blood Count (CBC)',
      rpi,
      'Index',
      '1.0 - 2.0 (> 2.0 adequate marrow response)',
      1.0,
      2.0,
      2,
      `PCV maturation factor ${maturationFactor.toFixed(1)}`,
      false
    );
  }

  // 4. Lipid Profile & Strict Friedewald Limit (Triglycerides >= 400 invalidates Friedewald LDL & VLDL)
  const chol = getNum('lip-chol');
  const trig = getNum('lip-trig');
  const hdl = getNum('lip-hdl');

  if (chol !== null && hdl !== null && hasAny('lip-non-hdl')) {
    setOrUpdate(
      'lip-non-hdl',
      'Non-HDL Cholesterol',
      'नॉन-HDL कोलेस्ट्रॉल',
      'Lipid Profile',
      chol - hdl,
      'mg/dL',
      'Desirable: <130; Borderline High: 130-159; High: 160-189; Very High: ≥190',
      0,
      130,
      2,
      undefined,
      false
    );
  }
  if (chol !== null && hdl !== null && hdl > 0 && hasAny('lip-ratio')) {
    setOrUpdate(
      'lip-ratio',
      'Chol / HDL Ratio',
      'कोलेस्ट्रॉल / HDL रेशो',
      'Lipid Profile',
      chol / hdl,
      'Ratio',
      'Optimal: <3.5; Near Optimal: 3.5-5.0; High: >5.0',
      0,
      5.0,
      2,
      undefined,
      false
    );
  }
  if (trig !== null && hdl !== null && hdl > 0 && hasAny('lip-tg-hdl')) {
    setOrUpdate(
      'lip-tg-hdl',
      'TG / HDL Ratio',
      'TG / HDL रेशो',
      'Lipid Profile',
      trig / hdl,
      'Ratio',
      '< 3.12',
      0,
      3.12,
      2,
      undefined,
      false
    );
  }

  if (trig !== null) {
    if (trig >= 400) {
      const friedewaldWarning = 'Triglycerides ≥ 400 mg/dL — Friedewald formula invalid; Direct LDL assay required';
      clearInvalidComputed('lip-vldl', friedewaldWarning);
      clearInvalidComputed('lip-ldl', friedewaldWarning);
      clearInvalidComputed('lip-ldl-hdl', friedewaldWarning);
      clearInvalidComputed('lip-hdl-ldl', friedewaldWarning);
    } else {
      const vldl = trig / 5;
      if (hasAny('lip-vldl')) {
        setOrUpdate('lip-vldl', 'VLDL Cholesterol', 'व्हीएलडीएल (VLDL)', 'Lipid Profile', vldl, 'mg/dL', '5 - 30', 5, 30, 2, undefined, false);
      }
      if (chol !== null && hdl !== null) {
        const ldl = chol - hdl - vldl;
        if (ldl >= 0) {
          if (hasAny('lip-ldl')) {
            setOrUpdate(
              'lip-ldl',
              'LDL Cholesterol',
              'एलडीएल (LDL)',
              'Lipid Profile',
              ldl,
              'mg/dL',
              'Optimal: <100; Near Optimal: 100-129; Borderline High: 130-159; High: 160-189; Very High: ≥190',
              0,
              100,
              2,
              undefined,
              false
            );
          }
          if (hdl > 0 && hasAny('lip-ldl-hdl')) {
            setOrUpdate(
              'lip-ldl-hdl',
              'LDL / HDL Ratio',
              'LDL / HDL रेशो',
              'Lipid Profile',
              ldl / hdl,
              'Ratio',
              'Optimal: <2.5; Near Optimal: 2.5-3.5; High: >3.5',
              0,
              3.5,
              2,
              undefined,
              false
            );
          }
          if (ldl > 0 && hasAny('lip-hdl-ldl')) {
            setOrUpdate(
              'lip-hdl-ldl',
              'HDL / LDL Ratio',
              'HDL / LDL रेशो',
              'Lipid Profile',
              hdl / ldl,
              'Ratio',
              '> 0.40',
              0.4,
              undefined,
              2,
              undefined,
              false
            );
          }
        }
      }
    }
  }

  // 5. Liver Function Test (LFT) — Bilirubin (Indirect = Total − Direct)
  const totalBili = getNum('lft-tbili', 'lft-total-bili');
  const directBili = getNum('lft-dbili', 'lft-direct-bili');
  if (totalBili !== null && directBili !== null && totalBili >= directBili) {
    setOrUpdate('lft-ibili', 'Indirect Bilirubin (Unconjugated)', 'इनडायरेक्ट बिलीरुबिन', 'Liver Function Test (LFT)', totalBili - directBili, 'mg/dL', '0.10 - 0.90', 0.1, 0.9, 2);
  }

  const totalProtein = getNum('lft-tp', 'lft-protein');
  const albumin = getNum('lft-alb', 'lft-albumin');
  if (totalProtein !== null && albumin !== null && totalProtein >= albumin) {
    const globulin = totalProtein - albumin;
    setOrUpdate('lft-glob', 'Globulin', 'ग्लोब्युलिन', 'Liver Function Test (LFT)', globulin, 'g/dL', '2.0 - 3.5', 2.0, 3.5, 2);
    if (globulin > 0) {
      setOrUpdate('lft-ag', 'A/G Ratio', 'A/G रेशो', 'Liver Function Test (LFT)', albumin / globulin, 'Ratio', '1.2 - 2.2', 1.2, 2.2, 2);
    }
  }

  // 6. Kidney Function Test (KFT) & Appendix 4 Formulas
  const rawUrea = getNum('kft-urea');
  const rawBun = getNum('kft-bun');
  const creatinine = getNum('kft-creat', 'kft-creatinine');

  let effectiveUrea: number | null = rawUrea;
  let effectiveBun: number | null = rawBun;

  if (rawUrea !== null && rawUrea >= 0) {
    effectiveBun = rawUrea / 2.1428;
    setOrUpdate('kft-bun', 'BUN (Blood Urea Nitrogen)', 'बीयूएन (BUN)', 'Kidney Function Test (KFT)', effectiveBun, 'mg/dL', '7.0 - 20.0', 7.0, 20.0, 1);
  } else if (rawBun !== null && rawBun >= 0 && hasAny('kft-urea')) {
    effectiveUrea = rawBun * 2.1428;
    setOrUpdate('kft-urea', 'Blood Urea', 'ब्लड युरिया (Blood Urea)', 'Kidney Function Test (KFT)', effectiveUrea, 'mg/dL', '15.0 - 40.0', 15.0, 40.0, 1);
  }

  if (effectiveUrea !== null && creatinine !== null && creatinine > 0) {
    const ureaCreatRatio = effectiveUrea / creatinine;
    setOrUpdate(
      'kft-urea-creat-ratio',
      'Urea / Creatinine Ratio',
      'युरिया / क्रिएटिनिन रेशो',
      'Kidney Function Test (KFT)',
      ureaCreatRatio,
      'Ratio',
      '20.0 - 45.0',
      20.0,
      45.0,
      1
    );
  }

  if (effectiveBun !== null && creatinine !== null && creatinine > 0) {
    const bunCreatRatio = effectiveBun / creatinine;
    setOrUpdate(
      'kft-bun-creat-ratio',
      'BUN / Creatinine Ratio',
      'BUN / क्रिएटिनिन रेशो',
      'Kidney Function Test (KFT)',
      bunCreatRatio,
      'Ratio',
      '10.0 - 20.0',
      10.0,
      20.0,
      1,
      bunCreatRatio > 20 ? '>20:1 may indicate prerenal cause (e.g. dehydration)' : ''
    );
  }

  // CKD-EPI 2021 (Race-Free eGFR) — requires age >= 18 and serum creatinine > 0
  if (creatinine !== null && creatinine > 0) {
    if (ageYears !== undefined && ageYears >= 18) {
      const isFemale = gender === 'Female';
      const kappa = isFemale ? 0.7 : 0.9;
      const alpha = isFemale ? -0.241 : -0.302;
      const mult = isFemale ? 1.012 : 1.0;
      const ratio = creatinine / kappa;
      const egfr =
        142 *
        Math.pow(Math.min(ratio, 1), alpha) *
        Math.pow(Math.max(ratio, 1), -1.2) *
        Math.pow(0.9938, ageYears) *
        mult;
      const egfrRounded = Math.round(egfr);
      const stageNote =
        egfrRounded >= 90
          ? 'Stage G1 (Normal/High)'
          : egfrRounded >= 60
            ? 'Stage G2 (Mildly decreased)'
            : egfrRounded >= 45
              ? 'Stage G3a (Mild-moderate)'
              : egfrRounded >= 30
                ? 'Stage G3b (Moderate-severe)'
                : egfrRounded >= 15
                  ? 'Stage G4 (Severely decreased)'
                  : 'Stage G5 (Kidney failure)';
      setOrUpdate(
        'kft-egfr',
        'eGFR (CKD-EPI 2021)',
        'ईजीएफआर (eGFR - CKD-EPI 2021)',
        'Kidney Function Test (KFT)',
        egfr,
        'mL/min/1.73m²',
        '>= 90',
        60,
        undefined,
        0,
        stageNote
      );
    } else if (hasAny('kft-egfr')) {
      clearInvalidComputed(
        'kft-egfr',
        ageYears === undefined
          ? 'Patient age (≥18 yrs) required for CKD-EPI 2021 eGFR'
          : 'CKD-EPI 2021 applies to age ≥18 yrs only (use Bedside Schwartz for pediatrics)'
      );
    }
  }

  // Urine Albumin-to-Creatinine Ratio (uACR) & Urine Protein-to-Creatinine Ratio (uPCR)
  const microAlbumin = getNum('urine-microalbumin');
  const urineCreat = getNum('kft-urine-creat', 'urine-creat');
  if (microAlbumin !== null && microAlbumin >= 0 && urineCreat !== null && urineCreat > 0) {
    const uacr = (microAlbumin / urineCreat) * 100;
    const albStage = uacr < 30 ? 'Stage A1 (Normal)' : uacr <= 300 ? 'Stage A2 (Microalbuminuria)' : 'Stage A3 (Macroalbuminuria)';
    setOrUpdate(
      'kft-uacr',
      'Urine Albumin/Creatinine Ratio (uACR)',
      'लघवी अल्ब्युमिन/क्रिएटिनिन रेशो (uACR)',
      'Kidney Function Test (KFT)',
      uacr,
      'mg/g',
      '< 30.0',
      0,
      30.0,
      1,
      albStage
    );
  }
  const urineProtQuant = getNum('kft-urine-protein-quant', 'urine-protein-quant');
  if (urineProtQuant !== null && urineProtQuant >= 0 && urineCreat !== null && urineCreat > 0) {
    setOrUpdate(
      'kft-upcr',
      'Urine Protein/Creatinine Ratio (uPCR)',
      'लघवी प्रोटीन/क्रिएटिनिन रेशो (uPCR)',
      'Kidney Function Test (KFT)',
      urineProtQuant / urineCreat,
      'mg/mg',
      '< 0.20',
      0,
      0.2,
      2
    );
  }

  // Electrolytes & Minerals KFT Formulas
  const na = getNum('kft-na', 'kft-sodium');
  const cl = getNum('kft-chloride', 'kft-cl');
  const hco3 = getNum('kft-bicarb', 'kft-hco3');
  if (na !== null && cl !== null && hco3 !== null) {
    setOrUpdate(
      'kft-anion-gap',
      'Serum Anion Gap',
      'सिरम ॲनायन गॅप (Anion Gap)',
      'Kidney Function Test (KFT)',
      na - (cl + hco3),
      'mmol/L',
      '8.0 - 16.0',
      8.0,
      16.0,
      1
    );
  }
  const potassium = getNum('kft-potassium', 'kft-k');
  if (na !== null && potassium !== null && potassium > 0 && hasAny('kft-na-k-ratio')) {
    setOrUpdate(
      'kft-na-k-ratio',
      'Sodium / Potassium Ratio (Na+/K+)',
      'सोडियम / पोटॅशियम रेशो (Na+/K+)',
      'Kidney Function Test (KFT)',
      na / potassium,
      'Ratio',
      '26.0 - 40.0',
      26.0,
      40.0,
      1
    );
  }

  const serumCa = getNum('kft-calcium', 'kft-ca');
  const serumAlbForCa = getNum('lft-alb', 'lft-albumin', 'kft-albumin');
  if (serumCa !== null && serumAlbForCa !== null) {
    setOrUpdate(
      'kft-corr-ca',
      'Corrected Serum Calcium',
      'सुधारित सिरम कॅल्शियम (Corrected Ca)',
      'Kidney Function Test (KFT)',
      serumCa + 0.8 * (4.0 - serumAlbForCa),
      'mg/dL',
      '8.50 - 10.50',
      8.5,
      10.5,
      2
    );
  }

  const gluc = getNum('diab-fbs', 'diab-rbs', 'diab-ppbs', 'kft-glucose');
  if (na !== null && gluc !== null && effectiveBun !== null && hasAny('kft-osmolality')) {
    setOrUpdate(
      'kft-osmolality',
      'Calculated Serum Osmolality',
      'सिरम ऑस्मोलॅलिटी (Serum Osmolality)',
      'Kidney Function Test (KFT)',
      2 * na + gluc / 18 + effectiveBun / 2.8,
      'mOsm/kg',
      '275 - 295',
      275,
      295,
      1
    );
  }

  const uVol24 = getNum('kft-urine-vol-24h');
  if (urineCreat !== null && uVol24 !== null && uVol24 > 0 && creatinine !== null && creatinine > 0) {
    setOrUpdate(
      'kft-creat-clearance',
      'Creatinine Clearance (24h)',
      'क्रिएटिनिन क्लिअरन्स (२४ तास)',
      'Kidney Function Test (KFT)',
      (urineCreat * uVol24) / (creatinine * 1440),
      'mL/min',
      '90 - 140 (M) / 80 - 125 (F)',
      gender === 'Female' ? 80 : 90,
      gender === 'Female' ? 125 : 140,
      1
    );
  }

  // 7. Diabetes eAG
  const hba1c = getNum('diab-hba1c');
  if (hba1c !== null && hba1c > 3) {
    setOrUpdate('diab-eag', 'Estimated Average Glucose (eAG / ABG)', 'सरासरी साखर (eAG)', 'Diabetes / Glucose', 28.7 * hba1c - 46.7, 'mg/dL', '90 - 120 (Good control)', 70, 120, 0);
  }

  // 7b. Iron Studies: Transferrin Saturation (TSAT %) = (Serum Iron / TIBC) * 100
  const serumIron = getNum('iron-serum');
  const tibcVal = getNum('iron-tibc');
  if (serumIron !== null && serumIron >= 0 && tibcVal !== null && tibcVal > 0 && hasAny('iron-tsat')) {
    setOrUpdate(
      'iron-tsat',
      'Transferrin Saturation (TSAT)',
      'ट्रान्सफेरिन सॅचुरेशन (TSAT)',
      'Iron Studies',
      (serumIron / tibcVal) * 100,
      '%',
      '20.0 - 50.0',
      20.0,
      50.0,
      2,
      undefined,
      false
    );
  }

  // 8. Coagulation Profile: PT Ratio, PT Index (%), and WHO INR = (Patient PT / Control PT) ^ ISI
  // Never guesses Control PT (MNPT) or ISI — only computes when explicitly entered (> 0).
  // Shows a clear warning on empty calculated rows so users never see a silent blank "Auto" box,
  // while NEVER overwriting a manually entered machine INR value.
  const ptTest = getNum('coag-pt', 'pt-patient', 'pt-test');
  const ptControl = getNum('coag-pt-control', 'pt-control', 'coag-mnpt');
  const isiVal = getNum('coag-isi', 'isi');

  const warnIfNotManual = (id: string, warning: string) => {
    const existing = map.get(id);
    if (!existing) return;
    const hasManualValue =
      Boolean(existing.result && existing.result.trim() !== '') && existing.isCalculated === false;
    if (hasManualValue) return;
    clearInvalidComputed(id, warning);
  };

  if (ptTest !== null && ptTest > 0) {
    if (ptControl !== null && ptControl > 0) {
      const ptRatio = ptTest / ptControl;
      setOrUpdate(
        'coag-pt-ratio',
        'PT Ratio (Test / Control)',
        'पीटी रेशो (PT Ratio)',
        'Coagulation Profile',
        ptRatio,
        'Ratio',
        '0.80 - 1.20',
        0.8,
        1.2,
        2,
        undefined,
        false
      );

      if (hasAny('coag-pt-index')) {
        setOrUpdate(
          'coag-pt-index',
          'PT Index (%)',
          'पीटी इंडेक्स (%)',
          'Coagulation Profile',
          (ptControl / ptTest) * 100,
          '%',
          '70.0 - 120.0',
          70.0,
          120.0,
          1,
          undefined,
          false
        );
      }

      if (isiVal !== null && isiVal > 0 && hasAny('coag-inr')) {
        const inrVal = Math.pow(ptRatio, isiVal);
        const inrRounded = Math.round(inrVal * 100) / 100;
        const inrNote =
          inrRounded > 3.5
            ? 'High bleeding risk (>3.5) — consult physician immediately'
            : inrRounded >= 2.0 && inrRounded <= 3.0
              ? 'Therapeutic anticoagulant range (2.0 - 3.0)'
              : undefined;
        setOrUpdate(
          'coag-inr',
          'PT / INR (International Normalized Ratio)',
          'पीटी / आयएनआर (PT / INR)',
          'Coagulation Profile',
          inrVal,
          'Ratio',
          '0.8 - 1.2 (Normal), 2.0 - 3.0 (On Anticoagulant Therapy)',
          0.8,
          1.2,
          2,
          inrNote,
          false
        );
      } else if (hasAny('coag-inr')) {
        warnIfNotManual(
          'coag-inr',
          hasAny('coag-isi', 'isi')
            ? 'Enter ISI Value (reagent lot) to auto-calculate INR, or type machine INR directly'
            : 'Add ISI Value to auto-calculate INR, or type machine INR directly'
        );
      }
    } else {
      warnIfNotManual(
        'coag-pt-ratio',
        hasAny('coag-pt-control', 'pt-control', 'coag-mnpt')
          ? 'Enter PT Control (MNPT) to auto-calculate PT Ratio'
          : 'Add PT Control (MNPT) to auto-calculate PT Ratio'
      );
      warnIfNotManual(
        'coag-pt-index',
        hasAny('coag-pt-control', 'pt-control', 'coag-mnpt')
          ? 'Enter PT Control (MNPT) to auto-calculate PT Index'
          : 'Add PT Control (MNPT) to auto-calculate PT Index'
      );
      if (hasAny('coag-inr')) {
        const missingCtrl = !hasAny('coag-pt-control', 'pt-control', 'coag-mnpt');
        const missingIsi = !hasAny('coag-isi', 'isi');
        warnIfNotManual(
          'coag-inr',
          missingCtrl || missingIsi
            ? 'Add PT Control (MNPT) & ISI Value to auto-calculate INR, or type machine INR directly'
            : 'Enter PT Control (MNPT) & ISI Value to auto-calculate INR, or type machine INR directly'
        );
      }
    }
  }

  return {
    updatedResults: Array.from(map.values()),
    newCalculationsCount: count,
  };
}

/**
 * Calculates accurate patient age in Years / Months / Days from DOB
 */
export function calculateAgeFromDob(dobStr: string): { age: number; ageUnit: 'years' | 'months' | 'days' } {
  if (!dobStr) return { age: 30, ageUnit: 'years' };
  try {
    const birthDate = new Date(dobStr);
    const today = new Date();
    if (isNaN(birthDate.getTime())) return { age: 30, ageUnit: 'years' };

    let years = today.getFullYear() - birthDate.getFullYear();
    let months = today.getMonth() - birthDate.getMonth();
    let days = today.getDate() - birthDate.getDate();

    if (days < 0) {
      months--;
      const prevMonth = new Date(today.getFullYear(), today.getMonth(), 0);
      days += prevMonth.getDate();
    }
    if (months < 0) {
      years--;
      months += 12;
    }

    if (years >= 1) {
      return { age: years, ageUnit: 'years' };
    } else if (months >= 1) {
      return { age: months, ageUnit: 'months' };
    } else {
      return { age: Math.max(1, days), ageUnit: 'days' };
    }
  } catch (e) {
    return { age: 30, ageUnit: 'years' };
  }
}

export function computeBilling(
  currentBilling: BillingDetails,
  grossOverride?: number,
  totalTestCostOverride?: number,
  outsourceCostOverride?: number,
  gstRate: number = 0
): BillingDetails {
  const gross = Math.max(0, grossOverride !== undefined ? grossOverride : currentBilling.grossAmount);
  const totalTestCost = Math.max(0, totalTestCostOverride !== undefined ? totalTestCostOverride : (currentBilling.totalTestCost || 0));
  const otherDirectExpenses = Math.max(0, currentBilling.otherDirectExpenses || 0);
  const outsourceCost = Math.max(
    0,
    outsourceCostOverride !== undefined ? outsourceCostOverride : (currentBilling.outsourceCost || 0)
  );

  let expenseAmount = 0;
  if (currentBilling.expenseType === 'percentage') {
    expenseAmount = (gross * (currentBilling.expensePercentage ?? 0)) / 100;
  } else {
    expenseAmount = currentBilling.expenseAmount || 0;
  }
  expenseAmount = Math.max(0, Math.round(expenseAmount * 100) / 100);

  let discountAmount = 0;
  if (currentBilling.discountType === 'percentage') {
    discountAmount = (gross * (currentBilling.discountPercentage || 0)) / 100;
  } else {
    discountAmount = currentBilling.discountAmount || 0;
  }
  discountAmount = Math.max(0, Math.round(discountAmount * 100) / 100);

  const concessionAmount = Math.max(0, Math.round((Number(currentBilling.concessionAmount) || 0) * 100) / 100);
  const otherCharges = Math.round((Number(currentBilling.otherCharges) || 0) * 100) / 100;
  const taxableSub = Math.max(0, Math.round((gross - discountAmount - concessionAmount + otherCharges) * 100) / 100);
  const gstAmount = gstRate > 0 ? Math.round(((taxableSub * gstRate) / 100) * 100) / 100 : 0;
  const netPatientPayable = Math.max(0, Math.round((taxableSub + gstAmount) * 100) / 100);

  const paidAmount = Math.max(0, Math.round((Number(currentBilling.paidAmount) || 0) * 100) / 100);
  const doctorCollected = Math.max(0, Math.round((Number(currentBilling.doctorCollectedAmount) || 0) * 100) / 100);
  const totalCollected = Math.round((paidAmount + doctorCollected) * 100) / 100;
  const balanceAmount = Math.max(0, Math.round((netPatientPayable - totalCollected) * 100) / 100);
  const overpaymentAmount = Math.max(0, Math.round((totalCollected - netPatientPayable) * 100) / 100);
  const retainedExtra =
    overpaymentAmount > 0 && currentBilling.overpaymentAction === 'Retained Extra'
      ? overpaymentAmount
      : 0;

  const netLabIncome = Math.round(
    (taxableSub + retainedExtra - totalTestCost - otherDirectExpenses - outsourceCost - expenseAmount) * 100
  ) / 100;

  let paymentStatus: 'Paid' | 'Partial' | 'Unpaid' = 'Unpaid';
  if (totalCollected >= netPatientPayable && netPatientPayable > 0) {
    paymentStatus = 'Paid';
  } else if (totalCollected > 0 && totalCollected < netPatientPayable) {
    paymentStatus = 'Partial';
  } else if (netPatientPayable === 0) {
    paymentStatus = 'Paid';
  }

  return {
    ...currentBilling,
    grossAmount: gross,
    totalTestCost,
    otherDirectExpenses,
    outsourceCost,
    expensePercentage: currentBilling.expensePercentage ?? 0,
    expenseAmount,
    discountAmount,
    concessionAmount,
    otherCharges,
    paidAmount,
    gstAmount,
    overpaymentAmount,
    overpaymentAction: overpaymentAmount > 0 ? (currentBilling.overpaymentAction || 'Refund') : 'None',
    netPatientPayable,
    netLabIncome,
    balanceAmount,
    paymentStatus,
    groupCbcInBilling: currentBilling.groupCbcInBilling ?? true,
  };
}

export interface ReportTotals {
  gross: number;
  totalCost: number;
  outsourceCost: number;
  hasCbc: boolean;
  hasCbcPanel: boolean;
  cbcCount: number;
  cbcFee: number;
  cbcCost: number;
  nonCbcGross: number;
  nonCbcCost: number;
  filledTestsCount: number;
  totalTestsCount: number;
}

export function calculateReportTotals(
  results: TestResultValue[],
  cbcPackageFeeOverride?: number,
  groupCbc: boolean = true
): ReportTotals {
  const isStandaloneCbc = (r: TestResultValue) =>
    !r.sourcePackageId &&
    r.testId !== 'cbc-esr' &&
    (r.category === 'Complete Blood Count (CBC)' ||
      r.testId.startsWith('cbc-') ||
      r.testName.toLowerCase().includes('cbc'));

  const cbcTests: TestResultValue[] = [];
  const nonCbcTests: TestResultValue[] = [];

  results.forEach((r) => {
    if (isStandaloneCbc(r)) {
      cbcTests.push(r);
    } else {
      nonCbcTests.push(r);
    }
  });

  const cbcCount = cbcTests.length;
  const hasCbc = cbcCount > 0;
  const hasCbcPanel = cbcCount > 1;
  const cbcFee = cbcPackageFeeOverride !== undefined ? cbcPackageFeeOverride : 350;

  const nonCbcGross = nonCbcTests.reduce((acc, r) => acc + (r.fee || 0), 0);
  const outsourceCost = results.reduce((acc, r) => {
    if (!r.isOutsourced) return acc;
    return acc + Math.max(0, Number(r.externalLabCharge ?? r.cost ?? 0));
  }, 0);
  const nonCbcCost = nonCbcTests.reduce((acc, r) => acc + (r.isOutsourced ? 0 : (r.cost || 0)), 0);

  let gross = 0;
  let totalCost = 0;
  let cbcCost = 0;

  if (hasCbcPanel && groupCbc) {
    gross = cbcFee + nonCbcGross;
    const rawCbcCost = cbcTests.reduce((acc, r) => acc + (r.isOutsourced ? 0 : (r.cost || 0)), 0);
    cbcCost = rawCbcCost > 0 ? rawCbcCost : 50;
    totalCost = cbcCost + nonCbcCost;
  } else {
    const rawCbcGross = cbcTests.reduce((acc, r) => acc + (r.fee || 0), 0);
    cbcCost = cbcTests.reduce((acc, r) => acc + (r.isOutsourced ? 0 : (r.cost || 0)), 0);
    gross = rawCbcGross + nonCbcGross;
    totalCost = cbcCost + nonCbcCost;
  }

  const filledTestsCount = results.filter(
    (r) => r.result !== undefined && r.result !== null && r.result.trim() !== ''
  ).length;

  return {
    gross: Math.max(0, Math.round(gross * 100) / 100),
    totalCost: Math.max(0, Math.round(totalCost * 100) / 100),
    outsourceCost: Math.max(0, Math.round(outsourceCost * 100) / 100),
    hasCbc,
    hasCbcPanel,
    cbcCount,
    cbcFee,
    cbcCost,
    nonCbcGross,
    nonCbcCost,
    filledTestsCount,
    totalTestsCount: results.length,
  };
}

/**
 * Proportionally distributes a package total (price or cost) across its member tests
 * while keeping the exact rounded sum equal to targetTotal.
 * Completely isolated from standalone TestParameter.defaultFee / defaultCost.
 */
export function distributePackageAmount(
  testIds: string[],
  targetTotal: number,
  weightsById: Record<string, number>
): Record<string, number> {
  const result: Record<string, number> = {};
  if (testIds.length === 0) return result;
  const cleanTarget = Math.max(0, Math.round(Number(targetTotal || 0)));
  if (cleanTarget === 0) {
    testIds.forEach((id) => {
      result[id] = 0;
    });
    return result;
  }

  const rawWeights = testIds.map((id) => Math.max(0, Number(weightsById[id] || 0)));
  const totalWeight = rawWeights.reduce((a, b) => a + b, 0);

  let allocated = 0;
  testIds.forEach((id, idx) => {
    const share =
      totalWeight > 0
        ? Math.floor((cleanTarget * rawWeights[idx]) / totalWeight)
        : Math.floor(cleanTarget / testIds.length);
    result[id] = share;
    allocated += share;
  });

  // Assign rounding remainder cleanly to the first highest-weighted test
  const remainder = cleanTarget - allocated;
  if (remainder !== 0) {
    let targetIdx = 0;
    let bestWeight = -1;
    rawWeights.forEach((w, idx) => {
      if (w > bestWeight) {
        bestWeight = w;
        targetIdx = idx;
      }
    });
    result[testIds[targetIdx]] = Math.max(0, (result[testIds[targetIdx]] || 0) + remainder);
  }

  return result;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(amount);
}

export function calculateDoctorCommissionBase(
  report: PatientLabReport,
  doctor?: DoctorProfile,
  options?: { excludeUncollected?: boolean; expenseAbsorbedByLabOnly?: boolean; additionalDirectExpenses?: number }
): {
  gross: number;
  discount: number;
  concession: number;
  directCost: number;
  otherDirectExpenses: number;
  outsourceCost: number;
  extraExpense: number;
  uncollectedExcluded: number;
  retainedExtraExcluded: number;
  badDebtExcluded: number;
  commissionBase: number;
  commissionPercentage: number;
  labPercentage: number;
  grossCommissionAmount: number;
  directDeduction: number;
  directCredit: number;
  commissionAmount: number;
  labShare: number;
  doctorCollectedFromPatient: number;
  labReceivableFromDoctor: number;
  labReceivableBreakdown: string;
  isSelf: boolean;
  doctorAccountMode?: 'normal' | 'free-no-charge' | 'free-deduct-doctor' | 'lump-sum-lab' | 'lump-sum-doctor';
  rawCommissionBase?: number;
  lossAmount?: number;
  isFullyRefunded?: boolean;
  refundedAmount?: number;
  doctorBalanceAmount?: number;
} {
  const docClean = (report.patient.referringDoctor || '').toLowerCase().trim();
  const hasRealDoctorName = Boolean(docClean) && !docClean.includes('self') && !docClean.includes('स्वतः');
  const isSelf = report.patient.skipDoctorCommission === true || !hasRealDoctorName;

  const gross = Math.max(0, report.billing.grossAmount || 0);
  const discount = Math.max(0, report.billing.discountAmount || 0);
  const concession = Math.max(0, report.billing.concessionAmount || 0);
  const directCost = Math.max(0, report.billing.totalTestCost || 0);
  const otherDirectExpenses = Math.max(
    0,
    (report.billing.otherDirectExpenses || 0) + (options?.additionalDirectExpenses || 0)
  );
  const extraExpense = Math.max(0, report.billing.expenseAmount || 0);
  const directDeduction = Math.max(0, report.billing.directDeduction || 0);
  const doctorBalanceDeduction = Math.max(0, report.billing.doctorBalanceDeduction || 0);
  const directCredit = Math.max(0, report.billing.directCredit || 0);
  const doctorCollectedFromPatient = Math.max(0, report.billing.doctorCollectedAmount || 0);
  const retainedExtraExcluded =
    (report.billing.overpaymentAction === 'Retained Extra' && report.billing.overpaymentAmount) || 0;
  const rawOutsourceCost = (report.results || []).reduce((sum, r) => {
    if (!r.isOutsourced) return sum;
    return sum + Math.max(0, Number(r.externalLabCharge ?? r.cost ?? 0));
  }, 0);
  const outsourceCost = rawOutsourceCost > 0 ? rawOutsourceCost : Math.max(0, report.billing.outsourceCost || 0);
  const netPayable = report.billing.netPatientPayable ?? Math.max(0, gross - discount - concession);
  const badDebtExcluded = Math.min(netPayable, Math.max(0, report.billing.badDebtWrittenOff || 0));
  const totalRefunded = (report.billing.refundHistory || []).reduce(
    (s, rf) => s + Math.max(0, Number(rf.amount) || 0),
    0
  );
  const isFullyRefunded =
    report.reportStatus === 'Cancelled' ||
    (netPayable > 0 && totalRefunded >= netPayable);
  const partialRefund =
    !isFullyRefunded && totalRefunded > 0
      ? Math.min(netPayable > 0 ? netPayable : gross, totalRefunded)
      : 0;
  const mode = report.billing.doctorAccountMode || 'normal';

  if (isSelf || isFullyRefunded) {
    return {
      gross,
      discount,
      concession,
      directCost,
      otherDirectExpenses,
      outsourceCost,
      extraExpense,
      uncollectedExcluded: 0,
      retainedExtraExcluded,
      badDebtExcluded,
      commissionBase: 0,
      commissionPercentage: 0,
      labPercentage: isFullyRefunded ? 0 : 100,
      grossCommissionAmount: 0,
      directDeduction: 0,
      directCredit: 0,
      commissionAmount: 0,
      labShare: isFullyRefunded
        ? 0
        : Math.max(0, Math.round((gross - discount - concession - partialRefund - directCost - otherDirectExpenses - outsourceCost - extraExpense + retainedExtraExcluded) * 100) / 100),
      doctorCollectedFromPatient: 0,
      labReceivableFromDoctor: 0,
      labReceivableBreakdown: isFullyRefunded
        ? 'Cancelled / Full Refund (Lab ₹0, Doctor ₹0)'
        : 'Self Patient (0% Doctor Commission)',
      isSelf,
      doctorAccountMode: mode,
      rawCommissionBase: 0,
      lossAmount: 0,
      isFullyRefunded,
      refundedAmount: isFullyRefunded ? totalRefunded : partialRefund,
      doctorBalanceAmount: 0,
    };
  }

  // Confirmed Free / Staff / Lump-Sum modes (no commission earned on these)
  if (mode === 'free-no-charge' || mode === 'lump-sum-lab') {
    const labKept = mode === 'lump-sum-lab'
      ? Math.max(0, Math.round(((report.billing.paidAmount || 0) - directCost - otherDirectExpenses - outsourceCost - extraExpense) * 100) / 100)
      : 0;
    return {
      gross,
      discount,
      concession,
      directCost,
      otherDirectExpenses,
      outsourceCost,
      extraExpense,
      uncollectedExcluded: 0,
      retainedExtraExcluded,
      badDebtExcluded,
      commissionBase: 0,
      commissionPercentage: 0,
      labPercentage: 100,
      grossCommissionAmount: 0,
      directDeduction: 0,
      directCredit: 0,
      commissionAmount: 0,
      labShare: labKept,
      doctorCollectedFromPatient,
      labReceivableFromDoctor: 0,
      labReceivableBreakdown:
        mode === 'free-no-charge'
          ? 'Full Free (No deduction from Doctor or Lab Balance)'
          : 'Lump-Sum Paid to Lab (100% Lab, 0% Doctor Cut)',
      isSelf: false,
      doctorAccountMode: mode,
      rawCommissionBase: 0,
      lossAmount: 0,
      isFullyRefunded: false,
      doctorBalanceAmount: 0,
    };
  }

  if (mode === 'free-deduct-doctor' || mode === 'lump-sum-doctor') {
    const deductAmt = Math.max(
      0,
      Math.round(
        (
          mode === 'lump-sum-doctor'
            ? (doctorCollectedFromPatient > 0
                ? doctorCollectedFromPatient
                : doctorBalanceDeduction > 0
                ? doctorBalanceDeduction
                : netPayable)
            : (doctorBalanceDeduction > 0
                ? doctorBalanceDeduction
                : concession > 0
                ? concession
                : gross)
        ) * 100
      ) / 100
    );
    const totalBal = Math.round((deductAmt + directDeduction) * 100) / 100;
    return {
      gross,
      discount,
      concession,
      directCost,
      otherDirectExpenses,
      outsourceCost,
      extraExpense,
      uncollectedExcluded: 0,
      retainedExtraExcluded,
      badDebtExcluded,
      commissionBase: 0,
      commissionPercentage: 0,
      labPercentage: 100,
      grossCommissionAmount: 0,
      directDeduction,
      directCredit,
      commissionAmount: Math.max(0, Math.round(directCredit * 100) / 100),
      labShare: deductAmt,
      doctorCollectedFromPatient,
      // Fix #3: Include directDeduction alongside deductAmt so ledger and 6-column sheet BALANCE match 100%
      labReceivableFromDoctor: totalBal,
      labReceivableBreakdown:
        mode === 'lump-sum-doctor'
          ? `Lump-Sum / Staff Paid to Doctor ₹${deductAmt}${directDeduction > 0 ? ` + Direct Ded ₹${directDeduction}` : ''} = ₹${totalBal} deducted from Doctor`
          : `Free Deducted from Doctor ₹${deductAmt}${directDeduction > 0 ? ` + Direct Ded ₹${directDeduction}` : ''} = ₹${totalBal} (0% Commission)`,
      isSelf: false,
      doctorAccountMode: mode,
      rawCommissionBase: 0,
      lossAmount: 0,
      isFullyRefunded: false,
      refundedAmount: partialRefund,
      doctorBalanceAmount: totalBal,
    };
  }

  const excludeUncollected = options?.excludeUncollected ?? false;
  const effectiveCollected = (report.billing.paidAmount || 0) + doctorCollectedFromPatient;
  // Fix #1: Adjust net & collected by partialRefund before computing pending due so partial refunds never double-subtract
  const effectiveNetAfterRefund = Math.max(0, netPayable - partialRefund);
  const keptCollected = Math.max(0, effectiveCollected - partialRefund);
  const uncollectedFromPending =
    excludeUncollected && effectiveNetAfterRefund > 0 && keptCollected < effectiveNetAfterRefund
      ? Math.max(0, effectiveNetAfterRefund - keptCollected)
      : 0;
  const uncollectedExcluded = Math.max(badDebtExcluded, uncollectedFromPending);
  const preDeductedExpense = options?.expenseAbsorbedByLabOnly ? 0 : extraExpense;

  const rawCommissionBase = Math.round(
    (gross - discount - concession - partialRefund - directCost - otherDirectExpenses - preDeductedExpense - outsourceCost - uncollectedExcluded) * 100
  ) / 100;
  const lossAmount = rawCommissionBase < 0 ? Math.abs(rawCommissionBase) : 0;
  const commissionBase = Math.max(0, rawCommissionBase);

  const commissionPercentage = Math.max(0, Math.min(100, doctor?.commissionPercentage ?? 0));
  const labPercentage = Math.round((100 - commissionPercentage) * 100) / 100;
  const grossCommissionAmount = Math.round(((commissionBase * commissionPercentage) / 100) * 100) / 100;
  // Fix #2: Carry any Direct Deduction overflow beyond (grossComm + directCredit) into labReceivableFromDoctor so nothing is lost
  const rawNetCommission = Math.round((grossCommissionAmount - directDeduction + directCredit) * 100) / 100;
  const commissionAmount = Math.max(0, rawNetCommission);
  const deductionOverflow = rawNetCommission < 0 ? Math.abs(rawNetCommission) : 0;
  const labShare = Math.max(0, Math.round((commissionBase - grossCommissionAmount) * 100) / 100);

  // FIXED DOUBLE-COST BUG: Only add back expenses that were NOT already deducted from commissionBase!
  // Standard confirmed rule (expenseAbsorbedByLabOnly=false): Doctor owes (Collected - Doctor Share) because costs are already deducted in commissionBase.
  // Legacy SRD Test 5 (expenseAbsorbedByLabOnly=true): extraExpense was NOT deducted from commissionBase, so Lab collects extraExpense separately.
  const nonDeductedExpense = options?.expenseAbsorbedByLabOnly ? extraExpense : 0;
  const baseLabReceivableFromDoctor =
    doctorCollectedFromPatient > 0
      ? Math.max(0, Math.round((doctorCollectedFromPatient - grossCommissionAmount + nonDeductedExpense) * 100) / 100)
      : 0;
  const labReceivableFromDoctor = Math.round((baseLabReceivableFromDoctor + deductionOverflow) * 100) / 100;
  const doctorBalanceAmount = Math.round((baseLabReceivableFromDoctor + directDeduction + doctorBalanceDeduction) * 100) / 100;

  const labReceivableBreakdown =
    doctorCollectedFromPatient > 0 || deductionOverflow > 0
      ? [
          doctorCollectedFromPatient > 0
            ? `Doc Collected ₹${doctorCollectedFromPatient} - Doc Share ₹${grossCommissionAmount} = Lab Share ₹${Math.max(0, doctorCollectedFromPatient - grossCommissionAmount)}${nonDeductedExpense > 0 ? ` + Lab Exp ₹${nonDeductedExpense}` : ''}`
            : '',
          deductionOverflow > 0 ? `Deduction Overflow ₹${deductionOverflow}` : '',
        ]
          .filter(Boolean)
          .join(' + ') + ` => Lab Receivable ₹${labReceivableFromDoctor}`
      : 'Patient paid directly to Lab';

  return {
    gross,
    discount,
    concession,
    directCost,
    otherDirectExpenses,
    outsourceCost,
    extraExpense,
    uncollectedExcluded,
    retainedExtraExcluded,
    badDebtExcluded,
    commissionBase,
    commissionPercentage,
    labPercentage,
    grossCommissionAmount,
    directDeduction,
    directCredit,
    commissionAmount,
    labShare,
    doctorCollectedFromPatient,
    labReceivableFromDoctor,
    labReceivableBreakdown,
    isSelf: false,
    doctorAccountMode: mode,
    rawCommissionBase,
    lossAmount,
    isFullyRefunded: false,
    refundedAmount: partialRefund,
    doctorBalanceAmount,
  };
}

/**
 * Section 28 Test 6 Helper:
 * When Commission = ₹2,000 and Lab Receivable = ₹2,500 => Lab Pays Doctor ₹0, Remaining Doctor Receivable = ₹500
 */
export function calculateDoctorNetSettlement(
  totalCommissionEarned: number,
  totalLabReceivableFromDoctor: number,
  directDeductions: number = 0,
  directCredits: number = 0
): {
  netCommissionAfterAdjustments: number;
  labPaysDoctor: number;
  doctorReceivableRemaining: number;
} {
  // Fix #4: Do NOT clamp net commission to 0 before computing remaining receivable from doctor
  const rawNetCommissionAfterAdjustments =
    Math.round((totalCommissionEarned - directDeductions + directCredits) * 100) / 100;
  const netCommissionAfterAdjustments = Math.max(0, rawNetCommissionAfterAdjustments);
  const netDiff = Math.round((rawNetCommissionAfterAdjustments - totalLabReceivableFromDoctor) * 100) / 100;
  return {
    netCommissionAfterAdjustments,
    labPaysDoctor: netDiff > 0 ? netDiff : 0,
    doctorReceivableRemaining: netDiff < 0 ? Math.abs(netDiff) : 0,
  };
}


