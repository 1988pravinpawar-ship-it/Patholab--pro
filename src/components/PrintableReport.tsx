import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  PatientLabReport,
  LabSettings,
  TestParameter,
  TestResultValue,
  PrintPageSettings,
} from '../types/pathology';
import {
  getStoredPrintPageSettings,
  saveStoredPrintPageSettings,
  getStoredSignatories,
  logAuditEdit,
  saveSingleReport,
} from '../utils/storage';
import {
  Printer,
  ArrowLeft,
  Clock,
  CheckCircle2,
  Lock,
  Edit3,
  Sliders,
  Download,
  MessageCircle,
  PenTool,
  Layers,
  X,
  RotateCcw,
  FileText,
  QrCode,
  Palette,
} from 'lucide-react';
import { resolveStaticReportQrDataUrl } from '../utils/billQr';
import { ReportPaymentQrModal } from './ReportPaymentQrModal';
import { capitalizeProperly } from '../utils/textFormatting';
import { formatNumericUhid } from '../utils/uhidHelper';
import { safeCopyText } from '../utils/safeClipboard';
import {
  buildDirectWhatsAppUrl,
  normalizeWhatsAppPhone,
  openDirectWhatsApp,
  saveAndRevealBlobInDesktop,
} from '../utils/whatsappHelper';
import { PdfPreviewModal } from './PdfPreviewModal';
import { getDisplayTestName } from '../utils/testDisplay';
import { parsePatientAgeYears } from '../utils/calculator';
import {
  paginateReportResults,
  shiftTestPageAllocation,
  assignProfileToPage,
  assignTestToPage,
  mergePageIntoPrevious,
  packAllOntoSinglePage,
} from '../utils/reportPagination';
import {
  getHematologySubSectionHeading,
  getPrintFlagSymbol,
  buildWhatsAppReportNotificationText,
  buildWhatsAppReportText,
  generateVectorPdfReport,
  resolveHistoricalReportRange,
  formatReportPageNumber,
  resolveBarcodeValue,
  resolvePdfCssFontStack,
} from '../utils/pdfReportGenerator';
import { REPORT_UI_CORE_RULES } from '../core/reportUiRules';
import { getPrintPalette } from '../core/printFormatPolicy';
import { formatDisplayDate } from '../utils/dateFormat';
import {
  BARCODE_CONFIG_UPDATED_EVENT,
  BarcodeSystemConfig,
  getStoredBarcodeConfig,
  resolveBarcodeCoordsMm,
} from '../utils/barcodeEngine';
import { generateWordReportDocx } from '../utils/wordReportGenerator';
import {
  autoArchiveReportAndBillWordOnPrint,
  markAutoSavedLogicalKey,
  saveDocumentLazilyToArchive,
} from '../utils/documentArchive';
import { buildPatientDocumentFilename, computeReportLogicalSignature } from '../utils/documentFilename';
import { formatResultMatchingRange } from '../utils/numberFormat';
import { localizeText } from '../utils/englishText';
import {
  DEFAULT_MEDICO_LEGAL_DISCLAIMER,
  getCombinedPageInterpKey,
  isPageInterpretationsCombined,
  resolveProfileInterpretation,
} from '../utils/profileInterpretations';
import { BarcodeSvg } from './BarcodeSvg';
import {
  isTargetBlackAndWhite,
  normalizeUnifiedPrintControl,
  resolveUnifiedDocumentLayoutMm,
} from '../utils/unifiedDocumentLayout';
import {
  DigitalLetterheadConfig,
  loadDigitalLetterhead,
  subscribeLetterheadChanges,
} from '../utils/letterheadStorage';

interface PrintableReportProps {
  report: PatientLabReport;
  settings: LabSettings;
  testMasters: TestParameter[];
  onBack: () => void;
  onGoToEntryBilling?: () => void;
  onNewPatient?: () => void;
  language: 'mr' | 'en';
  onUpdateReportStatus?: (status: PatientLabReport['reportStatus'], revisionReason?: string) => void;
  onAuthorizeUnpaidRelease?: (
    reportId: string,
    override: NonNullable<PatientLabReport['unpaidReleaseOverride']>
  ) => void;
  onUpdatePageShifts?: (shifts: Record<string, number>) => void;
  onReorderReportResults?: (reordered: TestResultValue[]) => void;
  onUpdateSettings?: (nextSettings: LabSettings) => void;
  onUpdateReportProfileInterpretation?: (
    overrides: Record<string, { enabled: boolean; text: string; updatedAt?: string }>
  ) => void;
  previewZoom?: number | 'fit';
  isCompactSplitPreview?: boolean;
  autoTriggerPrint?: boolean;
  onAutoTriggerPrintConsumed?: () => void;
}

