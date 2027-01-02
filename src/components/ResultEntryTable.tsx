import React, { useState, useMemo, useRef, useEffect } from 'react';
import { DateInputDMY } from './DateInputDMY';
import {
  TestParameter,
  TestResultValue,
  PatientLabReport,
  ScreenLayoutMode,
} from '../types/pathology';
import {
  evaluateResultStatus,
  autoComputeMedicalRatios,
  getGenderFilteredNormalRange,
  parsePatientAgeYears,
  validateNumericInputValue,
  isParameterRangeConfigured,
} from '../utils/calculator';
import { getStoredTestPresets, saveTestQuickPreset } from '../utils/storage';
import {
  getParameterFieldType,
  getParameterDropdownOptions,
  findPreviousResultForParameter,
  validateCbcDifferentialCount,
  validateBilirubinLogic,
  classifyCbcDiffRole,
  CLINICAL_TEMPLATES,
} from '../utils/fieldTypes';
import { normalizeLiveInput, capitalizeProperly } from '../utils/textFormatting';
import { getDisplayTestName } from '../utils/testDisplay';
import {
  getHematologySubSectionHeading,
  getCbcCanonicalRank,
} from '../utils/cbcOrder';
import { ResultFileUploader } from './ResultFileUploader';
import { SpellingAssistBar } from './SpellingAssistBar';
import { InlineOptionCombobox } from './InlineOptionCombobox';
import { InlineRefRangeEditor, RangeSyncPayload } from './InlineRefRangeEditor';
import { InlineUnitEditor, InlineTestNameEditor } from './InlineFieldPopover';
import {
  formatIndianCommaString,
  formatResultMatchingRange,
  rangeUsesCommaFormatting,
} from '../utils/numberFormat';
import {
  AlertCircle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Info,
  Trash2,
  Plus,
  Zap,
  ArrowUpDown,
  ChevronsUp,
  ChevronsDown,
  ListOrdered,
  X,
  Check,
  Tag,
  Calculator,
  History,
  FileCode,
  Copy,
  AlertTriangle,
  Maximize2,
} from 'lucide-react';

interface ResultEntryTableProps {
  results: TestResultValue[];
  testMasters: TestParameter[];
  patientGender: 'Male' | 'Female' | 'Other';
  patientAge?: number | string;
  patientAgeUnit?: 'years' | 'months' | 'days';
  patientIdOrName?: string;
  savedReports?: PatientLabReport[];
  currentReportId?: string;
  criticalContactLogs?: PatientLabReport['criticalContactLogs'];
  onLogCriticalContact?: (
    log: NonNullable<PatientLabReport['criticalContactLogs']>[number]
  ) => void;
  resultEditHistory?: PatientLabReport['resultEditHistory'];
  onUpdateResult: (index: number, updated: Partial<TestResultValue>) => void;
  onRemoveResult: (index: number) => void;
  onQuickAddCustomTest: (customTest: TestResultValue) => void;
  onBatchUpdateResults: (newResults: TestResultValue[]) => void;
  language: 'mr' | 'en';
  screenLayout?: ScreenLayoutMode;
  useShortTestNames?: boolean;
  onSaveParameterOptions?: (testId: string, testName: string, options: string[]) => void;
  onSaveParameterDefaultResult?: (testId: string, testName: string, defaultResult: string) => void;
  onSyncParameterRange?: (
    testId: string,
    testName: string,
    newRange: string,
    isBlank: boolean
  ) => void;
  onSyncParameterRangeMulti?: (
    testId: string,
    testName: string,
    payload: RangeSyncPayload
  ) => void;
  onSyncParameterUnit?: (testId: string, testName: string, newUnit: string) => void;
  onSyncParameterTestName?: (
    testId: string,
    oldTestName: string,
    newName: string,
    newMarathiName: string
  ) => void;
}