export const PrintableReport: React.FC<PrintableReportProps> = ({
  report,
  settings,
  testMasters,
  onBack,
  onGoToEntryBilling,
  onNewPatient,
  language,
  onUpdateReportStatus,
  onAuthorizeUnpaidRelease,
  onUpdatePageShifts,
  onReorderReportResults,
  onUpdateSettings,
  onUpdateReportProfileInterpretation,
  previewZoom,
  isCompactSplitPreview = false,
  autoTriggerPrint = false,
  onAutoTriggerPrintConsumed,
}) => {
  const isMr = language === 'mr';
  const { patient, results } = report;
  const [localResults, setLocalResults] = useState<TestResultValue[]>(results);
  useEffect(() => {
    setLocalResults(results);
  }, [report.id, results]);
  const useShortNames = settings.useShortTestNames !== false;

  const [pageConfig, setPageConfig] = useState<PrintPageSettings>(() => ({
    ...getStoredPrintPageSettings(),
    ...(report.pageSettings || {}),
  }));

  const [pageShifts, setPageShifts] = useState<Record<string, number>>(() => ({
    ...(report.pageShifts || {}),
  }));

  useEffect(() => {
    setPageShifts({ ...(report.pageShifts || {}) });
  }, [report.id, report.pageShifts]);

  const [barcodeCfg, setBarcodeCfg] = useState<BarcodeSystemConfig>(() => getStoredBarcodeConfig());
  useEffect(() => {
    const syncBarcodeCfg = () => setBarcodeCfg(getStoredBarcodeConfig());
    window.addEventListener(BARCODE_CONFIG_UPDATED_EVENT, syncBarcodeCfg);
    window.addEventListener('storage', syncBarcodeCfg);
    return () => {
      window.removeEventListener(BARCODE_CONFIG_UPDATED_EVENT, syncBarcodeCfg);
      window.removeEventListener('storage', syncBarcodeCfg);
    };
  }, []);

  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showPaymentQrModal, setShowPaymentQrModal] = useState(false);
  const [hideReportQrThisReport, setHideReportQrThisReport] = useState(false);
  const [resolvedReportQr, setResolvedReportQr] = useState<{
    dataUrl: string;
    source: 'image' | 'upi' | 'none';
    upiUri: string;
  }>({ dataUrl: '', source: 'none', upiUri: '' });

  useEffect(() => {
    let active = true;
    if (!pageConfig.reportPaymentQrEnabled || hideReportQrThisReport) {
      setResolvedReportQr({ dataUrl: '', source: 'none', upiUri: '' });
      return () => {
        active = false;
      };
    }
    resolveStaticReportQrDataUrl({
      mode: pageConfig.reportPaymentQrMode || 'auto',
      imageDataUrl: pageConfig.reportPaymentQrImageDataUrl,
      upiId: pageConfig.reportPaymentQrUpiId,
      payeeName: pageConfig.reportPaymentQrPayeeName || settings.labName,
      highContrast: pageConfig.reportPaymentQrHighContrast !== false,
    }).then((res) => {
      if (active) setResolvedReportQr(res);
    });
    return () => {
      active = false;
    };
  }, [
    pageConfig.reportPaymentQrEnabled,
    pageConfig.reportPaymentQrMode,
    pageConfig.reportPaymentQrImageDataUrl,
    pageConfig.reportPaymentQrUpiId,
    pageConfig.reportPaymentQrPayeeName,
    pageConfig.reportPaymentQrHighContrast,
    hideReportQrThisReport,
    settings.labName,
  ]);
  const [reportLetterhead, setReportLetterhead] = useState<DigitalLetterheadConfig | null>(null);
  useEffect(() => {
    let active = true;
    loadDigitalLetterhead('report').then((cfg) => {
      if (active) setReportLetterhead(cfg);
    });
    const unsub = subscribeLetterheadChanges((scope, cfg) => {
      if (active && scope === 'report') setReportLetterhead(cfg);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const [showPageShiftDrawer, setShowPageShiftDrawer] = useState(false);
  const [activePreviewPage, setActivePreviewPage] = useState<number>(1);
  const [printTarget, setPrintTarget] = useState<'all' | 'current' | 'custom'>('all');
  const [pageNumbersInput, setPageNumbersInput] = useState<string>('1');

  const storedSignatories = useMemo(() => getStoredSignatories().filter((s) => s.active), [report.id, settings]);
  const [selectedSignatoryIds, setSelectedSignatoryIds] = useState<string[]>(() => {
    if (report.selectedSignatoryIds && report.selectedSignatoryIds.length > 0) {
      return report.selectedSignatoryIds;
    }
    return storedSignatories.filter((s) => s.defaultSelected !== false).map((s) => s.id);
  });

  const [leaveBlankSignature, setLeaveBlankSignature] = useState<boolean>(
    Boolean(report.leaveBlankSignatureSpace ?? settings.leaveBlankSignatureSpace ?? false)
  );
  const technicianName = localizeText(
    report.technicianName || settings.technicianName || 'Pravin Pawar (DMLT)',
    'en',
    report.technicianName || settings.technicianName || 'Pravin Pawar (DMLT)'
  );
  const pathologistName = localizeText(
    report.pathologistName || settings.pathologistName || 'Dr. S. M. Kulkarni',
    'en',
    report.pathologistName || settings.pathologistName || 'Dr. S. M. Kulkarni'
  );
  const [pathologistDegree] = useState(settings.pathologistDegree || 'M.B.B.S., M.D. (Pathology)');

  const [localUnpaidOverride, setLocalUnpaidOverride] = useState<
    PatientLabReport['unpaidReleaseOverride'] | undefined
  >(report.unpaidReleaseOverride);
  const [showUnpaidGateModal, setShowUnpaidGateModal] = useState(false);
  const [pendingPrintMode, setPendingPrintMode] = useState<'all' | 'current' | 'custom'>('all');
  const [releaseAuthBy, setReleaseAuthBy] = useState(settings.currentUser || 'Pravin Pawar (Owner)');
  const [releaseReason, setReleaseReason] = useState('');

  const [reportStatus, setReportStatus] = useState<PatientLabReport['reportStatus']>(
    report.reportStatus || (report.status === 'Completed' ? 'Approved' : 'Draft')
  );
  const [isDuplicateCopy, setIsDuplicateCopy] = useState<boolean>(
    Boolean(report.isDuplicateCopy || pageConfig.showDuplicateBadge || report.reportStatus === 'Printed')
  );

  useEffect(() => {
    const nextCfg: PrintPageSettings = {
      ...getStoredPrintPageSettings(),
      ...(report.pageSettings || {}),
    };
    setPageConfig(nextCfg);
    setLeaveBlankSignature(Boolean(report.leaveBlankSignatureSpace ?? settings.leaveBlankSignatureSpace ?? false));
    setLocalUnpaidOverride(report.unpaidReleaseOverride);
    const nextStatus = report.reportStatus || (report.status === 'Completed' ? 'Approved' : 'Draft');
    setReportStatus(nextStatus);
    setIsDuplicateCopy(Boolean(report.isDuplicateCopy || nextCfg.showDuplicateBadge || report.reportStatus === 'Printed'));
    if (report.selectedSignatoryIds && report.selectedSignatoryIds.length > 0) {
      setSelectedSignatoryIds(report.selectedSignatoryIds);
    } else {
      setSelectedSignatoryIds(storedSignatories.filter((s) => s.defaultSelected !== false).map((s) => s.id));
    }
  }, [
    report.id,
    report.pageSettings,
    report.leaveBlankSignatureSpace,
    report.unpaidReleaseOverride,
    report.reportStatus,
    report.status,
    report.isDuplicateCopy,
    report.selectedSignatoryIds,
    settings.leaveBlankSignatureSpace,
    storedSignatories,
  ]);

  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [revisionReason, setRevisionReason] = useState('');
  const [showCancelReportModal, setShowCancelReportModal] = useState(false);
  const [cancelReportReason, setCancelReportReason] = useState('');

  const [showReportWaModal, setShowReportWaModal] = useState(false);
  const [waReportMobile, setWaReportMobile] = useState<string>(patient.contact || '');
  const [waReportMessage, setWaReportMessage] = useState<string>('');
  const [waReportCopied, setWaReportCopied] = useState<boolean>(false);
  const [waReportStatus, setWaReportStatus] = useState<string | null>(null);
  const [previewPdfState, setPreviewPdfState] = useState<{ blob: Blob; filename: string } | null>(null);
  const [waShareLink, setWaShareLink] = useState<string | null>(null);
  const [waShareMessage, setWaShareMessage] = useState<string>('');
  const [deliveryToast, setDeliveryToast] = useState<string | null>(null);
  const [autoNewAfterPrint, setAutoNewAfterPrint] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('patholab_auto_new_after_print');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [postPrintPrompt, setPostPrintPrompt] = useState(false);
  const [postPrintCountdown, setPostPrintCountdown] = useState<number | null>(null);
  const toggleAutoNewAfterPrint = () => {
    setAutoNewAfterPrint((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('patholab_auto_new_after_print', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (!next) setPostPrintCountdown(null);
      return next;
    });
  };
  useEffect(() => {
    if (postPrintCountdown === null || !onNewPatient) return;
    if (postPrintCountdown <= 0) {
      setPostPrintCountdown(null);
      setPostPrintPrompt(false);
      onNewPatient();
      return;
    }
    const timer = window.setTimeout(() => {
      setPostPrintCountdown((c) => (c === null ? null : c - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [postPrintCountdown, onNewPatient]);
  const [editingInterpKey, setEditingInterpKey] = useState<string | null>(null);
  const [editingInterpText, setEditingInterpText] = useState<string>('');
  const [editingInterpMethod, setEditingInterpMethod] = useState<string>('');
  const [editingInterpTitle, setEditingInterpTitle] = useState<string>('');
  const [pendingInterpConfirm, setPendingInterpConfirm] = useState<
    | {
        kind: 'save-report';
        key: string;
        title: string;
        oldTitle: string;
        oldMethod: string;
        oldText: string;
        newTitle: string;
        newMethod: string;
        newText: string;
      }
    | {
        kind: 'save-permanent';
        key: string;
        title: string;
        oldTitle: string;
        oldMethod: string;
        oldText: string;
        newTitle: string;
        newMethod: string;
        newText: string;
      }
    | { kind: 'hide-interp'; key: string; title: string; text: string; method?: string; interpTitle?: string }
    | { kind: 'reset-interp'; key: string; title: string }
    | { kind: 'reset-disclaimer' }
    | null
  >(null);
  const [localReportInterps, setLocalReportInterps] = useState<
    Record<string, { enabled: boolean; text: string; method?: string; title?: string; updatedAt?: string }>
  >(() => report.profileInterpretationOverrides || {});
  const [localSettingsInterps, setLocalSettingsInterps] = useState<
    Record<string, { enabled: boolean; text: string; method?: string; title?: string; updatedAt?: string }>
  >(() => settings.profileInterpretationOverrides || {});

  useEffect(() => {
    setLocalReportInterps(report.profileInterpretationOverrides || {});
  }, [report.id, report.profileInterpretationOverrides]);

  useEffect(() => {
    setLocalSettingsInterps(settings.profileInterpretationOverrides || {});
  }, [settings.profileInterpretationOverrides]);

  const effectiveSettingsForInterp = useMemo(
    () => ({ ...settings, profileInterpretationOverrides: localSettingsInterps }),
    [settings, localSettingsInterps]
  );

  const handleSaveInterpForReport = (
    key: string,
    enabled: boolean,
    text: string,
    method?: string,
    title?: string
  ) => {
    const next = {
      ...localReportInterps,
      [key]: {
        enabled,
        text,
        ...(method !== undefined ? { method: method.trim() } : localReportInterps[key]?.method !== undefined ? { method: localReportInterps[key].method } : {}),
        ...(title !== undefined && title.trim() ? { title: title.trim() } : localReportInterps[key]?.title ? { title: localReportInterps[key].title } : {}),
        updatedAt: new Date().toISOString(),
      },
    };
    setLocalReportInterps(next);
    onUpdateReportProfileInterpretation?.(next);
    setEditingInterpKey(null);
    setDeliveryToast(
      isMr
        ? enabled
          ? '✅ फक्त या रिपोर्टसाठी Method व Interpretation सेव्ह झाले!'
          : '✅ या रिपोर्टसाठी इंटरप्रिटेशन लपवले!'
        : enabled
        ? '✅ Method & Interpretation saved for this report!'
        : '✅ Interpretation hidden for this report!'
    );
  };

  const handleSaveInterpPermanently = (
    key: string,
    enabled: boolean,
    text: string,
    method?: string,
    title?: string
  ) => {
    const nowIso = new Date().toISOString();
    const nextSettingsMap = {
      ...localSettingsInterps,
      [key]: {
        enabled,
        text,
        ...(method !== undefined ? { method: method.trim() } : {}),
        ...(title !== undefined && title.trim() ? { title: title.trim() } : {}),
        updatedAt: nowIso,
      },
    };
    setLocalSettingsInterps(nextSettingsMap);
    onUpdateSettings?.({ ...settings, profileInterpretationOverrides: nextSettingsMap });
    if (localReportInterps[key]) {
      const nextRepMap = { ...localReportInterps };
      delete nextRepMap[key];
      setLocalReportInterps(nextRepMap);
      onUpdateReportProfileInterpretation?.(nextRepMap);
    }
    setEditingInterpKey(null);
    setDeliveryToast(
      isMr
        ? '✅ कायमस्वरूपी सेव्ह झाले! ती टेस्ट जिथे जिथे असेल (आताचे व पुढचे सर्व रिपोर्ट, PDF, Word) तिथे हीच Method व Interpretation येईल.'
        : '✅ Saved permanently! This Method & Interpretation now applies everywhere for this test.'
    );
  };

  const handleResetInterpDefault = (key: string) => {
    const nextSettingsMap = { ...localSettingsInterps };
    delete nextSettingsMap[key];
    setLocalSettingsInterps(nextSettingsMap);
    onUpdateSettings?.({ ...settings, profileInterpretationOverrides: nextSettingsMap });
    if (localReportInterps[key]) {
      const nextRepMap = { ...localReportInterps };
      delete nextRepMap[key];
      setLocalReportInterps(nextRepMap);
      onUpdateReportProfileInterpretation?.(nextRepMap);
    }
    setEditingInterpKey(null);
    setDeliveryToast(isMr ? '↺ मूळ मानक इंटरप्रिटेशन परत आणले!' : '↺ Reset to default interpretation!');
  };

  /**
   * 1-Click independent toggle scoped strictly to the profile(s) on ONE page.
   * Never modifies other pages or global Settings defaults; fully reversible in 1 click.
   */
  const handleToggleInterpsForPage = (
    pageNumber: number,
    entries: Array<{ key: string; text: string }>,
    enable: boolean
  ) => {
    if (entries.length === 0) return;
    const nowIso = new Date().toISOString();
    const next = { ...localReportInterps };
    for (const item of entries) {
      next[item.key] = {
        enabled: enable,
        text: item.text,
        updatedAt: nowIso,
      };
    }
    setLocalReportInterps(next);
    onUpdateReportProfileInterpretation?.(next);
    setDeliveryToast(
      isMr
        ? enable
          ? `✅ पेज ${pageNumber} वर इंटरप्रिटेशन 1-क्लिकमध्ये जोडले!`
          : `✅ फक्त पेज ${pageNumber} वरील इंटरप्रिटेशन काढले!`
        : enable
        ? `✅ Added interpretation on Page ${pageNumber} (1-click)!`
        : `✅ Hid interpretation on Page ${pageNumber} only!`
    );
  };

  /**
   * 1-Click per-page layout toggle: Separate (under each profile) vs Combined (one compact box at bottom of this page).
   * Persisted cleanly in report.profileInterpretationOverrides without touching any other page.
   */
  const handleToggleCombinePage = (pageNumber: number, combine: boolean) => {
    const key = getCombinedPageInterpKey(pageNumber);
    const next = {
      ...localReportInterps,
      [key]: { enabled: combine, text: combine ? '1' : '', updatedAt: new Date().toISOString() },
    };
    setLocalReportInterps(next);
    onUpdateReportProfileInterpretation?.(next);
    setDeliveryToast(
      isMr
        ? combine
          ? `✅ पेज ${pageNumber} वरील सर्व नोट्स एकत्र खाली ठेवल्या!`
          : `✅ पेज ${pageNumber} वरील नोट्स पुन्हा प्रत्येक प्रोफाईलखाली ठेवल्या!`
        : combine
        ? `✅ Combined all Page ${pageNumber} notes into one compact box at the bottom!`
        : `✅ Switched Page ${pageNumber} notes back under each profile!`
    );
  };

  useEffect(() => {
    setWaReportMobile(patient.contact || '');
  }, [report.id, patient.contact]);
  const [miniWordToast, setMiniWordToast] = useState<string | null>(null);
  const miniWordTimerRef = useRef<number | null>(null);
  const [showPrintResetBat, setShowPrintResetBat] = useState(false);

  const showMiniWordAutoSaveToast = (msg: string) => {
    setMiniWordToast(msg);
    if (miniWordTimerRef.current) window.clearTimeout(miniWordTimerRef.current);
    miniWordTimerRef.current = window.setTimeout(() => {
      setMiniWordToast(null);
      miniWordTimerRef.current = null;
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (miniWordTimerRef.current) window.clearTimeout(miniWordTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!deliveryToast || waShareLink || showPrintResetBat) return;
    const t = window.setTimeout(() => setDeliveryToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [deliveryToast, waShareLink, showPrintResetBat]);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const patientAgeYears = useMemo(
    () => parsePatientAgeYears(patient.age, patient.ageUnit),
    [patient.age, patient.ageUnit]
  );

  const filledResults = useMemo(
    () =>
      localResults.filter((r) => {
        if (r.printIncluded === false) return false;
        const val = r.result === undefined || r.result === null ? '' : r.result.trim();
        return val !== '' && val !== '-' && val !== '—';
      }),
    [localResults]
  );

  const activeResults = filledResults;

  const profileGroups = useMemo(() => {
    const map = new Map<string, TestResultValue[]>();
    const order: string[] = [];
    activeResults.forEach((r) => {
      const cat = r.category || 'General Clinical Investigations';
      if (!map.has(cat)) {
        map.set(cat, []);
        order.push(cat);
      }
      map.get(cat)!.push(r);
    });
    return order.map((cat) => ({
      category: cat,
      tests: map.get(cat)!,
    }));
  }, [activeResults]);

  const paginationUnifiedLayout = useMemo(
    () =>
      resolveUnifiedDocumentLayoutMm({
        target: 'screen',
        unified: settings.unifiedPrintControl,
        pageConfig,
      }),
    [settings.unifiedPrintControl, pageConfig]
  );

  const pages = useMemo(
    () =>
      paginateReportResults(profileGroups, pageConfig, pageShifts, {
        headerHeightMm: paginationUnifiedLayout.headerHeightMm,
        footerHeightMm: paginationUnifiedLayout.footerHeightMm,
      }),
    [profileGroups, pageConfig, pageShifts, paginationUnifiedLayout.headerHeightMm, paginationUnifiedLayout.footerHeightMm]
  );

  const totalPages = pages.length;
  const hasPageShifts = Object.keys(pageShifts).length > 0;

  useEffect(() => {
    if (totalPages > 0) {
      setPageNumbersInput(Array.from({ length: totalPages }, (_, i) => i + 1).join(', '));
    } else {
      setPageNumbersInput('1');
    }
  }, [totalPages, report.id]);

  const selectedPrintPages = useMemo(() => {
    const raw = String(pageNumbersInput || '').trim();
    if (!raw) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const out = new Set<number>();
    raw.split(/[,\s;]+/).forEach((tok) => {
      const clean = tok.trim();
      if (!clean) return;
      const rangeMatch = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (rangeMatch) {
        const a = Math.max(1, Number(rangeMatch[1]));
        const b = Math.min(totalPages, Number(rangeMatch[2]));
        if (a <= b) {
          for (let n = a; n <= b; n++) out.add(n);
        }
      } else if (/^\d+$/.test(clean)) {
        const n = Number(clean);
        if (n >= 1 && n <= totalPages) out.add(n);
      }
    });
    return Array.from(out).sort((a, b) => a - b);
  }, [pageNumbersInput, totalPages]);

  useEffect(() => {
    if (activePreviewPage > totalPages) {
      setActivePreviewPage(Math.max(1, totalPages));
    }
  }, [activePreviewPage, totalPages]);

  const applyPageShifts = (next: Record<string, number>) => {
    setPageShifts(next);
    if (onUpdatePageShifts) {
      onUpdatePageShifts(next);
    } else if (report.id) {
      saveSingleReport({ ...report, results: localResults, pageShifts: next });
    }
  };

  const handleShiftTestPage = (testId: string, direction: 'up' | 'down') => {
    applyPageShifts(shiftTestPageAllocation(pages, testId, direction, pageShifts));
  };

  const handleAssignTestToPage = (testId: string, targetPageNumber: number) => {
    applyPageShifts(assignTestToPage(pages, testId, targetPageNumber, pageShifts));
  };

  const handleAssignProfileToPage = (category: string, targetPageNumber: number) => {
    applyPageShifts(assignProfileToPage(pages, category, targetPageNumber, pageShifts));
  };

  const handleMergePageWithPrev = (targetPageNumber: number) => {
    applyPageShifts(mergePageIntoPrevious(pages, targetPageNumber, pageShifts));
  };

  const handleFitAllOnSinglePage = () => {
    applyPageShifts(packAllOntoSinglePage(pages));
    setActivePreviewPage(1);
    setDeliveryToast(
      isMr
        ? '✅ सर्व टेस्ट १ पेजवर एकत्र केल्या! (मागील रचना परत हवी असल्यास “पेज शिफ्ट रिसेट” दाबा)'
        : '✅ Combined all tests onto 1 page! (Click Reset Page Shifts to restore auto layout)'
    );
  };

  /**
   * Moves ANY test up or down by 1 slot in the exact displayed report sequence
   * (#2 → #1, #1 → #3, top/middle/bottom, including across categories/pages).
   * Persists immediately so Screen Preview, Print, PDF, and Word all match.
   */
  const handleReorderTest = (testId: string, direction: 'up' | 'down') => {
    const displayedIds: string[] = [];
    pages.forEach((pg) => {
      pg.profiles.forEach((pr) => {
        pr.tests.forEach((t) => displayedIds.push(t.testId));
      });
    });
    const curPos = displayedIds.indexOf(testId);
    if (curPos === -1) return;
    const targetPos = direction === 'up' ? curPos - 1 : curPos + 1;
    if (targetPos < 0 || targetPos >= displayedIds.length) return;

    const neighborId = displayedIds[targetPos];
    const next = [...localResults];
    const idxA = next.findIndex((r) => r.testId === testId);
    const idxB = next.findIndex((r) => r.testId === neighborId);
    if (idxA === -1 || idxB === -1) return;

    const catA = next[idxA].category || 'General Clinical Investigations';
    const catB = next[idxB].category || 'General Clinical Investigations';

    let finalNext: TestResultValue[];
    if (catA === catB) {
      // Same category: swap the exact two test rows (#2 → #1, #1 → #3, etc.)
      const temp = next[idxA];
      next[idxA] = next[idxB];
      next[idxB] = temp;
      finalNext = next;
    } else {
      // Different categories: swap the two category blocks so every click visibly moves immediately
      const orderCats: string[] = [];
      const buckets = new Map<string, TestResultValue[]>();
      next.forEach((item) => {
        const c = item.category || 'General Clinical Investigations';
        if (!buckets.has(c)) {
          buckets.set(c, []);
          orderCats.push(c);
        }
        buckets.get(c)!.push(item);
      });
      const ciA = orderCats.indexOf(catA);
      const ciB = orderCats.indexOf(catB);
      if (ciA !== -1 && ciB !== -1) {
        const tmpCat = orderCats[ciA];
        orderCats[ciA] = orderCats[ciB];
        orderCats[ciB] = tmpCat;
      }
      finalNext = orderCats.flatMap((c) => buckets.get(c) || []);
    }

    setLocalResults(finalNext);
    if (onReorderReportResults) {
      onReorderReportResults(finalNext);
    } else if (report.id) {
      saveSingleReport({ ...report, results: finalNext, pageShifts });
    }
  };

  const handleResetPageShifts = () => {
    setPageShifts({});
    if (onUpdatePageShifts) {
      onUpdatePageShifts({});
    } else if (report.id) {
      saveSingleReport({ ...report, results: localResults, pageShifts: {} });
    }
  };

  const updatePageConfig = (next: PrintPageSettings) => {
    setPageConfig(next);
    saveStoredPrintPageSettings(next);
  };

  const isPrintBlockedByDue = useMemo(() => {
    const requirePayment = settings.requirePaymentBeforePrint !== false;
    const balance = report.billing?.balanceAmount || 0;
    const released = Boolean(report.unpaidReleaseOverride || localUnpaidOverride);
    return requirePayment && balance > 0 && !released;
  }, [settings.requirePaymentBeforePrint, report.billing?.balanceAmount, report.unpaidReleaseOverride, localUnpaidOverride]);

  const autoSaveExactReportWordOnPrint = async () => {
    try {
      const res = await autoArchiveReportAndBillWordOnPrint({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });
      if (res.reportSaved || res.billSaved) {
        const bothAlready =
          (!res.reportSaved || res.reportSkippedDuplicate) &&
          (!res.billSaved || res.billSkippedDuplicate);
        if (bothAlready) {
          showMiniWordAutoSaveToast(
            isMr ? 'ℹ️ Word फाईल आधीच ऑटो-सेव्ह आहे' : 'ℹ️ Word file already auto-saved'
          );
        } else if (res.reportSaved && res.billSaved) {
          showMiniWordAutoSaveToast(
            isMr ? '✅ रिपोर्ट व बिल Word मध्ये ऑटो-सेव्ह झाले' : '✅ Report & Bill auto-saved in Word'
          );
        } else if (res.reportSaved) {
          showMiniWordAutoSaveToast(
            isMr ? '✅ रिपोर्ट Word मध्ये ऑटो-सेव्ह झाला' : '✅ Report auto-saved in Word'
          );
        } else {
          showMiniWordAutoSaveToast(
            isMr ? '✅ बिल Word मध्ये ऑटो-सेव्ह झाले' : '✅ Bill auto-saved in Word'
          );
        }
      }
    } catch (err) {
      console.warn('Auto-save Word on report print skipped:', err);
    }
  };

  const invokeBrowserPrintWithPostSave = (target: 'all' | 'current' | 'custom') => {
    const needsTargetSwitch = target !== printTarget;
    setPrintTarget(target);

    let postSaveDone = false;
    const runPostSaveOnce = () => {
      if (postSaveDone) return;
      postSaveDone = true;
      void autoSaveExactReportWordOnPrint();
    };
    const handleRealAfterPrint = () => {
      window.removeEventListener('afterprint', handleRealAfterPrint);
      runPostSaveOnce();
      if (onNewPatient) {
        setPostPrintPrompt(true);
        if (autoNewAfterPrint) {
          setPostPrintCountdown(4);
        }
      }
    };
    window.addEventListener('afterprint', handleRealAfterPrint, { once: true });
    window.setTimeout(runPostSaveOnce, 1800);

    const runPrint = () => {
      try {
        window.print();
      } catch (err) {
        console.warn('Print invocation blocked:', err);
        setDeliveryToast(
          isMr
            ? '⚠️ ब्राउझरने प्रिंट विंडो अडवली. कृपया PDF बटण दाबून प्रिंट करा किंवा नवीन टॅबमध्ये उघडा.'
            : '⚠️ Print dialog blocked by browser/iframe. Please use PDF button to print cleanly.'
        );
      }
    };

    if (needsTargetSwitch) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(runPrint));
    } else {
      runPrint();
    }
  };

  const triggerPrintWithGate = (target: 'all' | 'current' | 'custom') => {
    if (target === 'custom' && selectedPrintPages.length === 0) {
      setDeliveryToast(
        isMr
          ? '⚠️ कृपया किमान एक वैध पेज नंबर टाका (उदा. 1, 2).'
          : '⚠️ Please enter at least one valid page number (e.g. 1, 2).'
      );
      return;
    }
    if (isPrintBlockedByDue) {
      setPendingPrintMode(target);
      setShowUnpaidGateModal(true);
      return;
    }
    invokeBrowserPrintWithPostSave(target);
  };

  useEffect(() => {
    if (isCompactSplitPreview) return;
    const onPreviewKeyDown = (e: KeyboardEvent) => {
      const k = (e.key || '').toLowerCase();
      if (e.key === 'F9' || ((e.ctrlKey || e.metaKey) && k === 'p')) {
        e.preventDefault();
        e.stopPropagation();
        triggerPrintWithGate(selectedPrintPages.length < totalPages ? 'custom' : 'all');
      }
    };
    window.addEventListener('keydown', onPreviewKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onPreviewKeyDown, { capture: true });
  }, [isCompactSplitPreview, selectedPrintPages, totalPages, isPrintBlockedByDue]);

  const didAutoPrintRef = useRef(false);
  useEffect(() => {
    if (!autoTriggerPrint || didAutoPrintRef.current || isCompactSplitPreview) return;
    didAutoPrintRef.current = true;
    const timer = window.setTimeout(() => {
      triggerPrintWithGate('all');
      onAutoTriggerPrintConsumed?.();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [autoTriggerPrint, isCompactSplitPreview]);

  const handleResetPrintState = () => {
    setPrintTarget('all');
    setShowUnpaidGateModal(false);
    setShowPrintResetBat(true);
    setDeliveryToast(
      isMr
        ? 'प्रिंट रिसेट झाले! जर Windows प्रिंटर अडकला असेल किंवा प्रिंट निघत नसेल, तरच खालील फाईल डाउनलोड करून चालवा (अडकलेल्या प्रिंट्स साफ करते). प्रिंटर नीट चालत असल्यास ✕ दाबा.'
        : 'Print state reset! Only download & run this file if your Windows printer is stuck and not printing. If printing works normally, click ✕ to close.'
    );
  };

  const handleDownloadPrintQueueResetBat = () => {
    const batBlob = new Blob(
      [
        '@echo off\r\n' +
          'echo Stopping Windows Print Spooler...\r\n' +
          'net stop spooler\r\n' +
          'del /Q /F %systemroot%\\System32\\spool\\PRINTERS\\*.*\r\n' +
          'echo Restarting Windows Print Spooler...\r\n' +
          'net start spooler\r\n' +
          'echo Print Queue Cleared Successfully!\r\n' +
          'pause',
      ],
      { type: 'application/x-bat' }
    );
    triggerBlobDownload(batBlob, 'Clear_Windows_Print_Queue.bat');
  };

  const handleConfirmUnpaidRelease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseReason.trim() || !releaseAuthBy.trim()) return;
    const override = {
      releasedBy: releaseAuthBy.trim(),
      reason: releaseReason.trim(),
      releasedAt: new Date().toISOString(),
    };
    setLocalUnpaidOverride(override);
    if (onAuthorizeUnpaidRelease) {
      onAuthorizeUnpaidRelease(report.id, override);
    } else {
      saveSingleReport({ ...report, unpaidReleaseOverride: override });
    }
    logAuditEdit({
      entityType: 'PatientReport',
      entityId: report.patient.patientId,
      field: 'Unpaid Report Release (11.8)',
      oldValue: `Held (Due ₹${report.billing.balanceAmount})`,
      newValue: `Released by ${override.releasedBy}`,
      editedBy: override.releasedBy,
      reason: override.reason,
    });
    setShowUnpaidGateModal(false);
    setReleaseReason('');
    invokeBrowserPrintWithPostSave(pendingPrintMode);
  };

  const buildReportWaHref = (mobileRaw: string, msgText: string) =>
    buildDirectWhatsAppUrl(mobileRaw, msgText);

  const openWhatsAppAnchor = (url: string) => openDirectWhatsApp(url);

  const handlePrepareWhatsAppReport = () => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    const shortMsg = buildWhatsAppReportNotificationText(report, settings);
    const mobileVal = waReportMobile.trim() || patient.contact || '';
    setWaReportMobile(mobileVal);
    setWaReportMessage(shortMsg);
    setWaReportStatus(null);
    setWaReportCopied(false);
    setWaShareMessage(shortMsg);
    setWaShareLink(buildReportWaHref(mobileVal, shortMsg));
    setShowReportWaModal(true);
  };

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadPdf = async () => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    try {
      setIsExportingPdf(true);
      const desktopBridge = (window as any).patholabDesktop;
      if (desktopBridge && typeof desktopBridge.printToPdf === 'function') {
        const res = await desktopBridge.printToPdf({
          defaultFilename: buildPatientDocumentFilename({
            patientName: patient.fullName,
            dateStr: patient.reportDate || patient.sampleCollectionDate,
            ext: 'pdf',
          }),
          pageSize: pageConfig.pageSize === 'A5' ? 'A5' : 'A4',
          landscape: pageConfig.orientation === 'Landscape',
        });
        if (res?.filePath && !res?.canceled && !res?.error) {
          setDeliveryToast(
            isMr ? `✅ Selectable Vector PDF रिपोर्ट सेव्ह झाला: ${res.filePath}` : `✅ PDF report saved: ${res.filePath}`
          );
          return;
        }
        if (res?.canceled) {
          return;
        }
      }

      const { blob, bytes, filename } = await generateVectorPdfReport({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });
      triggerBlobDownload(blob, filename);
      const pdfDedupeKey = computeReportLogicalSignature({
        report,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        kind: 'pdf',
      });
      markAutoSavedLogicalKey(pdfDedupeKey);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: patient.reportDate || patient.sampleCollectionDate,
        filename,
        bytes,
        kind: 'report-pdf',
        dedupeKey: pdfDedupeKey,
      });
      setDeliveryToast(
        arc.ok
          ? isMr
            ? `✅ PDF रिपोर्ट डाउनलोड व ऑटो-फोल्डरमध्ये सेव्ह झाला (${arc.relativePath})`
            : `✅ PDF downloaded & archived to ${arc.relativePath}`
          : isMr
          ? `✅ PDF रिपोर्ट डाउनलोड झाला: ${filename}`
          : `✅ PDF report downloaded: ${filename}`
      );
    } catch (err) {
      console.error('PDF generation failed:', err);
      setDeliveryToast(isMr ? '❌ PDF तयार करताना तांत्रिक अडचण आली.' : '❌ Failed to generate PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadWordDocx = async () => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    try {
      setIsExportingDocx(true);
      const { blob, bytes, filename } = await generateWordReportDocx({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });
      triggerBlobDownload(blob, filename);
      const docxDedupeKey = computeReportLogicalSignature({
        report,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        kind: 'docx',
      });
      markAutoSavedLogicalKey(docxDedupeKey);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: patient.reportDate || patient.sampleCollectionDate,
        filename,
        bytes,
        kind: 'report-docx',
        dedupeKey: docxDedupeKey,
      });
      setDeliveryToast(
        arc.ok
          ? isMr
            ? `✅ Word (.docx) रिपोर्ट डाउनलोड व फोल्डरमध्ये सेव्ह झाला (${arc.relativePath})`
            : `✅ Word (.docx) downloaded & archived (${arc.relativePath})`
          : isMr
          ? `✅ Word (.docx) रिपोर्ट डाउनलोड झाला: ${filename}`
          : `✅ Word (.docx) downloaded: ${filename}`
      );
    } catch (err) {
      console.error('Word .docx generation failed:', err);
      setDeliveryToast(isMr ? '❌ Word (.docx) रिपोर्ट तयार करताना अडचण आली.' : '❌ Failed to generate Word (.docx).');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleSendReportTextWhatsApp = () => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    const msgText = (waReportMessage || buildWhatsAppReportNotificationText(report, settings)).trim();
    const targetMobile = waReportMobile.trim() || patient.contact || '';
    const waUrl = buildReportWaHref(targetMobile, msgText);
    setWaShareLink(waUrl);
    setWaShareMessage(msgText);
    void safeCopyText(msgText);
    logAuditEdit({
      entityType: 'PatientReport',
      entityId: report.patient.patientId,
      field: 'WhatsApp Report Notification',
      oldValue: reportStatus || 'Completed',
      newValue: `Text notification opened (${targetMobile || 'Manual'})`,
      editedBy: settings.currentUser || 'Owner / Staff',
      reason: 'Patient report ready notification sent via WhatsApp',
    });
    openWhatsAppAnchor(waUrl);
    setWaReportStatus(
      isMr
        ? '✅ WhatsApp चॅट उघडली आहे! तिथे Send बटण दाबा.'
        : '✅ WhatsApp chat opened! Press Send in WhatsApp.'
    );
  };

  const handlePreviewReportPdf = async () => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    try {
      setIsExportingPdf(true);
      const { blob, filename } = await generateVectorPdfReport({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });
      setPreviewPdfState({ blob, filename });
    } catch (err) {
      console.error('Preview PDF error:', err);
      const errMsg = isMr ? '❌ PDF दाखवताना अडचण आली.' : '❌ Failed to open PDF preview.';
      setWaReportStatus(errMsg);
      setDeliveryToast(errMsg);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleSharePdfWhatsApp = async (forceNativeShare = false) => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    try {
      setIsExportingPdf(true);
      const msgText = (waReportMessage || buildWhatsAppReportNotificationText(report, settings)).trim();
      const targetMobile = waReportMobile.trim() || patient.contact || '';
      const hasDirectPhone = Boolean(normalizeWhatsAppPhone(targetMobile));
      const { blob, filename } = await generateVectorPdfReport({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });

      const file = new File([blob], filename, { type: 'application/pdf' });
      const nav = navigator as any;
      // Only use native Share sheet when explicitly requested or when no target phone number is given
      if ((forceNativeShare || !hasDirectPhone) && nav?.canShare && nav.canShare({ files: [file] }) && typeof nav.share === 'function') {
        try {
          await nav.share({
            files: [file],
            title: `${capitalizeProperly(patient.fullName || 'Patient')} - Pathology Report`,
            text: msgText,
          });
          logAuditEdit({
            entityType: 'PatientReport',
            entityId: report.patient.patientId,
            field: 'WhatsApp Report PDF',
            oldValue: reportStatus || 'Completed',
            newValue: `PDF shared via Share sheet (${targetMobile || 'Manual'})`,
            editedBy: settings.currentUser || 'Owner / Staff',
            reason: 'PDF report shared via WhatsApp',
          });
          setWaReportStatus(isMr ? '✅ PDF रिपोर्ट Share केला!' : '✅ PDF report shared!');
          setDeliveryToast(isMr ? '✅ PDF रिपोर्ट Share केला!' : '✅ PDF report shared!');
          return;
        } catch {}
      }

      const revealedOnDesktop = await saveAndRevealBlobInDesktop(
        blob,
        filename,
        'Reports',
        patient.reportDate || patient.sampleCollectionDate
      );
      if (!revealedOnDesktop) {
        triggerBlobDownload(blob, filename);
      }
      void safeCopyText(msgText);

      const waUrl = buildReportWaHref(targetMobile, msgText);
      setWaShareLink(waUrl);
      setWaShareMessage(msgText);
      logAuditEdit({
        entityType: 'PatientReport',
        entityId: report.patient.patientId,
        field: 'WhatsApp Report PDF',
        oldValue: reportStatus || 'Completed',
        newValue: `PDF prepared & direct chat opened (${targetMobile || 'Manual'})`,
        editedBy: settings.currentUser || 'Owner / Staff',
        reason: 'PDF report prepared for direct WhatsApp number chat',
      });
      openWhatsAppAnchor(waUrl);
      const hint = revealedOnDesktop
        ? isMr
          ? `✅ ${targetMobile} ची WhatsApp चॅट उघडली व "${filename}" फोल्डरमध्ये निवडलेली (highlight) आहे — थेट चॅटमध्ये ड्रॅग करून Send दाबा!`
          : `✅ WhatsApp chat opened for ${targetMobile} and "${filename}" is highlighted in Explorer — drag it into chat and press Send!`
        : isMr
          ? `✅ ${targetMobile} ची WhatsApp चॅट थेट उघडली व "${filename}" सेव्ह केले! चॅटमध्ये ही PDF फाईल जोडून Send दाबा.`
          : `✅ Direct WhatsApp chat opened for ${targetMobile} and "${filename}" saved! Attach the PDF and tap Send.`;
      setWaReportStatus(hint);
      setDeliveryToast(hint);
    } catch (err) {
      console.error('WhatsApp PDF error:', err);
      const errMsg = isMr ? '❌ WhatsApp PDF तयार करताना अडचण आली.' : '❌ Failed to prepare PDF for WhatsApp.';
      setWaReportStatus(errMsg);
      setDeliveryToast(errMsg);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleShareWordWhatsApp = async (forceNativeShare = false) => {
    if (isPrintBlockedByDue) {
      setPendingPrintMode('all');
      setShowUnpaidGateModal(true);
      return;
    }
    try {
      setIsExportingDocx(true);
      const msgText = (waReportMessage || buildWhatsAppReportNotificationText(report, settings)).trim();
      const targetMobile = waReportMobile.trim() || patient.contact || '';
      const hasDirectPhone = Boolean(normalizeWhatsAppPhone(targetMobile));
      const { blob, filename } = await generateWordReportDocx({
        report,
        settings,
        testMasters,
        pages,
        pageConfig,
        reportStatus: reportStatus || 'Approved',
        isDuplicateCopy,
        storedSignatories,
        selectedSignatoryIds,
        leaveBlankSignature,
        technicianName,
        pathologistName,
        pathologistDegree,
      });

      const file = new File([blob], filename, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const nav = navigator as any;
      if ((forceNativeShare || !hasDirectPhone) && nav?.canShare && nav.canShare({ files: [file] }) && typeof nav.share === 'function') {
        try {
          await nav.share({
            files: [file],
            title: `${capitalizeProperly(patient.fullName || 'Patient')} - Pathology Report (Word)`,
            text: msgText,
          });
          logAuditEdit({
            entityType: 'PatientReport',
            entityId: report.patient.patientId,
            field: 'WhatsApp Report Word',
            oldValue: reportStatus || 'Completed',
            newValue: `Word (.docx) shared via Share sheet (${targetMobile || 'Manual'})`,
            editedBy: settings.currentUser || 'Owner / Staff',
            reason: 'Word report shared via WhatsApp',
          });
          setWaReportStatus(isMr ? '✅ Word (.docx) रिपोर्ट Share केला!' : '✅ Word report shared!');
          setDeliveryToast(isMr ? '✅ Word (.docx) रिपोर्ट Share केला!' : '✅ Word report shared!');
          return;
        } catch {}
      }

      const revealedOnDesktop = await saveAndRevealBlobInDesktop(
        blob,
        filename,
        'Reports',
        patient.reportDate || patient.sampleCollectionDate
      );
      if (!revealedOnDesktop) {
        triggerBlobDownload(blob, filename);
      }
      void safeCopyText(msgText);

      const waUrl = buildReportWaHref(targetMobile, msgText);
      setWaShareLink(waUrl);
      setWaShareMessage(msgText);
      logAuditEdit({
        entityType: 'PatientReport',
        entityId: report.patient.patientId,
        field: 'WhatsApp Report Word',
        oldValue: reportStatus || 'Completed',
        newValue: `Word (.docx) prepared & direct chat opened (${targetMobile || 'Manual'})`,
        editedBy: settings.currentUser || 'Owner / Staff',
        reason: 'Word report prepared for direct WhatsApp number chat',
      });
      openWhatsAppAnchor(waUrl);
      const hint = revealedOnDesktop
        ? isMr
          ? `✅ ${targetMobile} ची WhatsApp चॅट उघडली व "${filename}" फोल्डरमध्ये निवडलेली आहे — थेट चॅटमध्ये ड्रॅग करून Send दाबा!`
          : `✅ WhatsApp chat opened for ${targetMobile} and "${filename}" is highlighted in Explorer — drag it into chat and press Send!`
        : isMr
          ? `✅ ${targetMobile} ची WhatsApp चॅट थेट उघडली व "${filename}" सेव्ह केले! चॅटमध्ये ही Word फाईल जोडून Send दाबा.`
          : `✅ Direct WhatsApp chat opened for ${targetMobile} and "${filename}" saved! Attach the Word file and tap Send.`;
      setWaReportStatus(hint);
      setDeliveryToast(hint);
    } catch (err) {
      console.error('WhatsApp Word error:', err);
      const errMsg = isMr ? '❌ WhatsApp Word फाईल तयार करताना अडचण आली.' : '❌ Failed to prepare Word file for WhatsApp.';
      setWaReportStatus(errMsg);
      setDeliveryToast(errMsg);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleStatusChange = (newStatus: PatientLabReport['reportStatus']) => {
    if (newStatus === 'Cancelled') {
      setShowCancelReportModal(true);
      return;
    }
    setReportStatus(newStatus);
    onUpdateReportStatus?.(newStatus);
  };

  const handleCancelReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReportReason.trim()) return;
    setReportStatus('Cancelled');
    logAuditEdit({
      entityType: 'PatientReport',
      entityId: report.patient.patientId,
      field: 'Report Cancelled (PART 6.4)',
      oldValue: reportStatus || 'Draft',
      newValue: 'Cancelled',
      editedBy: settings.currentUser || 'Owner / Pathologist',
      reason: cancelReportReason.trim(),
    });
    onUpdateReportStatus?.('Cancelled', cancelReportReason.trim());
    setShowCancelReportModal(false);
    setCancelReportReason('');
  };

  const handleCreateRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionReason.trim()) return;
    setReportStatus('Revised');
    onUpdateReportStatus?.('Revised', revisionReason.trim());
    setShowRevisionModal(false);
    setRevisionReason('');
  };

  const fontSizeNum = Number(
    pageConfig.fontSizePt ||
      (pageConfig.fontSize === 'compact'
        ? 9.5
        : pageConfig.fontSize === 'small'
        ? 10
        : pageConfig.fontSize === 'large'
        ? 11.5
        : 10.5)
  );
  const printFontSize = `${fontSizeNum}pt`;
  const printLineSpacing = Number(
    pageConfig.lineSpacingRatio ||
      (pageConfig.lineSpacing === 'tight' ? 1.15 : pageConfig.lineSpacing === 'relaxed' ? 1.5 : 1.28)
  );
  const printLetterSpacing = Number(pageConfig.letterSpacingPx || 0);
  const printCssFontFamily = resolvePdfCssFontStack(pageConfig.fontFamily);
  const unifiedLayout = resolveUnifiedDocumentLayoutMm({
    target: 'screen',
    unified: settings.unifiedPrintControl,
    pageConfig,
  });
  const printColorMode = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'report')
      ? 'bw'
      : 'color'
    : pageConfig.printColorMode === 'color'
    ? 'color'
    : 'bw';
  const headerIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'header')
    : printColorMode === 'bw';
  const footerIsBw = settings.unifiedPrintControl
    ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'footer')
    : printColorMode === 'bw';
  const lhEffectiveFilter = (sectionBw: boolean): string | undefined => {
    const mode = reportLetterhead?.colorMode || 'inherit';
    if (mode === 'bw') return 'grayscale(100%) contrast(1.06)';
    if (mode === 'color') return undefined;
    return sectionBw ? 'grayscale(100%) contrast(1.06)' : undefined;
  };
  const pal = getPrintPalette(printColorMode);
  const printSheetHmm =
    pageConfig.pageSize === 'A5'
      ? pageConfig.orientation === 'Landscape' ? 148 : 210
      : pageConfig.orientation === 'Landscape' ? 210 : 297;
  const printableInnerMinHmm = Math.max(
    80,
    Number((printSheetHmm - unifiedLayout.marginTopMm - unifiedLayout.marginBottomMm - 6).toFixed(1))
  );
  const syncColorModeToUnified = (nextMode: 'bw' | 'color') => {
    updatePageConfig({ ...pageConfig, printColorMode: nextMode });
    if (onUpdateSettings) {
      const current = normalizeUnifiedPrintControl(settings.unifiedPrintControl);
      onUpdateSettings({
        ...settings,
        unifiedPrintControl: {
          ...current,
          color: {
            ...current.color,
            report: nextMode,
          },
        },
      });
    }
  };
  const syncHeaderHeightToUnified = (nextH: number) => {
    const clampedH = Math.max(0, Math.min(100, nextH));
    updatePageConfig({ ...pageConfig, headerHeightMm: clampedH });
    if (onUpdateSettings) {
      const current = normalizeUnifiedPrintControl(settings.unifiedPrintControl);
      onUpdateSettings({
        ...settings,
        unifiedPrintControl: { ...current, headerHeightMm: clampedH },
      });
    }
  };
  const syncFooterHeightToUnified = (nextF: number) => {
    const clampedF = Math.max(0, Math.min(90, nextF));
    updatePageConfig({ ...pageConfig, footerHeightMm: clampedF });
    if (onUpdateSettings) {
      const current = normalizeUnifiedPrintControl(settings.unifiedPrintControl);
      onUpdateSettings({
        ...settings,
        unifiedPrintControl: { ...current, footerHeightMm: clampedF },
      });
    }
  };

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          @page {
            size: ${pageConfig.pageSize === 'A5' ? 'A5' : 'A4'} ${pageConfig.orientation.toLowerCase()};
            margin: ${unifiedLayout.marginTopMm}mm ${unifiedLayout.marginRightMm}mm ${unifiedLayout.marginBottomMm}mm ${unifiedLayout.marginLeftMm}mm;
          }
          html, body, #root, .patholab-ui, .print-report-container, .report-preview-zoom-wrap {
            display: block !important;
            background: #ffffff !important;
            color: #000000 !important;
            overflow: visible !important;
            height: auto !important;
            min-height: 0 !important;
            transform: none !important;
            zoom: 1 !important;
            margin: 0 !important;
            padding: 0 !important;
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
          }
          .no-print {
            display: none !important;
          }
          .report-page-sheet {
            min-height: ${pageConfig.footerAnchorPosition === 'bottom' ? `${printableInnerMinHmm}mm` : '0'} !important;
            height: auto !important;
          }
          .report-page-sheet.report-page-tightened {
            font-size: 90% !important;
            line-height: 1.12 !important;
          }
          .report-page-sheet.report-page-tightened table td,
          .report-page-sheet.report-page-tightened table th {
            padding-top: 1px !important;
            padding-bottom: 1px !important;
            line-height: 1.12 !important;
          }
          .report-page-sheet.report-page-tightened .profile-section {
            margin-top: 2px !important;
            margin-bottom: 2px !important;
          }
          .report-page-sheet table td,
          .report-page-sheet table th,
          .report-page-sheet p,
          .report-page-sheet span,
          .report-page-sheet div {
            -webkit-font-smoothing: antialiased;
          }
          .report-page-sheet table td {
            color: #000000 !important;
          }
          ${
            printTarget === 'current'
              ? `
            .report-page-sheet {
              display: none !important;
              padding: 0 !important;
              width: 100% !important;
              max-width: 100% !important;
              box-sizing: border-box !important;
            }
            #report-page-${activePreviewPage} {
              display: flex !important;
              flex-direction: column !important;
              page-break-after: auto !important;
              break-after: auto !important;
              box-shadow: none !important;
              border: none !important;
              margin: 0 auto !important;
              padding: 0 !important;
              width: 100% !important;
              max-width: 100% !important;
            }
          `
              : printTarget === 'custom' && selectedPrintPages.length > 0
              ? `
            .report-page-sheet {
              display: none !important;
              padding: 0 !important;
              width: 100% !important;
              max-width: 100% !important;
              box-sizing: border-box !important;
            }
            ${selectedPrintPages
              .map((pg, idx) => {
                const isLastSel = idx === selectedPrintPages.length - 1;
                return `#report-page-${pg} {
                  display: flex !important;
                  flex-direction: column !important;
                  page-break-after: ${isLastSel ? 'auto' : 'always'} !important;
                  break-after: ${isLastSel ? 'auto' : 'page'} !important;
                  box-shadow: none !important;
                  border: none !important;
                  margin: 0 auto !important;
                  padding: 0 !important;
                  width: 100% !important;
                  max-width: 100% !important;
                }`;
              })
              .join('\n')}
          `
              : `
            .report-page-sheet {
              display: flex !important;
              flex-direction: column !important;
              page-break-after: always !important;
              break-after: page !important;
              box-shadow: none !important;
              border: none !important;
              margin: 0 auto !important;
              padding: 0 !important;
              width: 100% !important;
              max-width: 100% !important;
              box-sizing: border-box !important;
            }
            .report-page-sheet:last-of-type {
              page-break-after: auto !important;
              break-after: auto !important;
            }
          `
          }
        }
      `}</style>

      {/* Post-Print Completion Banner — safely transitions to fresh New Patient without losing PDF/WhatsApp */}
      {postPrintPrompt && onNewPatient && (
        <div className="no-print bg-[#ECFDF5] border-2 border-[#059669] rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="text-sm font-bold text-[#065F46]">
            {postPrintCountdown !== null
              ? isMr
                ? `✅ रिपोर्ट प्रिंट पूर्ण झाले! ${postPrintCountdown} सेकंदात नवीन रुग्ण नोंदणी सुरू होत आहे...`
                : `✅ Report printed! Opening fresh New Patient entry in ${postPrintCountdown}s...`
              : isMr
              ? '✅ रिपोर्ट प्रिंट पूर्ण झाले! पुढील रुग्णाची नोंदणी सुरू करायची का?'
              : '✅ Report printed! Ready to start the next patient?'}
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPostPrintCountdown(null);
                setPostPrintPrompt(false);
                onNewPatient();
              }}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-bold cursor-pointer"
            >
              {isMr ? '+ आत्ताच नवीन रुग्ण सुरू करा' : '+ Start New Patient Now'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPostPrintCountdown(null);
                setPostPrintPrompt(false);
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-[#059669] text-[#065F46] text-xs sm:text-sm font-bold cursor-pointer"
            >
              {isMr ? 'येथेच थांबा (PDF/WhatsApp)' : 'Stay Here (PDF/WhatsApp)'}
            </button>
          </div>
        </div>
      )}

      {/* Top Print Control Bar */}
      <div className="no-print pl-chrome-bar w-full min-w-0 max-w-full p-2.5 sm:p-3.5 rounded-2xl shadow-sm border-2 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#94A3B8] pb-2.5 w-full min-w-0">
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0 max-w-full">
            <button
              type="button"
              onClick={onBack}
              className="pl-btn-tactile pl-toolbar-btn bg-[#B91C1C] hover:bg-red-800 text-white border border-[#7F1D1D]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isMr ? 'मुख्य फॉर्म' : 'Back to Editor'}</span>
            </button>
            {onGoToEntryBilling && (
              <button
                type="button"
                onClick={onGoToEntryBilling}
                className="pl-btn-tactile pl-toolbar-btn bg-[#1D4ED8] hover:bg-blue-800 text-white border border-[#1E40AF]"
                title={isMr ? 'थेट पहिल्या पेजवर (नोंदणी व बिलिंग) जा' : 'Go directly to Page 1 (Entry & Billing)'}
              >
                <span>{isMr ? 'एंट्री व बिलिंग' : 'Entry & Billing'}</span>
              </button>
            )}
            {onNewPatient && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPostPrintCountdown(null);
                    setPostPrintPrompt(false);
                    onNewPatient();
                  }}
                  className="pl-btn-tactile pl-toolbar-btn bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49]"
                  title={isMr ? 'जुना रिपोर्ट बंद करून नवीन रुग्णाची नोंदणी सुरू करा (F3)' : 'Start fresh New Patient Entry (F3)'}
                >
                  <span>{isMr ? '+ नवीन रुग्ण' : '+ New Patient'}</span>
                </button>
                <label
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#94A3B8] text-[11px] font-bold text-[#17324D] cursor-pointer select-none min-h-[34px]"
                  title={isMr ? 'प्रिंट पूर्ण झाल्यावर 4 सेकंदात आपोआप नवीन रुग्ण उघडा' : 'Auto-open New Patient 4s after print completes'}
                >
                  <input
                    type="checkbox"
                    checked={autoNewAfterPrint}
                    onChange={toggleAutoNewAfterPrint}
                    className="w-3.5 h-3.5 accent-[#0F766E]"
                  />
                  <span>{isMr ? 'प्रिंटनंतर नवीन रुग्ण' : 'Auto-New'}</span>
                </label>
              </>
            )}

            <div className="min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-white text-[#152230] border border-[#64748B] rounded-lg text-xs sm:text-sm font-extrabold">
              <Layers className="w-4 h-4 text-[#0F766E]" />
              <span>{isMr ? `एकूण ${totalPages} पेजेस` : `Total ${totalPages} Pages`}</span>
              <span className="text-xs text-[#475569] font-bold">
                ({activeResults.length} {isMr ? 'चाचण्या' : 'tests'})
              </span>
            </div>

            <div
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold flex items-center gap-1.5 border ${
                reportStatus === 'Approved'
                  ? 'bg-[#DCFCE7] text-[#166534] border-emerald-500'
                  : reportStatus === 'Revised'
                  ? 'bg-[#EFF6FF] text-[#1D4ED8] border-blue-500'
                  : reportStatus === 'Printed'
                  ? 'bg-white text-[#152230] border-[#64748B]'
                  : 'bg-[#FEF3C7] text-[#78350F] border-[#B45309]'
              }`}
            >
              {reportStatus === 'Approved' ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
              <span>{reportStatus}</span>
            </div>

            {isPrintBlockedByDue && (
              <div className="min-h-[36px] px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold bg-[#FEE2E2] text-[#991B1B] border border-red-500 flex items-center gap-1.5">
                <Lock className="w-4 h-4" />
                <span>
                  {isMr
                    ? `पेमेंट बाकी ₹${report.billing.balanceAmount} (होल्ड)`
                    : `Hold: Due ₹${report.billing.balanceAmount}`}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 min-w-0 max-w-full">
            {/* Primary Action Sequence: Print -> PDF -> Word -> WhatsApp */}
            <button
              type="button"
              onClick={() => triggerPrintWithGate('all')}
              className="pl-btn-tactile pl-toolbar-btn bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49]"
            >
              <Printer className="w-4 h-4" />
              <span>{isMr ? 'सर्व पेजेस प्रिंट करा' : 'Print All Pages'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="pl-btn-tactile pl-toolbar-btn bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white border border-[#1E3A8A]"
              title={isMr ? 'संपूर्ण रिपोर्ट PDF मध्ये डाउनलोड करा' : 'Download Full Report PDF'}
            >
              <Download className="w-4 h-4" />
              <span>{isExportingPdf ? (isMr ? 'PDF तयार...' : 'PDF...') : 'PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadWordDocx}
              disabled={isExportingDocx}
              className="pl-btn-tactile pl-toolbar-btn bg-[#0369A1] hover:bg-sky-800 disabled:opacity-60 text-white border border-[#075985]"
              title={isMr ? 'संपूर्ण रिपोर्ट Word (.docx) फाईलमध्ये डाउनलोड करा' : 'Download Full Report Word (.docx)'}
            >
              <FileText className="w-4 h-4" />
              <span>{isExportingDocx ? 'Word...' : 'Word (.docx)'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrepareWhatsAppReport}
              className="pl-btn-tactile pl-toolbar-btn bg-[#166534] hover:bg-emerald-800 text-white border border-[#14532D]"
              title={isMr ? 'WhatsApp वर संपूर्ण रिपोर्ट पाठवा' : 'Share full report on WhatsApp'}
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp</span>
            </button>

            <select
              value={reportStatus}
              onChange={(e) => handleStatusChange(e.target.value as any)}
              title={isMr ? 'रिपोर्टची सध्याची स्थिती बदला' : 'Change current report status'}
              className="min-h-[36px] px-2.5 py-1 bg-white border border-[#64748B] rounded-lg text-xs sm:text-sm font-extrabold text-[#152230] cursor-pointer"
            >
              <option value="Result Pending">{isMr ? 'निकाल बाकी' : 'Result Pending'}</option>
              <option value="Draft">{isMr ? 'मसुदा' : 'Draft'}</option>
              <option value="Verification Pending">{isMr ? 'तपासणी बाकी' : 'Verification Pending'}</option>
              <option value="Recheck Required">{isMr ? 'पुन्हा तपासा' : 'Recheck Required'}</option>
              <option value="Approved">{isMr ? 'मंजूर' : 'Approved'}</option>
              <option value="Printed">{isMr ? 'प्रिंट झाले' : 'Printed'}</option>
              <option value="Delivered">{isMr ? 'दिला आहे' : 'Delivered'}</option>
              <option value="Cancelled">{isMr ? 'रद्द' : 'Cancelled'}</option>
            </select>

            <button
              type="button"
              onClick={() => setShowSettingsDrawer(!showSettingsDrawer)}
              className="pl-btn-tactile pl-toolbar-btn bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B]"
              title={isMr ? 'हेडर, फुटर, पेज साइज व मार्जिन सेटिंग्ज' : 'Header, Footer & Page Settings'}
            >
              <Sliders className="w-4 h-4 text-[#0F766E]" />
              <span>{isMr ? 'हेडर/फुटर व पेज सेटिंग्ज' : 'Page Setup'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPaymentQrModal(true)}
              className={`pl-btn-tactile pl-toolbar-btn border ${
                pageConfig.reportPaymentQrEnabled && !hideReportQrThisReport
                  ? 'bg-[#0F766E] hover:bg-[#115E59] text-white border-[#0A4F49]'
                  : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
              }`}
              title={isMr ? 'रिपोर्टवर स्टॅटिक पेमेंट QR सेटिंग्ज (अमाऊंटशिवाय)' : 'Static Payment QR Settings for Reports'}
            >
              <QrCode className={`w-4 h-4 ${pageConfig.reportPaymentQrEnabled && !hideReportQrThisReport ? 'text-amber-200' : 'text-[#B45309]'}`} />
              <span>
                {isMr ? 'पेमेंट QR सेटिंग्ज' : 'Payment QR'}
                {pageConfig.reportPaymentQrEnabled && !hideReportQrThisReport ? (isMr ? ' • चालू' : ' • ON') : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => syncColorModeToUnified(printColorMode === 'color' ? 'bw' : 'color')}
              className={`pl-btn-tactile pl-toolbar-btn border ${
                printColorMode === 'color'
                  ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-[#1E3A8A]'
                  : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
              }`}
              title={
                isMr
                  ? 'ब्लॅक अँड व्हाईट किंवा कलर प्रिंट मोड बदला (प्रिंट, PDF व Word सर्वत्र लागू)'
                  : 'Switch between Black & White and Color Print mode (applies to Print, PDF & Word)'
              }
            >
              <Palette className={`w-4 h-4 ${printColorMode === 'color' ? 'text-amber-200' : 'text-[#0F4C81]'}`} />
              <span>
                {printColorMode === 'color'
                  ? isMr
                    ? 'कलर प्रिंट'
                    : 'Color Print'
                  : isMr
                  ? 'ब्लॅक अँड व्हाईट'
                  : 'B&W Print'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLeaveBlankSignature(!leaveBlankSignature)}
              className={`pl-btn-tactile pl-toolbar-btn border ${
                leaveBlankSignature
                  ? 'bg-[#DCFCE7] text-[#166534] border-emerald-500'
                  : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
              }`}
              title={isMr ? 'सहीसाठी कोरी जागा सोडा (मॅन्युअल सही)' : 'Leave blank manual signature space'}
            >
              <PenTool className="w-4 h-4" />
              <span>
                {isMr
                  ? leaveBlankSignature
                    ? '✓ कोरी सही जागा'
                    : 'कोरी सही'
                  : leaveBlankSignature
                  ? '✓ Blank Sign'
                  : 'Blank Sign'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsDuplicateCopy(!isDuplicateCopy)}
              className={`pl-btn-tactile pl-toolbar-btn border ${
                isDuplicateCopy
                  ? 'bg-[#FEF3C7] text-[#78350F] border-[#B45309]'
                  : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
              }`}
              title={
                isMr
                  ? 'रिपोर्टवर दुसरी प्रत हे लेबल सुरू किंवा बंद करा'
                  : 'Toggle DUPLICATE COPY badge on the report'
              }
            >
              <span>
                {isMr
                  ? isDuplicateCopy
                    ? '✓ दुसरी प्रत'
                    : '+ दुसरी प्रत'
                  : isDuplicateCopy
                  ? '✓ DUPLICATE COPY'
                  : '+ DUPLICATE'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowRevisionModal(true)}
              className="pl-btn-tactile pl-toolbar-btn bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] border border-[#1D4ED8]"
              title={
                isMr
                  ? 'या रिपोर्टमध्ये दुरुस्तीची नोंद करा आणि कारण लिहा'
                  : 'Create a tracked revision of this report with a reason'
              }
            >
              <Edit3 className="w-4 h-4" />
              <span>{isMr ? 'दुरुस्ती' : 'Revise'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetPrintState}
              className="pl-btn-tactile pl-toolbar-btn bg-[#FEF3C7] hover:bg-amber-200 text-[#78350F] border border-[#B45309]"
              title={
                isMr
                  ? 'प्रिंटर किंवा प्रिंट काम अडकल्यास ते रिसेट करा'
                  : 'Reset stuck print job or clear Windows print queue'
              }
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isMr ? 'प्रिंट रिसेट' : 'Reset Print'}</span>
            </button>

            {totalPages >= 1 && (
              <div className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-[#64748B]">
                <label className="text-xs font-extrabold text-[#152230] whitespace-nowrap" htmlFor="report-page-numbers-input">
                  {isMr ? 'पेजेस:' : 'Pages:'}
                </label>
                <input
                  id="report-page-numbers-input"
                  type="text"
                  value={pageNumbersInput}
                  onChange={(e) => setPageNumbersInput(e.target.value)}
                  placeholder="1, 2"
                  title={isMr ? 'जे पेज नंबर काढाल ते प्रिंट होणार नाहीत (उदा. 1, 3 किंवा 1-2)' : 'Remove any page number to skip printing it (e.g. 1, 3 or 1-2)'}
                  className="w-20 min-h-[30px] px-2 py-0.5 rounded bg-[#F8FAFC] text-[#152230] font-mono font-bold text-xs border border-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
                {totalPages > 1 && (
                  <button
                    type="button"
                    onClick={() => triggerPrintWithGate('custom')}
                    className="pl-btn-tactile min-h-[30px] flex items-center gap-1 px-2.5 py-0.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#78350F] text-xs font-extrabold rounded border border-[#B45309] cursor-pointer whitespace-nowrap"
                    title={isMr ? 'फक्त वरील निवडलेले पेजेस प्रिंट करा' : 'Print only the entered page numbers'}
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isMr ? `प्रिंट (${selectedPrintPages.length}/${totalPages})` : `Print (${selectedPrintPages.length}/${totalPages})`}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {miniWordToast && (
          <div className="no-print fixed bottom-5 right-5 z-[120] pointer-events-none bg-slate-950/95 text-emerald-300 border border-emerald-500/60 px-3.5 py-2 rounded-lg shadow-xl text-xs font-bold">
            {miniWordToast}
          </div>
        )}

        {(deliveryToast || showPrintResetBat) && (
          <div className="bg-[#DCFCE7] border border-emerald-400 text-[#166534] px-4 py-2.5 rounded-xl text-sm font-bold flex flex-wrap items-center justify-between gap-2">
            <span>{deliveryToast || ''}</span>
            <div className="flex flex-wrap items-center gap-2">
              {showPrintResetBat && (
                <button
                  type="button"
                  onClick={handleDownloadPrintQueueResetBat}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#92400E] hover:bg-amber-800 text-white rounded-lg text-sm font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isMr
                      ? 'प्रिंटर साफ फाईल (.bat)'
                      : 'Download Clear_Windows_Print_Queue.bat'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setWaShareLink(null);
                  setDeliveryToast(null);
                  setShowPrintResetBat(false);
                }}
                className="min-h-[38px] px-2.5 text-[#166534] hover:text-black font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}

        {isDuplicateCopy && (settings.reprintFeeAmount || 0) > 0 && (
          <div className="bg-[#FEF3C7] border border-amber-400 text-[#92400E] px-4 py-2 rounded-xl text-sm font-bold flex items-center justify-between">
            <span>
              {isMr
                ? `रिप्रिंट शुल्क लागू: ₹${settings.reprintFeeAmount} प्रति प्रत`
                : `Configured Reprint Fee: ₹${settings.reprintFeeAmount} per duplicate copy`}
            </span>
          </div>
        )}

        {/* Page Selector & Print Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm w-full min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 py-0.5">
            <span className="text-[#334155] font-extrabold whitespace-nowrap">{isMr ? 'पेज निवडा:' : 'Select Page:'}</span>
            {pages.map((p) => (
              <button
                key={p.pageNumber}
                type="button"
                onClick={() => {
                  setActivePreviewPage(p.pageNumber);
                  const el = document.getElementById(`report-page-${p.pageNumber}`);
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`pl-btn-tactile min-h-[34px] px-3 py-1 rounded-lg font-extrabold text-xs sm:text-sm cursor-pointer flex items-center gap-1.5 border whitespace-nowrap ${
                  activePreviewPage === p.pageNumber
                    ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                    : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
                }`}
              >
                <span>Page {p.pageNumber}</span>
                <span className="text-xs opacity-90">({p.testCount})</span>
              </button>
            ))}
          </div>

          <div className="flex items-center flex-wrap gap-2.5 text-xs sm:text-sm text-[#334155] font-bold">
            <span>
              {isMr ? 'पेज:' : 'Size:'}{' '}
              <strong className="text-[#152230]">
                {pageConfig.pageSize} {pageConfig.orientation}
              </strong>
            </span>
            <span>
              {isMr ? 'फॉन्ट:' : 'Font:'}{' '}
              <strong className="text-[#152230]">
                {printFontSize} ({printLineSpacing.toFixed(2)}×)
              </strong>
            </span>
            {totalPages > 1 && (
              <button
                type="button"
                onClick={handleFitAllOnSinglePage}
                className="pl-btn-tactile min-h-[32px] px-2.5 py-1 rounded-lg bg-[#0F766E] hover:bg-[#115E59] border border-[#0A4F49] text-white text-xs font-extrabold cursor-pointer"
                title={isMr ? '२–३ पेजवरच्या सर्व टेस्ट एकाच पेजवर एकत्र घ्या' : 'Combine tests from all pages onto 1 single page'}
              >
                {isMr ? '⤓ सर्व टेस्ट १ पेजवर आणा' : '⤓ Fit All on 1 Page'}
              </button>
            )}
            {activeResults.length > 1 && (
              <button
                type="button"
                onClick={() => setShowPageShiftDrawer(!showPageShiftDrawer)}
                className={`pl-btn-tactile min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-extrabold cursor-pointer ${
                  showPageShiftDrawer
                    ? 'bg-[#1D4ED8] border-[#1E3A8A] text-white'
                    : 'bg-white hover:bg-[#F1F5F9] border-[#64748B] text-[#152230]'
                }`}
              >
                {isMr ? 'पेज शिफ्ट व्यवस्था' : 'Shift Tests Across Pages'}
              </button>
            )}
            {hasPageShifts && (
              <button
                type="button"
                onClick={handleResetPageShifts}
                className="pl-btn-tactile min-h-[32px] px-2.5 py-1 rounded-lg bg-[#FEF3C7] hover:bg-amber-200 border border-[#B45309] text-[#78350F] text-xs font-extrabold cursor-pointer"
              >
                {isMr ? 'पेज शिफ्ट रिसेट' : 'Reset Page Shifts'}
              </button>
            )}
            <span className="text-[#0F766E] font-bold">Official Print: English</span>
          </div>
        </div>
      </div>

      {/* Unpaid Hold Gate Modal */}
      {showUnpaidGateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in no-print">
          <form
            onSubmit={handleConfirmUnpaidRelease}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-[#263746] border-2 border-red-300 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-[#B91C1C] border-b border-red-100 pb-3">
              <Lock className="w-5 h-5" />
              <h3 className="font-bold text-lg">{isMr ? 'बाकी पेमेंट — रिपोर्ट होल्ड' : 'Unpaid Report Hold'}</h3>
            </div>
            <div className="bg-[#FEE2E2] border border-red-300 p-3.5 rounded-xl text-[15px] text-[#B91C1C] space-y-1.5">
              <p className="font-bold">
                {isMr
                  ? `या रुग्णाचे ₹${report.billing.balanceAmount} पेमेंट बाकी आहे. बाकी असल्यास रिपोर्ट होल्ड ठेवला जातो.`
                  : `Patient has ₹${report.billing.balanceAmount} balance due. Reports are held when payment is pending.`}
              </p>
              <p className="text-sm text-[#263746]">
                {isMr
                  ? 'फक्त Owner / Authorized Admin विशेष कारणासह रिपोर्ट रिलीज करू शकतात.'
                  : 'Only Owner / Authorized Admin may release under exceptional circumstances with an audit reason.'}
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'मंजुरी देणारा अधिकृत व्यक्ती (Owner / Admin): *' : 'Authorized By: *'}
              </label>
              <input
                type="text"
                required
                value={releaseAuthBy}
                onChange={(e) => setReleaseAuthBy(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'विशेष कारण (Mandatory Release Reason): *' : 'Mandatory Release Reason: *'}
              </label>
              <textarea
                rows={3}
                required
                value={releaseReason}
                onChange={(e) => setReleaseReason(e.target.value)}
                placeholder={isMr ? 'उदा. डॉक्टरांच्या विनंतीवरून तात्पुरती प्रत...' : 'e.g. Emergency physician request...'}
                className="w-full min-h-[96px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowUnpaidGateModal(false)}
                className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] hover:bg-[#E9EEF2] text-[#263746] border border-[#CBD5E1] text-sm sm:text-base font-bold rounded-xl cursor-pointer"
              >
                {isMr ? 'रद्द (होल्ड ठेवा)' : 'Cancel (Keep Hold)'}
              </button>
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm sm:text-base font-bold rounded-xl cursor-pointer"
              >
                {isMr ? 'मंजुरी देऊन प्रिंट करा' : 'Authorize & Print'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Report Modal */}
      {showCancelReportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in no-print">
          <form
            onSubmit={handleCancelReportSubmit}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-[#263746] border-2 border-red-300 shadow-2xl"
          >
            <h3 className="font-bold text-lg text-[#B91C1C]">
              {isMr ? 'अहवाल रद्द करा (Cancel Report)' : 'Cancel Pathology Report'}
            </h3>
            <p className="text-[15px] text-[#4B5563]">
              {isMr
                ? 'अहवाल रद्द केल्यास प्रिंटवर CANCELLED REPORT वॉटरमार्क येईल व ऑडिटमध्ये कारण जतन होईल.'
                : 'Cancelling marks the sheet as CANCELLED REPORT and records an audit log.'}
            </p>
            <textarea
              rows={3}
              required
              value={cancelReportReason}
              onChange={(e) => setCancelReportReason(e.target.value)}
              placeholder={isMr ? 'रद्द करण्याचे कारण नोंदवा...' : 'Mandatory cancellation reason...'}
              className="w-full min-h-[96px] p-3 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCancelReportModal(false)}
                className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
              >
                {isMr ? 'मागे' : 'Back'}
              </button>
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
              >
                {isMr ? 'रद्द निश्चित करा' : 'Confirm Cancel'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Revision Modal */}
      {showRevisionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in no-print">
          <form
            onSubmit={handleCreateRevision}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <h3 className="font-bold text-lg text-[#17324D] flex items-center gap-2">
              <Edit3 className="w-5 h-5 text-[#1D4ED8]" />
              <span>{isMr ? 'दुरुस्त अहवाल नोंद (Revised Report)' : 'Create Revised Report'}</span>
            </h3>
            <p className="text-[15px] text-[#4B5563]">
              {isMr
                ? 'हा अहवाल पूर्वी Approved केलेला आहे. बदल करण्याचे अधिकृत कारण नोंदवून नवीन Revised आवृत्ती तयार करा:'
                : 'This report was previously approved. Please enter the reason for revision:'}
            </p>
            <textarea
              rows={3}
              value={revisionReason}
              onChange={(e) => setRevisionReason(e.target.value)}
              placeholder={isMr ? 'उदा. सॅम्पल रिपीट करून सुधारित रीडिंग...' : 'Reason for revision...'}
              className="w-full min-h-[96px] p-3 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              required
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowRevisionModal(false)}
                className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
              >
                {isMr ? 'रद्द' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
              >
                {isMr ? 'दुरुस्ती जतन करा' : 'Save Revision'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ReportPaymentQrModal
        isOpen={showPaymentQrModal}
        onClose={() => setShowPaymentQrModal(false)}
        pageConfig={pageConfig}
        onChange={updatePageConfig}
        hideForThisReportOnly={hideReportQrThisReport}
        onToggleHideForThisReport={setHideReportQrThisReport}
        labName={settings.labName}
        language={language}
      />

      {/* Page Setup Settings Drawer */}
      {showSettingsDrawer && (
        <div className="no-print bg-white p-5 rounded-2xl shadow-md border border-[#D4DEE6] space-y-4 animate-in fade-in text-[#263746]">
          <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-3">
            <h3 className="font-bold text-[#17324D] text-base sm:text-lg flex items-center gap-2">
              <Sliders className="w-5 h-5 text-[#0F766E]" />
              <span>
                {isMr
                  ? 'प्रिंट लेटरहेड, हेडर/फुटर उंची, पेज साइज व मार्जिन कंट्रोल'
                  : 'Print Paper Size, Fonts, Margins, Letterhead & Signatories'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowSettingsDrawer(false)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#4B5563] hover:text-[#17324D] hover:bg-[#F3F6F8] rounded-xl font-bold cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'पेज आकार (Page Size):' : 'Page Size:'}
              </label>
              <select
                value={pageConfig.pageSize}
                onChange={(e) => updatePageConfig({ ...pageConfig, pageSize: e.target.value as any })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="A4">A4 Standard</option>
                <option value="A5">A5 Compact</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'दिशानिर्देश (Orientation):' : 'Orientation:'}
              </label>
              <select
                value={pageConfig.orientation}
                onChange={(e) => updatePageConfig({ ...pageConfig, orientation: e.target.value as any })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="Portrait">{isMr ? 'Portrait (उभे)' : 'Portrait'}</option>
                <option value="Landscape">{isMr ? 'Landscape (आडवे)' : 'Landscape'}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'प्रोफाईल मांडणी (Layout):' : 'Profile Layout:'}
              </label>
              <select
                value={pageConfig.profileLayoutMode}
                onChange={(e) => updatePageConfig({ ...pageConfig, profileLayoutMode: e.target.value as any })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="multiple-per-page">{isMr ? 'अनेक एकाच पेजवर' : 'Multiple on One Page'}</option>
                <option value="keep-together">{isMr ? 'संपूर्ण प्रोफाईल एकत्र ठेवा' : 'Keep Profile Together'}</option>
                <option value="start-new-page">{isMr ? 'प्रत्येक प्रोफाईल नवीन पेजवर' : 'Always Start New Page'}</option>
                <option value="allow-split">{isMr ? 'मोठा असल्यास स्प्लिट करा' : 'Allow Profile Split'}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'प्रति पेज चाचण्या (Tests Per Page):' : 'Tests Per Page Limit:'}
              </label>
              <select
                value={pageConfig.testsPerPage ?? 0}
                onChange={(e) => updatePageConfig({ ...pageConfig, testsPerPage: Number(e.target.value) })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value={0}>{isMr ? 'Auto (सुटसुटीत ऑटो फिट)' : 'Auto (Smart Fit)'}</option>
                <option value={14}>14 Tests / Page</option>
                <option value={16}>16 Tests / Page</option>
                <option value={18}>18 Tests / Page</option>
                <option value={20}>20 Tests / Page</option>
                <option value={22}>22 Tests / Page (CBC Ideal)</option>
                <option value={24}>24 Tests / Page</option>
                <option value={28}>28 Tests / Page</option>
                <option value={32}>32 Tests / Page</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'रुग्ण माहिती दाखवा:' : 'Patient Details on:'}
              </label>
              <select
                value={pageConfig.patientDetailsOn}
                onChange={(e) => updatePageConfig({ ...pageConfig, patientDetailsOn: e.target.value as any })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="first-page">{isMr ? 'फक्त पहिल्या पेजवर' : 'First Page Only'}</option>
                <option value="every-page">{isMr ? 'प्रत्येक पेजवर' : 'Every Page'}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[15px] font-bold text-[#263746]">
                  {isMr ? 'प्रिंट फॉन्ट आकार (pt):' : 'Print Font Size (pt):'}
                </label>
                <span className="font-mono font-bold text-[#0F766E] text-sm">{fontSizeNum.toFixed(1)} pt</span>
              </div>
              <div className="min-h-[44px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() => {
                    const nextPt = Math.max(8.5, Number((fontSizeNum - 0.5).toFixed(1)));
                    updatePageConfig({
                      ...pageConfig,
                      fontSizePt: nextPt,
                      fontSize: nextPt <= 9.5 ? 'compact' : nextPt <= 10 ? 'small' : nextPt >= 11.5 ? 'large' : 'medium',
                    });
                  }}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={8.5}
                  max={14}
                  step={0.5}
                  value={fontSizeNum}
                  onChange={(e) => {
                    const nextPt = Number(e.target.value);
                    updatePageConfig({
                      ...pageConfig,
                      fontSizePt: nextPt,
                      fontSize: nextPt <= 9.5 ? 'compact' : nextPt <= 10 ? 'small' : nextPt >= 11.5 ? 'large' : 'medium',
                    });
                  }}
                  className="flex-1 cursor-pointer accent-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nextPt = Math.min(14, Number((fontSizeNum + 0.5).toFixed(1)));
                    updatePageConfig({
                      ...pageConfig,
                      fontSizePt: nextPt,
                      fontSize: nextPt <= 9.5 ? 'compact' : nextPt <= 10 ? 'small' : nextPt >= 11.5 ? 'large' : 'medium',
                    });
                  }}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[15px] font-bold text-[#263746]">
                  {isMr ? 'ओळीतील अंतर (Line Space):' : 'Line Spacing:'}
                </label>
                <span className="font-mono font-bold text-[#0F766E] text-sm">
                  {printLineSpacing.toFixed(2)}×
                </span>
              </div>
              <div className="min-h-[44px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() => {
                    const nextRatio = Math.max(1.05, Number((printLineSpacing - 0.05).toFixed(2)));
                    updatePageConfig({
                      ...pageConfig,
                      lineSpacingRatio: nextRatio,
                      lineSpacing: nextRatio <= 1.2 ? 'tight' : nextRatio >= 1.45 ? 'relaxed' : 'normal',
                    });
                  }}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={1.05}
                  max={1.8}
                  step={0.05}
                  value={printLineSpacing}
                  onChange={(e) => {
                    const nextRatio = Number(e.target.value);
                    updatePageConfig({
                      ...pageConfig,
                      lineSpacingRatio: nextRatio,
                      lineSpacing: nextRatio <= 1.2 ? 'tight' : nextRatio >= 1.45 ? 'relaxed' : 'normal',
                    });
                  }}
                  className="flex-1 cursor-pointer accent-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nextRatio = Math.min(1.8, Number((printLineSpacing + 0.05).toFixed(2)));
                    updatePageConfig({
                      ...pageConfig,
                      lineSpacingRatio: nextRatio,
                      lineSpacing: nextRatio <= 1.2 ? 'tight' : nextRatio >= 1.45 ? 'relaxed' : 'normal',
                    });
                  }}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'हेडर उंची (Header Height mm):' : 'Header Height (mm):'}
              </label>
              <div className="min-h-[44px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() => syncHeaderHeightToUnified(Math.max(0, unifiedLayout.headerHeightMm - 2))}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={unifiedLayout.headerHeightMm}
                  onChange={(e) => syncHeaderHeightToUnified(Number(e.target.value))}
                  className="flex-1 cursor-pointer accent-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => syncHeaderHeightToUnified(Math.min(90, unifiedLayout.headerHeightMm + 2))}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  +
                </button>
                <span className="font-mono font-bold text-[#17324D] text-sm w-12 text-right">
                  {unifiedLayout.headerHeightMm}mm
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'फुटर उंची (Footer Height 0–80mm):' : 'Footer Height (0–80mm):'}
              </label>
              <div className="min-h-[44px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() => syncFooterHeightToUnified(Math.max(0, unifiedLayout.footerHeightMm - 2))}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={0}
                  max={80}
                  value={unifiedLayout.footerHeightMm}
                  onChange={(e) => syncFooterHeightToUnified(Number(e.target.value))}
                  className="flex-1 cursor-pointer accent-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() => syncFooterHeightToUnified(Math.min(80, unifiedLayout.footerHeightMm + 2))}
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  +
                </button>
                <span className="font-mono font-bold text-[#17324D] text-sm w-12 text-right">
                  {unifiedLayout.footerHeightMm}mm
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'फुटर जागा व फुटर लाईन (Footer Position):' : 'Footer Line Position:'}
              </label>
              <div className="space-y-1.5">
                <select
                  value={pageConfig.footerAnchorPosition || 'bottom'}
                  onChange={(e) =>
                    updatePageConfig({
                      ...pageConfig,
                      footerAnchorPosition: e.target.value as 'bottom' | 'below-tests',
                    })
                  }
                  className="w-full min-h-[36px] px-2.5 py-1 bg-white border border-[#94A3B8] rounded-xl text-xs font-bold text-[#17324D] cursor-pointer"
                >
                  <option value="bottom">{isMr ? 'फुटर: पानाच्या तळाशी (शिफारस)' : 'Footer: Page Bottom (Recommended)'}</option>
                  <option value="below-tests">{isMr ? 'फुटर: टेस्टखाली' : 'Footer: Right Below Tests'}</option>
                </select>
                <div className="min-h-[40px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                  <button
                    type="button"
                    onClick={() =>
                      updatePageConfig({
                        ...pageConfig,
                        footerOffsetYmm: Math.max(0, (pageConfig.footerOffsetYmm || 0) - 2),
                      })
                    }
                    className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    title={isMr ? 'फुटर वर घ्या' : 'Move footer up'}
                  >
                    ↑
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    step={1}
                    value={Math.max(0, Math.min(60, pageConfig.footerOffsetYmm || 0))}
                    onChange={(e) =>
                      updatePageConfig({
                        ...pageConfig,
                        footerOffsetYmm: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                      })
                    }
                    className="flex-1 cursor-pointer accent-[#0F766E]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updatePageConfig({
                        ...pageConfig,
                        footerOffsetYmm: Math.min(60, (pageConfig.footerOffsetYmm || 0) + 2),
                      })
                    }
                    className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                    title={isMr ? 'फुटर खाली घ्या (वरची जागा वाढवा)' : 'Push footer down (more gap above)'}
                  >
                    ↓
                  </button>
                  <span className="font-mono font-bold text-[#17324D] text-xs w-12 text-right tabular-nums">
                    {Math.max(0, pageConfig.footerOffsetYmm || 0)}mm
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#475569] leading-snug">
                  {isMr
                    ? 'टीप: छापील पॅडवरील खालील फोटो/टीपेच्या वर फुटर लाईन ठेवण्यासाठी वरची "फुटर उंची (mm)" वाढवा — यामुळे टेस्टवर ओव्हरलॅप होणार नाही.'
                    : 'Tip: Increase Footer Height (mm) above to reserve clean bottom space above pre-printed footer artwork — footer never overlaps test rows.'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'हेडर आकार व बारकोड साईज:' : 'Header Scale & Barcode:'}
              </label>
              <div className="flex gap-2">
                <select
                  value={pageConfig.headerFontScale || 'normal'}
                  onChange={(e) => updatePageConfig({ ...pageConfig, headerFontScale: e.target.value as any })}
                  className="flex-1 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                >
                  <option value="compact">{isMr ? 'लहान Header' : 'Compact Hdr'}</option>
                  <option value="normal">{isMr ? 'मध्यम Header' : 'Normal Hdr'}</option>
                  <option value="large">{isMr ? 'मोठा Header' : 'Large Hdr'}</option>
                </select>
                <button
                  type="button"
                  onClick={() =>
                    updatePageConfig({
                      ...pageConfig,
                      reportBarcodeScale: (pageConfig.reportBarcodeScale || 'large') === 'large' ? 'standard' : 'large',
                    })
                  }
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    (pageConfig.reportBarcodeScale || 'large') === 'large'
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-[#F3F6F8] text-[#263746] border-[#CBD5E1]'
                  }`}
                  title={isMr ? 'बिल सारखा मोठा किंवा मानक बारकोड निवडा' : 'Toggle Large / Standard barcode size'}
                >
                  {(pageConfig.reportBarcodeScale || 'large') === 'large' ? 'Barcode: Large' : 'Barcode: Std'}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[15px] font-bold text-[#263746]">
                  {isMr ? 'अक्षरांमधील अंतर (Char Space):' : 'Character Spacing (px):'}
                </label>
                <span className="font-mono font-bold text-[#0F766E] text-sm">
                  {printLetterSpacing >= 0 ? `+${printLetterSpacing.toFixed(1)}` : printLetterSpacing.toFixed(1)} px
                </span>
              </div>
              <div className="min-h-[44px] flex items-center gap-2 px-2 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() =>
                    updatePageConfig({
                      ...pageConfig,
                      letterSpacingPx: Math.max(-0.5, Number((printLetterSpacing - 0.1).toFixed(1))),
                    })
                  }
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  −
                </button>
                <input
                  type="range"
                  min={-0.5}
                  max={2.0}
                  step={0.1}
                  value={printLetterSpacing}
                  onChange={(e) => updatePageConfig({ ...pageConfig, letterSpacingPx: Number(e.target.value) })}
                  className="flex-1 cursor-pointer accent-[#0F766E]"
                />
                <button
                  type="button"
                  onClick={() =>
                    updatePageConfig({
                      ...pageConfig,
                      letterSpacingPx: Math.min(2.0, Number((printLetterSpacing + 0.1).toFixed(1))),
                    })
                  }
                  className="w-7 h-7 rounded-lg bg-white border border-[#CBD5E1] font-bold text-sm cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'फॉन्ट प्रकार (Font Family):' : 'Font Family:'}
              </label>
              <select
                value={pageConfig.fontFamily || 'Arial'}
                onChange={(e) => updatePageConfig({ ...pageConfig, fontFamily: e.target.value as any })}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="Arial">Arial (Clean Clinical Default)</option>
                <option value="Noto Sans Devanagari">Noto Sans Devanagari (Marathi + Eng)</option>
                <option value="Calibri">Calibri (Modern Document)</option>
                <option value="Georgia">Georgia (Classic Serif)</option>
                <option value="Times New Roman">Times New Roman</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'पेज नंबर फॉरमॅट व जागा:' : 'Page Number Format & Position:'}
              </label>
              <div className="flex gap-2">
                <select
                  value={pageConfig.pageNumberFormat || 'Page X of Y'}
                  onChange={(e) => updatePageConfig({ ...pageConfig, pageNumberFormat: e.target.value as any })}
                  className="flex-1 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                >
                  <option value="Page X of Y">Page 1 of N</option>
                  <option value="X / Y">1 / N</option>
                  <option value="Page X">Page 1</option>
                </select>
                <select
                  value={pageConfig.pageNumberPosition || 'bottom-center'}
                  onChange={(e) => updatePageConfig({ ...pageConfig, pageNumberPosition: e.target.value as any })}
                  className="flex-1 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                >
                  <option value="bottom-center">{isMr ? 'तळाशी मध्य' : 'Bottom Center'}</option>
                  <option value="bottom-right">{isMr ? 'तळाशी उजवीकडे' : 'Bottom Right'}</option>
                  <option value="top-right">{isMr ? 'वर उजवीकडे' : 'Top Right'}</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'बारकोड डेटा व लेबल:' : 'Barcode Source & Label:'}
              </label>
              <div className="flex gap-2">
                <select
                  value={pageConfig.barcodeValueSource || 'pid'}
                  onChange={(e) => updatePageConfig({ ...pageConfig, barcodeValueSource: e.target.value as any })}
                  className="flex-1 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                >
                  <option value="pid">Patient ID (PID)</option>
                  <option value="bill">Bill Number</option>
                  <option value="sample">Sample ID (SMP)</option>
                </select>
                <label className="min-h-[44px] px-3 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showBarcodeLabel !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showBarcodeLabel: e.target.checked })}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                  <span>{isMr ? 'लेबल' : 'Label'}</span>
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'लॅब हेडर (Lab Letterhead):' : 'Lab Header:'}
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => updatePageConfig({ ...pageConfig, showLabHeader: true })}
                  className={`flex-1 min-h-[44px] py-2 px-2 rounded-xl text-sm font-bold border transition cursor-pointer ${
                    pageConfig.showLabHeader
                      ? 'bg-[#0F766E] text-white border-[#0F766E]'
                      : 'bg-[#F3F6F8] text-[#263746] border-[#CBD5E1]'
                  }`}
                >
                  {isMr ? 'हेडर दाखवा' : 'Plain Paper'}
                </button>
                <button
                  type="button"
                  onClick={() => updatePageConfig({ ...pageConfig, showLabHeader: false })}
                  className={`flex-1 min-h-[44px] py-2 px-2 rounded-xl text-sm font-bold border transition cursor-pointer ${
                    pageConfig.showLabHeader
                      ? 'bg-[#F3F6F8] text-[#263746] border-[#CBD5E1]'
                      : 'bg-[#0F766E] text-white border-[#0F766E]'
                  }`}
                >
                  {isMr ? 'लेटरहेड (रिकामे)' : 'Pre-printed'}
                </button>
              </div>
              {reportLetterhead && reportLetterhead.mode !== 'default' && (
                <div className="text-[11px] font-bold text-[#B45309] bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 leading-snug">
                  {isMr
                    ? `सेटिंग्जमध्ये सक्रिय मोड: "${reportLetterhead.mode}" — हेडर/फुटर रचना बदलण्यासाठी Settings → डिजिटल लेटरहेड वापरा.`
                    : `Active letterhead template mode: "${reportLetterhead.mode}" — edit in Settings → Digital Letterhead.`}
                </div>
              )}
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-[15px] font-bold text-[#263746] block">
                {isMr ? 'हेडर / फुटर घटक नियंत्रण:' : 'Header / Footer Controls:'}
              </label>
              <div className="min-h-[44px] flex flex-wrap items-center gap-3.5 px-3 py-1.5 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6] text-sm font-semibold">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showPathologist}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showPathologist: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'पॅथॉलॉजिस्ट' : 'Pathologist'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showTechnician}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showTechnician: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'तंत्रज्ञ' : 'Technician'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showQRCode}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showQRCode: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>Barcode</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showHeaderDivider !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showHeaderDivider: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'हेडर लाईन' : 'Header Line'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showFooterDivider !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showFooterDivider: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'फुटर लाईन' : 'Footer Line'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showPageNumbers !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showPageNumbers: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'पेज नं.' : 'Page No.'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.showDisclaimer}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showDisclaimer: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'फुटर सूचना' : 'Disclaimer'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.subGroupHematology !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, subGroupHematology: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'CBC उप-शीर्षके (Sub-Groups)' : 'CBC Sub-Groups'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(pageConfig.showTestNotes)}
                    onChange={(e) => updatePageConfig({ ...pageConfig, showTestNotes: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'चाचणी नोट्स दाखवा' : 'Show Test Notes'}</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pageConfig.markAddedProfileTests !== false}
                    onChange={(e) => updatePageConfig({ ...pageConfig, markAddedProfileTests: e.target.checked })}
                    className="w-4 h-4 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'जादा चाचणी (*) चिन्ह' : 'Mark Extra Tests (*)'}</span>
                </label>
                <div className="flex items-center gap-1.5 pl-1 border-l border-[#CBD5E1]">
                  <Palette className="w-4 h-4 text-[#0F4C81]" />
                  <select
                    value={printColorMode}
                    onChange={(e) =>
                      syncColorModeToUnified(e.target.value === 'color' ? 'color' : 'bw')
                    }
                    className="px-2 py-0.5 bg-white border border-[#94A3B8] rounded text-xs font-bold text-[#152230] cursor-pointer"
                  >
                    <option value="bw">{isMr ? 'B&W प्रिंट (लेझर)' : 'B&W Print (Laser Safe)'}</option>
                    <option value="color">{isMr ? 'कलर प्रिंट (हायलाईट)' : 'Color Print (Highlights)'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Live Payment QR Size & Position Controls (right beside Footer controls so preview stays visible!) */}
            <div className="sm:col-span-2 lg:col-span-4 p-3 rounded-xl bg-[#F0FDFA] border border-[#0F766E]/35 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-black text-[#0F766E] flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>{isMr ? 'पेमेंट QR आकार व जागा:' : 'Payment QR Size & Position:'}</span>
                  </span>
                  <label
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#94A3B8] rounded-lg text-xs font-extrabold text-[#17324D] cursor-pointer"
                    title={isMr ? 'रिपोर्टवर पेमेंट QR दाखवणे सुरू किंवा बंद करा' : 'Toggle Payment QR visibility on the report'}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(pageConfig.reportPaymentQrEnabled)}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrEnabled: e.target.checked,
                        })
                      }
                      className="w-3.5 h-3.5 accent-[#0F766E]"
                    />
                    <span>{isMr ? 'QR दाखवा' : 'Show QR'}</span>
                  </label>
                  <select
                    value={pageConfig.reportPaymentQrPages || 'last-page'}
                    onChange={(e) =>
                      updatePageConfig({
                        ...pageConfig,
                        reportPaymentQrPages: e.target.value as 'last-page' | 'every-page',
                      })
                    }
                    title={isMr ? 'QR फक्त शेवटच्या पानावर की प्रत्येक पानावर दिसावा ते निवडा' : 'Choose whether Payment QR appears on last page only or every page'}
                    className="min-h-[30px] px-2 py-0.5 bg-white border border-[#94A3B8] rounded-lg text-xs font-bold text-[#17324D] cursor-pointer"
                  >
                    <option value="last-page">{isMr ? 'फक्त शेवटच्या पानावर' : 'Last Page Only'}</option>
                    <option value="every-page">{isMr ? 'प्रत्येक पानावर' : 'Every Page'}</option>
                  </select>
                  <label
                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-white border border-[#94A3B8] rounded-lg text-xs font-bold text-[#334155] cursor-pointer"
                    title={
                      isMr
                        ? 'पानात जागा कमी असल्यास QR आपोआप लहान करा; पूर्ण आकार ठेवण्यासाठी हे बंद करा'
                        : 'Auto-shrink QR when page space is tight; uncheck to force exact selected size'
                    }
                  >
                    <input
                      type="checkbox"
                      checked={pageConfig.reportPaymentQrAutoShrink !== false}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrAutoShrink: e.target.checked,
                        })
                      }
                      className="w-3.5 h-3.5 accent-[#0F766E]"
                    />
                    <span>{isMr ? 'आपोआप लहान' : 'Auto-Shrink'}</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPaymentQrModal(true)}
                    title={isMr ? 'QR फोटो अपलोड करण्यासाठी किंवा UPI आयडी बदलण्यासाठी पूर्ण सेटिंग्ज उघडा' : 'Open full QR settings to upload photo or edit UPI ID'}
                    className="min-h-[30px] px-2.5 py-1 bg-white hover:bg-teal-50 border border-[#0F766E] rounded-lg text-xs font-extrabold text-[#0F766E] cursor-pointer"
                  >
                    {isMr ? 'QR फोटो / UPI सेटिंग्ज' : 'QR Photo / UPI Settings'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updatePageConfig({
                        ...pageConfig,
                        reportPaymentQrSizeMm: 22,
                        reportPaymentQrOffsetXmm: 0,
                        reportPaymentQrOffsetYmm: 0,
                      })
                    }
                    title={isMr ? 'QR चा आकार आणि जागा मूळ स्थितीवर आणा' : 'Reset QR size and X/Y offset back to default'}
                    className="min-h-[30px] px-2.5 py-1 bg-white hover:bg-slate-100 border border-[#94A3B8] rounded-lg text-xs font-bold text-[#334155] cursor-pointer"
                  >
                    {isMr ? 'QR रिसेट' : 'Reset QR'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#334155] block">
                    {isMr ? 'बाजू:' : 'Side:'}
                  </label>
                  <select
                    value={pageConfig.reportPaymentQrPosition || 'left'}
                    onChange={(e) =>
                      updatePageConfig({
                        ...pageConfig,
                        reportPaymentQrPosition: e.target.value as 'left' | 'center' | 'right',
                      })
                    }
                    title={isMr ? 'QR डावीकडे, मध्यभागी किंवा उजवीकडे ठेवा' : 'Align Payment QR left, center, or right'}
                    className="w-full min-h-[36px] px-2 py-1 bg-white border border-[#94A3B8] rounded-lg text-xs font-bold text-[#17324D] cursor-pointer"
                  >
                    <option value="left">{isMr ? 'डावीकडे' : 'Left'}</option>
                    <option value="center">{isMr ? 'मध्यभागी' : 'Center'}</option>
                    <option value="right">{isMr ? 'उजवीकडे' : 'Right'}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#334155] block">
                    {isMr ? 'उभी जागा:' : 'Vertical Anchor:'}
                  </label>
                  <select
                    value={pageConfig.reportPaymentQrAnchor || 'above-footer'}
                    onChange={(e) =>
                      updatePageConfig({
                        ...pageConfig,
                        reportPaymentQrAnchor: e.target.value as 'above-footer' | 'below-tests',
                      })
                    }
                    title={isMr ? 'QR फुटरच्या वर किंवा चाचण्यांखाली ठेवा' : 'Pin QR above the footer or below the tests'}
                    className="w-full min-h-[36px] px-2 py-1 bg-white border border-[#94A3B8] rounded-lg text-xs font-bold text-[#17324D] cursor-pointer"
                  >
                    <option value="above-footer">{isMr ? 'फुटरच्या वर' : 'Above Footer'}</option>
                    <option value="below-tests">{isMr ? 'टेस्टखाली' : 'Below Tests'}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#334155]">
                    <span>{isMr ? 'आकार:' : 'Size:'}</span>
                    <span className="font-mono text-[#0F766E] tabular-nums">
                      {Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40)}mm
                    </span>
                  </div>
                  <div className="min-h-[36px] flex items-center gap-1.5 px-1.5 bg-white rounded-lg border border-[#94A3B8]">
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrSizeMm: Math.max(16, (pageConfig.reportPaymentQrSizeMm || 22) - 1),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR लहान करा' : 'Decrease QR size'}
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={16}
                      max={40}
                      step={1}
                      value={Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40)}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrSizeMm: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 cursor-pointer accent-[#0F766E]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrSizeMm: Math.min(40, (pageConfig.reportPaymentQrSizeMm || 22) + 1),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR मोठा करा' : 'Increase QR size'}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#334155]">
                    <span>{isMr ? 'डावी / उजवी:' : 'Left / Right (X):'}</span>
                    <span className="font-mono text-[#1D4ED8] tabular-nums">
                      {(pageConfig.reportPaymentQrOffsetXmm || 0) > 0
                        ? `+${pageConfig.reportPaymentQrOffsetXmm}`
                        : pageConfig.reportPaymentQrOffsetXmm || 0}mm
                    </span>
                  </div>
                  <div className="min-h-[36px] flex items-center gap-1.5 px-1.5 bg-white rounded-lg border border-[#94A3B8]">
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetXmm: Math.max(-80, (pageConfig.reportPaymentQrOffsetXmm || 0) - 2),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR डावीकडे सरकवा' : 'Move QR left'}
                    >
                      ←
                    </button>
                    <input
                      type="range"
                      min={-80}
                      max={80}
                      step={1}
                      value={Math.max(-80, Math.min(80, pageConfig.reportPaymentQrOffsetXmm || 0))}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetXmm: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 cursor-pointer accent-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetXmm: Math.min(80, (pageConfig.reportPaymentQrOffsetXmm || 0) + 2),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR उजवीकडे सरकवा' : 'Move QR right'}
                    >
                      →
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#334155]">
                    <span>{isMr ? 'वर / खाली:' : 'Up / Down (Y):'}</span>
                    <span className="font-mono text-[#1D4ED8] tabular-nums">
                      {(pageConfig.reportPaymentQrOffsetYmm || 0) > 0
                        ? `+${pageConfig.reportPaymentQrOffsetYmm}`
                        : pageConfig.reportPaymentQrOffsetYmm || 0}mm
                    </span>
                  </div>
                  <div className="min-h-[36px] flex items-center gap-1.5 px-1.5 bg-white rounded-lg border border-[#94A3B8]">
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetYmm: Math.max(-140, (pageConfig.reportPaymentQrOffsetYmm || 0) - 2),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR वर सरकवा' : 'Move QR up'}
                    >
                      ↑
                    </button>
                    <input
                      type="range"
                      min={-140}
                      max={80}
                      step={1}
                      value={Math.max(-140, Math.min(80, pageConfig.reportPaymentQrOffsetYmm || 0))}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetYmm: Number(e.target.value),
                        })
                      }
                      className="flex-1 min-w-0 cursor-pointer accent-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updatePageConfig({
                          ...pageConfig,
                          reportPaymentQrOffsetYmm: Math.min(80, (pageConfig.reportPaymentQrOffsetYmm || 0) + 2),
                        })
                      }
                      className="w-6 h-6 rounded bg-[#F3F6F8] border border-[#CBD5E1] font-bold text-xs cursor-pointer"
                      title={isMr ? 'QR खाली सरकवा' : 'Move QR down'}
                    >
                      ↓
                    </button>
                  </div>
                </div>
              </div>

              {pageConfig.reportPaymentQrEnabled && !resolvedReportQr.dataUrl && (
                <div className="text-[11px] font-bold text-[#92400E] bg-[#FEF3C7] border border-amber-300 rounded-lg px-2.5 py-1">
                  {isMr
                    ? 'अद्याप QR फोटो किंवा UPI आयडी जोडलेला नाही — वरच्या QR फोटो / UPI सेटिंग्ज बटनावर क्लिक करून जोडा.'
                    : 'No QR photo or UPI ID is configured yet — click QR Photo / UPI Settings above to add one.'}
                </div>
              )}

              {pageConfig.reportPaymentQrEnabled &&
                resolvedReportQr.dataUrl &&
                totalPages > 1 &&
                (pageConfig.reportPaymentQrPages || 'last-page') === 'last-page' &&
                activePreviewPage !== totalPages && (
                  <div className="text-[11px] font-bold text-[#1E3A8A] bg-[#EFF6FF] border border-blue-200 rounded-lg px-2.5 py-1">
                    {isMr
                      ? `QR फक्त शेवटच्या पानावर (पान ${totalPages}) दिसेल. या पानावर पाहण्यासाठी वर 'प्रत्येक पानावर' निवडा.`
                      : `Payment QR is set to Last Page Only (Page ${totalPages}). Switch to Every Page above to preview it here.`}
                  </div>
                )}
            </div>

            {pageConfig.showDisclaimer && (
              <div className="sm:col-span-2 lg:col-span-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[14px] font-bold text-[#263746]">
                    {isMr
                      ? 'लॅब लिमिटेशन्स व मेडिको-लीगल तळटीप (Footer Disclaimer):'
                      : 'Lab Limitations & Medico-Legal Disclaimer:'}
                  </label>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#334155]">
                    <span>{isMr ? 'तळटीप बारीक समायोजन (mm):' : 'Disclaimer Fine Y (mm):'}</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step={1}
                      value={Math.max(0, Math.min(30, pageConfig.disclaimerOffsetYmm || 0))}
                      onChange={(e) =>
                        updatePageConfig({
                          ...pageConfig,
                          disclaimerOffsetYmm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-14 px-1.5 py-0.5 bg-white border border-[#94A3B8] rounded text-xs font-bold tabular-nums text-right"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingInterpConfirm({ kind: 'reset-disclaimer' })}
                    className="text-xs font-bold text-[#0F766E] hover:underline cursor-pointer"
                  >
                    {isMr ? '↺ मानक मेडिको-लीगल मजकूर भरा' : '↺ Reset Medico-Legal Default'}
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={pageConfig.disclaimerText || ''}
                  onChange={(e) => updatePageConfig({ ...pageConfig, disclaimerText: e.target.value })}
                  placeholder={DEFAULT_MEDICO_LEGAL_DISCLAIMER}
                  className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-xs font-medium text-[#263746] leading-snug"
                />
              </div>
            )}

            {storedSignatories.length > 0 && (
              <div className="sm:col-span-2 lg:col-span-4 pt-3 border-t border-[#E9EEF2] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-bold text-[#17324D]">
                    {isMr ? 'सहीदार निवडा:' : 'Active Signatories:'}
                  </span>
                  {storedSignatories.map((sig) => {
                    const checked = selectedSignatoryIds.includes(sig.id);
                    return (
                      <label
                        key={sig.id}
                        className="min-h-[42px] inline-flex items-center gap-2 bg-[#F3F6F8] px-3 py-1.5 rounded-xl border border-[#CBD5E1] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedSignatoryIds((prev) =>
                              e.target.checked ? [...prev, sig.id] : prev.filter((x) => x !== sig.id)
                            );
                          }}
                          className="w-5 h-5 rounded accent-[#0F766E]"
                        />
                        <span className="font-semibold text-sm text-[#263746]">
                          {sig.name} ({sig.role})
                        </span>
                      </label>
                    );
                  })}
                </div>
                <label className="min-h-[42px] inline-flex items-center gap-2 bg-[#FEF3C7] px-3.5 py-1.5 rounded-xl border border-amber-300 cursor-pointer font-bold text-sm text-[#92400E]">
                  <input
                    type="checkbox"
                    checked={leaveBlankSignature}
                    onChange={(e) => setLeaveBlankSignature(e.target.checked)}
                    className="w-5 h-5 rounded accent-[#0F766E]"
                  />
                  <span>{isMr ? 'सहीसाठी मोकळी जागा ठेवा' : 'Leave Blank Signature Space'}</span>
                </label>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Shift Tests Across Print Pages Drawer */}
      {showPageShiftDrawer && (
        <div className="no-print bg-white p-4 rounded-2xl shadow-md border border-[#D4DEE6] space-y-3 animate-in fade-in text-[#263746]">
          <div className="flex items-center justify-between gap-2 border-b border-[#E9EEF2] pb-2.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0F766E]" />
              <h4 className="font-bold text-sm sm:text-base text-[#17324D]">
                {isMr
                  ? 'टेस्टनुसार पेज मांडणी बदला (कोणतीही चाचणी मागील / पुढील पेजवर हलवा)'
                  : 'Arrange Tests Across Print Pages'}
              </h4>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {totalPages > 1 && (
                <button
                  type="button"
                  onClick={handleFitAllOnSinglePage}
                  className="px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49] rounded-lg text-xs font-bold cursor-pointer"
                >
                  {isMr ? '⤓ सर्व १ पेजवर आणा' : '⤓ Fit All on 1 Page'}
                </button>
              )}
              {hasPageShifts && (
                <button
                  type="button"
                  onClick={handleResetPageShifts}
                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-[#92400E] border border-amber-300 rounded-lg text-xs font-bold cursor-pointer"
                >
                  {isMr ? 'रिसेट करा' : 'Reset Shifts'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowPageShiftDrawer(false)}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#4B5563] hover:text-[#17324D] hover:bg-[#F3F6F8] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
            {pages.map((p) => (
              <div key={p.pageNumber} className="bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl p-2.5 space-y-2">
                <div className="text-xs font-black text-[#17324D] border-b border-[#E2E8F0] pb-1.5 flex items-center justify-between gap-2">
                  <span>
                    Page {p.pageNumber}{' '}
                    <span className="text-[#0F766E] font-bold">
                      ({p.testCount} {isMr ? 'चाचण्या' : 'tests'})
                    </span>
                  </span>
                  {p.pageNumber > 1 && (
                    <button
                      type="button"
                      onClick={() => handleMergePageWithPrev(p.pageNumber)}
                      className="px-2 py-0.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[10.5px] font-bold cursor-pointer"
                    >
                      {isMr ? `← पेज ${p.pageNumber - 1} वर जोडा` : `← Merge w/ P${p.pageNumber - 1}`}
                    </button>
                  )}
                </div>

                {/* Whole-profile 1-click move buttons */}
                <div className="space-y-1.5">
                  {p.profiles.map((grp) => (
                    <div key={`${p.pageNumber}-${grp.category}`} className="bg-white border border-[#CBD5E1] rounded-lg p-2 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-1">
                        <span className="text-[11px] font-black text-[#0F4C81] truncate">
                          {grp.category} ({grp.tests.length})
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {Array.from({ length: Math.max(totalPages, 2) }, (_, idx) => idx + 1).map((targetP) => (
                            <button
                              key={targetP}
                              type="button"
                              onClick={() => handleAssignProfileToPage(grp.category, targetP)}
                              disabled={targetP === p.pageNumber}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                targetP === p.pageNumber
                                  ? 'bg-[#0F766E] text-white border-[#0F766E] opacity-80 cursor-default'
                                  : 'bg-[#EFF6FF] hover:bg-[#1D4ED8] hover:text-white text-[#1D4ED8] border-blue-300'
                              }`}
                              title={isMr ? `हा संपूर्ण प्रोफाईल पेज ${targetP} वर पाठवा` : `Move entire group to Page ${targetP}`}
                            >
                              P{targetP}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        {grp.tests.map((t) => (
                          <div
                            key={t.testId}
                            className="flex items-center justify-between gap-2 text-xs bg-slate-50/70 px-2 py-1 rounded border border-[#E2E8F0]"
                          >
                            <span className="font-semibold text-[#263746] truncate">
                              {capitalizeProperly(getDisplayTestName(t.testId, t.testName, useShortNames))}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {p.pageNumber > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleAssignTestToPage(t.testId, 1)}
                                  className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-[#0F766E] hover:text-white text-[#0F766E] border border-emerald-300 font-bold text-[10px] cursor-pointer"
                                  title={isMr ? 'थेट पेज १ वर आणा' : 'Move straight to Page 1'}
                                >
                                  P1
                                </button>
                              )}
                              {p.pageNumber > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleShiftTestPage(t.testId, 'up')}
                                  className="px-1.5 py-0.5 rounded bg-[#E0F2FE] hover:bg-[#0284C7] hover:text-white text-[#0369A1] border border-[#7DD3FC] font-bold text-[10px] cursor-pointer"
                                >
                                  {isMr ? '↑' : 'Prev'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleShiftTestPage(t.testId, 'down')}
                                className="px-1.5 py-0.5 rounded bg-[#FEF3C7] hover:bg-[#D97706] hover:text-white text-[#92400E] border border-[#FCD34D] font-bold text-[10px] cursor-pointer"
                              >
                                {isMr ? '↓' : 'Next'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* A4 / A5 Print Preview Sheets */}
      <div
        className={`report-preview-zoom-wrap space-y-6 w-full overflow-x-auto print:overflow-visible ${
          REPORT_UI_CORE_RULES.SHIFT_ARROWS_ALWAYS_VISIBLE_ON_SCREEN && activeResults.length > 1
            ? 'pr-16 print:pr-0'
            : ''
        }`}
        style={
          previewZoom && previewZoom !== 100
            ? { zoom: previewZoom === 'fit' ? (isCompactSplitPreview ? 0.62 : 0.78) : previewZoom / 100 }
            : undefined
        }
      >
        {pages.map((page) => {
          const isFirstPage = page.pageNumber === 1;
          const isLastPage = page.pageNumber === totalPages;
          const showPatientHeader = pageConfig.patientDetailsOn === 'every-page' || isFirstPage;
          const catsLower = page.profiles.map((grp) => String(grp.category || '').toLowerCase());
          const reportHeading =
            catsLower.length > 0 &&
            catsLower.every(
              (c) =>
                c.includes('cbc') ||
                c.includes('haematology') ||
                c.includes('hematology') ||
                c.includes('blood count')
            )
              ? 'HAEMATOLOGY REPORT'
              : 'CLINICAL PATHOLOGY REPORT';

          return (
            <div
              key={page.pageNumber}
              id={`report-page-${page.pageNumber}`}
              className={`report-page-sheet ${page.isTightened ? 'report-page-tightened' : ''} mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 print:border-none print:p-0 print:min-h-0 box-border relative flex flex-col overflow-visible ${
                pageConfig.pageSize === 'A5'
                  ? pageConfig.orientation === 'Landscape'
                    ? 'w-full max-w-[210mm] min-h-[148mm]'
                    : 'w-full max-w-[148mm] min-h-[210mm]'
                  : pageConfig.orientation === 'Landscape'
                  ? 'w-full max-w-[297mm] min-h-[210mm]'
                  : 'w-full max-w-[210mm] min-h-[297mm]'
              } ${activePreviewPage === page.pageNumber ? 'ring-2 ring-[#0F766E]' : ''}`}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#000000',
                paddingTop: `${unifiedLayout.marginTopMm}mm`,
                paddingRight: `${unifiedLayout.marginRightMm}mm`,
                paddingBottom: `${unifiedLayout.marginBottomMm}mm`,
                paddingLeft: `${unifiedLayout.marginLeftMm}mm`,
                fontSize: printFontSize,
                lineHeight: printLineSpacing,
                letterSpacing: printLetterSpacing ? `${printLetterSpacing}px` : undefined,
                fontFamily: printCssFontFamily,
              }}
            >
              {/* Digital Letterhead Full-Page Background (when uploaded) */}
              {reportLetterhead &&
                reportLetterhead.mode !== 'default' &&
                reportLetterhead.mode !== 'preprinted' &&
                reportLetterhead.backgroundImageDataUrl && (
                  <img
                    src={reportLetterhead.backgroundImageDataUrl}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full pointer-events-none select-none z-0"
                    style={{
                      objectFit: 'fill',
                      opacity: Math.max(0.05, Math.min(1, (reportLetterhead.backgroundOpacityPct ?? 100) / 100)),
                      filter: lhEffectiveFilter(printColorMode === 'bw'),
                    }}
                  />
                )}

              {/* Digital Letterhead Watermark (text or logo) */}
              {reportLetterhead?.watermark?.enabled &&
                ((reportLetterhead.watermark.type === 'logo' && reportLetterhead.logoDataUrl) ||
                  (reportLetterhead.watermark.type === 'text' &&
                    (reportLetterhead.watermark.text || settings.labName).trim())) && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                  >
                    <div
                      style={{
                        transform: `rotate(${reportLetterhead.watermark.angleDeg ?? -35}deg)`,
                        opacity: Math.max(0.03, Math.min(0.35, (reportLetterhead.watermark.opacityPct ?? 10) / 100)),
                        filter: lhEffectiveFilter(printColorMode === 'bw'),
                      }}
                    >
                      {reportLetterhead.watermark.type === 'logo' && reportLetterhead.logoDataUrl ? (
                        <img
                          src={reportLetterhead.logoDataUrl}
                          alt=""
                          style={{
                            width: `${Math.max(25, Math.min(140, reportLetterhead.watermark.sizePct ?? 65)) * 1.4}mm`,
                            height: 'auto',
                            objectFit: 'contain',
                          }}
                        />
                      ) : (
                        <div
                          className="font-black uppercase tracking-widest text-slate-900 whitespace-nowrap"
                          style={{
                            fontSize: `${Math.max(16, Math.round((reportLetterhead.watermark.sizePct ?? 65) * 0.72))}pt`,
                          }}
                        >
                          {(reportLetterhead.watermark.text || settings.labName).trim()}
                        </div>
                      )}
                    </div>
                  </div>
                )}

              {/* Positioned Real Code 128B Barcode (Vertical / Horizontal / Manual X-Y / Every Page) */}
              {(() => {
                const bcCfg = barcodeCfg;
                if (
                  pageConfig.showQRCode === false ||
                  bcCfg.enabled === false ||
                  bcCfg.reportPlacement === 'below-doctor' ||
                  (bcCfg.pagesMode !== 'every-page' && !isFirstPage)
                ) {
                  return null;
                }
                const pageWmm =
                  pageConfig.pageSize === 'A5'
                    ? pageConfig.orientation === 'Landscape' ? 210 : 148
                    : pageConfig.orientation === 'Landscape' ? 297 : 210;
                const pageHmm =
                  pageConfig.pageSize === 'A5'
                    ? pageConfig.orientation === 'Landscape' ? 148 : 210
                    : pageConfig.orientation === 'Landscape' ? 210 : 297;
                const coords = resolveBarcodeCoordsMm({
                  pageWidthMm: pageWmm,
                  pageHeightMm: pageHmm,
                  config: bcCfg,
                  headerHeightMm: unifiedLayout.headerHeightMm,
                });
                const bc = resolveBarcodeValue(
                  patient,
                  report.billing?.billNumber,
                  pageConfig.barcodeValueSource || 'pid',
                  { labName: settings.labName, customBarcode: report.customBarcode }
                );
                return (
                  <div
                    className="absolute pointer-events-none select-none z-10"
                    style={{
                      left: `${(coords.xMm / pageWmm) * 100}%`,
                      top: `${(coords.yMm / pageHmm) * 100}%`,
                    }}
                  >
                    <BarcodeSvg
                      value={bc.value}
                      label={
                        pageConfig.showBarcodeLabel === false || !bcCfg.showTextLabel
                          ? undefined
                          : bc.labelPrefix
                      }
                      orientation={coords.orientation}
                      color={bcCfg.barColor}
                      shapeStyle={bcCfg.shapeStyle}
                      quietZoneModules={bcCfg.quietZoneModules}
                      widthPx={Math.round((coords.orientation === 'vertical' ? coords.heightMm : coords.widthMm) * 3.1)}
                      heightPx={Math.round(Math.max(18, (bcCfg.barHeightMm || 9) * (bcCfg.scale || 1) * 2.4))}
                      size={pageConfig.reportBarcodeScale || 'large'}
                    />
                  </div>
                );
              })()}

              {/* Top-Right Print Page Number when selected */}
              {pageConfig.showPageNumbers !== false && pageConfig.pageNumberPosition === 'top-right' && (
                <div className="text-right text-[9.5pt] font-mono font-bold text-[#111827] mb-1">
                  {formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat)}
                </div>
              )}

              {/* Page Preview Top Ribbon (Hidden on Print) */}
              <div className="no-print -mx-6 sm:-mx-7 -mt-6 sm:-mt-7 mb-3 bg-[#F3F6F8] border-b border-[#D4DEE6] px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-sm text-[#263746]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-[#17324D] shrink-0">
                    {formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat)}
                  </span>
                  <span className="text-xs text-[#4B5563] font-mono truncate">
                    ({page.profiles.map((grp) => grp.category).join(', ')})
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {(() => {
                    const seenKeys = new Set<string>();
                    const pageInterps = page.profiles
                      .filter(
                        (grp) =>
                          !pages.some(
                            (pg) =>
                              pg.pageNumber > page.pageNumber &&
                              pg.profiles.some((p) => p.category === grp.category)
                          )
                      )
                      .map((grp) => {
                        const allCatTests = pages.flatMap((pg) =>
                          pg.profiles
                            .filter((p) => p.category === grp.category)
                            .flatMap((p) => p.tests)
                        );
                        return resolveProfileInterpretation(
                          grp.category,
                          effectiveSettingsForInterp,
                          localReportInterps,
                          allCatTests
                        );
                      })
                      .filter((it) => {
                        const usableText = (it.text || it.defaultText || '').trim();
                        if (!usableText || seenKeys.has(it.key)) return false;
                        seenKeys.add(it.key);
                        return true;
                      });

                    if (pageInterps.length === 0) return null;
                    const anyHidden = pageInterps.some((it) => !it.enabled || !it.text.trim());
                    const isCombinedThisPage = isPageInterpretationsCombined(
                      page.pageNumber,
                      localReportInterps
                    );
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleInterpsForPage(
                              page.pageNumber,
                              pageInterps.map((it) => ({
                                key: it.key,
                                text: it.text.trim() ? it.text : it.defaultText,
                              })),
                              anyHidden
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-bold transition cursor-pointer ${
                            anyHidden
                              ? 'bg-[#0F766E] hover:bg-[#115E59] text-white border-[#0F766E]'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                          }`}
                          title={
                            isMr
                              ? `फक्त पेज ${page.pageNumber} साठी 1-क्लिक इंटरप्रिटेशन चालू/बंद`
                              : `1-click toggle interpretation for Page ${page.pageNumber} only`
                          }
                        >
                          <span>
                            {anyHidden
                              ? isMr
                                ? `+ नोट्स टाका (पेज ${page.pageNumber})`
                                : `+ Add Notes (Page ${page.pageNumber})`
                              : isMr
                              ? `नोट्स काढा (पेज ${page.pageNumber})`
                              : `Hide Notes (Page ${page.pageNumber})`}
                          </span>
                        </button>
                        {(pageInterps.length >= 2 || (pageInterps.length >= 1 && page.profiles.length >= 2)) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleCombinePage(page.pageNumber, !isCombinedThisPage)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-bold transition cursor-pointer ${
                              isCombinedThisPage
                                ? 'bg-[#1D4ED8] hover:bg-blue-800 text-white border-[#1D4ED8]'
                                : 'bg-white hover:bg-blue-50 text-[#1D4ED8] border-blue-300'
                            }`}
                            title={
                              isMr
                                ? `पेज ${page.pageNumber} वरील नोट्स सर्व टेस्टच्या खाली एकत्र ठेवा किंवा प्रत्येक प्रोफाईलखाली वेगळ्या ठेवा`
                                : `Place all Page ${page.pageNumber} notes at the bottom below all tests or separately under each profile`
                            }
                          >
                            <span>
                              {isCombinedThisPage
                                ? isMr
                                  ? '↑ वेगळ्या / जागेवर'
                                  : '↑ Separate'
                                : pageInterps.length >= 2
                                  ? isMr
                                    ? '⫶ एकत्र खाली'
                                    : '⫶ Combine Bottom'
                                  : isMr
                                    ? '↓ नोट्स खाली'
                                    : '↓ Move Bottom'}
                            </span>
                          </button>
                        )}
                      </>
                    );
                  })()}
                  {page.pageNumber > 1 && (
                    <button
                      type="button"
                      onClick={() => handleMergePageWithPrev(page.pageNumber)}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-bold bg-[#0F766E] hover:bg-[#115E59] text-white border-[#0A4F49] transition cursor-pointer"
                      title={isMr ? `पेज ${page.pageNumber} वरील सर्व टेस्ट पेज ${page.pageNumber - 1} वर आणा` : `Merge Page ${page.pageNumber} onto Page ${page.pageNumber - 1}`}
                    >
                      <span>{isMr ? `← पेज ${page.pageNumber - 1} वर जोडा` : `← Merge w/ P${page.pageNumber - 1}`}</span>
                    </button>
                  )}
                  <span className="text-xs font-bold text-[#0F766E]">
                    {page.testCount} {isMr ? 'चाचण्या' : 'tests'}
                  </span>
                </div>
              </div>

              {/* Lab Letterhead Header */}
              {reportLetterhead?.mode === 'preprinted' ? (
                <div
                  className="relative z-10 flex items-end justify-end"
                  style={{ height: `${unifiedLayout.headerHeightMm}mm` }}
                >
                  <span className="no-print w-full h-full border border-dashed border-amber-400/80 bg-amber-50/30 rounded flex items-center justify-center text-[10px] font-bold text-amber-800">
                    {isMr
                      ? `छापील लेटरहेड हेडर जागा: ${unifiedLayout.headerHeightMm}mm (प्रिंटमध्ये कोरे राहील)`
                      : `Pre-printed Header Space: ${unifiedLayout.headerHeightMm}mm (blank on print)`}
                  </span>
                </div>
              ) : reportLetterhead?.mode === 'images' && reportLetterhead.headerImageDataUrl ? (
                <div
                  className="relative z-10 pb-1.5 mb-2 flex items-center justify-center"
                  style={{
                    minHeight: `${unifiedLayout.headerHeightMm}mm`,
                    borderBottom:
                      pageConfig.showHeaderDivider === false ? 'none' : `2px solid ${pal.accentBorder}`,
                    filter: lhEffectiveFilter(headerIsBw),
                  }}
                >
                  <img
                    src={reportLetterhead.headerImageDataUrl}
                    alt={settings.labName}
                    className="w-full block object-contain"
                    style={{
                      height: `${Math.max(0, Math.min(100, reportLetterhead.headerImageHeightMm || unifiedLayout.headerHeightMm))}mm`,
                    }}
                  />
                </div>
              ) : reportLetterhead?.mode === 'manual' ? (
                <div
                  className="relative z-10 pb-1.5 mb-2 flex flex-col justify-center"
                  style={{
                    minHeight: `${unifiedLayout.headerHeightMm}mm`,
                    borderBottom:
                      pageConfig.showHeaderDivider === false ? 'none' : `2px solid ${pal.accentBorder}`,
                    filter: lhEffectiveFilter(headerIsBw),
                  }}
                >
                  <div
                    className={`flex items-center gap-3 ${
                      reportLetterhead.logoPosition === 'center'
                        ? 'flex-col text-center'
                        : reportLetterhead.logoPosition === 'right'
                        ? 'flex-row-reverse'
                        : 'flex-row'
                    }`}
                  >
                    {reportLetterhead.logoDataUrl && (
                      <img
                        src={reportLetterhead.logoDataUrl}
                        alt="Lab Logo"
                        className="shrink-0 object-contain"
                        style={{
                          height: `${Math.max(6, Math.min(40, reportLetterhead.logoHeightMm || 16))}mm`,
                          width: 'auto',
                        }}
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      {reportLetterhead.headerLines
                        .filter((ln) => ln.text.trim().length > 0)
                        .map((ln) => (
                          <div
                            key={ln.id}
                            style={{
                              fontFamily: ln.fontFamily || 'Arial, sans-serif',
                              fontSize: `${ln.fontSizePt || 10}pt`,
                              fontWeight: ln.bold ? 800 : 400,
                              fontStyle: ln.italic ? 'italic' : 'normal',
                              color: headerIsBw && reportLetterhead.colorMode !== 'color' ? '#000000' : ln.color || '#0F172A',
                              textAlign: ln.align || 'left',
                              lineHeight: 1.22,
                            }}
                          >
                            {ln.text}
                          </div>
                        ))}
                      {reportLetterhead.headerLines.every((ln) => !ln.text.trim()) && (
                        <>
                          <h1
                            className="font-black uppercase tracking-tight leading-tight text-[18pt]"
                            style={{ color: headerIsBw ? '#000000' : pal.headerTitle }}
                          >
                            {settings.labName}
                          </h1>
                          {settings.address && (
                            <p className="text-[9pt] mt-0.5 leading-snug" style={{ color: headerIsBw ? '#000000' : pal.headerSub }}>
                              {settings.address} • Contact: {settings.phone}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : pageConfig.showLabHeader ? (
                <div
                  className="relative z-10 pb-1.5 mb-2 flex flex-col justify-center"
                  style={{
                    minHeight: `${unifiedLayout.headerHeightMm}mm`,
                    borderBottom: pageConfig.showHeaderDivider === false ? 'none' : `2px solid ${pal.accentBorder}`,
                    filter: headerIsBw ? 'grayscale(100%)' : undefined,
                  }}
                >
                  <div
                    className={`flex justify-between items-center gap-4 ${
                      reportLetterhead?.logoPosition === 'right' ? 'flex-row-reverse' : ''
                    }`}
                  >
                    {reportLetterhead?.logoDataUrl && (
                      <img
                        src={reportLetterhead.logoDataUrl}
                        alt="Lab Logo"
                        className="shrink-0 object-contain"
                        style={{
                          height: `${Math.max(6, Math.min(40, reportLetterhead.logoHeightMm || 16))}mm`,
                          width: 'auto',
                        }}
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <h1
                        className={`font-black uppercase tracking-tight leading-tight ${
                          pageConfig.headerFontScale === 'compact'
                            ? 'text-[15pt]'
                            : pageConfig.headerFontScale === 'large'
                            ? 'text-[21pt]'
                            : 'text-[18pt]'
                        }`}
                        style={{ color: headerIsBw ? '#000000' : pal.headerTitle }}
                      >
                        {localizeText(settings.labName, 'en', settings.labName)}
                      </h1>
                      {settings.tagline && (
                        <p className="text-[9.5pt] font-semibold mt-0.5" style={{ color: headerIsBw ? '#000000' : pal.headerSub }}>
                          {localizeText(settings.tagline, 'en', settings.tagline)}
                        </p>
                      )}
                      <p className="text-[9pt] mt-0.5 leading-snug" style={{ color: headerIsBw ? '#000000' : pal.headerSub }}>
                        {localizeText(settings.address, 'en', settings.address)} • Contact: {settings.phone}
                      </p>
                      <p className="text-[8.5pt] mt-0.5" style={{ color: headerIsBw ? '#000000' : pal.headerSub }}>
                        Reg: {settings.regNumber}
                        {settings.enableGst && settings.gstin?.trim() ? ` | GSTIN: ${settings.gstin.trim()}` : ''} | Email:{' '}
                        {settings.email}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="relative z-10 flex items-center justify-center"
                  style={{
                    height: `${unifiedLayout.headerHeightMm}mm`,
                  }}
                >
                  <span className="no-print w-full h-full border border-dashed border-amber-400/70 bg-amber-50/25 rounded flex items-center justify-center text-[10px] font-bold text-amber-800">
                    {isMr
                      ? `छापील पॅड हेडर जागा: ${unifiedLayout.headerHeightMm}mm (प्रिंटमध्ये कोरे राहील)`
                      : `Pre-printed Header Space: ${unifiedLayout.headerHeightMm}mm (blank on print)`}
                  </span>
                </div>
              )}

              {/* Status Watermark Badges */}
              {(reportStatus === 'Cancelled' ||
                reportStatus === 'Recheck Required' ||
                reportStatus === 'Revised' ||
                isDuplicateCopy) && (
                <div className="flex items-center justify-between mb-1.5">
                  {reportStatus === 'Cancelled' ? (
                    <div className="border-2 border-black bg-white text-black px-3 py-0.5 text-[9.5pt] font-black uppercase tracking-wider">
                      CANCELLED REPORT
                    </div>
                  ) : reportStatus === 'Recheck Required' ? (
                    <div className="border border-black bg-white text-black px-2.5 py-0.5 text-[9.5pt] font-black uppercase tracking-wider">
                      RECHECK UNDER REVIEW
                    </div>
                  ) : reportStatus === 'Revised' ? (
                    <div className="border border-black bg-white text-black px-2.5 py-0.5 text-[9.5pt] font-black uppercase tracking-wider">
                      REVISED REPORT
                    </div>
                  ) : (
                    <div />
                  )}
                  {isDuplicateCopy && (
                    <div className="border border-black bg-white px-3 py-0.5 text-[9.5pt] font-black tracking-widest text-black uppercase">
                      DUPLICATE COPY
                      {(settings.reprintFeeAmount || 0) > 0 ? ` • REPRINT FEE: Rs.${settings.reprintFeeAmount}` : ''}
                    </div>
                  )}
                </div>
              )}

              {/* Patient Demographic Block + 4-Column Results Table (aligned to Unit + Reference columns) */}
              {(() => {
                const rawName = pageConfig.testNameColWidthPct || 36;
                const rawRes = pageConfig.resultColWidthPct || 16;
                const rawUnit = pageConfig.unitColWidthPct || 13;
                const rawRange = pageConfig.rangeColWidthPct || 35;
                const isPrevDefault =
                  (rawName === 42 && rawRes === 16 && rawUnit === 15 && rawRange === 27) ||
                  (rawName === 27 && rawRes === 29 && rawUnit === 11 && rawRange === 33) ||
                  (rawName === 25 && rawRes === 25 && rawUnit === 12 && rawRange === 38);
                const wName = isPrevDefault ? 36 : rawName;
                const wRes = isPrevDefault ? 16 : rawRes;
                const wUnit = isPrevDefault ? 13 : rawUnit;
                const wRange = isPrevDefault ? 35 : rawRange;
                const wSum = Math.max(1, wName + wRes + wUnit + wRange);
                const pctName = Math.round((wName / wSum) * 100);
                const pctRes = Math.round((wRes / wSum) * 100);
                const pctUnit = Math.round((wUnit / wSum) * 100);
                const pctRange = Math.max(20, 100 - pctName - pctRes - pctUnit);
                const demoLeftPct = Math.min(64, Math.max(50, pctName + pctRes));
                const demoRightPct = 100 - demoLeftPct;
                const outerArrowRailOffset =
                  pageConfig.pageSize === 'A5'
                    ? 'left-[calc(100%+24px)]'
                    : pageConfig.orientation === 'Landscape'
                    ? 'left-[calc(100%+28px)] sm:left-[calc(100%+32px)]'
                    : 'left-[calc(100%+28px)] sm:left-[calc(100%+36px)]';

                return (
                  <>
                    {showPatientHeader && (
                      <div
                        className="py-2.5 mb-2.5 text-[9.8pt] leading-snug text-black break-inside-avoid grid items-start gap-y-1"
                        style={{ gridTemplateColumns: `${demoLeftPct}% ${demoRightPct}%` }}
                      >
                        {/* Row 1: Patient Name (left) & Date (right) */}
                        <div className="break-words min-w-0 pr-5">
                          <span className="text-black font-normal">Patient Name: </span>
                          <span className="font-bold text-black">{capitalizeProperly(patient.fullName || '-')}</span>
                        </div>
                        <div className="break-words text-left pl-2 min-w-0">
                          <span className="text-black font-normal">Date: </span>
                          <span className="font-bold text-black tabular-nums">
                            {formatDisplayDate(
                              patient.reportDate || patient.sampleCollectionDate,
                              settings.dateFormat || 'DD-MM-YYYY'
                            )}
                          </span>
                        </div>

                        {/* Row 2: Ref. Doctor (left) & Age / Sex (right) */}
                        <div className="break-words min-w-0 pr-5">
                          <span className="text-black font-normal">Ref. Doctor: </span>
                          <span className="font-bold text-black">
                            {capitalizeProperly(
                              localizeText(patient.referringDoctor || 'Self', 'en', 'Self') || 'Self'
                            )}
                          </span>
                        </div>
                        <div className="break-words text-left pl-2 min-w-0">
                          <span className="text-black font-normal">Age / Sex: </span>
                          <span className="font-bold text-black">
                            {patient.age !== undefined &&
                            patient.age !== null &&
                            String(patient.age).trim() !== ''
                              ? `${patient.age} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`
                              : patient.gender}
                          </span>
                        </div>

                        {/* Row 3: Patient ID & UHID (single line) */}
                        <div className="col-span-2 break-words min-w-0">
                          <span className="text-black font-normal">Patient ID: </span>
                          <span className="font-bold text-black tabular-nums">#{patient.patientId}</span>
                          {formatNumericUhid(patient.uhid) && (
                            <>
                              <span className="text-slate-500 mx-2">|</span>
                              <span className="text-black font-normal">UHID: </span>
                              <span className="font-bold text-black tabular-nums">
                                {formatNumericUhid(patient.uhid)}
                              </span>
                            </>
                          )}
                        </div>

                        {(() => {
                          const bcCfg = barcodeCfg;
                          if (
                            pageConfig.showQRCode === false ||
                            bcCfg.enabled === false ||
                            bcCfg.reportPlacement !== 'below-doctor' ||
                            (bcCfg.pagesMode !== 'every-page' && !isFirstPage)
                          ) {
                            return null;
                          }
                          const bc = resolveBarcodeValue(
                            patient,
                            report.billing?.billNumber,
                            pageConfig.barcodeValueSource || 'pid',
                            { labName: settings.labName, customBarcode: report.customBarcode }
                          );
                          return (
                            <div className="col-span-2 pt-1">
                              <BarcodeSvg
                                value={bc.value}
                                label={
                                  pageConfig.showBarcodeLabel === false || !bcCfg.showTextLabel
                                    ? undefined
                                    : bc.labelPrefix
                                }
                                size={pageConfig.reportBarcodeScale || 'large'}
                                orientation={bcCfg.orientation}
                                color={bcCfg.barColor}
                                shapeStyle={bcCfg.shapeStyle}
                                quietZoneModules={bcCfg.quietZoneModules}
                              />
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  <div className="mb-3">
                    <table
                      className="w-full text-left border-collapse table-fixed"
                      style={{ fontSize: printFontSize }}
                    >
                      <thead>
                        <tr
                          className="font-bold text-[9pt] uppercase tracking-wide"
                          style={{
                            borderTop: `1.5px solid ${pal.accentBorder}`,
                            borderBottom: `1.5px solid ${pal.accentBorder}`,
                            color: pal.headerTitle,
                          }}
                        >
                          <th style={{ width: `${pctName}%` }} className="py-1.5 pl-1 pr-3">
                            Test Description
                          </th>
                          <th style={{ width: `${pctRes}%` }} className="py-1.5 px-1 pr-2 text-left">
                            Result
                          </th>
                          <th style={{ width: `${pctUnit}%` }} className="py-1.5 px-1 pr-2">
                            Unit
                          </th>
                          <th style={{ width: `${pctRange}%` }} className="py-1.5 pl-1 pr-1">
                            Reference Range
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td
                            colSpan={4}
                            className="pt-2 pb-1.5 text-center"
                            style={{ backgroundColor: pal.bannerBg }}
                          >
                            <span
                              className="font-extrabold uppercase tracking-[0.08em] text-[10.5pt]"
                              style={{ color: pal.bannerText }}
                            >
                              {reportHeading}
                            </span>
                          </td>
                        </tr>

                        {page.profiles.length === 0 && (
                          <tr>
                            <td colSpan={4} className="py-8 text-center text-sm font-semibold text-slate-500">
                              No filled &amp; print-enabled test results available.
                            </td>
                          </tr>
                        )}

                        {page.profiles.map((grp, gIdx) => {
                          let prevSubHeading: string | null = null;
                          const cleanCatTitle = String(grp.category || '')
                            .replace(/\s*\(CBC\)\s*/i, '')
                            .trim()
                            .toUpperCase();

                          return (
                            <React.Fragment key={gIdx}>
                              <tr>
                                <td
                                  colSpan={4}
                                  className="pt-2 pb-1 pl-1 pr-1"
                                  style={{ backgroundColor: pal.categoryBg }}
                                >
                                  <span
                                    className="font-extrabold uppercase tracking-[0.04em] text-[9.2pt]"
                                    style={{ color: pal.categoryText }}
                                  >
                                    {cleanCatTitle}
                                  </span>
                                </td>
                              </tr>

                              {grp.tests.map((test, tIdx) => {
                                const flagSymbol = getPrintFlagSymbol(test, testMasters);
                                const isAbnormal = flagSymbol !== null;
                                const master = testMasters.find((m) => m.id === test.testId);
                                const displayRange = resolveHistoricalReportRange(
                                  test,
                                  patient.gender,
                                  patientAgeYears,
                                  master
                                );

                                const subHeading =
                                  pageConfig.subGroupHematology === false
                                    ? null
                                    : getHematologySubSectionHeading(test.testId, test.testName, grp.category);
                                const showSubHeading = Boolean(subHeading && subHeading !== prevSubHeading);
                                if (subHeading) prevSubHeading = subHeading;

                                const cleanNote =
                                  pageConfig.showTestNotes &&
                                  test.customNote &&
                                  test.customNote.trim() &&
                                  !test.customNote.includes('ऑटो-कॅल्क्युलेटेड')
                                    ? capitalizeProperly(test.customNote.trim())
                                    : '';

                                const isAddedMark = Boolean(
                                  test.addedInsideProfile && pageConfig.markAddedProfileTests !== false
                                );
                                const isPairedUslRow = /^diab-usl-/i.test(test.testId || '');
                                const nextTestId = grp.tests[tIdx + 1]?.testId || '';
                                const isFollowedByUsl = !isPairedUslRow && /^diab-usl-/i.test(nextTestId);
                                const isLastInGroup = tIdx === grp.tests.length - 1;
                                const cellPadY = isPairedUslRow
                                  ? page.isTightened
                                    ? 'pt-[1px] pb-[4px]'
                                    : 'pt-[2px] pb-[7px]'
                                  : isFollowedByUsl
                                  ? page.isTightened
                                    ? 'pt-[2px] pb-[1px]'
                                    : 'pt-[4px] pb-[1px]'
                                  : page.isTightened
                                  ? 'py-[1.5px]'
                                  : 'py-[3px]';
                                const rowBorderClass =
                                  isPairedUslRow && !isLastInGroup ? 'border-b border-slate-200/90' : '';

                                return (
                                  <React.Fragment key={`${test.testId}-${tIdx}`}>
                                    {showSubHeading && (
                                      <tr>
                                        <td colSpan={4} className="pt-2 pb-0.5 pl-1 pr-1">
                                          <span
                                            className="font-extrabold uppercase tracking-[0.04em] text-[8.6pt]"
                                            style={{ color: pal.subHeadingText }}
                                          >
                                            {subHeading}
                                          </span>
                                        </td>
                                      </tr>
                                    )}
                                    <tr className={`group break-inside-avoid hover:bg-[#F0FDFA]/70 print:hover:bg-transparent ${rowBorderClass}`}>
                                      <td
                                        className={`${cellPadY} ${
                                          isPairedUslRow ? 'pl-5' : 'pl-1'
                                        } pr-3 align-top text-[#1E293B] break-words ${
                                          isAddedMark
                                            ? 'font-bold text-black'
                                            : isPairedUslRow
                                            ? 'font-medium text-[#334155]'
                                            : 'font-semibold text-black'
                                        }`}
                                      >
                                        <span>
                                          {isPairedUslRow && (
                                            <span className="mr-1.5 text-slate-400 font-normal">↳</span>
                                          )}
                                          {capitalizeProperly(
                                            getDisplayTestName(test.testId, test.testName, useShortNames)
                                          )}
                                        </span>
                                        {isAddedMark && <span className="ml-1 font-bold text-black">*</span>}
                                        {test.isOutsourced && (
                                          <span className="ml-1.5 text-[8pt] font-semibold uppercase text-[#111827]">
                                            (Outsourced)
                                          </span>
                                        )}
                                        {cleanNote && (
                                          <div className="text-[8.5pt] font-medium text-[#111827] leading-tight mt-0.5">
                                            Note: {cleanNote}
                                          </div>
                                        )}
                                      </td>

                                      {(() => {
                                        const formattedRes = test.result
                                          ? formatResultMatchingRange(test.result, displayRange)
                                          : '-';
                                        const effectiveUnit =
                                          test.unit && test.unit.trim() && test.unit.trim() !== '-'
                                            ? test.unit.trim()
                                            : isPairedUslRow
                                            ? 'Qualitative'
                                            : '';
                                        const hasUnit = Boolean(effectiveUnit);
                                        const isQualitativeNoUnit =
                                          !hasUnit &&
                                          (isNaN(Number(String(formattedRes).replace(/,/g, '').trim())) ||
                                            String(formattedRes).length > 12);
                                        const hasManualNewline = String(formattedRes).includes('\n');
                                        const shouldStaySingleLine =
                                          !hasManualNewline &&
                                          String(formattedRes).trim().length <= (isQualitativeNoUnit ? 42 : 20) &&
                                          pageConfig.pageSize !== 'A5';

                                        return (
                                          <>
                                            <td
                                              colSpan={isQualitativeNoUnit ? 2 : 1}
                                              className={`${cellPadY} px-1 pr-2 align-top text-left tabular-nums ${
                                                isAbnormal ? 'font-extrabold' : 'font-semibold'
                                              }`}
                                              style={{
                                                fontWeight: isAbnormal ? 800 : 600,
                                                color:
                                                  flagSymbol === 'H'
                                                    ? pal.highResult
                                                    : flagSymbol === 'L'
                                                    ? pal.lowResult
                                                    : pal.normalResult,
                                              }}
                                            >
                                              <span
                                                className={
                                                  shouldStaySingleLine
                                                    ? 'whitespace-nowrap'
                                                    : 'whitespace-pre-wrap break-words'
                                                }
                                              >
                                                {formattedRes}
                                              </span>
                                              {flagSymbol && (
                                                <span
                                                  className="ml-1.5 font-bold whitespace-nowrap"
                                                  style={{
                                                    fontWeight: 700,
                                                    color: flagSymbol === 'H' ? pal.flagHigh : pal.flagLow,
                                                    fontSize: '0.84em',
                                                  }}
                                                >
                                                  {flagSymbol}
                                                </span>
                                              )}
                                            </td>

                                            {!isQualitativeNoUnit && (
                                              <td
                                                className={`${cellPadY} px-1 pr-2 align-top font-normal text-[#334155] break-words`}
                                              >
                                                {hasUnit
                                                  ? effectiveUnit
                                                  : test.testId.startsWith('cbc-pbs')
                                                  ? ''
                                                  : '-'}
                                              </td>
                                            )}
                                          </>
                                        );
                                      })()}

                                      <td
                                        className={`${cellPadY} pl-1 pr-1 align-top font-normal text-[#334155] tabular-nums break-words relative`}
                                      >
                                        {(() => {
                                          const effectiveDisplayRange =
                                            isPairedUslRow &&
                                            (!displayRange ||
                                              displayRange === '-' ||
                                              displayRange === 'Original Range Snapshot Unavailable')
                                              ? 'Absent'
                                              : displayRange;
                                          return (
                                            <span
                                              className={`block ${
                                                !(test.normalRangeBlank || master?.normalRangeBlank) &&
                                                effectiveDisplayRange &&
                                                !effectiveDisplayRange.includes('\n') &&
                                                effectiveDisplayRange.trim().length <= 16 &&
                                                pageConfig.pageSize !== 'A5'
                                                  ? 'whitespace-nowrap'
                                                  : 'whitespace-pre-wrap break-words'
                                              }`}
                                            >
                                              {!isPairedUslRow && (test.normalRangeBlank || master?.normalRangeBlank)
                                                ? ''
                                                : effectiveDisplayRange || '-'}
                                            </span>
                                          );
                                        })()}
                                        {/* LOCKED CORE RULE: Blue ↑ / Yellow ↓ buttons live strictly OUTSIDE the A4/A5 paper sheet */}
                                        {REPORT_UI_CORE_RULES.SHIFT_ARROWS_ALWAYS_VISIBLE_ON_SCREEN &&
                                          activeResults.length > 1 && (() => {
                                            const flatIds: string[] = [];
                                            pages.forEach((pg) =>
                                              pg.profiles.forEach((pr) =>
                                                pr.tests.forEach((t) => flatIds.push(t.testId))
                                              )
                                            );
                                            const pos = flatIds.indexOf(test.testId);
                                            const canMoveUp = pos > 0;
                                            const canMoveDown = pos >= 0 && pos < flatIds.length - 1;
                                            return (
                                              <span
                                                className={`no-print print:hidden absolute top-0 ${outerArrowRailOffset} inline-flex items-center gap-0.5 shrink-0 px-1 py-0.5 rounded bg-[#F8FAFC] border border-[#CBD5E1] shadow-sm z-20`}
                                              >
                                                <button
                                                  type="button"
                                                  disabled={!canMoveUp}
                                                  onClick={() => handleReorderTest(test.testId, 'up')}
                                                  title={
                                                    isMr
                                                      ? 'ही चाचणी वर घ्या (Move Test Up — उदा. #2 → #1)'
                                                      : 'Move test up one position'
                                                  }
                                                  className={`px-1.5 py-0.5 text-[10px] leading-none rounded bg-[#E0F2FE] text-[#0369A1] border border-[#7DD3FC] font-bold ${
                                                    canMoveUp
                                                      ? 'hover:bg-[#0284C7] hover:text-white cursor-pointer'
                                                      : 'opacity-35 cursor-not-allowed'
                                                  }`}
                                                >
                                                  {REPORT_UI_CORE_RULES.BLUE_UP_LABEL}
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={!canMoveDown}
                                                  onClick={() => handleReorderTest(test.testId, 'down')}
                                                  title={
                                                    isMr
                                                      ? 'ही चाचणी खाली घ्या (Move Test Down — उदा. #1 → #2)'
                                                      : 'Move test down one position'
                                                  }
                                                  className={`px-1.5 py-0.5 text-[10px] leading-none rounded bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] font-bold ${
                                                    canMoveDown
                                                      ? 'hover:bg-[#D97706] hover:text-white cursor-pointer'
                                                      : 'opacity-35 cursor-not-allowed'
                                                  }`}
                                                >
                                                  {REPORT_UI_CORE_RULES.YELLOW_DOWN_LABEL}
                                                </button>
                                              </span>
                                            );
                                          })()}
                                      </td>
                                    </tr>
                                  </React.Fragment>
                                );
                              })}
                              {(() => {
                                const isLastPageForCat = !pages.some(
                                  (pg) =>
                                    pg.pageNumber > page.pageNumber &&
                                    pg.profiles.some((p) => p.category === grp.category)
                                );
                                if (!isLastPageForCat) return null;
                                const allCatTests = pages.flatMap((pg) =>
                                  pg.profiles
                                    .filter((p) => p.category === grp.category)
                                    .flatMap((p) => p.tests)
                                );
                                const interp = resolveProfileInterpretation(
                                  grp.category,
                                  effectiveSettingsForInterp,
                                  localReportInterps,
                                  allCatTests
                                );
                                const isEditingThis = editingInterpKey === interp.key;
                                const isCombinedThisPage = isPageInterpretationsCombined(
                                  page.pageNumber,
                                  localReportInterps
                                );
                                // In combined mode, enabled interpretations print together in one compact box at the bottom of the page table
                                if (isCombinedThisPage && !isEditingThis && interp.enabled && interp.text.trim()) {
                                  return interp.method ? (
                                    <tr className="break-inside-avoid">
                                      <td colSpan={4} className="pt-0 pb-1 px-1">
                                        <span className="text-[7.2pt] italic font-medium text-[#111827]">
                                          Method: {interp.method}
                                        </span>
                                      </td>
                                    </tr>
                                  ) : null;
                                }

                                if (isEditingThis) {
                                  return (
                                    <tr className="print:hidden">
                                      <td colSpan={4} className="py-1.5 px-1">
                                        <div className="p-2.5 bg-[#F8FAFC] border-2 border-[#0F766E] rounded-xl space-y-2 text-[11px] font-sans shadow-sm">
                                          <div className="flex items-center justify-between gap-2 font-bold text-[#17324D]">
                                            <span>
                                              {isMr ? `संपादित करा: ${interp.title}` : `Edit: ${interp.title}`}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => setEditingInterpKey(null)}
                                              className="text-slate-500 hover:text-slate-800 cursor-pointer px-1"
                                            >
                                              ✕
                                            </button>
                                          </div>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            <div>
                                              <label className="block text-[10px] font-bold text-[#334155] mb-0.5">
                                                {isMr ? 'शीर्षक (Title):' : 'Title:'}
                                              </label>
                                              <input
                                                type="text"
                                                value={editingInterpTitle}
                                                onChange={(e) => setEditingInterpTitle(e.target.value)}
                                                placeholder={interp.defaultTitle}
                                                className="w-full px-2 py-1 bg-white border border-[#CBD5E1] rounded-lg text-[11px] font-bold text-[#152230] focus:border-[#0F766E] focus:outline-none"
                                              />
                                            </div>
                                            <div>
                                              <label className="block text-[10px] font-bold text-[#0F766E] mb-0.5">
                                                {isMr ? 'पद्धत (Method — कायमची बदलता येते):' : 'Test Method (can save permanently):'}
                                              </label>
                                              <input
                                                type="text"
                                                value={editingInterpMethod}
                                                onChange={(e) => setEditingInterpMethod(e.target.value)}
                                                placeholder={interp.defaultMethod || (isMr ? 'उदा. Diazo (Jendrassik-Grof)' : 'e.g. Diazo (Jendrassik-Grof)')}
                                                className="w-full px-2 py-1 bg-white border border-[#0F766E]/50 rounded-lg text-[11px] font-semibold italic text-[#152230] focus:border-[#0F766E] focus:outline-none"
                                              />
                                            </div>
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold text-[#334155] mb-0.5">
                                              {isMr ? 'इंटरप्रिटेशन / क्लिनिकल टीप:' : 'Interpretation / Clinical Note:'}
                                            </label>
                                            <textarea
                                              rows={3}
                                              value={editingInterpText}
                                              onChange={(e) => setEditingInterpText(e.target.value)}
                                              className="w-full p-2 bg-white border border-[#CBD5E1] rounded-lg text-[11px] leading-snug text-[#152230] focus:border-[#0F766E] focus:outline-none"
                                            />
                                          </div>
                                          <p className="text-[10px] text-[#475569] bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                                            {isMr
                                              ? 'सुरक्षिततेसाठी सेव्ह करण्यापूर्वी कन्फर्मेशन पॉपअप दिसेल (जुना व नवीन बदल तपासूनच सेव्ह करा).'
                                              : 'A confirmation popup will show Old vs New changes before saving so accidental typos are prevented.'}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingInterpConfirm({
                                                  kind: 'save-report',
                                                  key: interp.key,
                                                  title: interp.title,
                                                  oldTitle: interp.title,
                                                  oldMethod: interp.method,
                                                  oldText: interp.text,
                                                  newTitle: editingInterpTitle.trim() || interp.defaultTitle,
                                                  newMethod: editingInterpMethod.trim(),
                                                  newText: editingInterpText,
                                                })
                                              }
                                              className="px-2.5 py-1 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-lg font-bold cursor-pointer"
                                            >
                                              {isMr ? 'फक्त या रिपोर्टसाठी सेव्ह' : 'Save This Report'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingInterpConfirm({
                                                  kind: 'save-permanent',
                                                  key: interp.key,
                                                  title: interp.title,
                                                  oldTitle: interp.title,
                                                  oldMethod: interp.method,
                                                  oldText: interp.text,
                                                  newTitle: editingInterpTitle.trim() || interp.defaultTitle,
                                                  newMethod: editingInterpMethod.trim(),
                                                  newText: editingInterpText,
                                                })
                                              }
                                              className="px-2.5 py-1 bg-[#0F766E] hover:bg-teal-800 text-white rounded-lg font-bold cursor-pointer"
                                            >
                                              {isMr ? 'कायमस्वरूपी सेव्ह (सर्व ठिकाणी लागू)' : 'Save Permanently (All Reports)'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingInterpConfirm({
                                                  kind: 'hide-interp',
                                                  key: interp.key,
                                                  title: interp.title,
                                                  text: editingInterpText,
                                                  method: editingInterpMethod,
                                                  interpTitle: editingInterpTitle,
                                                })
                                              }
                                              className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-lg font-bold cursor-pointer"
                                            >
                                              {isMr ? 'या रिपोर्टमध्ये लपवा' : 'Hide Here'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingInterpConfirm({
                                                  kind: 'reset-interp',
                                                  key: interp.key,
                                                  title: interp.title,
                                                })
                                              }
                                              className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-lg font-bold cursor-pointer ml-auto"
                                            >
                                              {isMr ? '↺ मूळ मानक (रीसेट)' : '↺ Reset Default'}
                                            </button>
                                          </div>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                }

                                if (!interp.enabled || !interp.text.trim()) {
                                  const quickText = (interp.text || interp.defaultText || '').trim();
                                  return (
                                    <tr className="break-inside-avoid">
                                      <td colSpan={4} className="pt-0.5 pb-1 px-1">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          {interp.method ? (
                                            <span className="text-[7.2pt] italic font-medium text-[#111827]">
                                              Method: {interp.method}
                                            </span>
                                          ) : (
                                            <span />
                                          )}
                                          <span className="print:hidden inline-flex items-center gap-1">
                                            {quickText && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleSaveInterpForReport(interp.key, true, quickText, interp.method, interp.title)
                                                }
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#0F766E] bg-[#0F766E] hover:bg-[#115E59] text-[10px] font-bold text-white cursor-pointer"
                                                title={
                                                  isMr
                                                    ? '1 क्लिकमध्ये थेट इंटरप्रिटेशन टाका'
                                                    : 'Insert interpretation in 1 click'
                                                }
                                              >
                                                {isMr
                                                  ? `+ नोट्स टाका (${interp.title.replace(/^Interpretation\s*\((.*)\)$/i, '$1')})`
                                                  : `+ Add Notes (${interp.title.replace(/^Interpretation\s*\((.*)\)$/i, '$1')})`}
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingInterpKey(interp.key);
                                                setEditingInterpTitle(interp.title);
                                                setEditingInterpMethod(interp.method);
                                                setEditingInterpText(interp.text || interp.defaultText);
                                              }}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[10px] font-bold text-[#1D4ED8] cursor-pointer"
                                            >
                                              {isMr ? '✎ एडिट' : '✎ Edit'}
                                            </button>
                                          </span>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                }

                                const qrSideForInterp = pageConfig.reportPaymentQrPosition || 'left';
                                const qrPulledUpIntoInterp =
                                  Boolean(pageConfig.reportPaymentQrEnabled) &&
                                  !hideReportQrThisReport &&
                                  Boolean(resolvedReportQr.dataUrl) &&
                                  (pageConfig.reportPaymentQrPages === 'every-page' || isLastPage) &&
                                  pageConfig.reportPaymentQrAnchor !== 'below-tests' &&
                                  (pageConfig.reportPaymentQrOffsetYmm || 0) < -4;
                                const qrReserveWidthMm =
                                  Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40) + 16;
                                const qrInterpPadStyle = qrPulledUpIntoInterp
                                  ? qrSideForInterp === 'right'
                                    ? { paddingRight: `${qrReserveWidthMm}mm` }
                                    : qrSideForInterp === 'left'
                                    ? { paddingLeft: `${qrReserveWidthMm}mm` }
                                    : undefined
                                  : undefined;

                                return (
                                  <tr className="break-inside-avoid">
                                    <td colSpan={4} className="pt-2.5 pb-2 px-0">
                                      <div
                                        className="bg-transparent text-[7.7pt] leading-[1.38] text-[#111827]"
                                        style={qrInterpPadStyle}
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-0.5">
                                          <div className="flex flex-wrap items-baseline gap-x-2">
                                            <span className="font-bold text-[7.6pt] text-[#0F172A]">
                                              {interp.title}
                                            </span>
                                            {interp.method && (
                                              <span className="text-[7.2pt] italic font-medium text-[#111827]">
                                                Method: {interp.method}
                                              </span>
                                            )}
                                          </div>
                                          <span className="print:hidden inline-flex items-center gap-1 text-[9.5px] font-sans font-bold">
                                            {page.profiles.length >= 2 && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleToggleCombinePage(page.pageNumber, true)
                                                }
                                                className="px-1.5 py-0.5 rounded border border-teal-300 bg-teal-50 hover:bg-teal-100 text-[#0F766E] cursor-pointer"
                                                title={
                                                  isMr
                                                    ? 'हे इंटरप्रिटेशन या पेजवरील सर्व टेस्टच्या खाली हलवा'
                                                    : 'Move interpretation to the bottom below all tests on this page'
                                                }
                                              >
                                                {isMr ? '↓ खाली ठेवा' : '↓ Bottom'}
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingInterpKey(interp.key);
                                                setEditingInterpTitle(interp.title);
                                                setEditingInterpMethod(interp.method);
                                                setEditingInterpText(interp.text);
                                              }}
                                              className="px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] cursor-pointer"
                                            >
                                              {isMr ? '✎ एडिट' : '✎ Edit'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setPendingInterpConfirm({
                                                  kind: 'hide-interp',
                                                  key: interp.key,
                                                  title: interp.title,
                                                  text: interp.text,
                                                  method: interp.method,
                                                  interpTitle: interp.title,
                                                })
                                              }
                                              className="px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer"
                                            >
                                              {isMr ? 'काढा' : 'Hide'}
                                            </button>
                                          </span>
                                        </div>
                                        <div className="whitespace-pre-wrap font-normal text-[#1F2937]">{interp.text}</div>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })()}
                            </React.Fragment>
                          );
                        })}
                        {(() => {
                          if (!isPageInterpretationsCombined(page.pageNumber, localReportInterps)) {
                            return null;
                          }
                          const seenKeys = new Set<string>();
                          const combinedList = page.profiles
                            .filter(
                              (grp) =>
                                !pages.some(
                                  (pg) =>
                                    pg.pageNumber > page.pageNumber &&
                                    pg.profiles.some((p) => p.category === grp.category)
                                )
                            )
                            .map((grp) => {
                              const allCatTests = pages.flatMap((pg) =>
                                pg.profiles
                                  .filter((p) => p.category === grp.category)
                                  .flatMap((p) => p.tests)
                              );
                              return resolveProfileInterpretation(
                                grp.category,
                                effectiveSettingsForInterp,
                                localReportInterps,
                                allCatTests
                              );
                            })
                            .filter((it) => {
                              if (!it.enabled || !it.text.trim() || seenKeys.has(it.key)) return false;
                              seenKeys.add(it.key);
                              return true;
                            });

                          if (combinedList.length === 0) return null;
                          const qrSideCombined = pageConfig.reportPaymentQrPosition || 'left';
                          const qrPulledUpCombined =
                            Boolean(pageConfig.reportPaymentQrEnabled) &&
                            !hideReportQrThisReport &&
                            Boolean(resolvedReportQr.dataUrl) &&
                            (pageConfig.reportPaymentQrPages === 'every-page' || isLastPage) &&
                            pageConfig.reportPaymentQrAnchor !== 'below-tests' &&
                            (pageConfig.reportPaymentQrOffsetYmm || 0) < -4;
                          const qrReserveCombinedMm =
                            Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, 16), 40) + 16;
                          const qrCombinedPadStyle = qrPulledUpCombined
                            ? qrSideCombined === 'right'
                              ? { paddingRight: `${qrReserveCombinedMm}mm` }
                              : qrSideCombined === 'left'
                              ? { paddingLeft: `${qrReserveCombinedMm}mm` }
                              : undefined
                            : undefined;
                          return (
                            <tr className="break-inside-avoid">
                              <td colSpan={4} className="pt-3 pb-1 px-0">
                                <div
                                  className="bg-transparent space-y-2 text-[7.6pt] leading-[1.36] text-[#111827]"
                                  style={qrCombinedPadStyle}
                                >
                                  <div className="flex items-center justify-between gap-2 font-bold text-[7.5pt] text-[#0F172A] border-b border-slate-300 pb-0.5">
                                    <span>Interpretation &amp; Method</span>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleCombinePage(page.pageNumber, false)}
                                      className="print:hidden px-1.5 py-0.5 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[9.5px] font-sans font-bold text-[#1D4ED8] cursor-pointer"
                                      title={
                                        isMr
                                          ? 'इंटरप्रिटेशन पुन्हा त्या त्या प्रोफाइलखाली ठेवा'
                                          : 'Return interpretations back under each profile'
                                      }
                                    >
                                      {isMr ? '↑ प्रोफाइलखाली ठेवा' : '↑ Back to Profile'}
                                    </button>
                                  </div>
                                  {combinedList.map((interp) => (
                                    <div key={interp.key} className="space-y-0.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-baseline gap-x-2">
                                          <span className="font-bold text-[7.3pt] text-[#0F172A]">
                                            {interp.title.replace(/^(Clinical\s+)?Interpretation\s*/i, '')}
                                          </span>
                                          {interp.method && (
                                            <span className="text-[7.2pt] italic font-medium text-[#111827]">
                                              Method: {interp.method}
                                            </span>
                                          )}
                                        </div>
                                        <span className="print:hidden inline-flex items-center gap-1 text-[9.5px] font-sans font-bold">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingInterpKey(interp.key);
                                              setEditingInterpTitle(interp.title);
                                              setEditingInterpMethod(interp.method);
                                              setEditingInterpText(interp.text);
                                            }}
                                            className="px-1.5 py-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] cursor-pointer"
                                          >
                                            {isMr ? '✎ एडिट' : '✎ Edit'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setPendingInterpConfirm({
                                                kind: 'hide-interp',
                                                key: interp.key,
                                                title: interp.title,
                                                text: interp.text,
                                                method: interp.method,
                                                interpTitle: interp.title,
                                              })
                                            }
                                            className="px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer"
                                          >
                                            {isMr ? 'काढा' : 'Hide'}
                                          </button>
                                        </span>
                                      </div>
                                      <div className="whitespace-pre-wrap font-normal text-[#1F2937]">{interp.text}</div>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })()}
                      </tbody>
                    </table>
                  </div>
                  </>
                );
              })()}

              {/* Clinical Notes & Overall Interpretation on Last Page */}
              {isLastPage &&
                (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim()) && (
                  <div className="mt-2.5 p-2.5 bg-white border border-black rounded text-[10pt] text-black space-y-1 break-inside-avoid">
                    {patient.clinicalHistory?.trim() && (
                      <div>
                        <span className="font-black uppercase text-[9.5pt]">
                          Clinical Notes / Patient History:{' '}
                        </span>
                        <span className="font-normal whitespace-pre-wrap">
                          {capitalizeProperly(patient.clinicalHistory.trim())}
                        </span>
                      </div>
                    )}
                    {report.overallInterpretation?.trim() && (
                      <div>
                        <span className="font-black uppercase text-[9.5pt]">
                          Interpretation / Remarks:{' '}
                        </span>
                        <span className="font-semibold whitespace-pre-wrap">
                          {capitalizeProperly(report.overallInterpretation.trim())}
                        </span>
                      </div>
                    )}
                  </div>
                )}

              {/* Shared bottom-anchor wrapper keeps Footer pinned even when auto-shrink hides the QR */}
              <div className={pageConfig.footerAnchorPosition === 'bottom' ? 'mt-auto flex flex-col' : ''}>
              {/* Independent Static Report Payment QR — placed ABOVE footer when footer is pinned to bottom */}
              {(() => {
                const qrAllowed =
                  Boolean(pageConfig.reportPaymentQrEnabled) &&
                  !hideReportQrThisReport &&
                  Boolean(resolvedReportQr.dataUrl) &&
                  (pageConfig.reportPaymentQrPages === 'every-page' || isLastPage);
                const shouldRenderAboveFooter =
                  qrAllowed &&
                  pageConfig.reportPaymentQrAnchor !== 'below-tests';
                if (!shouldRenderAboveFooter) return null;

                const sheetHmm =
                  pageConfig.pageSize === 'A5'
                    ? pageConfig.orientation === 'Landscape' ? 148 : 210
                    : pageConfig.orientation === 'Landscape' ? 210 : 297;
                const printableHmm = Math.max(
                  80,
                  sheetHmm - unifiedLayout.marginTopMm - unifiedLayout.marginBottomMm
                );
                const rowEstMm = fontSizeNum * 0.353 * printLineSpacing * 1.45 + 1.8;
                const estUsedMm =
                  (isFirstPage
                    ? (pageConfig.showLabHeader ? 34 : unifiedLayout.headerHeightMm || 28) + 26
                    : (unifiedLayout.headerHeightMm || 20) + 14) +
                  Math.max(1, page.testCount || 1) * rowEstMm +
                  (isLastPage && (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim()) ? 16 : 0) +
                  34;
                const remainingMm = Math.max(0, printableHmm - estUsedMm);
                const minQrMm = 16;
                const reqMm = Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, minQrMm), 40);
                const extraTextMm =
                  ((pageConfig.reportPaymentQrTitle ?? 'Scan & Pay') ? 4 : 0) +
                  (pageConfig.reportPaymentQrShowPayeeName !== false ? 5.5 : 0) +
                  (pageConfig.reportPaymentQrShowUpiText !== false && pageConfig.reportPaymentQrUpiId ? 3.5 : 0) +
                  (pageConfig.reportPaymentQrSubtext ? 3.2 : 0) +
                  4;
                const autoShrink = pageConfig.reportPaymentQrAutoShrink !== false;
                const fitMm = autoShrink
                  ? Math.min(reqMm, remainingMm - extraTextMm - 2)
                  : reqMm;
                if (autoShrink && fitMm < minQrMm) return null;
                const displayMm = autoShrink ? Math.max(minQrMm, Math.round(fitMm)) : reqMm;

                const alignClass =
                  pageConfig.reportPaymentQrPosition === 'center'
                    ? 'justify-center'
                    : pageConfig.reportPaymentQrPosition === 'right'
                    ? 'justify-end'
                    : 'justify-start';
                const offX = pageConfig.reportPaymentQrOffsetXmm || 0;
                const offY = pageConfig.reportPaymentQrOffsetYmm || 0;
                const payeeName = (pageConfig.reportPaymentQrPayeeName || '').trim() || settings.labName;

                return (
                  <div className={`relative z-20 w-full flex ${alignClass} pt-2 pb-1 break-inside-avoid`}>
                    <div
                      className="inline-flex flex-col items-center text-center bg-white relative z-20"
                      style={{
                        border: pageConfig.reportPaymentQrShowBorder !== false ? `1px solid ${pal.qrBorder}` : 'none',
                        borderRadius: '3px',
                        padding: '3px 5px',
                        transform: offX || offY ? `translate(${offX}mm, ${offY}mm)` : undefined,
                      }}
                    >
                      {(pageConfig.reportPaymentQrTitle ?? 'Scan & Pay') && (() => {
                        const qrTitleText = pageConfig.reportPaymentQrTitle ?? 'Scan & Pay';
                        const isAsciiOnly = /^[\x00-\x7F\s•|&\-+.,/()]+$/.test(qrTitleText);
                        return (
                          <div
                            className={`font-black leading-tight ${isAsciiOnly ? 'uppercase' : ''}`}
                            style={{ fontSize: '7.5pt', marginBottom: '2px', color: pal.qrTitle }}
                          >
                            {qrTitleText}
                          </div>
                        );
                      })()}
                      <img
                        src={resolvedReportQr.dataUrl}
                        alt="Payment QR"
                        className="block object-contain bg-white"
                        style={{
                          width: `${displayMm}mm`,
                          height: `${displayMm}mm`,
                          imageRendering: resolvedReportQr.source === 'upi' ? 'pixelated' : 'auto',
                          filter:
                            resolvedReportQr.source === 'image' && pageConfig.reportPaymentQrHighContrast !== false
                              ? 'contrast(1.12)'
                              : undefined,
                        }}
                      />
                      {pageConfig.reportPaymentQrShowPayeeName !== false && payeeName && (
                        <div
                          className="font-bold text-black leading-tight break-words"
                          style={{ fontSize: '6.4pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm`, marginTop: '2px' }}
                        >
                          {payeeName}
                        </div>
                      )}
                      {pageConfig.reportPaymentQrShowUpiText !== false && pageConfig.reportPaymentQrUpiId && (
                        <div
                          className="font-mono font-semibold text-black leading-tight break-all"
                          style={{ fontSize: '5.8pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm` }}
                        >
                          {pageConfig.reportPaymentQrUpiId}
                        </div>
                      )}
                      {pageConfig.reportPaymentQrSubtext && (
                        <div
                          className="font-semibold text-black leading-tight break-words"
                          style={{ fontSize: '5.6pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm`, marginTop: '1px' }}
                        >
                          {pageConfig.reportPaymentQrSubtext}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Footer & Signatories — anchored safely in normal layout flow (never slides over test rows!) */}
              <div
                className={`relative z-10 ${
                  page.isTightened
                    ? 'mt-2 pt-1'
                    : (pageConfig.footerAnchorPosition || 'bottom') === 'bottom'
                    ? 'pt-2.5'
                    : 'mt-5 pt-2'
                } text-[10pt] text-black break-inside-avoid flex flex-col justify-start`}
                style={{
                  borderTop: pageConfig.showFooterDivider === false ? 'none' : `2px solid ${pal.accentBorder}`,
                  marginTop:
                    pageConfig.footerOffsetYmm && pageConfig.footerOffsetYmm > 0
                      ? `${Math.min(60, pageConfig.footerOffsetYmm)}mm`
                      : undefined,
                  paddingBottom:
                    !page.isTightened &&
                    (!reportLetterhead || reportLetterhead.mode === 'default' || reportLetterhead.mode === 'preprinted') &&
                    unifiedLayout.footerHeightMm > 0
                      ? `${unifiedLayout.footerHeightMm}mm`
                      : undefined,
                }}
              >
                <div className="flex items-end justify-between gap-4 mb-2 pt-1">
                  {storedSignatories.length > 0 ? (
                    <>
                      <div className="flex items-end gap-6 flex-wrap">
                        {storedSignatories
                          .filter(
                            (sig) =>
                              selectedSignatoryIds.includes(sig.id) &&
                              (sig.role !== 'Pathologist' || pageConfig.showPathologist) &&
                              (sig.role !== 'Lab Technician' || pageConfig.showTechnician)
                          )
                          .slice(0, 1)
                          .map((sig) => (
                            <div key={sig.id} className="text-center min-w-[165px]">
                              <div className="flex items-end justify-center pb-1 font-serif italic text-black text-[10.5pt]" style={{ height: page.isTightened ? '12mm' : '18mm' }}>
                                {leaveBlankSignature ? (
                                  <span className="text-[8.5pt] text-[#64748B] print:text-transparent">
                                    Stamp / Signature
                                  </span>
                                ) : (
                                  `[${sig.signatureText || sig.name}]`
                                )}
                              </div>
                              <div className="border-t border-black pt-1 font-black text-black text-[10pt] leading-tight">
                                {sig.name}
                              </div>
                              <div className="text-[8.8pt] text-black leading-tight mt-0.5">
                                {sig.designation} {sig.qualification ? `(${sig.qualification})` : ''}
                              </div>
                            </div>
                          ))}
                      </div>

                      <div />

                      <div className="flex items-end gap-6 flex-wrap justify-end">
                        {storedSignatories
                          .filter(
                            (sig) =>
                              selectedSignatoryIds.includes(sig.id) &&
                              (sig.role !== 'Pathologist' || pageConfig.showPathologist) &&
                              (sig.role !== 'Lab Technician' || pageConfig.showTechnician)
                          )
                          .slice(1)
                          .map((sig) => (
                            <div key={sig.id} className="text-center min-w-[165px]">
                              <div className="flex items-end justify-center pb-1 font-serif italic text-black text-[10.5pt]" style={{ height: '18mm' }}>
                                {leaveBlankSignature ? (
                                  <span className="text-[8.5pt] text-[#64748B] print:text-transparent">
                                    Stamp / Signature
                                  </span>
                                ) : (
                                  `[${sig.signatureText || sig.name}]`
                                )}
                              </div>
                              <div className="border-t border-black pt-1 font-black text-black text-[10pt] leading-tight">
                                {sig.name}
                              </div>
                              <div className="text-[8.8pt] text-black leading-tight mt-0.5">
                                {sig.designation} {sig.qualification ? `(${sig.qualification})` : ''}
                              </div>
                            </div>
                          ))}
                      </div>
                    </>
                  ) : (
                    <>
                      {pageConfig.showTechnician && (
                        <div className="text-center min-w-[165px]">
                          <div className="flex items-end justify-center pb-1 font-serif italic text-black text-[10.5pt]" style={{ height: '18mm' }}>
                            {leaveBlankSignature ? '' : `[${technicianName}]`}
                          </div>
                          <div className="border-t border-black pt-1 font-black text-black text-[10pt] leading-tight">
                            {technicianName}
                          </div>
                          <div className="text-[8.8pt] text-black leading-tight mt-0.5">Lab Technologist</div>
                        </div>
                      )}

                      <div />

                      {pageConfig.showPathologist && (
                        <div className="text-center min-w-[165px]">
                          <div className="flex items-end justify-center pb-1 font-serif italic text-black text-[10.5pt]" style={{ height: '18mm' }}>
                            {leaveBlankSignature ? '' : `[${pathologistName}]`}
                          </div>
                          <div className="border-t border-black pt-1 font-black text-black text-[10pt] leading-tight">
                            {pathologistName}
                          </div>
                          <div className="text-[8.8pt] text-black leading-tight mt-0.5">{pathologistDegree}</div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {pageConfig.showPageNumbers !== false && pageConfig.pageNumberPosition === 'bottom-right' && (
                  <div className="text-right text-[9.5pt] font-mono font-bold text-[#111827] pt-0.5">
                    {formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat)}
                  </div>
                )}

                {pageConfig.showDisclaimer && (
                  <div
                    className="text-[7.4pt] font-medium text-[#000000] text-center leading-[1.3] pt-1.5 border-t border-slate-500"
                    style={{
                      marginTop:
                        pageConfig.disclaimerOffsetYmm && pageConfig.disclaimerOffsetYmm > 0
                          ? `${Math.min(30, pageConfig.disclaimerOffsetYmm)}mm`
                          : undefined,
                    }}
                  >
                    {pageConfig.disclaimerText?.trim()
                      ? pageConfig.disclaimerText.trim()
                      : DEFAULT_MEDICO_LEGAL_DISCLAIMER}
                  </div>
                )}

                {/* Digital Letterhead Footer Banner / Manual Footer Lines / Uniform Machine & Badge Photos */}
                {reportLetterhead && reportLetterhead.mode !== 'default' && reportLetterhead.mode !== 'preprinted' && (
                  <div
                    className="mt-4 pt-2 space-y-1.5 relative z-10 bg-white/95"
                    style={{ filter: lhEffectiveFilter(footerIsBw) }}
                  >
                    {reportLetterhead.mode === 'images' && reportLetterhead.footerImageDataUrl && (
                      <img
                        src={reportLetterhead.footerImageDataUrl}
                        alt=""
                        className="w-full block object-contain"
                        style={{
                          height: `${Math.max(0, Math.min(90, reportLetterhead.footerImageHeightMm || unifiedLayout.footerHeightMm))}mm`,
                        }}
                      />
                    )}
                    {reportLetterhead.mode === 'manual' &&
                      reportLetterhead.footerLines.some((ln) => ln.text.trim()) && (
                        <div className="space-y-0.5">
                          {reportLetterhead.footerLines
                            .filter((ln) => ln.text.trim())
                            .map((ln) => (
                              <div
                                key={ln.id}
                                style={{
                                  fontFamily: ln.fontFamily || 'Arial, sans-serif',
                                  fontSize: `${ln.fontSizePt || 7.5}pt`,
                                  fontWeight: ln.bold ? 700 : 400,
                                  fontStyle: ln.italic ? 'italic' : 'normal',
                                  color: footerIsBw && reportLetterhead.colorMode !== 'color' ? '#000000' : ln.color || '#475569',
                                  textAlign: ln.align || 'center',
                                  lineHeight: 1.2,
                                }}
                              >
                                {ln.text}
                              </div>
                            ))}
                        </div>
                      )}
                    {reportLetterhead.footerPhotos.length > 0 && (
                      <div className="flex items-center justify-center flex-wrap gap-3 pt-1">
                        {reportLetterhead.footerPhotos.map((ph) => (
                          <div key={ph.id} className="flex flex-col items-center">
                            <img
                              src={ph.dataUrl}
                              alt={ph.label || 'Lab Machine'}
                              className="block object-contain"
                              style={{
                                height: `${Math.max(6, Math.min(28, reportLetterhead.footerPhotoHeightMm || 12))}mm`,
                                width: 'auto',
                              }}
                            />
                            {ph.label && (
                              <span className="text-[6pt] text-slate-600 leading-tight mt-0.5">
                                {ph.label}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {pageConfig.showPageNumbers !== false && (pageConfig.pageNumberPosition || 'bottom-center') === 'bottom-center' && (
                  <div className="text-center text-[9.5pt] font-mono font-bold text-black pt-2 mt-1">
                    {formatReportPageNumber(page.pageNumber, totalPages, pageConfig.pageNumberFormat)}
                  </div>
                )}
              </div>
              </div>

              {/* Independent Static Report Payment QR — moves ONLY the QR (never shifts Page X of Y or footer!) */}
              {(() => {
                const qrAllowed =
                  Boolean(pageConfig.reportPaymentQrEnabled) &&
                  !hideReportQrThisReport &&
                  Boolean(resolvedReportQr.dataUrl) &&
                  (pageConfig.reportPaymentQrPages === 'every-page' || isLastPage);
                const renderedAboveFooter =
                  qrAllowed &&
                  pageConfig.reportPaymentQrAnchor !== 'below-tests';
                if (!qrAllowed || renderedAboveFooter) return null;

                const sheetHmm =
                  pageConfig.pageSize === 'A5'
                    ? pageConfig.orientation === 'Landscape' ? 148 : 210
                    : pageConfig.orientation === 'Landscape' ? 210 : 297;
                const printableHmm = Math.max(
                  80,
                  sheetHmm - unifiedLayout.marginTopMm - unifiedLayout.marginBottomMm
                );
                const rowEstMm = fontSizeNum * 0.353 * printLineSpacing * 1.45 + 1.8;
                const estUsedMm =
                  (isFirstPage
                    ? (pageConfig.showLabHeader ? 34 : unifiedLayout.headerHeightMm || 28) + 26
                    : (unifiedLayout.headerHeightMm || 20) + 14) +
                  Math.max(1, page.testCount || 1) * rowEstMm +
                  (isLastPage && (patient.clinicalHistory?.trim() || report.overallInterpretation?.trim()) ? 16 : 0) +
                  34;
                const remainingMm = Math.max(0, printableHmm - estUsedMm);
                const minQrMm = 16;
                const reqMm = Math.min(Math.max(pageConfig.reportPaymentQrSizeMm || 22, minQrMm), 40);
                const extraTextMm =
                  ((pageConfig.reportPaymentQrTitle ?? 'Scan & Pay') ? 4 : 0) +
                  (pageConfig.reportPaymentQrShowPayeeName !== false ? 5.5 : 0) +
                  (pageConfig.reportPaymentQrShowUpiText !== false && pageConfig.reportPaymentQrUpiId ? 3.5 : 0) +
                  (pageConfig.reportPaymentQrSubtext ? 3.2 : 0) +
                  4;
                const autoShrink = pageConfig.reportPaymentQrAutoShrink !== false;
                const fitMm = autoShrink
                  ? Math.min(reqMm, remainingMm - extraTextMm - 2)
                  : reqMm;
                if (autoShrink && fitMm < minQrMm) return null;
                const displayMm = autoShrink ? Math.max(minQrMm, Math.round(fitMm)) : reqMm;

                const alignClass =
                  pageConfig.reportPaymentQrPosition === 'center'
                    ? 'justify-center'
                    : pageConfig.reportPaymentQrPosition === 'right'
                    ? 'justify-end'
                    : 'justify-start';
                const isBottomPinned = pageConfig.reportPaymentQrAnchor !== 'below-tests';
                const offX = pageConfig.reportPaymentQrOffsetXmm || 0;
                const offY = pageConfig.reportPaymentQrOffsetYmm || 0;
                const payeeName = (pageConfig.reportPaymentQrPayeeName || '').trim() || settings.labName;

                // Automatically lift the bottom-pinned QR above any digital letterhead footer banner
                // OR pre-printed letterhead footer reservation so it never prints over letterhead ink.
                const hasDigitalFooterBanner =
                  reportLetterhead?.mode === 'images' && Boolean(reportLetterhead.footerImageDataUrl);
                const isPreprintedFooter =
                  reportLetterhead?.mode === 'preprinted' || !pageConfig.showLabHeader;
                const letterheadFooterClearanceMm = !isBottomPinned
                  ? 0
                  : hasDigitalFooterBanner
                  ? Math.max(0, Math.min(90, reportLetterhead.footerImageHeightMm || unifiedLayout.footerHeightMm)) + 4
                  : isPreprintedFooter
                  ? Math.max(0, unifiedLayout.footerHeightMm || 0) + 3
                  : 0;

                return (
                  <div
                    className={`relative z-20 w-full flex ${alignClass} ${isBottomPinned ? 'mt-auto pt-2' : 'pt-2'} break-inside-avoid`}
                    style={
                      letterheadFooterClearanceMm > 0
                        ? { paddingBottom: `${letterheadFooterClearanceMm}mm` }
                        : undefined
                    }
                  >
                    <div
                      className="inline-flex flex-col items-center text-center bg-white relative z-20"
                      style={{
                        border: pageConfig.reportPaymentQrShowBorder !== false ? `1px solid ${pal.qrBorder}` : 'none',
                        borderRadius: '3px',
                        padding: '5px 7px',
                        backgroundColor: '#FFFFFF',
                        transform: offX || offY ? `translate(${offX}mm, ${offY}mm)` : undefined,
                      }}
                    >
                      {(pageConfig.reportPaymentQrTitle ?? 'Scan & Pay') && (() => {
                        const qrTitleText = pageConfig.reportPaymentQrTitle ?? 'Scan & Pay';
                        const isAsciiOnly = /^[\x00-\x7F\s•|&\-+.,/()]+$/.test(qrTitleText);
                        return (
                          <div
                            className={`font-black leading-tight ${isAsciiOnly ? 'uppercase' : ''}`}
                            style={{ fontSize: '7.5pt', marginBottom: '2px', color: pal.qrTitle }}
                          >
                            {qrTitleText}
                          </div>
                        );
                      })()}
                      <img
                        src={resolvedReportQr.dataUrl}
                        alt="Payment QR"
                        className="block object-contain bg-white"
                        style={{
                          width: `${displayMm}mm`,
                          height: `${displayMm}mm`,
                          imageRendering: resolvedReportQr.source === 'upi' ? 'pixelated' : 'auto',
                          filter:
                            resolvedReportQr.source === 'image' && pageConfig.reportPaymentQrHighContrast !== false
                              ? 'contrast(1.12)'
                              : undefined,
                        }}
                      />
                      {pageConfig.reportPaymentQrShowPayeeName !== false && payeeName && (
                        <div
                          className="font-bold text-black leading-tight break-words"
                          style={{ fontSize: '6.4pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm`, marginTop: '2px' }}
                        >
                          {payeeName}
                        </div>
                      )}
                      {pageConfig.reportPaymentQrShowUpiText !== false && pageConfig.reportPaymentQrUpiId && (
                        <div
                          className="font-mono font-semibold text-black leading-tight break-all"
                          style={{ fontSize: '5.8pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm` }}
                        >
                          {pageConfig.reportPaymentQrUpiId}
                        </div>
                      )}
                      {pageConfig.reportPaymentQrSubtext && (
                        <div
                          className="font-semibold text-black leading-tight break-words"
                          style={{ fontSize: '5.6pt', maxWidth: `${Math.max(displayMm + 20, 44)}mm`, marginTop: '1px' }}
                        >
                          {pageConfig.reportPaymentQrSubtext}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* Bottom Print Action Bar */}
      <div className="no-print pt-6 pb-16 flex flex-wrap justify-center items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[46px] flex items-center gap-2 px-5 py-2.5 bg-[#B91C1C] hover:bg-red-800 text-white font-bold text-base rounded-xl shadow-sm transition cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>{isMr ? '← मुख्य फॉर्मकडे परत जा' : '← Back to Editor'}</span>
        </button>

        {totalPages >= 1 && (
          <div className="flex items-center gap-2 bg-[#17324D] px-3.5 py-2 rounded-xl border border-[#35618C] shadow-sm">
            <label className="text-sm font-bold text-amber-200 whitespace-nowrap" htmlFor="bottom-page-numbers-input">
              {isMr ? 'पेज नंबर:' : 'Page No:'}
            </label>
            <input
              id="bottom-page-numbers-input"
              type="text"
              value={pageNumbersInput}
              onChange={(e) => setPageNumbersInput(e.target.value)}
              placeholder="1, 2"
              className="w-28 min-h-[34px] px-2.5 py-1 rounded-lg bg-white text-[#17324D] font-mono font-bold text-sm border border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            {totalPages > 1 && (
              <button
                type="button"
                onClick={() => triggerPrintWithGate('custom')}
                className="min-h-[36px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] font-bold text-sm rounded-lg transition cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>
                  {isMr
                    ? `निवडलेले प्रिंट (${selectedPrintPages.length}/${totalPages})`
                    : `Print Selected (${selectedPrintPages.length}/${totalPages})`}
                </span>
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => triggerPrintWithGate('all')}
          className="min-h-[48px] flex items-center gap-2 px-6 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-md transition cursor-pointer"
        >
          <Printer className="w-5 h-5" />
          <span>{isMr ? 'सर्व पेजेस प्रिंट करा (Ctrl+P)' : 'Print All Pages (Ctrl+P)'}</span>
        </button>

        {onGoToEntryBilling && (
          <button
            type="button"
            onClick={onGoToEntryBilling}
            className="min-h-[48px] flex items-center gap-2 px-5 py-2.5 bg-[#1D4ED8] hover:bg-blue-800 text-white font-bold text-base rounded-xl shadow-md transition cursor-pointer"
          >
            <span>{isMr ? 'एंट्री व बिलिंग पेजवर जा →' : 'Go to Entry & Billing →'}</span>
          </button>
        )}

        {onNewPatient && (
          <button
            type="button"
            onClick={() => {
              setPostPrintCountdown(null);
              setPostPrintPrompt(false);
              onNewPatient();
            }}
            className="min-h-[48px] flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-md transition cursor-pointer"
          >
            <span>{isMr ? '+ नवीन रुग्ण (New Patient)' : '+ New Patient'}</span>
          </button>
        )}
      </div>
      {/* Report WhatsApp Share Modal: Mobile Input + Short Notification + 3 Separate Send Options */}
      {showReportWaModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl">
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <MessageCircle className="w-5 h-5" />
                <span>{isMr ? 'WhatsApp वर रिपोर्ट पाठवा' : 'Send Report via WhatsApp'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowReportWaModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-[15px] font-bold block mb-1.5" htmlFor="report-wa-mobile">
                  {isMr ? 'WhatsApp मोबाईल नंबर (बदलू शकता):' : 'Recipient WhatsApp Mobile:'}
                </label>
                <input
                  id="report-wa-mobile"
                  type="tel"
                  value={waReportMobile}
                  onChange={(e) => setWaReportMobile(e.target.value)}
                  placeholder={isMr ? '10 अंकी मोबाईल नंबर टाका' : 'Enter 10-digit mobile number'}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#17324D]"
                />
                {patient.contact && waReportMobile.trim() !== patient.contact.trim() && (
                  <button
                    type="button"
                    onClick={() => setWaReportMobile(patient.contact || '')}
                    className="mt-1 text-xs font-bold text-[#0F766E] underline cursor-pointer"
                  >
                    {isMr ? `मूळ नंबर परत ठेवा: ${patient.contact}` : `Reset to patient number: ${patient.contact}`}
                  </button>
                )}
              </div>

              <div>
                <label className="text-sm font-bold block mb-1" htmlFor="report-wa-msg">
                  {isMr ? 'प्रोफेशनल सूचना मेसेज (संपादित करू शकता):' : 'Notification Message (Editable):'}
                </label>
                <textarea
                  id="report-wa-msg"
                  rows={5}
                  value={waReportMessage}
                  onChange={(e) => setWaReportMessage(e.target.value)}
                  className="w-full p-3 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm text-[#17324D] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
                />
              </div>

              <div className="bg-[#DCFCE7] p-3.5 rounded-xl border border-emerald-300 space-y-2.5">
                <div className="text-xs font-bold text-[#166534]">
                  {isMr
                    ? 'हवा असलेला पर्याय एकेक करून निवडा (फक्त मेसेज / PDF / Word):'
                    : 'Choose one option at a time:'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleSendReportTextWhatsApp}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#166534] hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>{isMr ? 'फक्त मेसेज' : 'Text Only'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => handleSharePdfWhatsApp(false)}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>{isExportingPdf ? '...' : isMr ? 'PDF पाठवा' : 'Send PDF'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExportingDocx}
                    onClick={() => handleShareWordWhatsApp(false)}
                    className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0369A1] hover:bg-sky-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    <FileText className="w-4 h-4 shrink-0" />
                    <span>{isExportingDocx ? '...' : isMr ? 'Word पाठवा' : 'Send Word'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={handlePreviewReportPdf}
                    className="min-h-[36px] px-3 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isMr ? 'PDF पहा (डाउनलोडशिवाय)' : 'View PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await safeCopyText(waReportMessage);
                      setWaReportCopied(true);
                      setTimeout(() => setWaReportCopied(false), 2000);
                    }}
                    className="min-h-[36px] px-3 py-1.5 bg-white border border-emerald-400 text-[#166534] rounded-lg text-xs font-bold cursor-pointer"
                  >
                    {waReportCopied ? (isMr ? '✓ कॉपी झाले!' : '✓ Copied!') : isMr ? 'मेसेज कॉपी करा' : 'Copy Message'}
                  </button>
                  <a
                    href={buildReportWaHref(waReportMobile || patient.contact || '', waReportMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      openDirectWhatsApp(
                        buildReportWaHref(waReportMobile || patient.contact || '', waReportMessage)
                      );
                    }}
                    className="min-h-[36px] inline-flex items-center px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold"
                  >
                    {isMr ? 'थेट चॅट उघडा ↗' : 'Direct Chat ↗'}
                  </a>
                  <button
                    type="button"
                    disabled={isExportingPdf}
                    onClick={() => handleSharePdfWhatsApp(true)}
                    className="min-h-[36px] px-2.5 py-1.5 bg-white border border-slate-300 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'Share PDF (नंबर निवडा)' : 'Share PDF App'}
                  </button>
                </div>
                <div className="text-[11px] text-[#14532D] leading-snug">
                  {isMr
                    ? 'टिप: "फक्त मेसेज", "PDF पाठवा" आणि "Word पाठवा" थेट या मोबाईल नंबरची WhatsApp चॅट उघडतात (नाव शोधावे लागत नाही).'
                    : 'Tip: Text/PDF/Word open this exact number directly without searching contacts.'}
                </div>
              </div>

              {waReportStatus && (
                <div className="p-2.5 bg-[#F0FDF4] border border-emerald-300 text-[#166534] rounded-xl text-xs font-bold leading-snug">
                  {waReportStatus}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowReportWaModal(false)}
                  className="min-h-[42px] px-5 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm font-bold cursor-pointer"
                >
                  {isMr ? 'बंद करा' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <PdfPreviewModal
        blob={previewPdfState?.blob || null}
        filename={previewPdfState?.filename || 'report.pdf'}
        title={isMr ? 'रिपोर्ट PDF प्रीव्ह्यू' : 'Report PDF Preview'}
        isMr={isMr}
        onClose={() => setPreviewPdfState(null)}
      />

      {pendingInterpConfirm && (
        <div
          className="fixed inset-0 z-[1000] print:hidden bg-black/55 flex items-center justify-center p-4"
          onClick={() => setPendingInterpConfirm(null)}
        >
          <div
            className="bg-white border-2 border-[#0F766E] rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-[#17324D]">
              {pendingInterpConfirm.kind === 'save-permanent'
                ? isMr
                  ? 'कायमस्वरूपी बदल लागू करायचे का?'
                  : 'Apply Permanent Change Everywhere?'
                : pendingInterpConfirm.kind === 'save-report'
                ? isMr
                  ? 'हा बदल फक्त या रिपोर्टवर सेव्ह करायचा का?'
                  : 'Save Change for This Report?'
                : pendingInterpConfirm.kind === 'hide-interp'
                ? isMr
                  ? 'इंटरप्रिटेशन लपवायचे आहे का?'
                  : 'Hide this interpretation?'
                : pendingInterpConfirm.kind === 'reset-interp'
                ? isMr
                  ? 'सेव्ह केलेले इंटरप्रिटेशन व Method रीसेट करायचे का?'
                  : 'Reset saved interpretation & method to default?'
                : isMr
                ? 'डिस्क्लेमर मूळ मजकुरावर रीसेट करायचा का?'
                : 'Reset footer disclaimer to default?'}
            </h3>

            {(pendingInterpConfirm.kind === 'save-report' ||
              pendingInterpConfirm.kind === 'save-permanent') && (
              <div className="space-y-2 text-[11px]">
                <p className="text-[#475569] leading-relaxed">
                  {pendingInterpConfirm.kind === 'save-permanent'
                    ? isMr
                      ? 'हा बदल कायमस्वरूपी सेव्ह होईल. ती टेस्ट जिथे जिथे असेल (आत्ताचे व पुढचे सर्व रिपोर्ट, PDF व Word) तिथे हाच बदल दिसेल. कृपया स्पेलिंग/मजकूर तपासून खात्री करा:'
                      : 'This change will be saved permanently and applied everywhere this test appears (preview, PDF, Word, and all future reports). Please verify carefully before confirming:'
                    : isMr
                    ? 'हा बदल फक्त सध्याच्या रिपोर्टपुरता लागू होईल. कृपया तपासून खात्री करा:'
                    : 'This change will apply to this report only. Please verify before confirming:'}
                </p>
                <div className="max-h-56 overflow-y-auto space-y-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl p-2.5">
                  {pendingInterpConfirm.newTitle !== pendingInterpConfirm.oldTitle && (
                    <div className="space-y-0.5 border-b border-[#E2E8F0] pb-1.5">
                      <div className="font-bold text-[#334155]">{isMr ? 'शीर्षक (Title):' : 'Title:'}</div>
                      <div className="text-rose-700 line-through">{pendingInterpConfirm.oldTitle || '-'}</div>
                      <div className="text-emerald-800 font-bold">{pendingInterpConfirm.newTitle}</div>
                    </div>
                  )}
                  {pendingInterpConfirm.newMethod !== pendingInterpConfirm.oldMethod && (
                    <div className="space-y-0.5 border-b border-[#E2E8F0] pb-1.5">
                      <div className="font-bold text-[#334155]">{isMr ? 'पद्धत (Method):' : 'Method:'}</div>
                      <div className="text-rose-700 line-through">{pendingInterpConfirm.oldMethod || (isMr ? '(रिकामे)' : '(empty)')}</div>
                      <div className="text-emerald-800 font-bold">{pendingInterpConfirm.newMethod || (isMr ? '(रिकामे)' : '(empty)')}</div>
                    </div>
                  )}
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#334155]">{isMr ? 'नवीन Interpretation:' : 'New Interpretation:'}</div>
                    <div className="text-[#152230] whitespace-pre-wrap leading-snug bg-white border border-emerald-200 rounded-lg p-2">
                      {pendingInterpConfirm.newText || (isMr ? '(रिकामे)' : '(empty)')}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {pendingInterpConfirm.kind !== 'save-report' &&
              pendingInterpConfirm.kind !== 'save-permanent' && (
                <p className="text-xs text-[#475569] leading-relaxed">
                  {pendingInterpConfirm.kind === 'hide-interp'
                    ? isMr
                      ? `${pendingInterpConfirm.title} फक्त या रिपोर्टसाठी लपवले जाईल. तुमचा कायमस्वरूपी सेव्ह केलेला मजकूर व Method सुरक्षित राहील.`
                      : `${pendingInterpConfirm.title} will be hidden on this report only. Your permanently saved default text & Method stay safe.`
                    : pendingInterpConfirm.kind === 'reset-interp'
                    ? isMr
                      ? `सावधान! ${pendingInterpConfirm.title} साठी तुम्ही एडिट करून सेव्ह केलेली Method व मजकूर काढून मूळ मानक माहिती परत येईल. नक्की पुढे जायचे का?`
                      : `Warning: your custom saved Method & text for ${pendingInterpConfirm.title} will be replaced with the standard default interpretation.`
                    : isMr
                    ? 'तुमचा एडिट केलेला डिस्क्लेमर काढून मानक इंग्लिश मेडिको-लीगल डिस्क्लेमर परत येईल. नक्की रीसेट करायचे का?'
                    : 'Your custom footer disclaimer text will be replaced with the standard English medico-legal disclaimer.'}
                </p>
              )}

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setPendingInterpConfirm(null)}
                className="min-h-[38px] px-4 py-1.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334155] rounded-xl text-xs font-bold cursor-pointer"
              >
                {pendingInterpConfirm.kind === 'save-report' ||
                pendingInterpConfirm.kind === 'save-permanent'
                  ? isMr
                    ? '← परत एडिट करा'
                    : '← Edit Again'
                  : isMr
                  ? 'रद्द करा (Cancel)'
                  : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const act = pendingInterpConfirm;
                  setPendingInterpConfirm(null);
                  if (act.kind === 'save-report') {
                    handleSaveInterpForReport(act.key, true, act.newText, act.newMethod, act.newTitle);
                  } else if (act.kind === 'save-permanent') {
                    handleSaveInterpPermanently(act.key, true, act.newText, act.newMethod, act.newTitle);
                  } else if (act.kind === 'hide-interp') {
                    handleSaveInterpForReport(act.key, false, act.text, act.method, act.interpTitle);
                  } else if (act.kind === 'reset-interp') {
                    handleResetInterpDefault(act.key);
                  } else {
                    updatePageConfig({
                      ...pageConfig,
                      disclaimerText: DEFAULT_MEDICO_LEGAL_DISCLAIMER,
                    });
                    setDeliveryToast(
                      isMr
                        ? '↺ मानक इंग्लिश मेडिको-लीगल डिस्क्लेमर परत आला!'
                        : '↺ Reset to standard medico-legal disclaimer!'
                    );
                  }
                }}
                className={`min-h-[38px] px-4 py-1.5 text-white rounded-xl text-xs font-bold cursor-pointer ${
                  pendingInterpConfirm.kind === 'save-permanent'
                    ? 'bg-[#0F766E] hover:bg-[#115E59]'
                    : pendingInterpConfirm.kind === 'save-report'
                    ? 'bg-[#1D4ED8] hover:bg-blue-800'
                    : pendingInterpConfirm.kind === 'hide-interp'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {pendingInterpConfirm.kind === 'save-permanent'
                  ? isMr
                    ? '✓ हो, कायमचे सेव्ह करा'
                    : '✓ Yes, Save Permanently'
                  : pendingInterpConfirm.kind === 'save-report'
                  ? isMr
                    ? '✓ हो, सेव्ह करा'
                    : '✓ Yes, Save'
                  : pendingInterpConfirm.kind === 'hide-interp'
                  ? isMr
                    ? 'हो, लपवा'
                    : 'Yes, Hide'
                  : isMr
                  ? 'हो, रीसेट करा'
                  : 'Yes, Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