export const ResultEntryTable: React.FC<ResultEntryTableProps> = ({
  results,
  testMasters,
  patientGender,
  patientAge,
  patientAgeUnit,
  patientIdOrName,
  savedReports,
  currentReportId,
  criticalContactLogs = [],
  onLogCriticalContact,
  resultEditHistory = [],
  onUpdateResult,
  onRemoveResult,
  onQuickAddCustomTest,
  onBatchUpdateResults,
  language,
  screenLayout = 'compact',
  useShortTestNames = true,
  onSaveParameterOptions,
  onSaveParameterDefaultResult,
  onSyncParameterRange,
  onSyncParameterRangeMulti,
  onSyncParameterUnit,
  onSyncParameterTestName,
}) => {
  const [expandedTextTestIndex, setExpandedTextTestIndex] = useState<number | null>(null);
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [showSequenceModal, setShowSequenceModal] = useState(false);
  const [autoCalcToast, setAutoCalcToast] = useState<string | null>(null);
  const [templateModalTestIndex, setTemplateModalTestIndex] = useState<number | null>(null);
  const [showCriticalLogModal, setShowCriticalLogModal] = useState(false);
  const [critContactPerson, setCritContactPerson] = useState('Referring Doctor');
  const [critContactMethod, setCritContactMethod] = useState<
    'Phone Call' | 'WhatsApp' | 'In-Person'
  >('Phone Call');
  const [critContactRemarks, setCritContactRemarks] = useState('');
  const [rowValidationErrors, setRowValidationErrors] = useState<Record<number, string>>({});
  const [dlcOverrideReason, setDlcOverrideReason] = useState('');
  const isMr = language === 'mr';
  const patientAgeYears = useMemo(
    () => parsePatientAgeYears(patientAge, patientAgeUnit),
    [patientAge, patientAgeUnit]
  );

  const didAutoFocusRef = useRef(false);

  const scrollFieldIntoCenterView = (el: HTMLElement | null) => {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });
    } catch {
      try {
        el.scrollIntoView(false);
      } catch {}
    }
  };

  useEffect(() => {
    if (didAutoFocusRef.current || results.length === 0) return;
    const timer = window.setTimeout(() => {
      const inputs = Array.from(
        document.querySelectorAll<HTMLElement>('[id^="result-input-"]')
      );
      if (inputs.length === 0) return;
      if ((document.activeElement?.id || '').startsWith('result-input-')) {
        didAutoFocusRef.current = true;
        return;
      }
      const firstEmpty =
        inputs.find((el) => 'value' in el && String((el as HTMLInputElement).value || '').trim() === '') ||
        inputs[0];
      if (firstEmpty) {
        firstEmpty.focus({ preventScroll: true });
        scrollFieldIntoCenterView(firstEmpty);
        if ('select' in firstEmpty && typeof (firstEmpty as HTMLInputElement).select === 'function') {
          (firstEmpty as HTMLInputElement).select();
        }
        didAutoFocusRef.current = true;
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [results.length]);

  const [quickOptionModalTestIndex, setQuickOptionModalTestIndex] = useState<number | null>(null);
  const [customWordInput, setCustomWordInput] = useState('');
  const [customPresets, setCustomPresets] = useState<Record<string, string[]>>(getStoredTestPresets);
  const [viewLayout, setViewLayout] = useState<'simple' | 'grouped' | 'excel' | 'adaptive'>('simple');
  const [guidedGroupIndex, setGuidedGroupIndex] = useState(0);
  const [showFeeCostCols, setShowFeeCostCols] = useState(false);

  const categoryGroups = useMemo(() => {
    const groups: string[] = [];
    results.forEach((r) => {
      if (!groups.includes(r.category)) {
        groups.push(r.category);
      }
    });
    return groups;
  }, [results]);

  const activeGuidedCategory =
    categoryGroups[Math.min(guidedGroupIndex, Math.max(0, categoryGroups.length - 1))];

  const cbcDiffValidation = useMemo(() => validateCbcDifferentialCount(results), [results]);
  const bilirubinValidation = useMemo(() => validateBilirubinLogic(results), [results]);

  const criticalItems = useMemo(() => {
    return results.filter((r) => r.status === 'critical' && r.result && r.result.trim() !== '');
  }, [results]);

  const [newTestName, setNewTestName] = useState('');
  const [newTestCategory, setNewTestCategory] = useState('General Investigations');
  const [newTestResult, setNewTestResult] = useState('');
  const [newTestUnit, setNewTestUnit] = useState('');
  const [newTestRange, setNewTestRange] = useState('');
  const [newTestFee, setNewTestFee] = useState(150);
  const [newTestCost, setNewTestCost] = useState(25);
  const [addedInsideProfile, setAddedInsideProfile] = useState(true);

  const openQuickAddModal = (targetCategory?: string) => {
    const defaultCategory =
      targetCategory ||
      categoryGroups[categoryGroups.length - 1] ||
      'General Investigations';
    setNewTestCategory(defaultCategory);
    setAddedInsideProfile(categoryGroups.includes(defaultCategory));
    setShowQuickAddModal(true);
  };

  const masterMap = new Map<string, TestParameter>();
  testMasters.forEach((t) => masterMap.set(t.id, t));

  const filledCount = results.filter(
    (r) => r.result !== undefined && r.result !== null && r.result.trim() !== ''
  ).length;
  const totalFees = results.reduce((acc, r) => acc + (r.fee || 0), 0);
  const totalCosts = results.reduce((acc, r) => acc + (r.cost || 0), 0);

  const handleResultChange = (index: number, val: string) => {
    const current = results[index];
    const master = masterMap.get(current.testId);
    const displayRange = getGenderFilteredNormalRange(
      current.normalRange,
      patientGender,
      patientAgeYears,
      master
    );
    const effectiveVal = formatResultMatchingRange(val, displayRange);
    const evalMaster =
      current.normalRangeBlank || master?.normalRangeBlank
        ? undefined
        : master;
    const newStatus = current.normalRangeBlank
      ? effectiveVal.trim()
        ? 'normal'
        : 'pending'
      : evaluateResultStatus(effectiveVal, evalMaster, patientGender, patientAgeYears);
    const numeric = parseFloat(effectiveVal.replace(/,/g, ''));

    onUpdateResult(index, {
      result: effectiveVal,
      numericResult: isNaN(numeric) ? null : numeric,
      status: newStatus,
    });
  };

  const focusStepInput = (currentIndex: number, delta: number): boolean => {
    const allInputs = Array.from(
      document.querySelectorAll<HTMLElement>('[id^="result-input-"]')
    );
    const curId = `result-input-${currentIndex}`;
    const pos = allInputs.findIndex((el) => el.id === curId);
    const nextEl = pos >= 0 ? allInputs[pos + delta] : null;
    if (nextEl) {
      nextEl.focus({ preventScroll: true });
      scrollFieldIntoCenterView(nextEl);
      if ('select' in nextEl && typeof (nextEl as HTMLInputElement).select === 'function') {
        (nextEl as HTMLInputElement).select();
      }
      return true;
    }
    return false;
  };

  const applyQuickResult = (index: number, val: string) => {
    handleResultChange(index, val);
    setTimeout(() => {
      focusStepInput(index, 1);
    }, 50);
  };

  const copyPreviousResult = (index: number, val: string) => {
    handleResultChange(index, val);
    onUpdateResult(index, { copiedFromPrevious: true });
    setAutoCalcToast(
      isMr ? `मागील निकाल "${val}" कॉपी केला!` : `Previous result "${val}" copied!`
    );
    setTimeout(() => setAutoCalcToast(null), 2500);
  };

  const getTestWordOptions = (test: TestResultValue): string[] => {
    const name = (test.testName + ' ' + (test.category || '')).toLowerCase();
    let base: string[] = [];

    if (name.includes('blood group') || name.includes('rh factor') || name.includes('रक्तगट')) {
      base = [
        'A Positive (A+)',
        'B Positive (B+)',
        'O Positive (O+)',
        'AB Positive (AB+)',
        'A Negative (A-)',
        'B Negative (B-)',
        'O Negative (O-)',
        'AB Negative (AB-)',
      ];
    } else if (
      name.includes('albumin') ||
      name.includes('protein') ||
      (name.includes('शुगर') && name.includes('urine'))
    ) {
      base = ['Absent', 'Present +', 'Present ++', 'Present +++', 'Present ++++'];
    } else if (name.includes('pus') || name.includes('epithelial')) {
      base = ['Nil', '1-2 / hpf', '2-4 / hpf', '4-6 / hpf', 'Plenty'];
    } else if (name.includes('widal') || name.includes('typhi')) {
      base = ['Negative', 'Positive', '1:20', '1:40', '1:80', '1:160', '1:320'];
    } else if (
      name.includes('hiv') ||
      name.includes('hbsag') ||
      name.includes('vdrl') ||
      name.includes('hcv') ||
      name.includes('dengue') ||
      name.includes('malaria') ||
      name.includes('pregnancy') ||
      name.includes('ra factor') ||
      name.includes('crp') ||
      name.includes('aso') ||
      name.includes('serology') ||
      name.includes('urine')
    ) {
      base = ['Negative', 'Positive', 'Non-Reactive', 'Reactive', 'Nil', 'Normal'];
    } else {
      base = ['Negative', 'Positive', 'Normal', 'Nil', 'Non-Reactive'];
    }

    const customList = customPresets[test.testId] || customPresets[test.testName] || [];
    return Array.from(new Set([...customList, ...base]));
  };

  const handleSaveCustomWord = (test: TestResultValue, word: string) => {
    if (!word.trim()) return;
    const key = test.testId || test.testName;
    const updated = saveTestQuickPreset(key, word.trim());
    setCustomPresets(updated);
    setCustomWordInput('');
    if (quickOptionModalTestIndex !== null) {
      applyQuickResult(quickOptionModalTestIndex, word.trim());
      setQuickOptionModalTestIndex(null);
    }
  };

  const handleResultKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    currentIndex: number
  ) => {
    if (
      e.key === 'Enter' ||
      e.code === 'NumpadEnter' ||
      (e.key === 'Tab' && !e.shiftKey) ||
      e.key === 'ArrowDown'
    ) {
      if (focusStepInput(currentIndex, 1)) {
        e.preventDefault();
      } else {
        const saveBtn =
          document.getElementById('bottom-save-button') ||
          document.getElementById('fast-save-button');
        if (saveBtn) {
          e.preventDefault();
          saveBtn.focus();
        } else if (e.key !== 'Tab') {
          e.preventDefault();
        }
      }
    } else if ((e.key === 'Tab' && e.shiftKey) || e.key === 'ArrowUp') {
      if (focusStepInput(currentIndex, -1)) {
        e.preventDefault();
      } else if (e.key !== 'Tab') {
        e.preventDefault();
      }
    }
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTestName.trim()) return;

    const targetCategory = newTestCategory.trim() || 'General Investigations';
    const isAddedInside = addedInsideProfile && categoryGroups.includes(targetCategory);
    const customId = `quick-${Date.now()}`;
    const detectedType = getParameterFieldType(undefined, newTestName.trim(), targetCategory);
    const detectedOpts = getParameterDropdownOptions(undefined, newTestName.trim());

    const newEntry: TestResultValue = {
      testId: customId,
      testName: newTestName.trim(),
      marathiName: newTestName.trim(),
      category: targetCategory,
      result: newTestResult.trim(),
      numericResult: parseFloat(newTestResult.replace(/,/g, '')) || null,
      unit: newTestUnit.trim(),
      normalRange: newTestRange.trim() || 'Normal',
      status: 'normal',
      fee: newTestFee,
      cost: newTestCost,
      fieldType: detectedType,
      dropdownOptions: detectedOpts.length > 0 ? detectedOpts : undefined,
      indicationsNotes: 'Custom on-the-spot test entry.',
      addedInsideProfile: isAddedInside,
    };

    onQuickAddCustomTest(newEntry);
    setNewTestName('');
    setNewTestResult('');
    setNewTestUnit('');
    setNewTestRange('');
    setNewTestCost(25);
    setShowQuickAddModal(false);
  };

  const renderStatusBadge = (status: TestResultValue['status']) => {
    switch (status) {
      case 'high':
        return (
          <span
            className="inline-flex items-center gap-0.5 font-bold text-[11px] leading-none text-[#B91C1C] bg-[#FEE2E2] px-1.5 py-1 rounded border border-red-300 shrink-0 select-none"
            title={isMr ? 'उच्च स्तर (High)' : 'High Value'}
          >
            <span aria-hidden="true">▲</span>
            <span>H</span>
          </span>
        );
      case 'low':
        return (
          <span
            className="inline-flex items-center gap-0.5 font-bold text-[11px] leading-none text-[#1D4ED8] bg-[#EFF6FF] px-1.5 py-1 rounded border border-blue-300 shrink-0 select-none"
            title={isMr ? 'कमी स्तर (Low)' : 'Low Value'}
          >
            <span aria-hidden="true">▼</span>
            <span>L</span>
          </span>
        );
      case 'critical':
        return (
          <span
            className="inline-flex items-center gap-0.5 font-black text-[11px] leading-none text-white bg-[#B91C1C] px-1.5 py-1 rounded border border-red-900 shrink-0 animate-pulse select-none shadow-xs"
            title={isMr ? 'अतिगंभीर / पॅनिक स्तर (Critical)' : 'Critical Panic Value'}
          >
            <AlertTriangle className="w-3 h-3 text-amber-200" />
            <span>CRIT</span>
          </span>
        );
      default:
        return null;
    }
  };

  const handleAutoComputeRatios = () => {
    const { updatedResults, newCalculationsCount } = autoComputeMedicalRatios(
      results,
      patientGender,
      patientAgeYears
    );
    onBatchUpdateResults(updatedResults);
    if (newCalculationsCount > 0) {
      setAutoCalcToast(
        isMr
          ? `${newCalculationsCount} रेशो व इंडायसेस ऑटो-कॅल्क्युलेट केले!`
          : `${newCalculationsCount} medical ratios computed!`
      );
      setTimeout(() => setAutoCalcToast(null), 3500);
    } else {
      const warnCount = updatedResults.filter((r) => Boolean(r.calculationWarning)).length;
      if (warnCount > 0) {
        setAutoCalcToast(
          isMr
            ? `⚠️ ${warnCount} रेशोसाठी आवश्यक इनपुट बाकी आहेत (लाल सूचना पहा).`
            : `⚠️ ${warnCount} ratio(s) need missing input values (see warning below row).`
        );
      } else {
        setAutoCalcToast(
          isMr
            ? 'सर्व रेशो आधीच अद्ययावत आहेत.'
            : 'All derived ratios are already up to date.'
        );
      }
      setTimeout(() => setAutoCalcToast(null), 3500);
    }
  };

  const handleAddMissingCoagInputs = () => {
    const existingIds = new Set(results.map((r) => r.testId));
    const neededIds = ['coag-pt-control', 'coag-isi'].filter((id) => !existingIds.has(id));
    if (neededIds.length === 0) return;
    const toInsert: TestResultValue[] = [];
    neededIds.forEach((id) => {
      const master = masterMap.get(id);
      if (!master) return;
      toInsert.push({
        testId: master.id,
        testName: master.name,
        marathiName: master.marathiName,
        category: master.category,
        result: '',
        numericResult: null,
        unit: master.unit,
        normalRange: master.normalRange,
        status: 'pending',
        fee: master.defaultFee ?? 0,
        fieldType: master.fieldType,
        decimalPlaces: master.decimalPlaces,
        printIncluded: true,
        indicationsNotes: master.clinicalNotes,
      });
    });
    if (toInsert.length === 0) return;
    const ptIdx = results.findIndex((r) => r.testId === 'coag-pt');
    const insertAt = ptIdx >= 0 ? ptIdx + 1 : results.length;
    const next = [...results.slice(0, insertAt), ...toInsert, ...results.slice(insertAt)];
    onBatchUpdateResults(next);
    setAutoCalcToast(
      isMr
        ? '✅ PT Control (MNPT) व ISI जोडले — मूल्य टाकताच PT/INR आपोआप मोजले जाईल!'
        : '✅ Added PT Control (MNPT) & ISI — enter lot values to auto-calculate PT/INR!'
    );
    setTimeout(() => setAutoCalcToast(null), 4000);
  };

  const handleMachineImport = (imported: TestResultValue[]) => {
    const map = new Map<string, TestResultValue>();
    results.forEach((r) => map.set(r.testId, r));
    imported.forEach((r) => map.set(r.testId, r));

    const mergedList = Array.from(map.values());
    const { updatedResults } = autoComputeMedicalRatios(
      mergedList,
      patientGender,
      patientAgeYears
    );
    onBatchUpdateResults(updatedResults);
    setAutoCalcToast(
      isMr
        ? `${imported.length} टेस्ट निकाल इम्पोर्ट झाले आणि सर्व रेशो आपोआप कॅल्क्युलेट झाले!`
        : 'Results imported & medical formulas computed!'
    );
    setTimeout(() => setAutoCalcToast(null), 3500);
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const copy = [...results];
    const temp = copy[index];
    copy[index] = copy[index - 1];
    copy[index - 1] = temp;
    onBatchUpdateResults(copy);
  };

  const handleMoveDown = (index: number) => {
    if (index >= results.length - 1) return;
    const copy = [...results];
    const temp = copy[index];
    copy[index] = copy[index + 1];
    copy[index + 1] = temp;
    onBatchUpdateResults(copy);
  };

  const handleMoveToPosition = (fromIndex: number, targetPos1Based: number) => {
    const toIndex = Math.max(0, Math.min(results.length - 1, targetPos1Based - 1));
    if (fromIndex === toIndex) return;
    const copy = [...results];
    const [movedItem] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, movedItem);
    onBatchUpdateResults(copy);
  };

  const handleMoveToTop = (index: number) => {
    if (index <= 0) return;
    handleMoveToPosition(index, 1);
  };

  const handleMoveToBottom = (index: number) => {
    if (index >= results.length - 1) return;
    handleMoveToPosition(index, results.length);
  };

  const handleSortStandardMedical = () => {
    const categoryOrder: Record<string, number> = {
      'Complete Blood Count (CBC)': 10,
      'Diabetes / Glucose': 20,
      'Lipid Profile': 30,
      'Kidney Function Test (KFT)': 40,
      'Liver Function Test (LFT)': 50,
      'Thyroid Profile': 60,
      'Infectious & Serology': 70,
      'Urine Routine Examination': 80,
      'General Investigations': 90,
    };

    const copy = [...results].sort((a, b) => {
      const orderA = categoryOrder[a.category] ?? 100;
      const orderB = categoryOrder[b.category] ?? 100;
      if (orderA !== orderB) return orderA - orderB;
      if (a.category === 'Complete Blood Count (CBC)') {
        const rankA = getCbcCanonicalRank(a.testId);
        const rankB = getCbcCanonicalRank(b.testId);
        if (rankA !== rankB) return rankA - rankB;
      }
      return a.testName.localeCompare(b.testName);
    });

    onBatchUpdateResults(copy);
    setAutoCalcToast(
      isMr ? 'सर्व चाचण्या मूळ मेडिकल सिक्वेन्सनुसार लावल्या!' : 'Sorted by standard medical sequence!'
    );
    setTimeout(() => setAutoCalcToast(null), 3000);
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#D4DEE6] overflow-hidden space-y-0 relative">
      {/* Auto Calc notification toast */}
      {autoCalcToast && (
        <div className="absolute top-3 right-3 z-20 flex items-center gap-2 bg-[#166534] text-white px-4 py-2 rounded-xl text-sm font-bold shadow-lg border border-emerald-300 animate-in fade-in">
          <Zap className="w-4 h-4 text-amber-300" />
          <span>{autoCalcToast}</span>
        </div>
      )}

      {/* Clean Clinical Contrast Header Bar (Compact Proportions) */}
      <div className="px-3 py-2 bg-[#17324D] text-white border-b border-[#102438] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center flex-wrap gap-1.5">
          <h3 className="font-bold text-white text-sm sm:text-base font-['Mukta']">
            {isMr ? 'तपासणी निकाल नोंदणी' : 'Test Results Entry'}
          </h3>

          <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-white/15 text-white border border-white/20">
            {results.length} {isMr ? 'चाचण्या' : 'tests'}
          </span>

          {results.length > 0 && (
            <>
              <span
                className={`inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-md text-xs border ${
                  filledCount > 0
                    ? 'bg-[#DCFCE7] text-[#166534] border-emerald-400'
                    : 'bg-[#FEF3C7] text-[#92400E] border-amber-400'
                }`}
                title={isMr ? 'केवळ भरलेले निकाल प्रिंट होतील' : 'Only filled results will print'}
              >
                <span>
                  {filledCount}/{results.length}
                </span>
                <span className="hidden sm:inline">
                  {isMr ? 'भरले' : 'filled'}
                </span>
              </span>

              <span
                className="inline-flex items-center gap-1 font-bold text-[#17324D] bg-white px-2 py-0.5 rounded-md border border-[#D4DEE6] text-xs"
                title={
                  isMr
                    ? 'चाचणी हटवल्यास रक्कम आपोआप मायनस होईल'
                    : 'Auto-deducted on delete'
                }
              >
                <span>{isMr ? 'शुल्क:' : 'Fee:'}</span>
                <strong className="text-[#166534] font-mono">₹{totalFees}</strong>
              </span>

              {totalCosts > 0 && (
                <span
                  className="inline-flex items-center gap-1 font-bold text-[#92400E] bg-[#FEF3C7] px-2 py-0.5 rounded-md border border-amber-300 text-xs"
                  title={
                    isMr
                      ? 'रिएजंट/लॅब खर्च (डॉक्टर % पूर्वी वजा होणारी रक्कम)'
                      : 'Reagent/lab direct cost (deducted before doctor %)'
                  }
                >
                  <span>{isMr ? 'खर्च:' : 'Cost:'}</span>
                  <strong className="font-mono">₹{totalCosts}</strong>
                </span>
              )}
            </>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-1.5">
          <div className="flex items-center gap-0.5 bg-[#102438] p-0.5 rounded-lg border border-white/15 text-xs font-bold">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setViewLayout('simple')}
              className={`min-h-[28px] px-2 py-0.5 rounded transition cursor-pointer ${
                viewLayout === 'simple'
                  ? 'bg-white text-[#17324D] shadow-xs font-extrabold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
              title={isMr ? 'सरळ सलग टेबल' : 'Simple Table'}
            >
              {isMr ? 'टेबल' : 'Table'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setViewLayout('grouped')}
              className={`min-h-[28px] px-2 py-0.5 rounded transition cursor-pointer ${
                viewLayout === 'grouped'
                  ? 'bg-[#0F766E] text-white shadow-xs font-extrabold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
              title={isMr ? 'विभागांनुसार गट (Grouped Sections)' : 'Grouped Sections'}
            >
              {isMr ? 'गट' : 'Grouped'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setViewLayout('excel')}
              className={`min-h-[28px] px-2 py-0.5 rounded transition cursor-pointer ${
                viewLayout === 'excel'
                  ? 'bg-[#0F766E] text-white shadow-xs font-extrabold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
              title={isMr ? 'एक्सेल-सारखा ग्रिड (Excel Grid)' : 'Excel Grid'}
            >
              {isMr ? 'एक्सेल' : 'Excel'}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setViewLayout('adaptive')}
              className={`min-h-[28px] px-2 py-0.5 rounded transition cursor-pointer ${
                viewLayout === 'adaptive'
                  ? 'bg-[#0F766E] text-white shadow-xs font-extrabold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
              title={isMr ? 'स्मार्ट ॲडॅप्टिव्ह' : 'Smart Adaptive'}
            >
              {isMr ? 'स्मार्ट' : 'Smart'}
            </button>
          </div>

          {results.length > 1 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowSequenceModal(true)}
              className="min-h-[30px] flex items-center gap-1 px-2.5 py-1 bg-white/15 hover:bg-white/25 text-white text-xs font-bold rounded-lg border border-white/20 transition cursor-pointer"
              title={
                isMr
                  ? 'चाचण्यांचा क्रम खाली-वर करा किंवा मूळ मेडिकल सिक्वेन्स लावा'
                  : 'Reorder test sequence'
              }
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-sky-200" />
              <span>{isMr ? 'क्रम' : 'Order'}</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowFeeCostCols((prev) => !prev)}
            className={`min-h-[28px] flex items-center gap-1 px-2 py-0.5 text-xs font-bold rounded-lg border transition cursor-pointer ${
              showFeeCostCols
                ? 'bg-[#FEF3C7] text-[#92400E] border-amber-400'
                : 'bg-white/15 hover:bg-white/25 text-white border-white/20'
            }`}
            title={
              isMr
                ? 'शुल्क (Fee) आणि खर्च (Cost) कॉलम दाखवा / लपवा'
                : 'Show / Hide Fee and Cost columns'
            }
          >
            <span>₹ {isMr ? (showFeeCostCols ? 'शुल्क लपवा' : 'शुल्क/खर्च') : showFeeCostCols ? 'Hide Fee' : 'Fee/Cost'}</span>
          </button>

          <ResultFileUploader onImportResults={handleMachineImport} language={language} />

          {results.length > 0 && (
            <button
              type="button"
              tabIndex={-1}
              onClick={handleAutoComputeRatios}
              className="min-h-[30px] flex items-center gap-1 px-2.5 py-1 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] text-xs font-bold rounded-lg border border-amber-400 transition cursor-pointer"
              title={
                isMr
                  ? 'MCV, MCH, MCHC, VLDL, LDL, BUN हे रेशो आपोआप कॅल्क्युलेट करा'
                  : 'Auto compute clinical ratios'
              }
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{isMr ? 'रेशो' : 'Ratios'}</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={() => openQuickAddModal()}
            className="min-h-[30px] flex items-center gap-1 px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold rounded-lg border border-teal-400/40 shadow-xs transition cursor-pointer"
            title={isMr ? 'जागेवरच नवीन टेस्ट टाईप करा' : 'Type custom test on the spot'}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isMr ? 'नवीन टेस्ट' : 'Add Test'}</span>
          </button>
        </div>
      </div>

      {/* Critical Panic Value Alert Banner */}
      {criticalItems.length > 0 && (
        <div className="bg-[#B91C1C] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[15px] font-bold shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-200 shrink-0 animate-pulse" />
            <div>
              <span className="uppercase tracking-wide font-black text-amber-200">
                {isMr ? 'CRITICAL / पॅनिक अलर्ट: ' : 'CRITICAL PANIC ALERT: '}
              </span>
              <span className="font-semibold">
                {criticalItems
                  .map(
                    (c) =>
                      `${getDisplayTestName(c.testId, c.testName, useShortTestNames)} = ${c.result} ${c.unit}`
                  )
                  .join(' • ')}
              </span>
              {criticalContactLogs.length > 0 && (
                <span className="ml-2 px-2 py-0.5 bg-[#DCFCE7] text-[#166534] rounded-md text-sm font-bold inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {isMr
                      ? `कळवले (${criticalContactLogs.length})`
                      : `Notified (${criticalContactLogs.length})`}
                  </span>
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => setShowCriticalLogModal(true)}
              className="min-h-[40px] text-sm bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] px-3.5 py-1.5 rounded-lg font-bold tracking-wide cursor-pointer shadow-xs"
            >
              {isMr ? 'संपर्क नोंदवा (Log Call)' : 'Log Critical Contact'}
            </button>
          </div>
        </div>
      )}

      {/* Result Edit History Indicator */}
      {resultEditHistory.length > 0 && (
        <div className="bg-[#EFF6FF] border-b border-blue-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-sm text-[#1D4ED8] font-semibold">
          <span className="flex items-center gap-1.5">
            <History className="w-4 h-4" />
            <span>
              {isMr
                ? `मागील निकाल दुरुस्ती इतिहास (${resultEditHistory.length} नोंदी सुरक्षित)`
                : `Result Edit History (${resultEditHistory.length} audited change(s))`}
            </span>
          </span>
          <span className="font-mono text-sm text-[#17324D]">
            Last: {resultEditHistory[0].testName} ({resultEditHistory[0].oldValue || '—'} →{' '}
            {resultEditHistory[0].newValue || '—'})
          </span>
        </div>
      )}

      {/* Clinical Validation Warning Banners */}
      {cbcDiffValidation.warning && (
        <div
          className={`px-4 py-2.5 space-y-2 text-[15px] font-bold animate-in fade-in border-b-2 ${
            cbcDiffValidation.shouldBlockFinalization
              ? 'bg-[#FEE2E2] border-red-500 text-[#B91C1C]'
              : 'bg-[#FEF3C7] border-amber-300 text-[#92400E]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 ${
                  cbcDiffValidation.shouldBlockFinalization ? 'text-[#B91C1C] animate-pulse' : 'text-amber-700'
                }`}
              />
              <span>{cbcDiffValidation.warning}</span>
            </div>
            <span
              className={`text-sm bg-white px-2.5 py-1 rounded-lg border font-mono shrink-0 ${
                cbcDiffValidation.shouldBlockFinalization
                  ? 'text-[#B91C1C] border-red-400 font-black'
                  : 'text-[#92400E] border-amber-300'
              }`}
            >
              {isMr
                ? `DLC एकूण: ${cbcDiffValidation.totalPercentage}% (आवश्यक: 100%)`
                : `Differential Sum: ${cbcDiffValidation.totalPercentage}% (Required: 100%)`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
            <input
              type="text"
              value={dlcOverrideReason}
              onChange={(e) => setDlcOverrideReason(e.target.value)}
              placeholder={
                isMr
                  ? 'मंजूर क्लिनिकल टीप नोंदवा (उदा. NRBCs / Atypical cells) — तरीही सेव्ह/प्रिंटसाठी 100% आवश्यक'
                  : 'Document clinical note (e.g. NRBCs / atypical cells) — exact 100% still required to Save/Print'
              }
              className={`flex-1 min-w-[240px] px-3 py-1.5 bg-white border rounded-lg text-[#263746] ${
                cbcDiffValidation.shouldBlockFinalization ? 'border-red-400' : 'border-amber-400'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                if (!dlcOverrideReason.trim()) return;
                const diffIdx = results.findIndex((r) => {
                  const role = classifyCbcDiffRole(r);
                  return role === 'neut' || role === 'lymph5' || role === 'lymph3';
                });
                if (diffIdx >= 0) {
                  onUpdateResult(diffIdx, {
                    customNote: `DLC Note (${cbcDiffValidation.totalPercentage}%): ${dlcOverrideReason.trim()}`,
                  });
                  setAutoCalcToast(
                    isMr ? '✅ DLC क्लिनिकल टीप जतन झाली!' : '✅ DLC clinical note saved!'
                  );
                  setTimeout(() => setAutoCalcToast(null), 3000);
                }
              }}
              className={`px-3 py-1.5 text-white rounded-lg font-bold cursor-pointer ${
                cbcDiffValidation.shouldBlockFinalization
                  ? 'bg-[#B91C1C] hover:bg-red-800'
                  : 'bg-amber-700 hover:bg-amber-800'
              }`}
            >
              {isMr ? 'टीप जतन करा' : 'Save Note'}
            </button>
          </div>
        </div>
      )}

      {!bilirubinValidation.isValid && bilirubinValidation.warning && (
        <div className="bg-[#FEE2E2] border-b border-red-300 px-4 py-2.5 flex items-center gap-2 text-[15px] text-[#B91C1C] font-bold animate-in fade-in">
          <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0" />
          <span>{bilirubinValidation.warning}</span>
        </div>
      )}

      {results.length === 0 ? (
        <div className="p-10 text-center space-y-4">
          <Info className="w-10 h-10 mx-auto text-[#1D4ED8]" />
          <p className="font-bold text-[#17324D] text-lg">
            {isMr ? 'सध्या कोणतीही चाचणी निवडलेली नाही.' : 'No blood tests selected yet.'}
          </p>
          <p className="text-base text-[#4B5563] max-w-lg mx-auto">
            {isMr
              ? 'तुम्हाला फक्त २-३ चाचण्या द्यायच्या असतील तर वरील "+ नवीन टेस्ट" बटण दाबा किंवा टेस्ट पॅनेल्समधून निवडा.'
              : 'To print just 2-3 tests on a single page, click "+ Add Test" above or select from the test panels.'}
          </p>
          <button
            type="button"
            onClick={() => openQuickAddModal()}
            className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-base font-bold rounded-xl shadow-sm transition cursor-pointer"
          >
            <Plus className="w-5 h-5" />
            <span>{isMr ? 'पहिली चाचणी टाईप करा' : 'Type First Test'}</span>
          </button>
        </div>
      ) : (
        <div
          className={
            screenLayout === 'dual'
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 p-3 items-start'
              : ''
          }
        >
          <div
            className={
              screenLayout === 'dual'
                ? 'lg:col-span-8 max-h-[540px] overflow-y-auto border border-[#D4DEE6] rounded-xl'
                : ''
            }
          >
            {screenLayout === 'guided' && categoryGroups.length > 1 && (
              <div className="p-3 bg-[#F3F6F8] border-b border-[#D4DEE6] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center flex-wrap gap-2">
                  {categoryGroups.map((groupName, gIdx) => {
                    const groupTotal = results.filter((r) => r.category === groupName).length;
                    const groupFilled = results.filter(
                      (r) => r.category === groupName && r.result?.trim()
                    ).length;
                    const isActive =
                      gIdx === Math.min(guidedGroupIndex, categoryGroups.length - 1);
                    return (
                      <button
                        key={groupName}
                        type="button"
                        onClick={() => setGuidedGroupIndex(gIdx)}
                        className={`min-h-[42px] px-3 py-1.5 rounded-xl text-sm font-bold transition cursor-pointer flex items-center gap-2 ${
                          isActive
                            ? 'bg-[#0F766E] text-white shadow-xs'
                            : 'bg-white text-[#263746] border border-[#CBD5E1] hover:bg-slate-50'
                        }`}
                      >
                        <span>
                          {gIdx + 1}. {groupName}
                        </span>
                        <span
                          className={`text-sm font-mono px-1.5 py-0.5 rounded ${
                            isActive
                              ? 'bg-[#17324D] text-white'
                              : 'bg-[#F3F6F8] text-[#4B5563]'
                          }`}
                        >
                          {groupFilled}/{groupTotal}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={guidedGroupIndex <= 0}
                    onClick={() => setGuidedGroupIndex((prev) => Math.max(0, prev - 1))}
                    className="min-h-[42px] px-3.5 py-1.5 rounded-xl border border-[#CBD5E1] bg-white text-[#263746] text-sm font-bold disabled:opacity-40 cursor-pointer"
                  >
                    ← {isMr ? 'मागे' : 'Prev'}
                  </button>
                  <button
                    type="button"
                    disabled={guidedGroupIndex >= categoryGroups.length - 1}
                    onClick={() =>
                      setGuidedGroupIndex((prev) => Math.min(categoryGroups.length - 1, prev + 1))
                    }
                    className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold disabled:opacity-40 cursor-pointer"
                  >
                    {isMr ? 'पुढचा विभाग' : 'Next Group'} →
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F3F6F8] text-[#17324D] font-bold border-b border-[#CBD5E1] text-xs">
                    <th className="py-2 px-2 w-[104px] min-w-[96px] text-center">{isMr ? 'क्रम' : 'Seq'}</th>
                    <th className="py-2 px-2.5 min-w-[190px]">
                      {isMr ? 'चाचणीचे नाव (Test)' : 'Test Name'}
                    </th>
                    <th className="py-2 px-2.5 min-w-[275px]">
                      {isMr ? 'निकाल (Result) *' : 'Result *'}
                    </th>
                    <th className="py-2 px-2 min-w-[96px] w-[108px]">{isMr ? 'एकक' : 'Unit'}</th>
                    <th className="py-2 px-2 min-w-[225px]">
                      {isMr ? 'नॉर्मल रेंज (सर्वत्र अपडेट)' : 'Ref. Range'}
                    </th>
                    {showFeeCostCols && (
                      <>
                        <th className="py-2 px-2 min-w-[82px] text-right">{isMr ? 'शुल्क' : 'Fee'}</th>
                        <th
                          className="py-2 px-2 min-w-[82px] text-right text-[#92400E] bg-[#FEF3C7]/60"
                          title={isMr ? 'या चाचणीचा रिएजंट/लॅब खर्च (Cost)' : 'Test reagent cost'}
                        >
                          {isMr ? 'खर्च' : 'Cost'}
                        </th>
                      </>
                    )}
                    <th className="py-2 px-1.5 w-10 min-w-[40px] text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF2]">
                  {results.map((item, index) => {
                    if (
                      screenLayout === 'guided' &&
                      categoryGroups.length > 1 &&
                      item.category !== activeGuidedCategory
                    ) {
                      return null;
                    }

                    return (
                      <React.Fragment key={item.testId + index}>
                        {viewLayout === 'grouped' &&
                          (index === 0 || results[index - 1].category !== item.category) && (
                            <tr className="bg-[#E9EEF2] text-[#17324D] font-extrabold border-y border-[#D4DEE6]">
                              <td colSpan={showFeeCostCols ? 8 : 6} className="py-1.5 px-3 text-sm font-['Mukta']">
                                <div className="flex items-center justify-between">
                                  <span className="flex items-center gap-2 text-[#17324D]">
                                    <span className="w-2 h-2 rounded-full bg-[#0F766E]"></span>
                                    <span>{item.category}</span>
                                  </span>
                                  <span className="text-xs text-[#263746] font-bold bg-white px-2 py-0.5 rounded border border-[#D4DEE6]">
                                    {results.filter((r) => r.category === item.category).length}{' '}
                                    {isMr ? 'चाचण्या' : 'tests'}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}

                        {viewLayout === 'grouped' &&
                          (() => {
                            const curSub = getHematologySubSectionHeading(
                              item.testId,
                              item.testName,
                              item.category
                            );
                            const prevSameCat =
                              index > 0 && results[index - 1].category === item.category;
                            const prevSub = prevSameCat
                              ? getHematologySubSectionHeading(
                                  results[index - 1].testId,
                                  results[index - 1].testName,
                                  results[index - 1].category
                                )
                              : null;
                            if (!curSub || curSub === prevSub) return null;
                            return (
                              <tr className="bg-[#F8FAFC] border-y border-[#E2E8F0]">
                                <td
                                  colSpan={showFeeCostCols ? 8 : 6}
                                  className="py-1 px-4 text-xs font-extrabold uppercase tracking-wider text-[#0F766E]"
                                >
                                  {curSub}
                                </td>
                              </tr>
                            );
                          })()}

                        <tr
                          className={`hover:bg-[#F3F6F8]/80 transition focus-within:bg-[#FFFBEB] focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#D97706] ${
                            item.status === 'high' || item.status === 'critical'
                              ? 'bg-[#FEE2E2]/35'
                              : item.status === 'low'
                              ? 'bg-[#EFF6FF]/45'
                              : ''
                          } ${viewLayout === 'excel' ? 'border-b border-[#CBD5E1]' : ''}`}
                        >
                          {/* Sequence (Compact Horizontal) */}
                          <td className="py-1 px-1 text-center align-middle">
                            <div className="flex items-center justify-center gap-0.5">
                              <div className="flex flex-col gap-0.5">
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() => handleMoveUp(index)}
                                  disabled={index === 0}
                                  className={`p-0.5 rounded transition cursor-pointer ${
                                    index === 0
                                      ? 'opacity-25 cursor-not-allowed text-[#4B5563]'
                                      : 'bg-[#F3F6F8] hover:bg-[#0F766E] hover:text-white text-[#263746] border border-[#CBD5E1]'
                                  }`}
                                  title={isMr ? 'ही टेस्ट वर घ्या (Move Up)' : 'Move Up'}
                                >
                                  <ArrowUp className="w-2.5 h-2.5" />
                                </button>
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() => handleMoveDown(index)}
                                  disabled={index === results.length - 1}
                                  className={`p-0.5 rounded transition cursor-pointer ${
                                    index === results.length - 1
                                      ? 'opacity-25 cursor-not-allowed text-[#4B5563]'
                                      : 'bg-[#F3F6F8] hover:bg-[#0F766E] hover:text-white text-[#263746] border border-[#CBD5E1]'
                                  }`}
                                  title={isMr ? 'ही टेस्ट खाली घ्या (Move Down)' : 'Move Down'}
                                >
                                  <ArrowDown className="w-2.5 h-2.5" />
                                </button>
                              </div>

                              <input
                                type="number"
                                tabIndex={-1}
                                min={1}
                                max={results.length}
                                defaultValue={index + 1}
                                key={`seq-${index}-${item.testId}`}
                                onBlur={(e) => {
                                  const val = parseInt(e.target.value, 10);
                                  if (
                                    !isNaN(val) &&
                                    val >= 1 &&
                                    val <= results.length &&
                                    val !== index + 1
                                  ) {
                                    handleMoveToPosition(index, val);
                                  } else {
                                    e.target.value = String(index + 1);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                className="pl-compact-input w-8 h-7 text-center font-mono font-bold text-xs py-0 px-0.5 bg-[#F3F6F8] hover:bg-white focus:bg-white border border-[#CBD5E1] focus:border-[#1D4ED8] rounded text-[#263746]"
                                title={
                                  isMr
                                    ? 'क्रम नंबर बदलून Enter दाबा'
                                    : 'Edit sequence number and press Enter'
                                }
                              />
                              <input
                                type="checkbox"
                                tabIndex={-1}
                                checked={item.printIncluded !== false}
                                onChange={(e) =>
                                  onUpdateResult(index, { printIncluded: e.target.checked })
                                }
                                title={isMr ? 'रिपोर्ट प्रिंटमध्ये समाविष्ट करा' : 'Include row in Print / PDF'}
                                className="w-3.5 h-3.5 accent-[#0F766E] rounded cursor-pointer ml-0.5"
                              />
                            </div>
                          </td>

                          {/* Test Name (Inline Popover Editor + Global Sync) */}
                          <td className="py-1 px-1.5 align-middle">
                            <InlineTestNameEditor
                              displayName={getDisplayTestName(
                                item.testId,
                                item.testName,
                                useShortTestNames
                              )}
                              fullName={item.testName}
                              marathiName={item.marathiName || item.testName}
                              isMr={isMr}
                              onSave={(newName, newMarathiName) => {
                                const capped = capitalizeProperly(newName);
                                const cappedMr = newMarathiName || capped;
                                onUpdateResult(index, {
                                  testName: capped,
                                  marathiName: cappedMr,
                                });
                                if (onSyncParameterTestName) {
                                  onSyncParameterTestName(
                                    item.testId,
                                    item.testName,
                                    capped,
                                    cappedMr
                                  );
                                }
                              }}
                            />
                            <div className="text-[10px] text-[#64748B] pl-1 flex items-center flex-wrap gap-1.5 leading-none mt-0.5">
                              <span className="text-[#64748B] font-medium truncate max-w-[165px]">{item.category}</span>
                              {item.printIncluded === false && (
                                <span className="px-1.5 py-0 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                                  {isMr ? 'वगळले' : 'Hidden'}
                                </span>
                              )}

                              {item.isOutsourced ? (
                                <div className="flex items-center flex-wrap gap-1.5 bg-[#FEF3C7] text-[#92400E] px-2 py-1.5 rounded-lg border border-amber-300 text-sm font-bold">
                                  <span>OUTSOURCE:</span>
                                  <input
                                    type="text"
                                    placeholder={isMr ? 'लॅब नाव' : 'Lab Name'}
                                    value={item.externalLabName || ''}
                                    onChange={(e) =>
                                      onUpdateResult(index, {
                                        externalLabName: normalizeLiveInput(e.target.value),
                                      })
                                    }
                                    onBlur={() =>
                                      onUpdateResult(index, {
                                        externalLabName: capitalizeProperly(
                                          item.externalLabName || ''
                                        ),
                                      })
                                    }
                                    className="w-32 min-h-[36px] px-2 bg-white rounded border border-amber-300 text-sm text-[#263746]"
                                  />
                                  <span>₹</span>
                                  <input
                                    type="number"
                                    placeholder="0"
                                    value={item.externalLabCharge ?? ''}
                                    onChange={(e) =>
                                      onUpdateResult(index, {
                                        externalLabCharge: Number(e.target.value) || 0,
                                      })
                                    }
                                    className="w-20 min-h-[36px] px-2 bg-white rounded border border-amber-300 text-sm font-mono text-[#263746]"
                                    title={isMr ? 'बाहेरील लॅबचा खर्च' : 'Outsource cost'}
                                  />
                                  <select
                                    value={item.outsourceStatus || 'Sent / Expected'}
                                    onChange={(e) =>
                                      onUpdateResult(index, {
                                        outsourceStatus: e.target.value as
                                          | 'Sent / Expected'
                                          | 'Received',
                                      })
                                    }
                                    className="min-h-[36px] px-2 bg-white rounded border border-amber-300 text-sm font-bold text-[#263746]"
                                  >
                                    <option value="Sent / Expected">Expected</option>
                                    <option value="Received">Received ✓</option>
                                  </select>
                                  <DateInputDMY
                                    value={item.outsourceExpectedDate || ''}
                                    onChange={(iso) =>
                                      onUpdateResult(index, {
                                        outsourceExpectedDate: iso,
                                      })
                                    }
                                    title={isMr ? 'अपेक्षित तारीख (DD-MM-YYYY)' : 'Expected Date (DD-MM-YYYY)'}
                                    language={language}
                                    compact={true}
                                    allowClear={true}
                                    className="w-36 border-amber-300"
                                  />
                                  <input
                                    type="text"
                                    placeholder={isMr ? 'रिपोर्ट नं/टीप' : 'Ref/Note'}
                                    value={item.outsourceAttachmentNote || ''}
                                    onChange={(e) =>
                                      onUpdateResult(index, {
                                        outsourceAttachmentNote: e.target.value,
                                      })
                                    }
                                    className="w-28 min-h-[36px] px-2 bg-white rounded border border-amber-300 text-sm text-[#263746]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => onUpdateResult(index, { isOutsourced: false })}
                                    className="min-h-[36px] px-2 text-[#B91C1C] hover:bg-red-100 rounded cursor-pointer font-bold"
                                    title={isMr ? 'आउटसोर्स रद्द करा' : 'Cancel outsource'}
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  onClick={() =>
                                    onUpdateResult(index, {
                                      isOutsourced: true,
                                      externalLabName: 'External Lab',
                                      externalLabCharge: 0,
                                      outsourceStatus: 'Sent / Expected',
                                      outsourceSentDate: new Date().toISOString().slice(0, 10),
                                    })
                                  }
                                  className="text-[11px] text-[#1D4ED8] hover:text-[#17324D] font-semibold cursor-pointer underline hover:no-underline"
                                  title={
                                    isMr
                                      ? 'ही टेस्ट बाहेरील लॅबकडे पाठवली असल्यास आउटसोर्स म्हणून चिन्हांकित करा'
                                      : 'Mark as Outsource Test'
                                  }
                                >
                                  + {isMr ? 'आउटसोर्स' : 'Outsource'}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Result Input */}
                          <td className="py-0.5 px-1.5 align-middle">
                            {(() => {
                              const master = masterMap.get(item.testId);
                              const fieldType =
                                item.fieldType ||
                                getParameterFieldType(master, item.testName, item.category);
                              const resolvedRange =
                                item.normalRangeBlank || master?.normalRangeBlank
                                  ? ''
                                  : getGenderFilteredNormalRange(
                                      item.normalRange,
                                      patientGender,
                                      patientAgeYears,
                                      master
                                    );
                              const usesComma = rangeUsesCommaFormatting(resolvedRange);
                              const masterCustomOpts = master?.dropdownOptionsCustomized
                                ? Array.isArray(master.dropdownOptions)
                                  ? master.dropdownOptions
                                  : []
                                : item.dropdownOptions && item.dropdownOptions.length > 0
                                ? item.dropdownOptions
                                : getParameterDropdownOptions(master, item.testName);
                              const numericCustomOpts =
                                master?.dropdownOptionsCustomized
                                  ? Array.isArray(master.dropdownOptions)
                                    ? master.dropdownOptions
                                    : []
                                  : Array.isArray(item.dropdownOptions)
                                  ? item.dropdownOptions
                                  : [];
                              const persistOptionsForRow = (nextOpts: string[]) => {
                                onUpdateResult(index, { dropdownOptions: nextOpts });
                                if (onSaveParameterOptions) {
                                  onSaveParameterOptions(item.testId, item.testName, nextOpts);
                                }
                              };
                              const rowDefaultResult = String(
                                master?.defaultResult ?? master?.defaultAutofillValue ?? ''
                              ).trim();
                              const persistDefaultForRow = onSaveParameterDefaultResult
                                ? (nextDefault: string) => {
                                    onSaveParameterDefaultResult(item.testId, item.testName, nextDefault);
                                  }
                                : undefined;
                              const prevResult =
                                patientIdOrName && savedReports
                                  ? findPreviousResultForParameter(
                                      patientIdOrName,
                                      item.testId,
                                      item.testName,
                                      currentReportId || '',
                                      savedReports
                                    )
                                  : null;

                              const displayedNumericValue = usesComma
                                ? formatIndianCommaString(item.result)
                                : item.result;

                              return (
                                <div className="space-y-0.5">
                                  {(fieldType === 'Numeric' || fieldType === 'Calculated') && (
                                    <div className="space-y-0.5">
                                      <div className="flex items-center flex-nowrap gap-1.5">
                                        <InlineOptionCombobox
                                          id={`result-input-${index}`}
                                          value={displayedNumericValue}
                                          options={numericCustomOpts}
                                          defaultResult={rowDefaultResult}
                                          onSaveDefaultResult={persistDefaultForRow}
                                          isNumeric={true}
                                          inputMode="decimal"
                                          isMr={isMr}
                                          autoOpenOnFocus={numericCustomOpts.length > 0}
                                          onFocusScroll={scrollFieldIntoCenterView}
                                          onAdvanceNext={() => {
                                            if (focusStepInput(index, 1)) return true;
                                            const saveBtn =
                                              document.getElementById('bottom-save-button') ||
                                              document.getElementById('fast-save-button');
                                            if (saveBtn) {
                                              saveBtn.focus();
                                              return true;
                                            }
                                            return false;
                                          }}
                                          onAdvancePrev={() => focusStepInput(index, -1)}
                                          onSelectOption={(picked) => applyQuickResult(index, picked)}
                                          onUpdateOptions={persistOptionsForRow}
                                          onChange={(rawVal) => {
                                            const stripped = rawVal.replace(/,/g, '');
                                            const allowNeg = Boolean(master?.allowNegativeValue);
                                            const regex = allowNeg ? /^-?\d*\.?\d*$/ : /^\d*\.?\d*$/;
                                            if (!regex.test(stripped)) {
                                              if (stripped.includes('-') && !allowNeg) {
                                                setRowValidationErrors((prev) => ({
                                                  ...prev,
                                                  [index]: isMr
                                                    ? 'ऋण (-) मूल्य या चाचणीसाठी अनुमत नाही.'
                                                    : 'Negative value is not allowed for this test.',
                                                }));
                                              }
                                              return;
                                            }
                                            if (
                                              stripped !== '' &&
                                              stripped !== '-' &&
                                              !stripped.endsWith('.')
                                            ) {
                                              const check = validateNumericInputValue(stripped, master);
                                              if (!check.isValid) {
                                                setRowValidationErrors((prev) => ({
                                                  ...prev,
                                                  [index]: check.error || 'Invalid numeric value',
                                                }));
                                                return;
                                              }
                                            }
                                            setRowValidationErrors((prev) => {
                                              if (!(index in prev)) return prev;
                                              const next = { ...prev };
                                              delete next[index];
                                              return next;
                                            });
                                            handleResultChange(index, stripped);
                                          }}
                                          placeholder={
                                            fieldType === 'Calculated'
                                              ? isMr
                                                ? 'ऑटो / अंक'
                                                : 'Auto'
                                              : '0.00'
                                          }
                                          rightAdornment={
                                            fieldType === 'Calculated' ? (
                                              <Calculator
                                                className="w-3 h-3 text-[#1D4ED8]"
                                                aria-hidden="true"
                                              />
                                            ) : undefined
                                          }
                                          inputClassName={`pl-compact-input scroll-my-24 w-36 min-w-[136px] h-8 pl-2.5 py-0.5 rounded-md text-xs sm:text-sm font-mono font-bold transition border focus:outline-none focus:ring-2 focus:ring-[#D97706] focus:border-[#D97706] ${
                                            item.status === 'high'
                                              ? 'border-red-400 bg-[#FEE2E2] text-[#B91C1C]'
                                              : item.status === 'low'
                                              ? 'border-blue-400 bg-[#EFF6FF] text-[#1D4ED8]'
                                              : item.status === 'critical'
                                              ? 'border-[#B91C1C] bg-[#FEE2E2] text-[#B91C1C] ring-2 ring-red-400'
                                              : fieldType === 'Calculated'
                                              ? 'border-blue-300 bg-[#EFF6FF]/70 text-[#17324D]'
                                              : 'border-[#CBD5E1] bg-white text-[#263746]'
                                          }`}
                                          title={
                                            fieldType === 'Calculated'
                                              ? isMr
                                                ? 'आपोआप मोजले जाते किंवा थेट टाइप करा'
                                                : 'Auto-calculated or type directly'
                                              : isMr
                                              ? 'संख्यात्मक निकाल टाका (▾ मधून पर्याय जोडता येतील)'
                                              : 'Enter numeric value (click ▾ to add custom options)'
                                          }
                                        />
                                        {renderStatusBadge(item.status)}
                                        {(() => {
                                          const diffRole = classifyCbcDiffRole(item);
                                          if (!diffRole) return null;
                                          const rawNum = parseFloat((item.result || '').replace(/,/g, ''));
                                          const isEosNegative = diffRole === 'eos' && !isNaN(rawNum) && rawNum < 0;
                                          const isEosHigh = diffRole === 'eos' && !isNaN(rawNum) && rawNum > (master?.maxNormal ?? 6);
                                          const showDlcLockFlag = cbcDiffValidation.shouldBlockFinalization;
                                          if (!isEosNegative && !isEosHigh && !showDlcLockFlag) return null;
                                          return (
                                            <span
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FEE2E2] text-[#B91C1C] border border-red-400 text-[10px] font-black whitespace-nowrap shrink-0"
                                              title={cbcDiffValidation.warning || ''}
                                            >
                                              <AlertTriangle className="w-3 h-3 shrink-0" />
                                              {isEosNegative
                                                ? isMr
                                                  ? `ऋण! (${item.result}%)`
                                                  : `Neg! (${item.result}%)`
                                                : showDlcLockFlag
                                                ? `DLC ${cbcDiffValidation.totalPercentage}% ≠ 100%`
                                                : isMr
                                                ? `Eos उच्च (>6%)`
                                                : `Eos High (>6%)`}
                                            </span>
                                          );
                                        })()}
                                      </div>
                                      {rowValidationErrors[index] && (
                                        <div className="text-[11px] font-bold text-[#B91C1C]">
                                          ⚠️ {rowValidationErrors[index]}
                                        </div>
                                      )}
                                      {item.calculationWarning && (
                                        <div className="text-[11px] text-[#B91C1C] font-bold flex flex-wrap items-center gap-1.5">
                                          <span className="inline-flex items-center gap-1">
                                            <AlertTriangle className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                                            <span>{item.calculationWarning}</span>
                                          </span>
                                          {(item.testId === 'coag-inr' ||
                                            item.testId === 'coag-pt-ratio' ||
                                            item.testId === 'coag-pt-index') &&
                                            (!results.some((r) => r.testId === 'coag-pt-control') ||
                                              !results.some((r) => r.testId === 'coag-isi')) && (
                                              <button
                                                type="button"
                                                onClick={handleAddMissingCoagInputs}
                                                className="px-2 py-0.5 rounded bg-[#1D4ED8] hover:bg-blue-800 text-white text-[10px] font-bold cursor-pointer whitespace-nowrap"
                                              >
                                                {isMr ? '+ PT Control & ISI जोडा' : '+ Add PT Control & ISI'}
                                              </button>
                                            )}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {(fieldType === 'Dropdown' || fieldType === 'Positive/Negative') && (
                                    <div className="flex items-center flex-wrap gap-1.5">
                                      <InlineOptionCombobox
                                        id={`result-input-${index}`}
                                        value={item.result}
                                        options={masterCustomOpts}
                                        defaultResult={rowDefaultResult}
                                        onSaveDefaultResult={persistDefaultForRow}
                                        isMr={isMr}
                                        autoOpenOnFocus={true}
                                        onFocusScroll={scrollFieldIntoCenterView}
                                        onAdvanceNext={() => {
                                          if (focusStepInput(index, 1)) return true;
                                          const saveBtn =
                                            document.getElementById('bottom-save-button') ||
                                            document.getElementById('fast-save-button');
                                          if (saveBtn) {
                                            saveBtn.focus();
                                            return true;
                                          }
                                          return false;
                                        }}
                                        onAdvancePrev={() => focusStepInput(index, -1)}
                                        onChange={(val) =>
                                          handleResultChange(index, normalizeLiveInput(val))
                                        }
                                        onSelectOption={(opt) => applyQuickResult(index, opt)}
                                        onUpdateOptions={persistOptionsForRow}
                                        placeholder={isMr ? 'पर्याय निवडा / टाईप करा' : 'Select or type...'}
                                        inputClassName={`pl-compact-input scroll-my-24 w-full min-w-[235px] max-w-[380px] min-h-[32px] pl-2.5 py-1 rounded-md text-xs sm:text-sm font-bold transition border focus:outline-none focus:ring-2 focus:ring-[#D97706] focus:border-[#D97706] bg-white ${
                                          item.result
                                            ? 'text-[#166534] border-[#86EFAC]'
                                            : 'text-[#4B5563] border-[#CBD5E1]'
                                        }`}
                                        title={
                                          isMr
                                            ? 'यादी आपोआप उघडेल; ↑/↓ ने निवडा, Enter ने पुढे जा किंवा आतच Add/Edit/Delete करा'
                                            : 'List auto-opens on focus; ↑/↓ + Enter to pick, or edit/add/delete right inside'
                                        }
                                      />
                                      {renderStatusBadge(item.status)}
                                    </div>
                                  )}

                                  {fieldType === 'TextArea' && (
                                    <div className="space-y-1">
                                      <div className="flex items-start gap-1.5">
                                        <textarea
                                          id={`result-input-${index}`}
                                          rows={2}
                                          value={item.result}
                                          onFocus={(e) => scrollFieldIntoCenterView(e.currentTarget)}
                                          onChange={(e) =>
                                            handleResultChange(
                                              index,
                                              normalizeLiveInput(e.target.value)
                                            )
                                          }
                                          onBlur={() =>
                                            handleResultChange(
                                              index,
                                              normalizeLiveInput(item.result || '')
                                            )
                                          }
                                          placeholder={
                                            isMr
                                              ? 'मायक्रोस्कोपी / स्मिअर नोंदी टाका किंवा टेम्पलेट निवडा...'
                                              : 'Enter observations or select Templates...'
                                          }
                                          className="scroll-my-24 w-full max-w-md min-h-[48px] px-2 py-1 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#263746] font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E] leading-snug"
                                        />
                                        <div className="flex flex-col gap-1 shrink-0">
                                          <button
                                            type="button"
                                            tabIndex={-1}
                                            onClick={() => setTemplateModalTestIndex(index)}
                                            className="px-2 py-1 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-blue-300 rounded text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                            title={
                                              isMr
                                                ? 'मानक क्लिनिकल टेम्पलेट निवडा'
                                                : 'Select clinical template'
                                            }
                                          >
                                            <FileCode className="w-3 h-3" />
                                            <span>{isMr ? 'टेम्पलेट' : 'Templates'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            tabIndex={-1}
                                            onClick={() => setExpandedTextTestIndex(index)}
                                            className="px-2 py-1 bg-[#F3F6F8] hover:bg-[#E9EEF2] text-[#17324D] border border-[#CBD5E1] rounded text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                                            title={
                                              isMr
                                                ? 'पूर्ण मजकूर पहा व संपादित करा'
                                                : 'View / Edit Full Text'
                                            }
                                          >
                                            <Maximize2 className="w-3 h-3" />
                                            <span>{isMr ? 'मोठे' : 'Expand'}</span>
                                          </button>
                                        </div>
                                      </div>
                                      <SpellingAssistBar
                                        value={item.result}
                                        onApply={(fixed) => handleResultChange(index, fixed)}
                                        language={language}
                                        compact
                                      />
                                    </div>
                                  )}

                                  {fieldType === 'Text' && (
                                    <div className="space-y-0.5">
                                      <div className="flex items-center flex-wrap gap-1.5">
                                        <InlineOptionCombobox
                                          id={`result-input-${index}`}
                                          value={item.result}
                                          options={masterCustomOpts}
                                          defaultResult={rowDefaultResult}
                                          onSaveDefaultResult={persistDefaultForRow}
                                          isMr={isMr}
                                          autoOpenOnFocus={masterCustomOpts.length > 0}
                                          onFocusScroll={scrollFieldIntoCenterView}
                                          onAdvanceNext={() => {
                                            if (focusStepInput(index, 1)) return true;
                                            const saveBtn =
                                              document.getElementById('bottom-save-button') ||
                                              document.getElementById('fast-save-button');
                                            if (saveBtn) {
                                              saveBtn.focus();
                                              return true;
                                            }
                                            return false;
                                          }}
                                          onAdvancePrev={() => focusStepInput(index, -1)}
                                          onChange={(val) =>
                                            handleResultChange(index, normalizeLiveInput(val))
                                          }
                                          onSelectOption={(opt) => applyQuickResult(index, opt)}
                                          onUpdateOptions={persistOptionsForRow}
                                          placeholder="e.g. 1-2 /HPF, Absent"
                                          inputClassName="pl-compact-input scroll-my-24 w-full min-w-[225px] max-w-[360px] min-h-[32px] pl-2.5 py-1 rounded-md text-xs sm:text-sm font-mono font-bold bg-white border border-[#CBD5E1] focus:outline-none focus:ring-2 focus:ring-[#D97706] focus:border-[#D97706] text-[#263746]"
                                        />
                                        {renderStatusBadge(item.status)}
                                      </div>
                                      <SpellingAssistBar
                                        value={item.result}
                                        onApply={(fixed) => handleResultChange(index, fixed)}
                                        language={language}
                                        compact
                                      />
                                    </div>
                                  )}

                                  {prevResult && (
                                    <div className="inline-flex items-center gap-1.5 text-[10px] text-[#4B5563] font-mono bg-[#F3F6F8] px-1.5 py-0.5 rounded border border-[#E2E8F0] leading-none">
                                      <History className="w-3 h-3 text-[#64748B]" />
                                      <span>
                                        {isMr ? 'मागील:' : 'Prev:'}{' '}
                                        <strong className="text-[#17324D] font-bold">
                                          {formatResultMatchingRange(prevResult.value, resolvedRange)}
                                        </strong>{' '}
                                        ({prevResult.date})
                                      </span>
                                      <button
                                        type="button"
                                        tabIndex={-1}
                                        onClick={() => copyPreviousResult(index, prevResult.value)}
                                        className="text-[10px] text-[#1D4ED8] hover:text-[#17324D] font-bold cursor-pointer inline-flex items-center gap-0.5 bg-white px-1 py-0.5 rounded border border-blue-200"
                                        title={isMr ? 'मागील निकाल कॉपी करा' : 'Copy previous result'}
                                      >
                                        <Copy className="w-2.5 h-2.5" />
                                        <span>{isMr ? 'कॉपी' : 'Copy'}</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* Unit (Inline Popover Editor + Custom List + Global Sync) */}
                          <td className="py-0.5 px-1 align-middle text-[#263746] font-mono text-xs">
                            <InlineUnitEditor
                              value={item.unit}
                              testName={getDisplayTestName(
                                item.testId,
                                item.testName,
                                useShortTestNames
                              )}
                              isMr={isMr}
                              onSave={(newUnit) => {
                                onUpdateResult(index, { unit: newUnit });
                                if (onSyncParameterUnit) {
                                  onSyncParameterUnit(item.testId, item.testName, newUnit);
                                }
                              }}
                            />
                          </td>

                          {/* Normal Range (Inline Male/Female/Child/General Editor + Global Sync + Blank Allowed) */}
                          <td className="py-0.5 px-1 align-middle">
                            {(() => {
                              const master = masterMap.get(item.testId);
                              const isIntentionallyBlank = Boolean(
                                item.normalRangeBlank || master?.normalRangeBlank
                              );
                              const resolvedDisplayRange = isIntentionallyBlank
                                ? ''
                                : getGenderFilteredNormalRange(
                                    item.normalRange,
                                    patientGender,
                                    patientAgeYears,
                                    master
                                  );
                              const rangeConfigured = isParameterRangeConfigured(
                                master,
                                patientGender,
                                patientAgeYears
                              );
                              const missingConfig =
                                !isIntentionallyBlank &&
                                !rangeConfigured &&
                                (!resolvedDisplayRange ||
                                  !resolvedDisplayRange.trim() ||
                                  resolvedDisplayRange.trim() === '-');

                              return (
                                <InlineRefRangeEditor
                                  displayValue={resolvedDisplayRange}
                                  testName={getDisplayTestName(
                                    item.testId,
                                    item.testName,
                                    useShortTestNames
                                  )}
                                  master={master}
                                  isBlank={isIntentionallyBlank}
                                  missingConfig={missingConfig}
                                  isMr={isMr}
                                  onSave={(payload) => {
                                    if (onSyncParameterRangeMulti) {
                                      onSyncParameterRangeMulti(
                                        item.testId,
                                        item.testName,
                                        payload
                                      );
                                    } else if (onSyncParameterRange) {
                                      const picked =
                                        payload.isBlank
                                          ? ''
                                          : (patientGender === 'Female' && payload.femaleRange) ||
                                            (patientGender === 'Male' && payload.maleRange) ||
                                            payload.generalRange ||
                                            payload.maleRange ||
                                            payload.femaleRange ||
                                            payload.childrenRange;
                                      onSyncParameterRange(
                                        item.testId,
                                        item.testName,
                                        picked,
                                        payload.isBlank
                                      );
                                    } else {
                                      const picked =
                                        payload.isBlank
                                          ? ''
                                          : payload.generalRange ||
                                            payload.maleRange ||
                                            payload.femaleRange ||
                                            payload.childrenRange;
                                      onUpdateResult(index, {
                                        normalRange: picked,
                                        normalRangeBlank: payload.isBlank,
                                      });
                                    }
                                  }}
                                />
                              );
                            })()}
                          </td>

                          {/* Fee & Cost (Hidden by default; toggled via header button) */}
                          {showFeeCostCols && (
                            <>
                              <td className="py-0.5 px-1 text-right align-middle">
                                <div className="flex items-center justify-end gap-0.5">
                                  <span className="text-[#4B5563] text-xs font-bold">₹</span>
                                  <input
                                    type="number"
                                    tabIndex={-1}
                                    value={item.fee}
                                    onChange={(e) =>
                                      onUpdateResult(index, { fee: parseFloat(e.target.value) || 0 })
                                    }
                                    className="pl-compact-input w-14 h-7 px-1 py-0.5 text-right text-xs bg-transparent border border-dashed border-[#CBD5E1] focus:border-[#1D4ED8] focus:bg-white rounded font-mono font-bold text-[#263746]"
                                    title={isMr ? 'रुग्णाकडून आकारायचे शुल्क (Fee)' : 'Patient Fee'}
                                  />
                                </div>
                              </td>

                              <td className="py-0.5 px-1 text-right bg-[#FEF3C7]/35 align-middle">
                                <div className="flex items-center justify-end gap-0.5">
                                  <span className="text-[#92400E] text-xs font-bold">₹</span>
                                  <input
                                    type="number"
                                    tabIndex={-1}
                                    min="0"
                                    value={item.cost ?? 0}
                                    onChange={(e) =>
                                      onUpdateResult(index, { cost: parseFloat(e.target.value) || 0 })
                                    }
                                    placeholder="0"
                                    className="pl-compact-input w-14 h-7 px-1 py-0.5 text-right text-xs bg-white/80 border border-dashed border-amber-400 focus:border-[#1D4ED8] rounded font-mono font-bold text-[#92400E]"
                                    title={
                                      isMr
                                        ? 'या चाचणीचा रिएजंट/लॅब खर्च (Cost)'
                                        : 'Test reagent/material cost'
                                    }
                                  />
                                </div>
                              </td>
                            </>
                          )}

                          {/* Delete */}
                          <td className="py-1 px-1 text-center align-middle">
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() => onRemoveResult(index)}
                              title={
                                isMr
                                  ? `ही चाचणी हटवा (शुल्क ₹${item.fee} वजा होईल)`
                                  : `Remove test (Fee ₹${item.fee} auto deducted)`
                              }
                              className="w-7 h-7 inline-flex items-center justify-center p-1 text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEE2E2] rounded transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-[#F3F6F8] border-t border-[#CBD5E1] font-bold text-xs text-[#17324D]">
                    <td colSpan={showFeeCostCols ? 5 : 4} className="py-1.5 px-2 text-right">
                      <span className="text-[#4B5563] font-semibold mr-2">
                        {isMr ? `एकूण चाचण्या: ${results.length}` : `Total: ${results.length} tests`}
                      </span>
                      <span>{isMr ? 'एकूण शुल्क:' : 'Gross Fee:'}</span>
                    </td>
                    {showFeeCostCols ? (
                      <>
                        <td className="py-1.5 px-1.5 text-right font-mono font-extrabold text-[#17324D]">
                          ₹{totalFees}
                        </td>
                        <td
                          className="py-1.5 px-1.5 text-right font-mono font-extrabold text-[#92400E] bg-[#FEF3C7]/60"
                          title={
                            isMr ? 'सर्व चाचण्यांचा एकूण रिएजंट/लॅब खर्च (Cost)' : 'Total Test Cost'
                          }
                        >
                          ₹{totalCosts}
                        </td>
                      </>
                    ) : (
                      <td className="py-1.5 px-1.5 text-left font-mono font-extrabold text-[#166534]">
                        ₹{totalFees}
                      </td>
                    )}
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Dual Layout Right Sidebar: Entry Progress & Flag Monitor */}
          {screenLayout === 'dual' && (
            <div className="lg:col-span-4 max-h-[540px] overflow-y-auto p-3.5 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6] space-y-3 text-[15px]">
              <div className="flex items-center justify-between border-b border-[#D4DEE6] pb-2">
                <span className="font-bold text-[#17324D] text-base">
                  {isMr ? 'निकाल प्रगती व फ्लॅग अलर्ट्स' : 'Entry Progress & Flag Monitor'}
                </span>
                <span className="font-mono font-bold text-[#166534] bg-[#DCFCE7] px-2.5 py-0.5 rounded-lg">
                  {filledCount}/{results.length}
                </span>
              </div>

              <div className="space-y-1.5">
                {categoryGroups.map((cat) => {
                  const catTests = results.filter((r) => r.category === cat);
                  const catFilled = catTests.filter((r) => r.result?.trim()).length;
                  return (
                    <div
                      key={cat}
                      className="bg-white p-2.5 rounded-lg border border-[#D4DEE6] flex items-center justify-between gap-2"
                    >
                      <span className="font-semibold text-[#263746] truncate">{cat}</span>
                      <span
                        className={`text-sm font-mono font-bold px-2 py-0.5 rounded ${
                          catFilled === catTests.length
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                        }`}
                      >
                        {catFilled}/{catTests.length}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 pt-2 border-t border-[#D4DEE6]">
                <div className="text-[15px] font-bold text-[#17324D]">
                  {isMr
                    ? 'असामान्य / फ्लॅग नोंदी (HIGH / LOW / CRITICAL):'
                    : 'Flagged Readings:'}
                </div>
                {results.filter(
                  (r) => r.status === 'high' || r.status === 'low' || r.status === 'critical'
                ).length === 0 ? (
                  <p className="text-sm text-[#4B5563]">
                    {isMr
                      ? 'सध्या सर्व भरलेले निकाल नॉर्मल श्रेणीत आहेत.'
                      : 'All entered values are within normal limits.'}
                  </p>
                ) : (
                  results.map((r, rIdx) => {
                    if (
                      r.status !== 'high' &&
                      r.status !== 'low' &&
                      r.status !== 'critical'
                    ) {
                      return null;
                    }
                    return (
                      <button
                        key={r.testId + rIdx}
                        type="button"
                        tabIndex={-1}
                        onClick={() => document.getElementById(`result-input-${rIdx}`)?.focus()}
                        className="w-full min-h-[42px] text-left p-2.5 rounded-lg bg-white border border-red-300 hover:bg-[#FEE2E2]/40 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="font-bold text-[#263746] truncate">
                          {getDisplayTestName(r.testId, r.testName, useShortTestNames)}
                        </span>
                        <span className="font-mono font-bold text-[#B91C1C] shrink-0 text-sm">
                          {r.result} ({r.status.toUpperCase()})
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Full Clinical Observation Editor Modal */}
      {expandedTextTestIndex !== null && results[expandedTextTestIndex] && (
        <div
          onClick={() => setExpandedTextTestIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-['Mukta']">
                  {isMr
                    ? 'संपूर्ण क्लिनिकल निरीक्षण पहा व संपादित करा'
                    : 'Full Clinical Observation Editor'}
                </h3>
                <p className="text-sm text-slate-200">
                  {getDisplayTestName(
                    results[expandedTextTestIndex].testId,
                    results[expandedTextTestIndex].testName,
                    useShortTestNames
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedTextTestIndex(null)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <textarea
                rows={8}
                value={results[expandedTextTestIndex].result}
                onChange={(e) =>
                  handleResultChange(expandedTextTestIndex, normalizeLiveInput(e.target.value))
                }
                className="w-full min-h-[220px] p-3.5 bg-white border-2 border-[#CBD5E1] rounded-xl text-base text-[#263746] font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                placeholder={
                  isMr ? 'संपूर्ण निरीक्षण मजकूर येथे टाइप करा...' : 'Enter complete observation text...'
                }
              />
              <SpellingAssistBar
                value={results[expandedTextTestIndex].result}
                onApply={(fixed) => handleResultChange(expandedTextTestIndex, fixed)}
                language={language}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setExpandedTextTestIndex(null)}
                  className="min-h-[46px] px-6 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-base font-bold rounded-xl cursor-pointer"
                >
                  {isMr ? '✓ जतन करून बंद करा' : '✓ Done'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Word Options Modal */}
      {quickOptionModalTestIndex !== null && results[quickOptionModalTestIndex] && (
        <div
          onClick={() => setQuickOptionModalTestIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-['Mukta'] flex items-center gap-2">
                  <Tag className="w-5 h-5 text-teal-300" />
                  <span>{isMr ? 'निकाल शब्द पर्याय निवडा' : 'Select Result Option'}</span>
                </h3>
                <p className="text-sm text-slate-200">
                  {getDisplayTestName(
                    results[quickOptionModalTestIndex].testId,
                    results[quickOptionModalTestIndex].testName,
                    useShortTestNames
                  )}{' '}
                  ({results[quickOptionModalTestIndex].category})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickOptionModalTestIndex(null)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm font-bold rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[15px] font-bold text-[#263746] mb-2">
                  {isMr
                    ? 'उपलब्ध पर्याय (क्लिक करताच निकाल भरला जाईल व कर्सर पुढच्या ओळीत जाईल):'
                    : 'Available Options (Click to select & jump to next row):'}
                </label>
                <div className="grid grid-cols-2 gap-2.5 max-h-60 overflow-y-auto p-1">
                  {getTestWordOptions(results[quickOptionModalTestIndex]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        applyQuickResult(quickOptionModalTestIndex, opt);
                        setQuickOptionModalTestIndex(null);
                      }}
                      className={`min-h-[44px] p-3 rounded-xl border text-left text-sm sm:text-[15px] font-bold transition flex items-center justify-between cursor-pointer ${
                        results[quickOptionModalTestIndex].result === opt
                          ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                          : 'bg-[#F3F6F8] hover:bg-[#E9EEF2] text-[#263746] border-[#CBD5E1]'
                      }`}
                    >
                      <span>{opt}</span>
                      {results[quickOptionModalTestIndex].result === opt && (
                        <Check className="w-4 h-4 text-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E9EEF2]">
                <label className="block text-[15px] font-bold text-[#263746] mb-2">
                  {isMr
                    ? '+ नवीन शब्द पर्याय जोडा व सेव्ह करा:'
                    : '+ Add & Save Custom Word for this test:'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customWordInput}
                    onChange={(e) => setCustomWordInput(normalizeLiveInput(e.target.value))}
                    onBlur={() => setCustomWordInput((prev) => capitalizeProperly(prev))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveCustomWord(
                          results[quickOptionModalTestIndex],
                          capitalizeProperly(customWordInput)
                        );
                      }
                    }}
                    placeholder={
                      isMr ? "उदा. 'Weakly Positive', 'Borderline'..." : 'e.g. Weakly Positive'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveCustomWord(results[quickOptionModalTestIndex], customWordInput)
                    }
                    className="min-h-[44px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm sm:text-base rounded-xl transition cursor-pointer"
                  >
                    {isMr ? 'सेव्ह व सिलेक्ट' : 'Save & Pick'}
                  </button>
                </div>
                <p className="text-sm text-[#4B5563] mt-1.5">
                  {isMr
                    ? 'हा शब्द नेहमीसाठी सेव्ह राहील आणि पुढील वेळी पर्यायांमध्ये दिसेल.'
                    : 'Saved word will be permanently available for this test.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Custom Test Modal */}
      {showQuickAddModal && (
        <div
          onClick={() => setShowQuickAddModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-['Mukta']">
                  {isMr
                    ? 'नवीन चाचणी किंवा प्रोफाईल जागेवरच जोडा'
                    : 'Add Test or Custom Profile on the Spot'}
                </h3>
                <p className="text-sm text-slate-200">
                  {isMr
                    ? 'ही टेस्ट लगेच पेशंटच्या रिपोर्ट व प्रिंटमध्ये जोडली जाईल'
                    : 'This test will be immediately added to report & print'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAddModal(false)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm font-bold rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <form onSubmit={handleQuickAddSubmit} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="font-bold text-[15px] text-[#263746] flex items-center justify-between">
                  <span>{isMr ? 'प्रोफाईल किंवा ग्रुप (Profile / Group):' : 'Profile / Group Category:'}</span>
                  <span className="text-sm text-[#4B5563] font-normal">
                    {isMr ? 'प्रिंटवर हा हेडिंग दिसेल' : 'Visible as heading on print'}
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newTestCategory}
                    onChange={(e) => setNewTestCategory(normalizeLiveInput(e.target.value))}
                    onBlur={() => setNewTestCategory((prev) => capitalizeProperly(prev))}
                    placeholder={
                      isMr
                        ? 'उदा. Complete Blood Count, Lipid Profile...'
                        : 'e.g. Complete Blood Count, Lipid Profile...'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] font-medium"
                  />
                  <select
                    value={newTestCategory}
                    onChange={(e) => setNewTestCategory(e.target.value)}
                    className="min-h-[44px] px-3 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-[#263746] text-sm font-semibold"
                  >
                    {categoryGroups.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp} ({isMr ? 'सक्रिय प्रोफाईल' : 'Active'})
                      </option>
                    ))}
                    <option value="Complete Blood Count (CBC)">
                      {isMr ? 'CBC (हेमोग्राम)' : 'Complete Blood Count (CBC)'}
                    </option>
                    <option value="Lipid Profile">
                      {isMr ? 'Lipid Profile (लिपिड)' : 'Lipid Profile'}
                    </option>
                    <option value="Liver Function Test (LFT)">
                      {isMr ? 'LFT (लिव्हर)' : 'Liver Function Test (LFT)'}
                    </option>
                    <option value="Kidney Function Test (KFT)">
                      {isMr ? 'KFT (किडनी)' : 'Kidney Function Test (KFT)'}
                    </option>
                    <option value="Thyroid Profile">
                      {isMr ? 'Thyroid (थायरॉईड)' : 'Thyroid Profile'}
                    </option>
                    <option value="Diabetes / Glucose">
                      {isMr ? 'Diabetes (मधुमेह)' : 'Diabetes / Glucose'}
                    </option>
                    <option value="Urine Examination">Urine Examination</option>
                    <option value="General Investigations">
                      {isMr ? 'General / इतर' : 'General Investigations'}
                    </option>
                  </select>
                </div>

                {categoryGroups.length > 0 && (
                  <label className="mt-2 flex items-center gap-2.5 p-2.5 rounded-xl bg-[#E6F4F1] border border-[#0F766E]/30 text-sm font-bold text-[#0F766E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addedInsideProfile}
                      onChange={(e) => setAddedInsideProfile(e.target.checked)}
                      className="cursor-pointer shrink-0"
                    />
                    <span>
                      {isMr
                        ? 'सक्रिय प्रोफाईल/सेक्शनमध्येच जोडा (त्याच पानावर व सूक्ष्म * चिन्हासह, वेगळे हेडिंग न येता)'
                        : 'Add inside selected profile (same section/page with subtle * marker)'}
                    </span>
                  </label>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-[15px] text-[#263746] block">
                  {isMr ? 'चाचणीचे नाव (Test Name) *' : 'Test Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={newTestName}
                  onChange={(e) => setNewTestName(normalizeLiveInput(e.target.value))}
                  onBlur={() => setNewTestName((prev) => capitalizeProperly(prev))}
                  placeholder={
                    isMr
                      ? 'उदा. Blood Group, Serum Calcium, CRP...'
                      : 'e.g. Blood Group, Calcium, CRP...'
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] font-medium"
                />
                <SpellingAssistBar
                  value={newTestName}
                  onApply={(fixed) => setNewTestName(capitalizeProperly(fixed))}
                  language={language}
                  compact
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="font-bold text-[15px] text-[#263746] block">
                    {isMr ? 'निकाल (Result)' : 'Result'}
                  </label>
                  <input
                    type="text"
                    value={newTestResult}
                    onChange={(e) => setNewTestResult(e.target.value)}
                    placeholder="e.g. O Positive / 9.2"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[15px] text-[#263746] block">
                    {isMr ? 'एकक (Unit)' : 'Unit'}
                  </label>
                  <input
                    type="text"
                    value={newTestUnit}
                    onChange={(e) => setNewTestUnit(e.target.value)}
                    placeholder="e.g. mg/dL, g/dL, %"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="font-bold text-[15px] text-[#263746] block">
                    {isMr ? 'नॉर्मल श्रेणी' : 'Reference Range'}
                  </label>
                  <input
                    type="text"
                    value={newTestRange}
                    onChange={(e) => setNewTestRange(e.target.value)}
                    placeholder="e.g. 8.5 - 10.5"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[15px] text-[#263746] block">
                    {isMr ? 'फी (Fee ₹)' : 'Fee (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newTestFee}
                    onChange={(e) => setNewTestFee(parseFloat(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] font-mono font-bold"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="font-bold text-[15px] text-[#92400E] block">
                    {isMr ? 'खर्च (Cost ₹)' : 'Cost (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newTestCost}
                    onChange={(e) => setNewTestCost(parseFloat(e.target.value) || 0)}
                    placeholder="25"
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FEF3C7]/40 border border-amber-300 rounded-xl text-base text-[#92400E] font-mono font-bold"
                  />
                </div>
              </div>

              {newTestName.trim() && (
                <div className="text-sm font-bold text-[#1D4ED8] bg-[#EFF6FF] px-3 py-2 rounded-lg border border-blue-200">
                  Auto-detected Input Mode:{' '}
                  <span className="font-mono">
                    {getParameterFieldType(undefined, newTestName, newTestCategory)}
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-[#E9EEF2] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowQuickAddModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] font-bold text-sm sm:text-base rounded-xl border border-red-300 transition cursor-pointer"
                >
                  {isMr ? '← बंद करा' : '← Close'}
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-6 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-sm transition cursor-pointer"
                >
                  {isMr ? '✓ रिपोर्टमध्ये जोडा' : '✓ Add to Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Critical Notification Contact Log Modal */}
      {showCriticalLogModal && (
        <div
          onClick={() => setShowCriticalLogModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border-2 border-red-300 overflow-hidden"
          >
            <div className="bg-[#B91C1C] text-white p-4 flex items-center justify-between">
              <span className="font-bold text-base sm:text-lg">
                {isMr
                  ? 'अतिधोकादायक निकाल संपर्क नोंद (Critical Log)'
                  : 'Log Critical Value Notification'}
              </span>
              <button
                type="button"
                onClick={() => setShowCriticalLogModal(false)}
                className="min-h-[38px] px-3 py-1 bg-red-900 hover:bg-red-950 rounded-lg font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-[#FEE2E2] border border-red-300 rounded-xl p-3 font-bold text-sm text-[#B91C1C]">
                {criticalItems.map((c) => `${c.testName}: ${c.result} ${c.unit}`).join(' | ')}
              </div>
              <div>
                <label className="font-bold text-[15px] text-[#263746] block mb-1.5">
                  {isMr ? 'कोणाशी संपर्क साधला?' : 'Contacted Person:'}
                </label>
                <input
                  type="text"
                  value={critContactPerson}
                  onChange={(e) => setCritContactPerson(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
              <div>
                <label className="font-bold text-[15px] text-[#263746] block mb-1.5">
                  {isMr ? 'माध्यम (Method):' : 'Method:'}
                </label>
                <select
                  value={critContactMethod}
                  onChange={(e) =>
                    setCritContactMethod(
                      e.target.value as 'Phone Call' | 'WhatsApp' | 'In-Person'
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
                >
                  <option value="Phone Call">Phone Call</option>
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="In-Person">In-Person</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-[15px] text-[#263746] block mb-1.5">
                  {isMr ? 'शेरा (Remarks):' : 'Remarks:'}
                </label>
                <input
                  type="text"
                  value={critContactRemarks}
                  onChange={(e) => setCritContactRemarks(e.target.value)}
                  placeholder={
                    isMr ? 'डॉक्टरांना त्वरित कळवले...' : 'Informed physician immediately...'
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCriticalLogModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] hover:bg-[#E9EEF2] text-[#263746] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  {isMr ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onLogCriticalContact && criticalItems.length > 0) {
                      onLogCriticalContact({
                        id: `crit-${Date.now()}`,
                        testName: criticalItems.map((c) => c.testName).join(', '),
                        value: criticalItems.map((c) => `${c.result} ${c.unit}`).join(', '),
                        contactedPerson: critContactPerson.trim() || 'Referring Doctor',
                        contactMethod: critContactMethod,
                        remarks: critContactRemarks.trim() || 'Notified critical panic value',
                        contactedAt: new Date().toISOString(),
                        loggedBy: 'Lab Staff / Pathologist',
                      });
                    }
                    setCritContactRemarks('');
                    setShowCriticalLogModal(false);
                    setAutoCalcToast(
                      isMr ? 'क्रिटिकल संपर्क नोंद जतन केली!' : 'Critical contact logged!'
                    );
                    setTimeout(() => setAutoCalcToast(null), 3000);
                  }}
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-base font-bold cursor-pointer"
                >
                  {isMr ? '✓ संपर्क नोंद सेव्ह करा' : '✓ Save Log'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Test Sequence Reordering Modal */}
      {showSequenceModal && (
        <div
          onClick={() => setShowSequenceModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] shadow-2xl border border-[#D4DEE6] overflow-hidden flex flex-col text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/15 text-teal-300 rounded-xl">
                  <ArrowUpDown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-lg font-['Mukta']">
                    {isMr ? 'चाचण्यांचा क्रम व सिक्वेन्स मॅनेजर' : 'Test Sequence Reordering'}
                  </h3>
                  <p className="text-sm text-slate-200">
                    {isMr
                      ? 'चाचण्या खाली किंवा वर घेऊन रिपोर्टमधील अचूक सिक्वेन्स निश्चित करा'
                      : 'Move tests up and down to set the exact sequence on print'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSequenceModal(false)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white font-bold text-sm rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <div className="p-3.5 bg-[#F3F6F8] border-b border-[#D4DEE6] flex flex-wrap items-center justify-between gap-2 shrink-0 text-sm">
              <span className="font-bold text-[#263746] font-mono">
                {isMr ? `एकूण निवडलेल्या चाचण्या: ${results.length}` : `Total Tests: ${results.length}`}
              </span>

              <button
                type="button"
                onClick={handleSortStandardMedical}
                className="min-h-[40px] px-3.5 py-1.5 bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] font-bold rounded-xl border border-blue-300 transition cursor-pointer flex items-center gap-1.5"
              >
                <ListOrdered className="w-4 h-4" />
                <span>
                  {isMr ? 'मूळ मेडिकल फॉरमॅटनुसार क्रम लावा' : 'Medical Sequence'}
                </span>
              </button>
            </div>

            <div className="p-4 space-y-2.5 overflow-y-auto flex-1 max-h-[60vh] bg-[#F3F6F8]/50">
              {results.map((test, idx) => (
                <div
                  key={test.testId + idx}
                  className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs flex items-center justify-between gap-3 hover:border-[#0F766E] transition"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-9 h-9 rounded-lg bg-[#17324D] text-white font-mono font-bold text-sm flex items-center justify-center shrink-0">
                      #{idx + 1}
                    </span>

                    <div>
                      <div className="font-bold text-base text-[#263746] flex items-center gap-2">
                        <span>
                          {getDisplayTestName(test.testId, test.testName, useShortTestNames)}
                        </span>
                        {!useShortTestNames &&
                          test.marathiName &&
                          test.marathiName !== test.testName && (
                            <span className="text-sm font-normal text-[#4B5563]">
                              ({test.marathiName})
                            </span>
                          )}
                      </div>
                      <div className="text-sm text-[#0F766E] font-semibold">
                        {test.category} •{' '}
                        <span className="text-[#263746] font-mono">₹{test.fee}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveToTop(idx)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center p-2 rounded-lg border transition ${
                        idx === 0
                          ? 'opacity-25 cursor-not-allowed bg-slate-50 text-[#4B5563] border-[#E9EEF2]'
                          : 'bg-white hover:bg-[#F3F6F8] text-[#263746] border-[#CBD5E1] cursor-pointer'
                      }`}
                      title={isMr ? 'थेट पहिल्या स्थानी न्या' : 'Move to Top'}
                    >
                      <ChevronsUp className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveUp(idx)}
                      className={`min-h-[40px] flex items-center gap-1 px-3 py-1.5 rounded-lg border transition font-bold text-sm ${
                        idx === 0
                          ? 'opacity-25 cursor-not-allowed bg-slate-50 text-[#4B5563] border-[#E9EEF2]'
                          : 'bg-[#EFF6FF] hover:bg-[#1D4ED8] hover:text-white text-[#1D4ED8] border-blue-300 cursor-pointer'
                      }`}
                    >
                      <ArrowUp className="w-4 h-4" />
                      <span className="hidden sm:inline">{isMr ? 'वर' : 'Up'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={idx === results.length - 1}
                      onClick={() => handleMoveDown(idx)}
                      className={`min-h-[40px] flex items-center gap-1 px-3 py-1.5 rounded-lg border transition font-bold text-sm ${
                        idx === results.length - 1
                          ? 'opacity-25 cursor-not-allowed bg-slate-50 text-[#4B5563] border-[#E9EEF2]'
                          : 'bg-[#EFF6FF] hover:bg-[#1D4ED8] hover:text-white text-[#1D4ED8] border-blue-300 cursor-pointer'
                      }`}
                    >
                      <ArrowDown className="w-4 h-4" />
                      <span className="hidden sm:inline">{isMr ? 'खाली' : 'Down'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={idx === results.length - 1}
                      onClick={() => handleMoveToBottom(idx)}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center p-2 rounded-lg border transition ${
                        idx === results.length - 1
                          ? 'opacity-25 cursor-not-allowed bg-slate-50 text-[#4B5563] border-[#E9EEF2]'
                          : 'bg-white hover:bg-[#F3F6F8] text-[#263746] border-[#CBD5E1] cursor-pointer'
                      }`}
                      title={isMr ? 'थेट शेवटच्या स्थानी न्या' : 'Move to Bottom'}
                    >
                      <ChevronsDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 bg-white border-t border-[#E9EEF2] flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setShowSequenceModal(false)}
                className="min-h-[44px] px-5 py-2 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] font-bold text-sm sm:text-base rounded-xl border border-red-300 transition cursor-pointer"
              >
                {isMr ? '← बंद करा' : '← Close'}
              </button>

              <button
                type="button"
                onClick={() => setShowSequenceModal(false)}
                className="min-h-[46px] flex items-center gap-2 px-6 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-sm transition cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isMr ? '✓ हा क्रम निश्चित करा' : '✓ Apply Sequence'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clinical Templates Modal */}
      {templateModalTestIndex !== null && results[templateModalTestIndex] && (
        <div
          onClick={() => setTemplateModalTestIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-lg font-['Mukta'] flex items-center gap-2">
                  <FileCode className="w-5 h-5 text-teal-300" />
                  <span>{isMr ? 'मानक क्लिनिकल टेम्पलेट निवडा' : 'Clinical Templates'}</span>
                </h3>
                <p className="text-sm text-slate-200">
                  {getDisplayTestName(
                    results[templateModalTestIndex].testId,
                    results[templateModalTestIndex].testName,
                    useShortTestNames
                  )}{' '}
                  ({results[templateModalTestIndex].category})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalTestIndex(null)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm font-bold rounded-xl transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[70vh] overflow-y-auto">
              <p className="text-sm sm:text-[15px] text-[#4B5563] font-medium">
                {isMr
                  ? 'खालीलपैकी योग्य टेम्पलेटवर क्लिक करा. संबंधित मजकूर आपोआप भरला जाईल व आपण आवश्यकतेनुसार बदल करू शकता:'
                  : 'Click on a template to autofill the observation text. You can edit any details before finalizing.'}
              </p>

              {(() => {
                const tName = results[templateModalTestIndex].testName.toLowerCase();
                let list: Array<{ name: string; text: string }> = [];
                if (tName.includes('urine')) {
                  list = [...CLINICAL_TEMPLATES.urineMicro, ...CLINICAL_TEMPLATES.ps];
                } else if (
                  tName.includes('smear') ||
                  tName.includes('ps') ||
                  tName.includes('blood') ||
                  tName.includes('cbc')
                ) {
                  list = [...CLINICAL_TEMPLATES.ps, ...CLINICAL_TEMPLATES.urineMicro];
                } else if (tName.includes('stool')) {
                  list = [...CLINICAL_TEMPLATES.stool, ...CLINICAL_TEMPLATES.urineMicro];
                } else if (tName.includes('semen')) {
                  list = [...CLINICAL_TEMPLATES.semen];
                } else {
                  list = [
                    ...CLINICAL_TEMPLATES.ps,
                    ...CLINICAL_TEMPLATES.urineMicro,
                    ...CLINICAL_TEMPLATES.stool,
                  ];
                }

                return (
                  <div className="space-y-3">
                    {list.map((tpl) => (
                      <div
                        key={tpl.name}
                        className="p-3.5 bg-[#F3F6F8] hover:bg-[#EFF6FF]/60 rounded-xl border border-[#D4DEE6] transition space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-base text-[#17324D]">{tpl.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              handleResultChange(templateModalTestIndex, tpl.text);
                              setAutoCalcToast(
                                isMr
                                  ? `टेम्पलेट "${tpl.name}" लागू केले!`
                                  : `Template "${tpl.name}" applied!`
                              );
                              setTemplateModalTestIndex(null);
                            }}
                            className="min-h-[40px] px-4 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm rounded-xl transition cursor-pointer flex items-center gap-1.5"
                          >
                            <Check className="w-4 h-4" />
                            <span>{isMr ? 'हे वापरा' : 'Apply'}</span>
                          </button>
                        </div>
                        <pre className="text-sm text-[#263746] font-mono whitespace-pre-wrap bg-white p-3 rounded-lg border border-[#D4DEE6] leading-relaxed">
                          {tpl.text}
                        </pre>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
