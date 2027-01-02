import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  PatientLabReport,
  LabSettings,
  LabInvoice,
  PaymentRecord,
  RefundRecord,
  BillPageSetup,
  BillPrintOverrideSnapshot,
} from '../types/pathology';
import {
  syncInvoiceFromReport,
  addInvoicePayment,
  cancelInvoiceWithRefund,
  correctInvoiceWithAudit,
  setReceiptReprintCount,
  setInvoiceBillGroupOverride,
  addInvoiceDeliveryRecord,
  writeOffInvoiceBadDebt,
  isOwnerAuthorizedForBadDebt,
  getStoredPrintPageSettings,
  saveStoredPrintPageSettings,
  saveSettings,
  getStoredBillPageSettings,
  saveStoredBillPageSettings,
  getBillPrintOverride,
  saveBillPrintOverride,
  clearBillPrintOverride,
  applyFullInvoiceEditWithAccounts,
} from '../utils/storage';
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
import {
  generateInvoicePdf,
  resolvePdfCssFontStack,
  buildWhatsAppBillText,
} from '../utils/pdfReportGenerator';
import { generateWordBillDocx } from '../utils/wordReportGenerator';
import { markAutoSavedLogicalKey, saveDocumentLazilyToArchive } from '../utils/documentArchive';
import { computeBillLogicalSignature } from '../utils/documentFilename';
import { getBillShortTestName } from '../utils/testDisplay';
import { buildGroupedBillRows } from '../utils/billGrouping';
import { localizeText } from '../utils/englishText';
import { convertAmountToWordsEnglish, normalizeAmountInWords } from '../utils/numberFormat';
import { formatDisplayDate } from '../utils/dateFormat';
import { BarcodeSvg } from './BarcodeSvg';
import { BillSearchModal } from './BillSearchModal';
import { BillSetupPanel } from './BillSetupPanel';
import { DateInputDMY } from './DateInputDMY';
import {
  computeBillAutoScale,
  computePaginatedBill,
  computeStrictBillQrPolicy,
  getDefaultBillPageSetupForFormat,
  resolveBillPaymentQrDataUrl,
} from '../utils/billQr';
import { getPrintPalette, PrintColorMode } from '../core/printFormatPolicy';
import { isTargetBlackAndWhite } from '../utils/unifiedDocumentLayout';
import {
  DigitalLetterheadConfig,
  loadDigitalLetterhead,
  subscribeLetterheadChanges,
} from '../utils/letterheadStorage';
import {
  Printer,
  ArrowLeft,
  Receipt,
  Plus,
  Ban,
  Edit3,
  MessageCircle,
  CheckCircle2,
  EyeOff,
  Eye,
  AlertTriangle,
  History,
  RotateCcw,
  Download,
  FileText,
  Sliders,
  Trash2,
  QrCode,
  Palette,
} from 'lucide-react';

interface PrintableInvoiceProps {
  report: PatientLabReport;
  settings: LabSettings;
  onBack: () => void;
  onGoToEntryBilling?: () => void;
  onInvoiceUpdated?: () => void;
  onSelectBillReport?: (report: PatientLabReport, target?: 'invoice' | 'report') => void;
  language: 'mr' | 'en';
  autoTriggerPrint?: boolean;
  onAutoTriggerPrintConsumed?: () => void;
}

// Reuses shared Indian-numbering English Number to Words converter (SRD 11.6)
const convertNumberToWordsEnglish = convertAmountToWordsEnglish;

export const PrintableInvoice: React.FC<PrintableInvoiceProps> = ({
  report,
  settings,
  onBack,
  onGoToEntryBilling,
  onInvoiceUpdated,
  onSelectBillReport,
  language,
  autoTriggerPrint = false,
  onAutoTriggerPrintConsumed,
}) => {
  const isMr = language === 'mr';
  const { patient, results, billing } = report;

  // Customizable Bill Page Setup (A5 / A4 / 80mm / 58mm / Custom width & height & margins)
  const [billPageSetup, setBillPageSetup] = useState<BillPageSetup>(() => getStoredBillPageSettings());
  const [showPageSetupDrawer, setShowPageSetupDrawer] = useState(false);

  useEffect(() => {
    const handleSync = (evt: Event) => {
      const detail = (evt as CustomEvent<BillPageSetup>).detail;
      if (detail && typeof detail === 'object') {
        setBillPageSetup({ ...getStoredBillPageSettings(), ...detail });
      } else {
        setBillPageSetup(getStoredBillPageSettings());
      }
    };
    window.addEventListener('patholab:bill-settings-updated', handleSync);
    return () => window.removeEventListener('patholab:bill-settings-updated', handleSync);
  }, []);

  const updateBillPageSetup = (patch: Partial<BillPageSetup>) => {
    setBillPageSetup((prev) => {
      const next: BillPageSetup = { ...prev, ...patch };
      saveStoredBillPageSettings(next);
      return next;
    });
  };

  const replaceBillPageSetup = (next: BillPageSetup) => {
    setBillPageSetup(next);
    saveStoredBillPageSettings(next);
  };

  const applyPresetBillFormat = (format: BillPageSetup['format']) => {
    setBillPageSetup((prev) => {
      const next = getDefaultBillPageSetupForFormat(format, prev);
      saveStoredBillPageSettings(next);
      return next;
    });
  };

  // Load or sync invoice object & print-only override snapshot
  const [invoice, setInvoice] = useState<LabInvoice>(() =>
    syncInvoiceFromReport(report, { readOnlyPreview: true })
  );
  const [activeOverride, setActiveOverride] = useState<BillPrintOverrideSnapshot | null>(() =>
    getBillPrintOverride(invoice.id) || getBillPrintOverride(report.id)
  );
  const [hideOverrideBanner, setHideOverrideBanner] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    const synced = syncInvoiceFromReport(report, { readOnlyPreview: true });
    setInvoice(synced);
    setActiveOverride(getBillPrintOverride(synced.id) || getBillPrintOverride(report.id));
    setHideOverrideBanner(false);
    setPrintDuplicateBill(false);
    setWaMobile(report.patient.contact || '');
    setRefundRecipient(report.patient.fullName || 'Patient');
  }, [report]);

  // Print Sub-Mode: 'bill' | 'receipt' | 'refund-receipt'
  const [activeReceiptToPrint, setActiveReceiptToPrint] = useState<PaymentRecord | null>(null);
  const [activeRefundToPrint, setActiveRefundToPrint] = useState<RefundRecord | null>(null);
  const [printDuplicateBill, setPrintDuplicateBill] = useState<boolean>(false);

  // Partial Payment Modal State (11.1 - 11.3)
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState<number | ''>('');
  const [paymentMode, setPaymentMode] = useState<PaymentRecord['paymentMode']>('Cash');
  const [paymentTxnId, setPaymentTxnId] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');

  // In-Place Bill Correction Modal State (10.4)
  const [showCorrectModal, setShowCorrectModal] = useState(false);
  const [corrDiscount, setCorrDiscount] = useState<number>(invoice.discountAmount || 0);
  const [corrConcession, setCorrConcession] = useState<number>(invoice.concessionAmount || 0);
  const [corrReason, setCorrReason] = useState('');
  const [corrHideDoctor, setCorrHideDoctor] = useState<boolean>(Boolean(invoice.hideDoctorOnBill));

  // Full Bill Editor Modal State (Edit all fields + optional Account sync toggle)
  const [showFullEditModal, setShowFullEditModal] = useState(false);
  const [editBillNumber, setEditBillNumber] = useState('');
  const [editBillDate, setEditBillDate] = useState('');
  const [editPatientId, setEditPatientId] = useState('');
  const [editPatientName, setEditPatientName] = useState('');
  const [editAgeSexText, setEditAgeSexText] = useState('');
  const [editDoctorName, setEditDoctorName] = useState('');
  const [editHideDoctor, setEditHideDoctor] = useState(false);
  const [editRows, setEditRows] = useState<
    Array<{ srNo: number; name: string; rate: number; qty: number; amount: number }>
  >([]);
  const [editGross, setEditGross] = useState<number>(0);
  const [editDiscount, setEditDiscount] = useState<number>(0);
  const [editConcession, setEditConcession] = useState<number>(0);
  const [editGst, setEditGst] = useState<number>(0);
  const [editNetPayable, setEditNetPayable] = useState<number>(0);
  const [editPaid, setEditPaid] = useState<number>(0);
  const [editBalance, setEditBalance] = useState<number>(0);
  const [editPaymentMode, setEditPaymentMode] = useState<string>('Cash');
  const [editAmountInWords, setEditAmountInWords] = useState<string>('');
  const [editWordsTouched, setEditWordsTouched] = useState<boolean>(false);
  const [editSignatoryName, setEditSignatoryName] = useState<string>('');
  const [editTermsText, setEditTermsText] = useState<string>('');
  const [editReason, setEditReason] = useState<string>('Manual bill edit');
  const [editAccountSyncMode, setEditAccountSyncMode] = useState<'print-only' | 'update-accounts'>(
    'print-only'
  );

  // Bad Debt Write-Off Modal (12.2 - 12.3)
  const [showBadDebtModal, setShowBadDebtModal] = useState(false);
  const [badDebtReason, setBadDebtReason] = useState('');
  const [badDebtApprovedBy, setBadDebtApprovedBy] = useState(settings.currentUser || 'Owner');

  // Cancel & Refund Modal State (11.7 & 12.1)
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [completedCharges, setCompletedCharges] = useState<number>(0);
  const [actualExpenses, setActualExpenses] = useState<number>(0);
  const [docCommAdj, setDocCommAdj] = useState<number>(0);
  const [refundAmount, setRefundAmount] = useState<number | ''>(0);
  const [refundMethod, setRefundMethod] = useState<'Cash' | 'Online'>('Cash');
  const [refundRef, setRefundRef] = useState('');
  const [refundRecipient, setRefundRecipient] = useState(patient.fullName || 'Patient');

  // Stuck print reset & Windows queue helper
  const [showResetPrintTip, setShowResetPrintTip] = useState(false);
  const [isExportingBill, setIsExportingBill] = useState(false);
  const [billArchiveToast, setBillArchiveToast] = useState<string | null>(null);
  const [miniWordToast, setMiniWordToast] = useState<string | null>(null);
  const miniWordTimerRef = useRef<number | null>(null);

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
    if (!billArchiveToast) return;
    const t = window.setTimeout(() => setBillArchiveToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [billArchiveToast]);

  const billPageSettings = useMemo(
    () => getStoredPrintPageSettings(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings, billPageSetup]
  );
  const [billColorMode, setBillColorMode] = useState<PrintColorMode>(
    () => (billPageSettings.printColorMode === 'color' ? 'color' : 'bw')
  );
  const [localUnifiedBillColor, setLocalUnifiedBillColor] = useState<PrintColorMode | null>(null);
  useEffect(() => {
    setLocalUnifiedBillColor(null);
  }, [settings.unifiedPrintControl?.color?.bill]);
  const effectiveBillColorMode: PrintColorMode =
    localUnifiedBillColor ??
    (settings.unifiedPrintControl
      ? isTargetBlackAndWhite(settings.unifiedPrintControl, 'bill')
        ? 'bw'
        : 'color'
      : billColorMode);
  const billPal = useMemo(() => getPrintPalette(effectiveBillColorMode), [effectiveBillColorMode]);
  const [billLetterhead, setBillLetterhead] = useState<DigitalLetterheadConfig | null>(null);
  useEffect(() => {
    let active = true;
    loadDigitalLetterhead('bill').then((cfg) => {
      if (active) setBillLetterhead(cfg);
    });
    const unsub = subscribeLetterheadChanges((scope, cfg) => {
      if (active && scope === 'bill') setBillLetterhead(cfg);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const toggleBillColorMode = () => {
    const next: PrintColorMode = effectiveBillColorMode === 'color' ? 'bw' : 'color';
    setBillColorMode(next);
    setLocalUnifiedBillColor(next);
    const cur = getStoredPrintPageSettings();
    saveStoredPrintPageSettings({ ...cur, printColorMode: next });
    if (settings.unifiedPrintControl) {
      saveSettings({
        ...settings,
        unifiedPrintControl: {
          ...settings.unifiedPrintControl,
          color: {
            ...settings.unifiedPrintControl.color,
            bill: next,
          },
        },
      });
    }
  };

  const handleResetPrint = () => {
    setActiveReceiptToPrint(null);
    setActiveRefundToPrint(null);
    setShowResetPrintTip(true);
  };

  const handleDownloadPrintResetBat = () => {
    const batContent = [
      '@echo off',
      'echo Stopping Windows Print Spooler...',
      'net stop spooler',
      'del /Q /F %systemroot%\\System32\\spool\\PRINTERS\\*.*',
      'echo Restarting Windows Print Spooler...',
      'net start spooler',
      'echo Print Queue Cleared Successfully!',
      'pause',
    ].join('\r\n');
    const blob = new Blob([batContent], { type: 'application/x-bat' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Clear_Windows_Print_Queue.bat';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // WhatsApp Delivery Confirmation Modal (10.9)
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [waMobile, setWaMobile] = useState(patient.contact || '');
  const [waConfirmed, setWaConfirmed] = useState(true);
  const [billPreviewPdfState, setBillPreviewPdfState] = useState<{ blob: Blob; filename: string } | null>(null);

  useEffect(() => {
    setWaMobile(patient.contact || '');
  }, [invoice.id, patient.contact]);

  const [badDebtError, setBadDebtError] = useState<string | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  interface PrintableBillRow {
    srNo: number;
    name: string;
    subtext?: string;
    rate: number;
    qty: number;
    amount: number;
  }

  const groupedBillResult = useMemo(
    () =>
      buildGroupedBillRows({
        results,
        billing,
        defaultGroupSubtests: billPageSetup.groupSubtestsOnBill !== false,
        groupOverrides: invoice.billGroupOverrides || {},
      }),
    [results, billing, billPageSetup.groupSubtestsOnBill, invoice.billGroupOverrides]
  );

  const billGroupList = groupedBillResult.groups;

  const baseBillRows = useMemo<PrintableBillRow[]>(() => {
    const computedRows = groupedBillResult.rows;

    if (invoice.customItemsEdited && invoice.items && invoice.items.length > 0) {
      const customSum = invoice.items.reduce((s, it) => s + (Number(it.netAmount) || 0), 0);
      const reportSum = computedRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      // Only use customItems when its total still matches invoice.totalAmount / report sum
      if (
        Math.abs(customSum - (invoice.totalAmount || reportSum)) <= 0.5 &&
        Math.abs(customSum - reportSum) <= 0.5
      ) {
        return invoice.items.map((it, i) => ({
          srNo: it.srNo || i + 1,
          name: it.name,
          rate: it.rate ?? it.netAmount,
          qty: it.quantity || 1,
          amount: it.netAmount,
        }));
      }
    }

    return computedRows;
  }, [
    groupedBillResult.rows,
    invoice.customItemsEdited,
    invoice.items,
    invoice.totalAmount,
  ]);

  const billRows = useMemo<PrintableBillRow[]>(() => {
    if (activeOverride && activeOverride.rows.length > 0) {
      return activeOverride.rows.map((r, i) => ({
        srNo: r.srNo || i + 1,
        name: r.name,
        rate: r.rate ?? r.amount,
        qty: r.qty || 1,
        amount: r.amount,
      }));
    }
    return baseBillRows;
  }, [activeOverride, baseBillRows]);

  const effBillNumber = activeOverride ? activeOverride.billNumber : invoice.billNumber;
  const effBillDate = activeOverride ? activeOverride.billDate : (invoice.billDate || patient.reportDate);
  const effPatientId = activeOverride ? activeOverride.patientId : (invoice.patientId || patient.patientId);
  const effUhid = formatNumericUhid(patient.uhid);
  const effPatientName = activeOverride ? activeOverride.patientName : (invoice.patientName || patient.fullName);
  const effAgeSex = activeOverride
    ? activeOverride.ageSexText
    : invoice.ageSexDisplay ||
      `${patient.age || '-'} ${patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} / ${patient.gender}`;
  const effDoctorName = activeOverride
    ? activeOverride.doctorName
    : invoice.doctorName || patient.referringDoctor || 'Self';
  const effHideDoctor = activeOverride
    ? Boolean(activeOverride.hideDoctorOnBill)
    : Boolean(invoice.hideDoctorOnBill);

  const lineItemsSum = useMemo(
    () => Math.round(billRows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0) * 100) / 100,
    [billRows]
  );
  const grossTotal = activeOverride
    ? activeOverride.grossAmount
    : invoice.totalAmount ?? lineItemsSum;
  const isBillTallied = Math.abs(lineItemsSum - grossTotal) <= 0.5;
  const discountVal = activeOverride ? activeOverride.discountAmount : invoice.discountAmount || 0;
  const concessionVal = activeOverride ? activeOverride.concessionAmount : invoice.concessionAmount || 0;
  const gstVal = activeOverride ? activeOverride.gstAmount : invoice.gstAmount || 0;
  const netPayable = activeOverride ? activeOverride.netPayable : invoice.netPayable;
  const totalPaid = activeOverride ? activeOverride.paidAmount : invoice.paidAmount;
  const balanceDue = activeOverride ? activeOverride.balanceAmount : invoice.balanceAmount;
  const overpaidDue = Math.max(0, Math.round((totalPaid - netPayable) * 100) / 100);
  const effPaymentMode = activeOverride
    ? activeOverride.paymentMode
    : (invoice.paymentHistory && invoice.paymentHistory.length > 0
        ? invoice.paymentHistory[invoice.paymentHistory.length - 1].paymentMode
        : invoice.paymentMode || billing.paymentMode) || 'Cash';
  const effAmountInWords = normalizeAmountInWords(
    activeOverride ? activeOverride.amountInWords : invoice.amountInWordsOverride,
    netPayable
  );
  const rawGlobalSig = (billPageSetup.globalSignatoryName || '').trim();
  const hideGlobalSigName = billPageSetup.showGlobalSignatoryName === false;
  const hasInvSigProp = invoice.signatoryName !== undefined;
  const rawInvSig = (invoice.signatoryName || '').trim();
  const resolvedDefaultSig = hideGlobalSigName
    ? ''
    : rawGlobalSig || settings.technicianName || '';
  const effSignatory = localizeText(
    activeOverride
      ? (activeOverride.signatoryName || '').trim()
      : hasInvSigProp && rawInvSig === ''
      ? ''
      : rawInvSig && (rawInvSig !== (settings.technicianName || '').trim() || !hideGlobalSigName) && (!rawGlobalSig || rawInvSig !== (settings.technicianName || '').trim())
      ? rawInvSig
      : resolvedDefaultSig,
    language,
    ''
  );
  const effTerms = activeOverride
    ? activeOverride.termsText || billPageSetup.globalTermsText || 'Bring this bill / PID for report collection.'
    : invoice.termsText || billPageSetup.globalTermsText || 'Bring this bill / PID for report collection.';
  const isCancelled = invoice.status === 'Cancelled';

  // Unified auto-scale & multi-page pagination metrics
  const paginatedBill = useMemo(
    () => computePaginatedBill(billPageSetup, billRows),
    [billPageSetup, billRows]
  );
  const billAutoScale = useMemo(
    () => computeBillAutoScale(billPageSetup, billRows.length),
    [billPageSetup, billRows.length]
  );

  // Live crisp Payment QR resolution (supports direct uploaded image OR offline UPI QR generator)
  const [resolvedPaymentQr, setResolvedPaymentQr] = useState<{
    dataUrl: string;
    source: 'image' | 'upi' | 'none';
    upiUri: string;
  }>({ dataUrl: '', source: 'none', upiUri: '' });

  const strictQrPolicy = useMemo(
    () =>
      computeStrictBillQrPolicy({
        isCancelled,
        grossTotal,
        lineItemsSum,
        discountVal,
        concessionVal,
        otherCharges: activeOverride ? 0 : billing.otherCharges || 0,
        gstVal,
        netPayable,
        paidAmount: totalPaid,
        balanceDue,
        amountBasis: billPageSetup.paymentQrAmountBasis || 'net_payable',
      }),
    [
      isCancelled,
      grossTotal,
      lineItemsSum,
      discountVal,
      concessionVal,
      activeOverride,
      billing.otherCharges,
      gstVal,
      netPayable,
      totalPaid,
      balanceDue,
      billPageSetup.paymentQrAmountBasis,
    ]
  );

  const qrAmountForBill = strictQrPolicy.amount;

  useEffect(() => {
    let active = true;
    if (!billPageSetup.showPaymentQr || !strictQrPolicy.allowQr) {
      setResolvedPaymentQr({ dataUrl: '', source: 'none', upiUri: '' });
      return () => {
        active = false;
      };
    }
    resolveBillPaymentQrDataUrl(billPageSetup, {
      payeeName: billPageSetup.paymentQrPayeeName || settings.labName,
      amount: strictQrPolicy.amount,
      note: `Bill ${effBillNumber || ''}`.trim(),
    }).then((res) => {
      if (active) setResolvedPaymentQr(res);
    });
    return () => {
      active = false;
    };
  }, [
    billPageSetup.showPaymentQr,
    billPageSetup.paymentQrMode,
    billPageSetup.paymentQrImageDataUrl,
    billPageSetup.paymentQrUpiId,
    billPageSetup.paymentQrPayeeName,
    billPageSetup.paymentQrIncludeAmount,
    billPageSetup.paymentQrHighContrast,
    settings.labName,
    strictQrPolicy.allowQr,
    strictQrPolicy.amount,
    effBillNumber,
  ]);

  const effectiveInvoiceForExport = useMemo<LabInvoice>(
    () => ({
      ...invoice,
      billNumber: effBillNumber,
      billDate: effBillDate,
      patientId: effPatientId,
      patientName: effPatientName,
      doctorName: effDoctorName,
      hideDoctorOnBill: effHideDoctor,
      totalAmount: grossTotal,
      discountAmount: discountVal,
      concessionAmount: concessionVal,
      gstAmount: gstVal,
      netPayable,
      paidAmount: totalPaid,
      balanceAmount: balanceDue,
      paymentMode: effPaymentMode,
      signatoryName: effSignatory,
      termsText: effTerms,
      ageSexDisplay: effAgeSex,
      amountInWordsOverride: effAmountInWords,
    }),
    [
      invoice,
      effBillNumber,
      effBillDate,
      effPatientId,
      effPatientName,
      effDoctorName,
      effHideDoctor,
      grossTotal,
      discountVal,
      concessionVal,
      gstVal,
      netPayable,
      totalPaid,
      balanceDue,
      effPaymentMode,
      effSignatory,
      effTerms,
      effAgeSex,
      effAmountInWords,
    ]
  );

  const effectiveReportForExport = useMemo<PatientLabReport>(
    () => ({
      ...report,
      patient: {
        ...report.patient,
        patientId: effPatientId,
        fullName: effPatientName,
        referringDoctor: effDoctorName,
        reportDate: effBillDate,
      },
    }),
    [report, effPatientId, effPatientName, effDoctorName, effBillDate]
  );

  const effectivePdfPageConfig = useMemo(
    () => ({
      ...billPageSettings,
      printColorMode: billColorMode,
      fontFamily: billPageSetup.fontFamily || billPageSettings.fontFamily,
      pageSize: (billPageSetup.format === 'A4' ? 'A4' : 'A5') as 'A5' | 'A4',
    }),
    [billPageSettings, billColorMode, billPageSetup.format, billPageSetup.fontFamily]
  );

  const triggerBillDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadBillPdf = async () => {
    try {
      setIsExportingBill(true);
      const { blob, bytes, filename } = await generateInvoicePdf({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });
      triggerBillDownload(blob, filename);
      const pdfDedupeKey = computeBillLogicalSignature({
        invoice: effectiveInvoiceForExport,
        rows: billRows,
        kind: 'pdf',
        paperSize: billPageSetup.format,
        signatory: effSignatory,
      });
      markAutoSavedLogicalKey(pdfDedupeKey);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: effBillDate || patient.reportDate,
        filename,
        bytes,
        kind: 'bill-pdf',
        dedupeKey: pdfDedupeKey,
      });
      setBillArchiveToast(
        arc.ok
          ? isMr
            ? `✅ बिल PDF डाउनलोड व फोल्डरमध्ये सेव्ह झाले (${arc.relativePath})`
            : `✅ Bill PDF downloaded & archived (${arc.relativePath})`
          : isMr
          ? `✅ बिल PDF डाउनलोड झाले: ${filename}`
          : `✅ Bill PDF downloaded: ${filename}`
      );
    } catch (err) {
      console.error('Bill PDF error:', err);
      setBillArchiveToast(isMr ? '❌ बिल PDF तयार करताना अडचण आली.' : '❌ Failed to generate Bill PDF.');
    } finally {
      setIsExportingBill(false);
    }
  };

  const openBillWhatsAppAnchor = (url: string) => openDirectWhatsApp(url);

  const handlePreviewBillPdf = async () => {
    try {
      setIsExportingBill(true);
      const { blob, filename } = await generateInvoicePdf({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });
      setBillPreviewPdfState({ blob, filename });
    } catch (err) {
      console.error('Preview Bill PDF error:', err);
      setBillArchiveToast(isMr ? '❌ बिल PDF दाखवताना अडचण आली.' : '❌ Failed to preview Bill PDF.');
    } finally {
      setIsExportingBill(false);
    }
  };

  const handleShareBillPdfWhatsApp = async (forceNativeShare = false) => {
    try {
      setIsExportingBill(true);
      const hasDirectPhone = Boolean(normalizeWhatsAppPhone(waMobile));
      const { blob, filename } = await generateInvoicePdf({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });

      const file = new File([blob], filename, { type: 'application/pdf' });
      const nav = navigator as any;
      if ((forceNativeShare || !hasDirectPhone) && nav?.canShare && nav.canShare({ files: [file] }) && typeof nav.share === 'function') {
        try {
          await nav.share({
            files: [file],
            title: `${effPatientName || 'Patient'} - Bill #${effBillNumber}`,
            text: waSummaryText,
          });
          setBillArchiveToast(isMr ? '✅ बिल PDF WhatsApp वर Share केले!' : '✅ Bill PDF shared on WhatsApp!');
          return;
        } catch {
          // fall back to download + link
        }
      }

      const revealedOnDesktop = await saveAndRevealBlobInDesktop(
        blob,
        filename,
        'Bills',
        effectiveInvoiceForExport.billDate || effectiveReportForExport.patient?.reportDate
      );
      if (!revealedOnDesktop) {
        triggerBillDownload(blob, filename);
      }
      void safeCopyText(waSummaryText);
      setBillArchiveToast(
        revealedOnDesktop
          ? isMr
            ? `✅ ${waMobile} ची WhatsApp चॅट उघडली व "${filename}" फोल्डरमध्ये निवडलेली आहे — चॅटमध्ये ड्रॅग करून Send दाबा!`
            : `✅ WhatsApp chat opened for ${waMobile} and "${filename}" is highlighted in Explorer — drag into chat and Send!`
          : isMr
            ? `✅ ${waMobile} ची WhatsApp चॅट थेट उघडली व "${filename}" सेव्ह केले! चॅटमध्ये ही PDF फाईल जोडून पाठवा.`
            : `✅ Direct WhatsApp chat opened for ${waMobile} and "${filename}" saved! Attach the PDF and send.`
      );
      if (waHref) {
        openBillWhatsAppAnchor(waHref);
      }
    } catch (err) {
      console.error('WhatsApp Bill PDF error:', err);
      setBillArchiveToast(
        isMr ? '❌ WhatsApp बिल PDF तयार करताना अडचण आली.' : '❌ Failed to prepare Bill PDF for WhatsApp.'
      );
    } finally {
      setIsExportingBill(false);
    }
  };

  const handleShareBillDocxWhatsApp = async (forceNativeShare = false) => {
    try {
      setIsExportingBill(true);
      const hasDirectPhone = Boolean(normalizeWhatsAppPhone(waMobile));
      const { blob, filename } = await generateWordBillDocx({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });

      const file = new File([blob], filename, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const nav = navigator as any;
      if ((forceNativeShare || !hasDirectPhone) && nav?.canShare && nav.canShare({ files: [file] }) && typeof nav.share === 'function') {
        try {
          await nav.share({
            files: [file],
            title: `${effPatientName || 'Patient'} - Bill #${effBillNumber} (Word)`,
            text: waSummaryText,
          });
          setBillArchiveToast(isMr ? '✅ बिल Word (.docx) WhatsApp वर Share केले!' : '✅ Bill Word (.docx) shared on WhatsApp!');
          return;
        } catch {
          // fall back to download + link
        }
      }

      const revealedOnDesktop = await saveAndRevealBlobInDesktop(
        blob,
        filename,
        'Bills',
        effectiveInvoiceForExport.billDate || effectiveReportForExport.patient?.reportDate
      );
      if (!revealedOnDesktop) {
        triggerBillDownload(blob, filename);
      }
      void safeCopyText(waSummaryText);
      setBillArchiveToast(
        revealedOnDesktop
          ? isMr
            ? `✅ ${waMobile} ची WhatsApp चॅट उघडली व "${filename}" फोल्डरमध्ये निवडलेली आहे — चॅटमध्ये ड्रॅग करून Send दाबा!`
            : `✅ WhatsApp chat opened for ${waMobile} and "${filename}" is highlighted in Explorer — drag into chat and Send!`
          : isMr
            ? `✅ ${waMobile} ची WhatsApp चॅट थेट उघडली व "${filename}" सेव्ह केले! चॅटमध्ये ही Word फाईल जोडून पाठवा.`
            : `✅ Direct WhatsApp chat opened for ${waMobile} and "${filename}" saved! Attach the Word file and send.`
      );
      if (waHref) {
        openBillWhatsAppAnchor(waHref);
      }
    } catch (err) {
      console.error('WhatsApp Bill Word error:', err);
      setBillArchiveToast(
        isMr ? '❌ WhatsApp बिल Word फाईल तयार करताना अडचण आली.' : '❌ Failed to prepare Bill Word file for WhatsApp.'
      );
    } finally {
      setIsExportingBill(false);
    }
  };

  const handleDownloadBillDocx = async () => {
    try {
      setIsExportingBill(true);
      const { blob, bytes, filename } = await generateWordBillDocx({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });
      triggerBillDownload(blob, filename);
      const docxDedupeKey = computeBillLogicalSignature({
        invoice: effectiveInvoiceForExport,
        rows: billRows,
        kind: 'docx',
        paperSize: billPageSetup.format,
        signatory: effSignatory,
      });
      markAutoSavedLogicalKey(docxDedupeKey);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: effBillDate || patient.reportDate,
        filename,
        bytes,
        kind: 'bill-docx',
        allowBrowserDownloadFallback: false,
        dedupeKey: docxDedupeKey,
      });
      setBillArchiveToast(
        arc.ok
          ? isMr
            ? `✅ Word (.docx) बिल डाउनलोड व फोल्डरमध्ये सेव्ह झाले (${arc.relativePath})`
            : `✅ Bill Word (.docx) downloaded & archived (${arc.relativePath})`
          : isMr
          ? `✅ Word (.docx) बिल डाउनलोड झाले: ${filename}`
          : `✅ Bill Word (.docx) downloaded: ${filename}`
      );
    } catch (err) {
      console.error('Bill Word error:', err);
      setBillArchiveToast(isMr ? '❌ Word बिल तयार करताना अडचण आली.' : '❌ Failed to generate Word Bill.');
    } finally {
      setIsExportingBill(false);
    }
  };

  const autoSaveExactBillWordOnPrint = async () => {
    if (billPageSetup.autoSaveWordOnPrint === false) return;
    try {
      const dedupeKey = computeBillLogicalSignature({
        invoice: effectiveInvoiceForExport,
        rows: billRows,
        kind: 'docx',
        paperSize: billPageSetup.format,
        signatory: effSignatory,
      });
      const { bytes, filename } = await generateWordBillDocx({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        pageConfig: effectivePdfPageConfig,
        billPageSetup,
        signatoryNameOverride: effSignatory,
        termsText: effTerms,
        ageSexOverride: effAgeSex,
      });
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: effBillDate || patient.reportDate,
        filename,
        bytes,
        kind: 'bill-docx',
        allowBrowserDownloadFallback: true,
        dedupeKey,
        silentAutoSave: true,
      });
      if (arc.ok) {
        showMiniWordAutoSaveToast(
          arc.skippedDuplicate
            ? isMr
              ? 'ℹ️ Word बिल आधीच ऑटो-सेव्ह आहे'
              : 'ℹ️ Word bill already auto-saved'
            : isMr
            ? '✅ बिल Word मध्ये ऑटो-सेव्ह झाले'
            : '✅ Bill auto-saved in Word'
        );
      }
    } catch (err) {
      console.error('Auto-save Word Bill on print failed:', err);
    }
  };

  const handlePrint = () => {
    if (!activeReceiptToPrint && !activeRefundToPrint) {
      let postSaveDone = false;
      const runPostSaveOnce = () => {
        if (postSaveDone) return;
        postSaveDone = true;
        window.removeEventListener('afterprint', runPostSaveOnce);
        void autoSaveExactBillWordOnPrint();
      };
      window.addEventListener('afterprint', runPostSaveOnce, { once: true });
      window.setTimeout(runPostSaveOnce, 1800);
    }
    try {
      window.print();
    } catch (err) {
      console.warn('Bill print blocked:', err);
      setBillArchiveToast(
        isMr
          ? '⚠️ ब्राउझरने प्रिंट विंडो अडवली. कृपया PDF बटण दाबून प्रिंट करा.'
          : '⚠️ Print dialog blocked by browser/iframe. Please use PDF button to print.'
      );
    }
  };

  const didAutoPrintRef = useRef(false);
  useEffect(() => {
    if (!autoTriggerPrint || didAutoPrintRef.current) return;
    didAutoPrintRef.current = true;
    const timer = window.setTimeout(() => {
      handlePrint();
      onAutoTriggerPrintConsumed?.();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [autoTriggerPrint]);

  const openFullEditModal = () => {
    setEditBillNumber(effBillNumber || '');
    setEditBillDate(effBillDate || new Date().toISOString().slice(0, 10));
    setEditPatientId(effPatientId || '');
    setEditPatientName(effPatientName || '');
    setEditAgeSexText(effAgeSex || '');
    setEditDoctorName(effDoctorName || 'Self');
    setEditHideDoctor(effHideDoctor);
    setEditRows(
      billRows.map((r, i) => ({
        srNo: r.srNo || i + 1,
        name: r.name,
        rate: r.rate ?? r.amount,
        qty: r.qty || 1,
        amount: r.amount,
      }))
    );
    setEditGross(grossTotal);
    setEditDiscount(discountVal);
    setEditConcession(concessionVal);
    setEditGst(gstVal);
    setEditNetPayable(netPayable);
    setEditPaid(totalPaid);
    setEditBalance(balanceDue);
    setEditPaymentMode(effPaymentMode);
    setEditAmountInWords(effAmountInWords);
    setEditWordsTouched(Boolean(activeOverride?.amountInWords || invoice.amountInWordsOverride));
    setEditSignatoryName(effSignatory);
    setEditTermsText(effTerms);
    setEditReason(activeOverride?.reason || 'Manual bill edit');
    setEditAccountSyncMode(activeOverride ? 'print-only' : 'print-only');
    setShowFullEditModal(true);
  };

  const recalcEditTotals = (
    nextRows: Array<{ srNo: number; name: string; rate: number; qty: number; amount: number }>,
    disc: number,
    conc: number,
    gst: number,
    paid: number,
    wordsAlreadyTouched: boolean
  ) => {
    const g = Math.max(
      0,
      Math.round(nextRows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100
    );
    const n = Math.max(0, Math.round((g - disc - conc + gst) * 100) / 100);
    const b = Math.max(0, Math.round((n - paid) * 100) / 100);
    setEditGross(g);
    setEditNetPayable(n);
    setEditBalance(b);
    if (!wordsAlreadyTouched) {
      setEditAmountInWords(convertNumberToWordsEnglish(n));
    }
  };

  const handleFullEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRows = editRows
      .filter((r) => r.name.trim() !== '' || Number(r.amount) > 0)
      .map((r, i) => ({
        srNo: i + 1,
        name: r.name.trim() || `Item ${i + 1}`,
        rate: Number(r.amount) || 0,
        qty: 1,
        amount: Number(r.amount) || 0,
      }));
    const finalRows =
      cleanedRows.length > 0
        ? cleanedRows
        : [{ srNo: 1, name: 'Laboratory Services', rate: Number(editGross) || 0, qty: 1, amount: Number(editGross) || 0 }];

    const wordsVal = editAmountInWords.trim() || convertNumberToWordsEnglish(Number(editNetPayable) || 0);

    if (editAccountSyncMode === 'print-only') {
      const snapshot: BillPrintOverrideSnapshot = {
        invoiceId: invoice.id,
        billNumber: editBillNumber.trim() || invoice.billNumber,
        billDate: editBillDate.trim() || invoice.billDate,
        patientId: editPatientId.trim() || invoice.patientId,
        patientName: editPatientName.trim() || invoice.patientName,
        ageSexText: editAgeSexText.trim() || effAgeSex,
        doctorName: editDoctorName.trim() || 'Self',
        hideDoctorOnBill: editHideDoctor,
        rows: finalRows,
        grossAmount: Number(editGross) || 0,
        discountAmount: Number(editDiscount) || 0,
        concessionAmount: Number(editConcession) || 0,
        gstAmount: Number(editGst) || 0,
        netPayable: Number(editNetPayable) || 0,
        paidAmount: Number(editPaid) || 0,
        balanceAmount: Number(editBalance) || 0,
        paymentMode: editPaymentMode || 'Cash',
        amountInWords: wordsVal,
        signatoryName: editSignatoryName.trim(),
        termsText: editTermsText.trim() || 'Bring this bill / PID for report collection.',
        updatedAt: new Date().toISOString(),
        reason: editReason.trim() || 'Print-only bill copy',
      };
      saveBillPrintOverride(snapshot);
      setActiveOverride(snapshot);
      setHideOverrideBanner(false);
      setShowFullEditModal(false);
      setMutationError(null);
      setBillArchiveToast(
        isMr
          ? '✅ प्रिंट-ओन्ली बिल प्रत जतन केली! अकाउंट हिशोबात कोणताही बदल केलेला नाही.'
          : '✅ Print-only bill copy saved! Main Accounts were NOT modified.'
      );
      return;
    }

    try {
      const updated = applyFullInvoiceEditWithAccounts(invoice.id, {
        billNumber: editBillNumber.trim() || invoice.billNumber,
        billDate: editBillDate.trim() || invoice.billDate,
        patientId: editPatientId.trim() || invoice.patientId,
        patientName: editPatientName.trim() || invoice.patientName,
        ageSexText: editAgeSexText.trim() || effAgeSex,
        doctorName: editDoctorName.trim() || 'Self',
        hideDoctorOnBill: editHideDoctor,
        rows: finalRows,
        grossAmount: Number(editGross) || 0,
        discountAmount: Number(editDiscount) || 0,
        concessionAmount: Number(editConcession) || 0,
        gstAmount: Number(editGst) || 0,
        netPayable: Number(editNetPayable) || 0,
        paidAmount: Number(editPaid) || 0,
        balanceAmount: Number(editBalance) || 0,
        paymentMode: editPaymentMode || 'Cash',
        amountInWords: wordsVal,
        signatoryName: editSignatoryName.trim(),
        termsText: editTermsText.trim() || 'Bring this bill / PID for report collection.',
        reason: editReason.trim() || 'Full Bill Edit with Accounts update',
        editedBy: settings.currentUser || settings.technicianName || 'Admin',
      });
      if (updated) {
        setInvoice(updated);
      }
      setActiveOverride(null);
      setShowFullEditModal(false);
      setMutationError(null);
      onInvoiceUpdated?.();
      setBillArchiveToast(
        isMr
          ? '✅ पूर्ण बिल जतन केले व अकाउंट्समध्ये अचूक अपडेट झाले!'
          : '✅ Bill updated and synced with Accounts!'
      );
    } catch (err) {
      setShowFullEditModal(false);
      showInvoiceMutationError(err);
    }
  };

  const handlePrintPaymentReceipt = (p: PaymentRecord) => {
    setActiveRefundToPrint(null);
    // Do NOT auto-increment DUP x on touch — only switch preview cleanly!
    setActiveReceiptToPrint((prev) => (prev?.id === p.id ? null : p));
  };

  const handleUpdateReceiptDupCount = (paymentId: string, nextCount: number) => {
    const safeCount = Math.max(0, Math.min(999, Math.floor(Number(nextCount) || 0)));
    const updated = setReceiptReprintCount(invoice.id, paymentId, safeCount);
    if (updated) {
      setInvoice(updated);
      const found = updated.paymentHistory.find((x) => x.id === paymentId);
      if (found && activeReceiptToPrint?.id === paymentId) {
        setActiveReceiptToPrint(found);
      }
    }
  };

  const handleTriggerReceiptDuplicatePrint = () => {
    if (!activeReceiptToPrint) return;
    window.print();
  };

  const showInvoiceMutationError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    setMutationError(isMr ? `⚠️ बिल अद्ययावत करताना त्रुटी: ${msg || 'Unknown error'}` : `⚠️ Failed: ${msg || 'Unknown error'}`);
  };

  const handleAddPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentAmount || paymentAmount <= 0) return;

    try {
      const res = addInvoicePayment(invoice.id, {
        paymentDate: new Date().toISOString().slice(0, 10),
        amount: Number(paymentAmount),
        paymentMode,
        transactionId: paymentTxnId.trim() || undefined,
        receivedBy: settings.technicianName || settings.currentUser || 'Admin',
        notes: paymentNotes.trim() || 'Installment Payment',
      });

      if (res.updatedInvoice) {
        setInvoice(res.updatedInvoice);
      }
      setMutationError(null);
      setShowAddPaymentModal(false);
      setPaymentAmount('');
      setPaymentTxnId('');
      setPaymentNotes('');
      onInvoiceUpdated?.();
    } catch (err) {
      setShowAddPaymentModal(false);
      showInvoiceMutationError(err);
    }
  };

  const handleBillCorrectionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrReason.trim()) return;
    try {
      const updated = correctInvoiceWithAudit(invoice.id, {
        discountAmount: Number(corrDiscount) || 0,
        concessionAmount: Number(corrConcession) || 0,
        hideDoctorOnBill: corrHideDoctor,
        reason: corrReason.trim(),
        editedBy: settings.currentUser || settings.technicianName || 'Admin',
      });
      if (updated) setInvoice(updated);
      setMutationError(null);
      setShowCorrectModal(false);
      setCorrReason('');
      onInvoiceUpdated?.();
    } catch (err) {
      setShowCorrectModal(false);
      showInvoiceMutationError(err);
    }
  };

  const handleBadDebtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!badDebtReason.trim()) return;
    if (!isOwnerAuthorizedForBadDebt(settings.currentRole || 'Super Admin')) {
      setBadDebtError(
        isMr
          ? '⚠️ बॅड डेट मंजूरी फक्त Owner / Admin भूमिकेकडे आहे.'
          : '⚠️ Owner / Admin role approval required for Bad Debt write-off.'
      );
      return;
    }
    try {
      const updated = writeOffInvoiceBadDebt(
        invoice.id,
        badDebtReason.trim(),
        badDebtApprovedBy.trim() || 'Owner',
        settings.currentRole || 'Super Admin'
      );
      if (updated) setInvoice(updated);
      setBadDebtError(null);
      setMutationError(null);
      setShowBadDebtModal(false);
      setBadDebtReason('');
      onInvoiceUpdated?.();
    } catch {
      setBadDebtError(
        isMr ? '⚠️ मालकाची मंजुरी आवश्यक आहे.' : '⚠️ Owner authorization required.'
      );
    }
  };

  const handleCancelInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelReason.trim()) return;

    const computedRemaining = Math.max(
      0,
      totalPaid - (Number(completedCharges) || 0) - (Number(actualExpenses) || 0)
    );
    const finalRefund = refundAmount !== '' ? Number(refundAmount) : computedRemaining;

    try {
      const res = cancelInvoiceWithRefund(
        invoice.id,
        cancelReason.trim(),
        finalRefund,
        refundMethod,
        {
          completedTestCharges: Number(completedCharges) || 0,
          actualExpensesDeducted: Number(actualExpenses) || 0,
          doctorCommissionAdjustment: Number(docCommAdj) || 0,
          transactionRef: refundRef.trim() || undefined,
          recipient: refundRecipient.trim() || patient.fullName,
          processedBy: settings.currentUser || 'Owner',
        }
      );

      if (res.updatedInvoice) {
        setInvoice(res.updatedInvoice);
      }
      setMutationError(null);
      setShowCancelModal(false);
      setCancelReason('');
      onInvoiceUpdated?.();
    } catch (err) {
      setShowCancelModal(false);
      showInvoiceMutationError(err);
    }
  };

  const waSummaryText = useMemo(
    () =>
      buildWhatsAppBillText({
        report: effectiveReportForExport,
        invoice: effectiveInvoiceForExport,
        settings,
        billRows,
        amountInWords: effAmountInWords,
        signatoryNameOverride: effSignatory,
        ageSexOverride: effAgeSex,
      }),
    [effectiveReportForExport, effectiveInvoiceForExport, settings, billRows, effAmountInWords, effSignatory, effAgeSex]
  );
  const waHref = buildDirectWhatsAppUrl(waMobile, waSummaryText);

  const handleSendWhatsApp = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = addInvoiceDeliveryRecord(invoice.id, {
      channel: 'WhatsApp',
      recipientMobile: waMobile,
      recipientName: effPatientName || patient.fullName,
      confirmed: waConfirmed,
      sentBy: settings.currentUser || 'Staff',
      notes: 'Bill PDF / Exact Summary shared via WhatsApp',
    });
    if (updated) setInvoice(updated);
    onInvoiceUpdated?.();
    setShowWhatsAppModal(false);
  };

  return (
    <div className="space-y-4">
      {/* Top Action & Mode Switcher Bar (Calm Light-Gray Accessible Chrome) */}
      <div className="no-print pl-chrome-bar p-3 sm:p-3.5 rounded-2xl shadow-sm border-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="pl-btn-tactile pl-toolbar-btn bg-[#B91C1C] hover:bg-red-800 text-white border border-[#7F1D1D]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isMr ? 'मुख्य फॉर्म' : 'Back to Editor'}</span>
          </button>

          <div className="min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-white text-[#152230] border border-[#64748B] rounded-lg text-xs sm:text-sm font-extrabold font-mono">
            <Receipt className="w-4 h-4 text-[#0F766E]" />
            <span>Bill #{effBillNumber}</span>
          </div>

          <div
            className={`min-h-[36px] flex items-center px-3 py-1 rounded-lg text-xs sm:text-sm font-extrabold border ${
              isCancelled
                ? 'bg-[#FEE2E2] text-[#991B1B] border-red-500'
                : balanceDue === 0
                ? 'bg-[#DCFCE7] text-[#166534] border-emerald-500'
                : totalPaid > 0
                ? 'bg-[#FEF3C7] text-[#78350F] border-[#B45309]'
                : 'bg-[#FEE2E2] text-[#991B1B] border-red-500'
            }`}
          >
            {isCancelled
              ? 'CANCELLED'
              : balanceDue === 0
              ? 'PAID'
              : totalPaid > 0
              ? 'PARTIAL DUE'
              : 'UNPAID'}
          </div>

          {(invoice.badDebtAmount || 0) > 0 && (
            <span className="min-h-[36px] inline-flex items-center px-3 py-1 bg-[#EFF6FF] text-[#1D4ED8] border border-blue-500 rounded-lg text-xs sm:text-sm font-extrabold">
              BAD DEBT WRITTEN OFF (₹{invoice.badDebtAmount})
            </span>
          )}
        </div>

        {/* Right side controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center flex-wrap bg-[#E7ECF2] p-1 rounded-xl border border-[#7C8B9E] text-xs sm:text-sm font-extrabold gap-1">
            {(['A4', 'A5', 'A6', '80mm', '58mm'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  setActiveReceiptToPrint(null);
                  setActiveRefundToPrint(null);
                  applyPresetBillFormat(fmt);
                }}
                className={`pl-btn-tactile min-h-[32px] px-2.5 py-1 rounded-lg cursor-pointer border ${
                  !activeReceiptToPrint && !activeRefundToPrint && billPageSetup.format === fmt
                    ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                    : 'bg-white text-[#152230] border-[#94A3B8] hover:bg-[#F1F5F9]'
                }`}
              >
                {fmt}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowPageSetupDrawer((v) => !v)}
              className={`pl-btn-tactile min-h-[32px] flex items-center gap-1 px-2.5 py-1 rounded-lg cursor-pointer border ${
                showPageSetupDrawer ||
                billPageSetup.format === 'Custom' ||
                billPageSetup.format === 'B5' ||
                billPageSetup.format === 'Letter'
                  ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                  : 'bg-white text-[#152230] border-[#94A3B8] hover:bg-[#F1F5F9]'
              }`}
              title={
                isMr
                  ? 'ग्लोबल बिल सेटिंग्ज, कस्टम पेज साईज, डीफॉल्ट व पेमेंट QR कोड'
                  : 'Global Bill Settings, Custom Page Size, Default & Payment QR'
              }
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{isMr ? 'बिल व QR सेटिंग' : 'Bill & QR Setup'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (activeOverride) {
                const updatedSnap: BillPrintOverrideSnapshot = {
                  ...activeOverride,
                  hideDoctorOnBill: !activeOverride.hideDoctorOnBill,
                  updatedAt: new Date().toISOString(),
                };
                saveBillPrintOverride(updatedSnap);
                setActiveOverride(updatedSnap);
                return;
              }
              try {
                const updated = correctInvoiceWithAudit(invoice.id, {
                  discountAmount: invoice.discountAmount,
                  hideDoctorOnBill: !invoice.hideDoctorOnBill,
                  reason: 'Toggled Doctor Name visibility on Bill',
                  editedBy: settings.currentUser || 'Admin',
                });
                if (updated) {
                  setInvoice(updated);
                  setMutationError(null);
                  onInvoiceUpdated?.();
                }
              } catch (err) {
                showInvoiceMutationError(err);
              }
            }}
            className="pl-btn-tactile pl-toolbar-btn bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B]"
            title={isMr ? 'बिलावर डॉक्टर नाव दाखवा/लपवा' : 'Toggle Doctor Name on Bill'}
          >
            {effHideDoctor ? (
              <EyeOff className="w-4 h-4 text-[#B45309]" />
            ) : (
              <Eye className="w-4 h-4 text-[#0F766E]" />
            )}
            <span>
              {effHideDoctor
                ? isMr
                  ? 'डॉ. लपवले'
                  : 'Dr Hidden'
                : isMr
                ? 'डॉ. दाखवा'
                : 'Dr Shown'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const hasQrConfigured = Boolean(
                (billPageSetup.paymentQrImageDataUrl || '').trim() ||
                  (billPageSetup.paymentQrUpiId || '').trim()
              );
              if (!billPageSetup.showPaymentQr && !hasQrConfigured) {
                setShowPageSetupDrawer(true);
                return;
              }
              updateBillPageSetup({ showPaymentQr: !billPageSetup.showPaymentQr });
            }}
            className={`pl-btn-tactile pl-toolbar-btn border ${
              billPageSetup.showPaymentQr && strictQrPolicy.allowQr && Boolean(resolvedPaymentQr.dataUrl)
                ? 'bg-[#0F766E] hover:bg-[#0D625B] text-white border-[#0A4F49]'
                : billPageSetup.showPaymentQr && strictQrPolicy.blockedReason === 'mismatch'
                ? 'bg-[#B91C1C] hover:bg-red-800 text-white border-[#7F1D1D]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              isMr
                ? 'बिलाच्या खालील पेमेंट QR कोड चालू/बंद करा (सर्व बिलांवर लागू)'
                : 'Show or hide bottom Payment QR code on bills (global setting)'
            }
          >
            <QrCode
              className={`w-4 h-4 ${
                billPageSetup.showPaymentQr && strictQrPolicy.allowQr && Boolean(resolvedPaymentQr.dataUrl)
                  ? 'text-emerald-200'
                  : billPageSetup.showPaymentQr && strictQrPolicy.blockedReason === 'mismatch'
                  ? 'text-red-200'
                  : 'text-[#B45309]'
              }`}
            />
            <span>
              {billPageSetup.showPaymentQr && strictQrPolicy.allowQr && Boolean(resolvedPaymentQr.dataUrl)
                ? isMr
                  ? 'QR चालू'
                  : 'QR ON'
                : billPageSetup.showPaymentQr && strictQrPolicy.blockedReason === 'paid'
                ? isMr
                  ? 'QR (Paid)'
                  : 'QR (Paid)'
                : billPageSetup.showPaymentQr && strictQrPolicy.blockedReason === 'partial'
                ? isMr
                  ? 'QR बंद (बाकी)'
                  : 'QR (Partial)'
                : billPageSetup.showPaymentQr && strictQrPolicy.blockedReason === 'mismatch'
                ? isMr
                  ? 'QR बंद (तफावत)'
                  : 'QR Blocked'
                : isMr
                ? 'QR बंद'
                : 'QR OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleBillColorMode}
            className={`pl-btn-tactile pl-toolbar-btn border ${
              billColorMode === 'color'
                ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-[#1E3A8A]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={
              isMr
                ? 'ब्लॅक अँड व्हाईट किंवा कलर प्रिंट मोड बदला (बिल प्रिंट, PDF व Word सर्वत्र लागू)'
                : 'Switch between Black & White and Color Print mode'
            }
          >
            <Palette className={`w-4 h-4 ${billColorMode === 'color' ? 'text-amber-200' : 'text-[#0F4C81]'}`} />
            <span>
              {billColorMode === 'color'
                ? isMr
                  ? 'कलर प्रिंट'
                  : 'Color Print'
                : isMr
                ? 'B&W प्रिंट'
                : 'B&W Print'}
            </span>
          </button>

          {/* Direct 1-Click Bill QR Amount Basis Buttons: Net Payable (एकूण बिल) vs Balance Due (बाकी रक्कम) */}
          <div
            className="flex items-center gap-1.5 bg-[#E4E9EF] p-1 rounded-xl border-2 border-[#7C8B9E]"
            role="group"
            aria-label={isMr ? 'QR कोणत्या रकमेचा तयार करायचा' : 'Bill QR Amount Mode'}
            title={
              isMr
                ? 'पेमेंट QR एकूण बिलाचा (Net Payable) तयार करायचा की फक्त बाकी रकमेचा (Balance Due) ते इथून थेट निवडा'
                : 'Choose directly whether QR encodes Net Payable (Bill Amount) or Balance Due'
            }
          >
            <button
              type="button"
              onClick={() =>
                updateBillPageSetup({
                  paymentQrAmountBasis: 'net_payable',
                  showPaymentQr: true,
                })
              }
              className={`pl-btn-tactile min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap border ${
                (billPageSetup.paymentQrAmountBasis || 'net_payable') === 'net_payable'
                  ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                  : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
              }`}
              title={
                isMr
                  ? 'एकूण बिल रकमेचा (Net Payable) QR तयार करा'
                  : 'Generate QR for Net Payable (Total Bill Amount)'
              }
            >
              {isMr ? 'QR: एकूण बिल' : 'QR: Net Bill'}
            </button>
            <button
              type="button"
              onClick={() =>
                updateBillPageSetup({
                  paymentQrAmountBasis: 'balance_due',
                  showPaymentQr: true,
                })
              }
              className={`pl-btn-tactile min-h-[38px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap border ${
                billPageSetup.paymentQrAmountBasis === 'balance_due'
                  ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                  : 'bg-white text-[#152230] border-[#8092A6] hover:bg-[#F1F5F9]'
              }`}
              title={
                isMr
                  ? 'फक्त बाकी रकमेचा (Balance Due) QR तयार करा'
                  : 'Generate QR for Balance Due only'
              }
            >
              {isMr ? 'QR: बाकी रक्कम' : 'QR: Balance'}
            </button>
          </div>

          <button
            type="button"
            onClick={openFullEditModal}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] text-sm font-bold rounded-xl border border-amber-400 cursor-pointer"
            title={
              isMr
                ? 'पूर्ण बिल एडिट करा (टेस्ट, रक्कम, नाव, सही — अकाउंट अपडेट पर्यायासह)'
                : 'Edit full bill details, items, totals & signatory'
            }
          >
            <Edit3 className="w-4 h-4" />
            <span>{isMr ? 'पूर्ण बिल एडिट' : 'Edit Bill'}</span>
          </button>

          {!isCancelled && (
            <button
              type="button"
              onClick={() => {
                setCorrDiscount(invoice.discountAmount || 0);
                setCorrConcession(invoice.concessionAmount || 0);
                setCorrHideDoctor(Boolean(invoice.hideDoctorOnBill));
                setShowCorrectModal(true);
              }}
              className="pl-btn-tactile pl-toolbar-btn bg-white hover:bg-[#FEF3C7] text-[#78350F] border border-[#B45309]"
              title={
                isMr
                  ? 'फक्त डिस्काउंट / सवलत ऑडिट दुरुस्ती'
                  : 'Quick Discount / Concession Audit Correction'
              }
            >
              <span>{isMr ? 'सवलत दुरुस्ती' : 'Disc Audit'}</span>
            </button>
          )}

          {!isCancelled && balanceDue > 0 && (
            <button
              type="button"
              onClick={() => {
                setPaymentAmount(balanceDue);
                setShowAddPaymentModal(true);
              }}
              className="pl-btn-tactile pl-toolbar-btn bg-[#166534] hover:bg-emerald-800 text-white border border-[#14532D]"
              title={
                isMr
                  ? 'रुग्णाकडून मिळालेले बाकी पैसे जमा करा आणि नवीन पावती तयार करा'
                  : 'Collect remaining balance payment and generate a receipt'
              }
            >
              <Plus className="w-4 h-4" />
              <span>{isMr ? '+ हप्ता जमा' : '+ Payment'}</span>
            </button>
          )}

          {!isCancelled &&
            balanceDue > 0 &&
            !(invoice.badDebtAmount && invoice.badDebtAmount > 0) && (
              <button
                type="button"
                onClick={() => setShowBadDebtModal(true)}
                className="pl-btn-tactile pl-toolbar-btn bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border border-[#1E3A8A]"
                title={
                  isMr
                    ? 'पैसे कधीच मिळणार नसतील तरच मालकाच्या मंजुरीने बुडीत बाकी नोंदवा'
                    : 'Write off unrecoverable balance as approved bad debt loss'
                }
              >
                <AlertTriangle className="w-4 h-4" />
                <span>{isMr ? 'बुडीत बाकी' : 'Bad Debt'}</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setShowWhatsAppModal(true)}
            className="pl-btn-tactile pl-toolbar-btn bg-[#166534] hover:bg-emerald-800 text-white border border-[#14532D]"
            title={isMr ? 'WhatsApp वर बिल पाठवा' : 'Send on WhatsApp'}
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp</span>
          </button>

          {!isCancelled && (
            <button
              type="button"
              onClick={() => {
                setCompletedCharges(0);
                setActualExpenses(0);
                setDocCommAdj(0);
                setRefundAmount(totalPaid);
                setShowCancelModal(true);
              }}
              className="pl-btn-tactile pl-toolbar-btn bg-[#FEE2E2] hover:bg-red-200 text-[#991B1B] border border-red-500"
              title={
                isMr
                  ? 'हे बिल रद्द करा किंवा रुग्णाचे पैसे परत केल्याची नोंद करा'
                  : 'Cancel this bill or record a patient refund'
              }
            >
              <Ban className="w-4 h-4" />
              <span>{isMr ? 'रद्द / रिफंड' : 'Cancel / Refund'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetPrint}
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

          <button
            type="button"
            onClick={handleDownloadBillPdf}
            disabled={isExportingBill}
            className="pl-btn-tactile pl-toolbar-btn bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white border border-[#1E3A8A]"
            title={isMr ? 'बिल PDF फाईल डाउनलोड करा' : 'Download Official Bill PDF'}
          >
            <Download className="w-4 h-4" />
            <span>{isExportingBill ? '...' : 'Bill PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBillDocx}
            disabled={isExportingBill}
            className="pl-btn-tactile pl-toolbar-btn bg-[#0369A1] hover:bg-sky-800 disabled:opacity-60 text-white border border-[#075985]"
            title={isMr ? 'बिल Word (.docx) फाईल डाउनलोड करा' : 'Download Official Bill Word (.docx)'}
          >
            <FileText className="w-4 h-4" />
            <span>Word (.docx)</span>
          </button>

          <button
            type="button"
            onClick={activeReceiptToPrint ? handleTriggerReceiptDuplicatePrint : handlePrint}
            className="pl-btn-tactile pl-toolbar-btn bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49]"
            title={
              isMr
                ? 'सध्याचे बिल किंवा पावती प्रिंटरवर प्रिंट करा'
                : 'Print the current bill or payment receipt'
            }
          >
            <Printer className="w-4 h-4" />
            <span>
              {activeReceiptToPrint
                ? isMr
                  ? 'पावती प्रिंट करा'
                  : 'Print Receipt'
                : activeRefundToPrint
                ? isMr
                  ? 'रिफंड पावती प्रिंट'
                  : 'Print Refund Receipt'
                : isMr
                ? 'बिल प्रिंट करा'
                : 'Print Bill'}
            </span>
          </button>
        </div>
      </div>

      {/* Inline Quick Bill Search Bar (Search by Date / Range / Bill No / Patient / Doctor) */}
      {onSelectBillReport && (
        <div className="no-print">
          <BillSearchModal
            variant="inline"
            language={language}
            currentReportId={report.id}
            onSelectRecord={(rep, target) => onSelectBillReport(rep, target)}
          />
        </div>
      )}

      {/* Global Bill Settings, Custom Page Size, Default Reset & Payment QR Panel */}
      {showPageSetupDrawer && (
        <BillSetupPanel
          setup={billPageSetup}
          onChange={updateBillPageSetup}
          onReplace={replaceBillPageSetup}
          onClose={() => setShowPageSetupDrawer(false)}
          language={language}
          previewQrDataUrl={resolvedPaymentQr.dataUrl}
          previewQrSource={resolvedPaymentQr.source}
          effectiveScale={billAutoScale.scale}
          effectiveFontPt={billAutoScale.effectiveFontPt}
          effectiveWidthMm={billAutoScale.widthMm}
          effectiveHeightMm={billAutoScale.heightMm}
          effectiveQrMm={billAutoScale.qrSizeMm}
          labName={settings.labName}
          billDueAmount={qrAmountForBill}
        />
      )}

      {/* Active Print-Only Bill Copy Info Card (calm, clearly explained, dismissible) */}
      {activeOverride && (
        hideOverrideBanner ? (
          <div className="no-print flex items-center justify-end">
            <button
              type="button"
              onClick={() => setHideOverrideBanner(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EFF6FF] hover:bg-blue-100 border border-blue-300 text-[#1D4ED8] text-xs font-bold cursor-pointer"
              title={
                isMr
                  ? 'प्रिंट-ओन्ली बिल प्रत माहिती उघडा'
                  : 'Show Print-Only Bill Copy info'
              }
            >
              <span>ℹ️</span>
              <span>
                {isMr
                  ? 'प्रिंट प्रत सक्रिय (तपशील पहा)'
                  : 'Print Copy Active (Show Info)'}
              </span>
            </button>
          </div>
        ) : (
          <div className="no-print bg-[#EFF6FF] border border-blue-300 text-[#1E3A5F] px-4 py-3 rounded-xl text-sm flex flex-col gap-2 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="leading-snug">
                <div className="font-black text-[#17324D] flex items-center gap-1.5">
                  <span>ℹ️</span>
                  <span>
                    {isMr
                      ? 'प्रिंट-ओन्ली बिल प्रत सक्रिय आहे (हा एरर नाही)'
                      : 'Print-Only Bill Copy Active (Not an Error)'}
                  </span>
                </div>
                <p className="text-xs font-semibold text-[#334155] mt-1">
                  {isMr
                    ? 'तुम्ही या बिलात केलेला बदल फक्त प्रिंट / PDF / Word प्रतीसाठी सेव्ह आहे. त्यामुळे तुमच्या मुख्य अकाउंट हिशोब व डे-बुकवर कोणताही परिणाम झालेला नाही.'
                    : 'Edits you saved for this bill apply only to its Print / PDF / Word copy. Your main Accounts DayBook and report totals were NOT changed.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHideOverrideBanner(true)}
                className="shrink-0 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[#334155] text-xs font-bold cursor-pointer"
                title={
                  isMr
                    ? 'फक्त ही माहिती पट्टी लपवा (प्रत जशीच्या तशी राहील)'
                    : 'Hide this notice only (keeps your print copy)'
                }
              >
                {isMr ? '✕ लपवा' : '✕ Hide'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={openFullEditModal}
                className="px-3 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                {isMr ? 'ही प्रत एडिट करा' : 'Edit Print Copy'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearBillPrintOverride(invoice.id);
                  if (report.id && report.id !== invoice.id) {
                    clearBillPrintOverride(report.id);
                  }
                  setActiveOverride(null);
                  setHideOverrideBanner(false);
                  setBillArchiveToast(
                    isMr
                      ? '✅ आता मूळ अकाउंट बिल दिसत आहे (अकाउंट डेटा सुरक्षित आहे).'
                      : '✅ Switched back to original Account bill (Accounts remain safe).'
                  );
                }}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-[#17324D] border border-slate-400 rounded-lg text-xs font-bold cursor-pointer"
              >
                {isMr ? 'मूळ अकाउंट बिल दाखवा' : 'Show Original Account Bill'}
              </button>
            </div>
          </div>
        )
      )}

      {mutationError && (
        <div className="no-print bg-[#FEE2E2] border border-red-400 text-[#B91C1C] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-between gap-2">
          <span>{mutationError}</span>
          <button
            type="button"
            onClick={() => setMutationError(null)}
            className="font-bold px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {miniWordToast && (
        <div className="no-print fixed bottom-5 right-5 z-[120] pointer-events-none bg-slate-950/95 text-emerald-300 border border-emerald-500/60 px-3.5 py-2 rounded-lg shadow-xl text-xs font-bold">
          {miniWordToast}
        </div>
      )}

      {billArchiveToast && (
        <div className="no-print bg-[#DCFCE7] border border-emerald-400 text-[#166534] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-between gap-2">
          <span>{billArchiveToast}</span>
          <button
            type="button"
            onClick={() => setBillArchiveToast(null)}
            className="font-bold px-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Windows Print Queue Helper Banner */}
      {showResetPrintTip && (
        <div className="no-print bg-[#FEF3C7] border border-amber-400 text-[#92400E] px-4 py-2.5 rounded-xl text-sm font-bold flex flex-wrap items-center justify-between gap-2">
          <span>
            {isMr
              ? 'प्रिंट रिसेट झाले! जर Windows प्रिंटर अडकला असेल किंवा प्रिंट निघत नसेल, तरच खालील फाईल डाउनलोड करून चालवा (अडकलेल्या प्रिंट्स साफ करते). प्रिंटर नीट चालत असल्यास ✕ दाबा.'
              : 'Print state reset! Only download & run this file if your Windows printer is stuck and not printing. If printing works normally, click ✕ to close.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPrintResetBat}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#92400E] hover:bg-amber-800 text-white rounded-lg text-sm font-bold cursor-pointer"
              title={isMr ? 'अडकलेली Windows प्रिंट रांग साफ करण्याची फाईल' : 'Download helper to clear stuck Windows print queue'}
            >
              <Download className="w-4 h-4" />
              <span>{isMr ? 'प्रिंटर साफ फाईल (.bat)' : 'Clear_Windows_Print_Queue.bat'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowResetPrintTip(false)}
              className="px-2 font-black cursor-pointer"
              title={isMr ? 'बंद करा' : 'Close'}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Screen-Only Quick Bar for Partial Payment Receipts, Refunds & Audit History */}
      <div className="no-print bg-[#F3F6F8] border border-[#D4DEE6] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[#17324D]">
            {isMr ? 'पेमेंट पावत्या (Receipts):' : 'Payment Receipts:'}
            <span className="ml-1.5 text-xs font-semibold text-[#64748B]">
              {isMr ? '(फक्त स्क्रीनवर)' : '(Screen Only)'}
            </span>
          </span>
          {(invoice.paymentHistory || []).length === 0 && (
            <span className="text-[#4B5563] italic">
              {isMr ? 'कोणतीही पेमेंट नोंद नाही' : 'No payments yet'}
            </span>
          )}
          {(invoice.paymentHistory || []).map((p, idx) => {
            const dupCount = p.receiptReprintCount || 0;
            return (
              <div
                key={p.id}
                className="inline-flex flex-wrap items-center gap-1 bg-white border border-[#CBD5E1] rounded-xl p-1"
              >
                <button
                  type="button"
                  onClick={() => handlePrintPaymentReceipt(p)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer transition ${
                    activeReceiptToPrint?.id === p.id
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-slate-50 text-[#263746] hover:bg-[#E9EEF2]'
                  }`}
                  title={
                    isMr
                      ? 'पावती प्रिव्ह्यू उघडा / बंद करा (DUP आकडा आपोआप वाढणार नाही)'
                      : 'Open/close receipt preview (will NOT auto-increment DUP count)'
                  }
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>
                    #{idx + 1} {p.receiptNumber || 'RCPT'} • ₹{p.amount} ({p.paymentMode})
                  </span>
                </button>
                <div
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#FEF3C7] border border-amber-300 text-[#92400E]"
                  title={
                    isMr
                      ? 'DUP आकडा कमी / जास्त किंवा 0 करा'
                      : 'Edit DUP count (increase, decrease, or reset to 0)'
                  }
                >
                  <span className="text-[10px] font-black pr-0.5">DUP</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateReceiptDupCount(p.id, dupCount - 1)}
                    className="w-5 h-5 rounded bg-white/80 hover:bg-white font-black text-xs leading-none flex items-center justify-center cursor-pointer"
                    aria-label="Decrease DUP count"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={dupCount}
                    onChange={(e) => handleUpdateReceiptDupCount(p.id, Number(e.target.value))}
                    className="w-8 h-5 text-center text-xs font-mono font-black bg-white rounded border border-amber-300 text-[#92400E]"
                    aria-label="DUP count"
                  />
                  <button
                    type="button"
                    onClick={() => handleUpdateReceiptDupCount(p.id, dupCount + 1)}
                    className="w-5 h-5 rounded bg-white/80 hover:bg-white font-black text-xs leading-none flex items-center justify-center cursor-pointer"
                    aria-label="Increase DUP count"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setActiveReceiptToPrint(null);
              setActiveRefundToPrint(null);
              setPrintDuplicateBill((v) => !v);
            }}
            className={`min-h-[38px] px-3 py-1 rounded-xl border text-xs font-black cursor-pointer transition ${
              !activeReceiptToPrint && !activeRefundToPrint && printDuplicateBill
                ? 'bg-[#92400E] text-white border-amber-700'
                : 'bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border-amber-400'
            }`}
            title={
              isMr
                ? 'बिलाचा फॉरमॅट न बदलता फक्त त्यावर DUPLICATE COPY छापून प्रिंट करा'
                : 'Keep exact same bill format with only a DUPLICATE COPY mark'
            }
          >
            {!activeReceiptToPrint && !activeRefundToPrint && printDuplicateBill
              ? isMr
                ? '✓ डुप्लिकेट बिल चालू'
                : '✓ DUPLICATE COPY ON'
              : isMr
              ? 'डुप्लिकेट बिल छापा'
              : 'Duplicate Copy Mark'}
          </button>
          {(invoice.refundHistory || []).map((rf) => (
            <button
              key={rf.id}
              type="button"
              onClick={() => {
                setActiveReceiptToPrint(null);
                setActiveRefundToPrint(rf);
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl border font-bold text-sm cursor-pointer ${
                activeRefundToPrint?.id === rf.id
                  ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                  : 'bg-[#FEE2E2] text-[#B91C1C] border-red-300'
              }`}
            >
              Refund {rf.refundReceiptNumber || 'RFD'} • ₹{rf.amount}
            </button>
          ))}
          {(activeReceiptToPrint || activeRefundToPrint) && (
            <button
              type="button"
              onClick={() => {
                setActiveReceiptToPrint(null);
                setActiveRefundToPrint(null);
              }}
              className="min-h-[40px] px-3.5 py-1.5 bg-[#17324D] text-white rounded-xl text-sm font-bold cursor-pointer"
            >
              ← {isMr ? 'मुख्य बिल फॉरमॅटवर या' : 'Back to Main Bill Format'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm text-[#4B5563]">
          {!activeReceiptToPrint && !activeRefundToPrint && invoice.billNumber === 'DRAFT' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#FEF3C7] border border-amber-400 text-[#92400E] text-xs font-bold">
              {isMr
                ? 'मसुदा बिल — सेव्ह केल्यावर कायमचा बिल नंबर मिळेल'
                : 'Draft Bill — permanent Bill No assigned on Save'}
            </span>
          )}
          {!activeReceiptToPrint && !activeRefundToPrint && (
            isBillTallied && strictQrPolicy.blockedReason !== 'mismatch' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#DCFCE7] border border-emerald-300 text-[#166534] text-xs font-bold">
                ✓ {isMr ? `टॅली: ₹${netPayable}` : `Tallied: ₹${netPayable}`}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const synced = syncInvoiceFromReport(report, { readOnlyPreview: true });
                  setInvoice(synced);
                  onInvoiceUpdated?.();
                  setBillArchiveToast(
                    isMr
                      ? `✅ बिल अमाउंट नवीन टेस्टप्रमाणे टॅली झाली (₹${synced.netPayable})`
                      : `✅ Bill re-tallied with latest tests (₹${synced.netPayable})`
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] hover:bg-amber-200 border border-amber-400 text-[#92400E] text-xs font-black cursor-pointer"
                title={
                  isMr
                    ? `टेस्ट बेरीज ₹${lineItemsSum} / बिल ₹${grossTotal} / एकूण ₹${netPayable} / बाकी ₹${balanceDue}`
                    : `Items sum ₹${lineItemsSum} / Bill ₹${grossTotal} / Net ₹${netPayable} / Due ₹${balanceDue}`
                }
              >
                ⚠️ {isMr ? 'अमाउंट टॅली करा' : 'Re-tally Bill'} (₹{lineItemsSum} → ₹{grossTotal})
              </button>
            )
          )}
          {invoice.correctionAudit && invoice.correctionAudit.length > 0 && (
            <span className="flex items-center gap-1.5 font-bold text-[#92400E]">
              <History className="w-4 h-4" />
              {invoice.correctionAudit.length} {isMr ? 'दुरुस्त्या (Audit)' : 'Edits audited'}
            </span>
          )}
          {invoice.deliveryHistory && invoice.deliveryHistory.length > 0 && (
            <span className="flex items-center gap-1.5 font-bold text-[#166534]">
              <CheckCircle2 className="w-4 h-4" />
              WhatsApp Sent ({invoice.deliveryHistory.length})
            </span>
          )}
        </div>
      </div>

      {/* Screen-Only Quick Toggle: Combine / Separate Sub-tests ONLY on Bill (Never alters Report) */}
      {!activeReceiptToPrint && !activeRefundToPrint && !activeOverride && billGroupList.length > 0 && (
        <div className="no-print bg-[#F0FDFA] border border-teal-300 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-black text-[#0F766E] whitespace-nowrap">
            {isMr
              ? 'फक्त बिलावर (एकत्र / वेगवेगळे):'
              : 'Bill-Only Grouping:'}
          </span>
          {billGroupList.map((grp) => (
            <button
              key={grp.groupKey}
              type="button"
              onClick={() => {
                const updated = setInvoiceBillGroupOverride(invoice.id, grp.groupKey, !grp.isGrouped);
                if (updated) {
                  setInvoice(updated);
                  onInvoiceUpdated?.();
                } else {
                  setInvoice((prev) => ({
                    ...prev,
                    billGroupOverrides: {
                      ...(prev.billGroupOverrides || {}),
                      [grp.groupKey]: !grp.isGrouped,
                    },
                  }));
                }
              }}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg border font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                grp.isGrouped
                  ? 'bg-[#0F766E] text-white border-[#0F766E] hover:bg-[#115E59]'
                  : 'bg-white text-[#17324D] border-[#94A3B8] hover:bg-slate-100'
              }`}
              title={
                isMr
                  ? `${grp.label} (${grp.memberCount} सब-टेस्ट): टच करून एकत्र किंवा वेगवेगळे दाखवा. रिपोर्टवर कोणताही बदल होणार नाही.`
                  : `Toggle ${grp.label} (${grp.memberCount} sub-tests) between 1 combined line and separate rows on bill only.`
              }
            >
              <span>{grp.label}</span>
              <span className="font-mono opacity-90">₹{grp.combinedAmount}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                  grp.isGrouped ? 'bg-white/20 text-white' : 'bg-amber-100 text-[#92400E]'
                }`}
              >
                {grp.isGrouped
                  ? isMr
                    ? 'एकत्र'
                    : 'Combined'
                  : isMr
                  ? `वेगळे (${grp.memberCount})`
                  : `Split (${grp.memberCount})`}
              </span>
            </button>
          ))}
          <span className="text-[10.5px] font-medium text-[#134E4A]">
            {isMr ? '(फक्त स्क्रीनवर • रिपोर्ट बदलत नाही)' : '(Screen only • Report unchanged)'}
          </span>
        </div>
      )}

      {/* MODALS */}
      {/* 1. Partial Payment Modal */}
      {showAddPaymentModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAddPaymentSubmit}
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {isMr ? 'हप्ता / पेमेंट नोंदवा (Add Payment)' : 'Add Payment Entry'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddPaymentModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="bg-[#F3F6F8] p-3 rounded-xl border border-[#D4DEE6] flex justify-between font-bold text-sm sm:text-base">
                <span>Payable: ₹{netPayable}</span>
                <span>Paid: ₹{totalPaid}</span>
                <span className="text-[#B91C1C]">Due: ₹{balanceDue}</span>
              </div>
              <div>
                <label className="text-[15px] font-bold text-[#263746] block mb-1.5">
                  {isMr ? 'जमा रक्कम (₹): *' : 'Amount (₹): *'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={paymentAmount}
                  onChange={(e) =>
                    setPaymentAmount(e.target.value ? Number(e.target.value) : '')
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold font-mono text-[#166534]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[15px] font-bold text-[#263746] block mb-1.5">
                    {isMr ? 'पद्धत:' : 'Method:'}
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) =>
                      setPaymentMode(e.target.value as PaymentRecord['paymentMode'])
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Google Pay">Google Pay</option>
                    <option value="PhonePe">PhonePe</option>
                    <option value="Paytm">Paytm</option>
                    <option value="UPI ID">UPI ID</option>
                    <option value="UPI QR">UPI QR</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="text-[15px] font-bold text-[#263746] block mb-1.5">
                    Txn / Reference:
                  </label>
                  <input
                    type="text"
                    value={paymentTxnId}
                    onChange={(e) => setPaymentTxnId(e.target.value)}
                    placeholder="e.g. UPI Ref"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
                  />
                </div>
              </div>
              <div>
                <label className="text-[15px] font-bold text-[#263746] block mb-1.5">Notes:</label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Installment note..."
                  className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowAddPaymentModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Record Payment
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 2. In-Place Bill Correction Modal */}
      {showCorrectModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBillCorrectionSubmit}
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {isMr
                  ? `बिल दुरुस्ती (Bill #${invoice.billNumber})`
                  : `Bill Correction (#${invoice.billNumber})`}
              </h3>
              <button
                type="button"
                onClick={() => setShowCorrectModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-[#4B5563]">
                {isMr
                  ? 'नवीन बिल तयार न करता जुने बिल दुरुस्त होईल व जुनी vs नवीन रक्कम ऑडिटमध्ये जतन केली जाईल.'
                  : 'Updates existing bill in-place without generating a new Bill Number; logs Old vs New values.'}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[15px] font-bold block mb-1.5">Discount (₹):</label>
                  <input
                    type="number"
                    min={0}
                    value={corrDiscount}
                    onChange={(e) => setCorrDiscount(Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-[15px] font-bold block mb-1.5">
                    Concession / Waived (₹):
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={corrConcession}
                    onChange={(e) => setCorrConcession(Number(e.target.value) || 0)}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base font-mono font-bold"
                  />
                </div>
              </div>
              <label className="min-h-[42px] flex items-center gap-2.5 text-[15px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={corrHideDoctor}
                  onChange={(e) => setCorrHideDoctor(e.target.checked)}
                  className="w-5 h-5 accent-[#0F766E]"
                />
                <span>
                  {isMr ? 'बिलावर डॉक्टर नाव लपवा (Hide Doctor)' : 'Hide Doctor Name on Bill'}
                </span>
              </label>
              <div>
                <label className="text-[15px] font-bold block mb-1.5">
                  {isMr ? 'दुरुस्तीचे कारण: *' : 'Correction Reason: *'}
                </label>
                <input
                  type="text"
                  required
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Doctor requested additional ₹100 discount"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowCorrectModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Apply Correction
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 2B. Full Bill Editor Modal (Edit Every Field + Optional Account Update Toggle) */}
      {showFullEditModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={handleFullEditSubmit}
            className="bg-white rounded-2xl max-w-3xl w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl my-auto max-h-[94vh] flex flex-col"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-lg">
                  {isMr
                    ? `पूर्ण बिल एडिट करा (Bill #${editBillNumber || invoice.billNumber})`
                    : `Full Bill Editor (#${editBillNumber || invoice.billNumber})`}
                </h3>
                <p className="text-xs text-teal-200">
                  {isMr
                    ? 'टेस्ट नावे, रक्कम, रुग्ण/डॉक्टर नाव, सही व अकाउंट अपडेट पर्याय निवडा'
                    : 'Edit all fields, test names, amounts, signatory & choose Account sync mode'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFullEditModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-sm">
              {/* Patient / Header fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F3F6F8] p-3 rounded-xl border border-[#D4DEE6]">
                <div>
                  <label className="text-xs font-bold block mb-1">Bill No:</label>
                  <input
                    type="text"
                    value={editBillNumber}
                    onChange={(e) => setEditBillNumber(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Bill Date:</label>
                  <DateInputDMY
                    value={editBillDate}
                    onChange={setEditBillDate}
                    language={language}
                    compact={true}
                    className="w-full font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Patient ID (PID):</label>
                  <input
                    type="text"
                    value={editPatientId}
                    onChange={(e) => setEditPatientId(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Patient Name:</label>
                  <input
                    type="text"
                    value={editPatientName}
                    onChange={(e) => setEditPatientName(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Age / Sex:</label>
                  <input
                    type="text"
                    value={editAgeSexText}
                    onChange={(e) => setEditAgeSexText(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold block mb-1">Ref. Doctor:</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={editDoctorName}
                      disabled={editHideDoctor}
                      onChange={(e) => setEditDoctorName(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-bold disabled:bg-slate-100"
                    />
                    <label className="flex items-center gap-1 text-xs font-bold shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editHideDoctor}
                        onChange={(e) => setEditHideDoctor(e.target.checked)}
                        className="w-4 h-4 accent-[#0F766E]"
                      />
                      <span>Hide</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Editable Test Rows */}
              <div className="border border-[#D4DEE6] rounded-xl overflow-hidden">
                <div className="bg-[#17324D] text-white px-3 py-2 flex items-center justify-between">
                  <span className="font-bold text-xs sm:text-sm">
                    {isMr ? 'चाचण्या व रक्कम (Test Names & Amounts)' : 'Bill Item Rows'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [
                        ...editRows,
                        { srNo: editRows.length + 1, name: '', rate: 0, qty: 1, amount: 0 },
                      ];
                      setEditRows(next);
                    }}
                    className="px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isMr ? 'टेस्ट जोडा' : 'Add Row'}</span>
                  </button>
                </div>
                <div className="divide-y divide-[#E9EEF2] max-h-52 overflow-y-auto p-2 space-y-1.5">
                  {editRows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2 pt-1.5 first:pt-0">
                      <span className="w-7 text-center font-mono font-bold text-xs text-[#4B5563]">
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        value={row.name}
                        placeholder="Test Name"
                        onChange={(e) => {
                          const next = editRows.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item
                          );
                          setEditRows(next);
                        }}
                        className="flex-1 min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-sm font-semibold"
                      />
                      <input
                        type="number"
                        min={0}
                        value={row.amount}
                        onChange={(e) => {
                          const amt = Number(e.target.value) || 0;
                          const next = editRows.map((item, i) =>
                            i === idx ? { ...item, rate: amt, amount: amt } : item
                          );
                          setEditRows(next);
                          recalcEditTotals(
                            next,
                            editDiscount,
                            editConcession,
                            editGst,
                            editPaid,
                            editWordsTouched
                          );
                        }}
                        className="w-28 min-h-[36px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg text-sm font-mono font-bold text-right"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editRows
                            .filter((_, i) => i !== idx)
                            .map((item, i) => ({ ...item, srNo: i + 1 }));
                          setEditRows(next);
                          recalcEditTotals(
                            next,
                            editDiscount,
                            editConcession,
                            editGst,
                            editPaid,
                            editWordsTouched
                          );
                        }}
                        className="p-1.5 text-[#B91C1C] hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Remove row"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial Totals */}
              <div className="bg-[#F3F6F8] p-3 rounded-xl border border-[#D4DEE6] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs uppercase text-[#17324D]">
                    {isMr ? 'बिल रक्कम तपशील (कमी-जास्त करता येतील)' : 'Bill Amounts (Editable)'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      recalcEditTotals(
                        editRows,
                        editDiscount,
                        editConcession,
                        editGst,
                        editPaid,
                        false
                      )
                    }
                    className="px-2.5 py-1 bg-white border border-[#CBD5E1] hover:bg-slate-100 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    {isMr ? 'टेस्टवरून एकूण मोजा (Auto-Calc)' : 'Auto-Calc Totals'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="text-xs font-bold block mb-1">Gross Total (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editGross}
                      onChange={(e) => setEditGross(Number(e.target.value) || 0)}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">Discount (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editDiscount}
                      onChange={(e) => {
                        const d = Number(e.target.value) || 0;
                        setEditDiscount(d);
                        recalcEditTotals(editRows, d, editConcession, editGst, editPaid, editWordsTouched);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">Concession (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editConcession}
                      onChange={(e) => {
                        const c = Number(e.target.value) || 0;
                        setEditConcession(c);
                        recalcEditTotals(editRows, editDiscount, c, editGst, editPaid, editWordsTouched);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">GST (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editGst}
                      onChange={(e) => {
                        const g = Number(e.target.value) || 0;
                        setEditGst(g);
                        recalcEditTotals(editRows, editDiscount, editConcession, g, editPaid, editWordsTouched);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1 text-[#0F766E]">Net Payable (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editNetPayable}
                      onChange={(e) => {
                        const n = Number(e.target.value) || 0;
                        setEditNetPayable(n);
                        setEditBalance(Math.max(0, Math.round((n - editPaid) * 100) / 100));
                        if (!editWordsTouched) setEditAmountInWords(convertNumberToWordsEnglish(n));
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border-2 border-[#0F766E] rounded-lg font-mono font-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1 text-[#166534]">Paid Amount (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editPaid}
                      onChange={(e) => {
                        const p = Number(e.target.value) || 0;
                        setEditPaid(p);
                        setEditBalance(Math.max(0, Math.round((editNetPayable - p) * 100) / 100));
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1 text-[#B91C1C]">Balance Due (₹):</label>
                    <input
                      type="number"
                      min={0}
                      value={editBalance}
                      onChange={(e) => setEditBalance(Number(e.target.value) || 0)}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">Payment Mode:</label>
                    <select
                      value={editPaymentMode}
                      onChange={(e) => setEditPaymentMode(e.target.value)}
                      className="w-full min-h-[38px] px-2 py-1 bg-white border border-[#CBD5E1] rounded-lg font-bold"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Google Pay">Google Pay</option>
                      <option value="PhonePe">PhonePe</option>
                      <option value="Paytm">Paytm</option>
                      <option value="UPI ID / QR">UPI ID / QR</option>
                      <option value="Card">Card</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold block mb-1">Amount in Words:</label>
                    <input
                      type="text"
                      value={editAmountInWords}
                      onChange={(e) => {
                        setEditWordsTouched(true);
                        setEditAmountInWords(e.target.value);
                      }}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-semibold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">
                      {isMr ? 'सही अधिकारी नाव (Authorized Signatory Name):' : 'Authorized Signatory Name:'}
                    </label>
                    <input
                      type="text"
                      value={editSignatoryName}
                      onChange={(e) => setEditSignatoryName(e.target.value)}
                      placeholder="e.g. Pravin Pawar (DMLT)"
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold block mb-1">Terms:</label>
                    <input
                      type="text"
                      value={editTermsText}
                      onChange={(e) => setEditTermsText(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">
                      {isMr ? 'बदलाचे कारण (Edit Note):' : 'Edit Reason:'}
                    </label>
                    <input
                      type="text"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      className="w-full min-h-[38px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Account Update Decision Radio Cards */}
              <div className="border-2 border-[#17324D] rounded-xl p-3 bg-[#EFF6FF]/60 space-y-2">
                <div className="font-black text-sm text-[#17324D]">
                  {isMr
                    ? 'अकाउंट अपडेट निर्णय: हे एडिट केलेले बिल अकाउंटमध्ये अपडेट करायचे का?'
                    : 'Account Sync Choice: Should this edit update Accounts & Reports?'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label
                    className={`p-3 rounded-xl border-2 cursor-pointer transition ${
                      editAccountSyncMode === 'print-only'
                        ? 'border-[#0F766E] bg-white shadow-xs'
                        : 'border-[#CBD5E1] bg-white/60'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="accountSyncChoice"
                        checked={editAccountSyncMode === 'print-only'}
                        onChange={() => setEditAccountSyncMode('print-only')}
                        className="mt-1 w-4 h-4 accent-[#0F766E]"
                      />
                      <div>
                        <div className="font-black text-[#17324D] text-sm">
                          {isMr
                            ? 'नाही — फक्त बिल प्रिंट व सेव्ह करा (अकाउंट वेगळे ठेवा)'
                            : 'NO — Print & Save Bill Copy Only (Do NOT Update Accounts)'}
                        </div>
                        <div className="text-xs text-[#4B5563] mt-0.5">
                          {isMr
                            ? 'मुख्य डे-बुक व अकाउंट रक्कमेवर कोणताही परिणाम होणार नाही.'
                            : 'Only updates this bill print/PDF/Word copy without changing Accounts.'}
                        </div>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`p-3 rounded-xl border-2 cursor-pointer transition ${
                      editAccountSyncMode === 'update-accounts'
                        ? 'border-[#1D4ED8] bg-white shadow-xs'
                        : 'border-[#CBD5E1] bg-white/60'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="accountSyncChoice"
                        checked={editAccountSyncMode === 'update-accounts'}
                        onChange={() => setEditAccountSyncMode('update-accounts')}
                        className="mt-1 w-4 h-4 accent-[#1D4ED8]"
                      />
                      <div>
                        <div className="font-black text-[#1D4ED8] text-sm">
                          {isMr
                            ? 'होय — अकाउंट डे-बुक व रिपोर्टमध्ये अपडेट करा'
                            : 'YES — Update Accounts DayBook & Patient Report'}
                        </div>
                        <div className="text-xs text-[#4B5563] mt-0.5">
                          {isMr
                            ? 'बिलातील नवीन रक्कम मुख्य हिशोबात व डॅशबोर्डवर अपडेट होईल.'
                            : 'Syncs new bill items and amounts into Accounts & Reports.'}
                        </div>
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[#E9EEF2] bg-[#F3F6F8] flex justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowFullEditModal(false)}
                className="min-h-[42px] px-4 py-2 bg-white border border-[#CBD5E1] rounded-xl font-bold cursor-pointer"
              >
                {isMr ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl font-black cursor-pointer"
              >
                {editAccountSyncMode === 'print-only'
                  ? isMr
                    ? 'प्रिंट-ओन्ली बिल सेव्ह करा'
                    : 'Save Print-Only Bill'
                  : isMr
                  ? 'बिल आणि अकाउंट्स अपडेट करा'
                  : 'Save & Update Accounts'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. Bad Debt Write-Off Modal */}
      {showBadDebtModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBadDebtSubmit}
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {isMr ? 'बाकी पैसे माफ / नुकसान नोंद' : 'Bad Debt Write-Off (Owner Approval)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowBadDebtModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
                title={isMr ? 'बंद करा' : 'Close'}
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs sm:text-sm font-semibold text-[#78350F] leading-snug">
                {isMr
                  ? 'पेशंटचे बाकी पैसे कधीच मिळणार नसतील (नुकसान / माफ करायचे असतील) तरच येथे नोंद करा. पैसे नंतर मिळणार असतील तर रद्द करा दाबा आणि पैसे आल्यावर हप्ता जमा मधून नोंदवा.'
                  : 'Use only if this unpaid balance will never be recovered (approved loss). If the patient will pay later, click Cancel and collect payment via Pay.'}
              </div>
              <div className="p-3 bg-[#EFF6FF] border border-blue-300 rounded-xl font-bold text-[#1D4ED8] text-base">
                {isMr ? `माफ करायची बाकी रक्कम: ₹${balanceDue}` : `Pending Uncollected Balance: ₹${balanceDue}`}
              </div>
              {badDebtError && (
                <div className="p-3 bg-[#FEE2E2] border border-red-300 text-[#B91C1C] rounded-xl font-bold text-sm">
                  {badDebtError}
                </div>
              )}
              <div>
                <label className="text-[15px] font-bold block mb-1.5">
                  {isMr ? 'मंजूर करणाऱ्या मालकाचे नाव: *' : 'Owner Approval Name: *'}
                </label>
                <input
                  type="text"
                  required
                  value={badDebtApprovedBy}
                  onChange={(e) => setBadDebtApprovedBy(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base"
                />
              </div>
              <div>
                <label className="text-[15px] font-bold block mb-1.5">
                  {isMr ? 'रक्कम माफ करण्याचे कारण: *' : 'Write-Off Reason: *'}
                </label>
                <input
                  type="text"
                  required
                  value={badDebtReason}
                  onChange={(e) => setBadDebtReason(e.target.value)}
                  placeholder={
                    isMr
                      ? 'उदा. पेशंटकडून पैसे वसूल होणार नाहीत / मालकाने माफ केले'
                      : 'e.g. Patient unrecoverable after follow-up'
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowBadDebtModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  {isMr ? 'रद्द करा' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  {isMr ? 'माफ / नुकसान मंजूर करा' : 'Approve Write-Off'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 4. WhatsApp Share & Delivery Log Modal */}
      {showWhatsAppModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSendWhatsApp}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg">Send Exact Bill via WhatsApp</h3>
              <button
                type="button"
                onClick={() => setShowWhatsAppModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-[15px] font-bold block mb-1.5">
                  Recipient WhatsApp Mobile: *
                </label>
                <input
                  type="text"
                  required
                  value={waMobile}
                  onChange={(e) => setWaMobile(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base font-mono font-bold"
                />
              </div>
              <pre className="max-h-44 overflow-y-auto p-3 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-xs whitespace-pre-wrap font-mono text-[#17324D]">
                {waSummaryText}
              </pre>
              <div className="bg-[#DCFCE7] p-3 rounded-xl border border-emerald-300 space-y-2.5">
                <div className="text-xs font-bold text-[#166534]">
                  {isMr
                    ? 'हवा असलेला पर्याय एकेक करून निवडा (फक्त मेसेज / PDF / Word):'
                    : 'Choose one option at a time:'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      openDirectWhatsApp(waHref);
                    }}
                    className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 bg-[#166534] hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold text-center"
                  >
                    {isMr ? 'फक्त मेसेज ↗' : 'Text Only ↗'}
                  </a>
                  <button
                    type="button"
                    disabled={isExportingBill}
                    onClick={() => handleShareBillPdfWhatsApp(false)}
                    className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isMr ? 'PDF पाठवा' : 'Send PDF'}
                  </button>
                  <button
                    type="button"
                    disabled={isExportingBill}
                    onClick={() => handleShareBillDocxWhatsApp(false)}
                    className="min-h-[40px] inline-flex items-center justify-center px-3 py-2 bg-[#0369A1] hover:bg-sky-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isMr ? 'Word पाठवा' : 'Send Word'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={isExportingBill}
                    onClick={handlePreviewBillPdf}
                    className="min-h-[36px] px-3 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-lg text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isMr ? 'PDF पहा (डाउनलोडशिवाय)' : 'View PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await safeCopyText(waSummaryText);
                      setWaCopied(true);
                      setTimeout(() => setWaCopied(false), 2000);
                    }}
                    className="min-h-[36px] px-3 py-1.5 bg-white border border-emerald-400 text-[#166534] rounded-lg text-xs font-bold cursor-pointer"
                  >
                    {waCopied ? '✓ Copied!' : isMr ? 'बिल मजकूर कॉपी करा' : 'Copy Exact Bill'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBillPdf}
                    className="min-h-[36px] px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Bill PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadBillDocx}
                    className="min-h-[36px] px-3 py-1.5 bg-[#0369A1] hover:bg-sky-800 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Word (.docx)
                  </button>
                  <button
                    type="button"
                    disabled={isExportingBill}
                    onClick={() => handleShareBillPdfWhatsApp(true)}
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
              <PdfPreviewModal
                blob={billPreviewPdfState?.blob || null}
                filename={billPreviewPdfState?.filename || 'bill.pdf'}
                title={isMr ? 'बिल PDF प्रीव्ह्यू' : 'Bill PDF Preview'}
                isMr={isMr}
                onClose={() => setBillPreviewPdfState(null)}
              />
              <label className="min-h-[42px] flex items-center gap-2.5 text-[15px] font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={waConfirmed}
                  onChange={(e) => setWaConfirmed(e.target.checked)}
                  className="w-5 h-5 accent-[#0F766E]"
                />
                <span>
                  {isMr
                    ? 'रुग्णाचा क्रमांक तपासला (Confirmed)'
                    : 'Recipient Confirmed & Log Delivery History'}
                </span>
              </label>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowWhatsAppModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Log WhatsApp Delivery
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 5. Enhanced Cancel & Refund Modal */}
      {showCancelModal && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCancelInvoiceSubmit}
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden text-[#263746] border border-red-300 shadow-2xl"
          >
            <div className="bg-[#B91C1C] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg flex items-center gap-2">
                <Ban className="w-5 h-5" />
                <span>{isMr ? 'चाचणी रद्द व रिफंड हिशोब' : 'Test Cancellation & Refund'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="min-h-[38px] px-3 py-1 bg-red-900 rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F3F6F8] p-3 rounded-xl border border-[#D4DEE6]">
                <div>
                  <label className="text-sm font-bold block mb-1">Completed Test (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={completedCharges}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setCompletedCharges(v);
                      setRefundAmount(Math.max(0, totalPaid - v - actualExpenses));
                    }}
                    className="w-full min-h-[42px] px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg text-base font-mono font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold block mb-1">Expenses (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={actualExpenses}
                    onChange={(e) => {
                      const v = Number(e.target.value) || 0;
                      setActualExpenses(v);
                      setRefundAmount(Math.max(0, totalPaid - completedCharges - v));
                    }}
                    className="w-full min-h-[42px] px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg text-base font-mono font-bold bg-white"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold block mb-1">Dr Comm Adj (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={docCommAdj}
                    onChange={(e) => setDocCommAdj(Number(e.target.value) || 0)}
                    className="w-full min-h-[42px] px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg text-base font-mono font-bold bg-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[15px] font-bold block mb-1">
                    Remaining Refund (₹):
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={totalPaid}
                    value={refundAmount}
                    onChange={(e) =>
                      setRefundAmount(e.target.value ? Number(e.target.value) : '')
                    }
                    className="w-full min-h-[44px] px-3 py-2 border border-red-300 rounded-xl text-base font-mono font-black text-[#B91C1C]"
                  />
                </div>
                <div>
                  <label className="text-[15px] font-bold block mb-1">Refund Method:</label>
                  <select
                    value={refundMethod}
                    onChange={(e) => setRefundMethod(e.target.value as 'Cash' | 'Online')}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base font-bold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Online">Online (UPI)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[15px] font-bold block mb-1">Recipient Name:</label>
                  <input
                    type="text"
                    value={refundRecipient}
                    onChange={(e) => setRefundRecipient(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base"
                  />
                </div>
                <div>
                  <label className="text-[15px] font-bold block mb-1">Txn Ref (Optional):</label>
                  <input
                    type="text"
                    value={refundRef}
                    onChange={(e) => setRefundRef(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-[15px] font-bold block mb-1">
                  Cancellation Reason: *
                </label>
                <input
                  type="text"
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g. Patient cancelled remaining tests"
                  className="w-full min-h-[44px] px-3 py-2 border border-red-300 rounded-xl text-base"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Confirm Cancellation & Refund
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* PRINTABLE SHEET: PAYMENT RECEIPT, REFUND VOUCHER, OR OFFICIAL BILL */}
      {activeReceiptToPrint ? (
        <div
          className="invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 border border-[#D4DEE6] print:border-none relative flex flex-col box-border overflow-hidden max-w-full"
          style={{
            width: `${billAutoScale.widthMm}mm`,
            minHeight: billPageSetup.autoHeight ? undefined : `${billAutoScale.heightMm}mm`,
            paddingTop: `${billPageSetup.marginTopMm}mm`,
            paddingRight: `${billPageSetup.marginRightMm}mm`,
            paddingBottom: `${billPageSetup.marginBottomMm}mm`,
            paddingLeft: `${billPageSetup.marginLeftMm}mm`,
            fontSize: `${billAutoScale.effectiveFontPt}pt`,
            lineHeight: billAutoScale.lineHeight,
            backgroundColor: '#FFFFFF',
            color: '#000000',
            fontFamily: resolvePdfCssFontStack(
              billPageSetup.fontFamily || billPageSettings.fontFamily
            ),
          }}
        >
          <style>{`
            @media print {
              @page {
                size: ${billAutoScale.widthMm}mm ${
            billPageSetup.autoHeight ? 'auto' : `${billAutoScale.heightMm}mm`
          };
                margin: 0mm;
              }
              .invoice-print-container {
                width: ${billAutoScale.widthMm}mm !important;
                max-width: ${billAutoScale.widthMm}mm !important;
                box-sizing: border-box !important;
                zoom: 1 !important;
                transform: none !important;
                margin: 0 !important;
                box-shadow: none !important;
                border: none !important;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
              }
            }
          `}</style>
          {(activeReceiptToPrint.receiptReprintCount || 0) > 0 && (
            <div className="border-2 border-black text-black px-2.5 py-0.5 text-[0.82em] font-black tracking-widest uppercase inline-block self-start mb-1.5">
              DUPLICATE COPY
            </div>
          )}
          <div className="border-b-2 border-black pb-2 mb-2 flex justify-between items-start gap-2">
            <div className="min-w-0 flex-1">
              <h1 className="text-[1.45em] font-black uppercase text-black leading-tight">{settings.labName}</h1>
              <p className="text-[0.82em] text-[#111827] leading-snug">
                {settings.address} • Tel: {settings.phone}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[0.82em] font-black uppercase border border-black px-2 py-0.5 bg-slate-100 text-black whitespace-nowrap">
                PAYMENT RECEIPT
              </div>
              <div className="font-mono font-bold text-[0.85em] mt-1 text-black whitespace-nowrap">
                {activeReceiptToPrint.receiptNumber || 'RCPT-001'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 py-2 border-b border-black mb-2 text-[0.9em]">
            <div>
              <span className="text-[#111827] font-semibold">Patient Name: </span>
              <strong>{invoice.patientName}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Patient ID: </span>
              <strong className="font-mono">#{invoice.patientId}</strong>
              {effUhid && (
                <>
                  <span className="text-[#64748B] mx-1">|</span>
                  <span className="text-[#111827] font-semibold">UHID: </span>
                  <strong className="font-mono">{effUhid}</strong>
                </>
              )}
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Bill Number: </span>
              <strong className="font-mono">{invoice.billNumber}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Payment Date: </span>
              <strong className="font-mono">{activeReceiptToPrint.paymentDate}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Payment Method: </span>
              <strong>{activeReceiptToPrint.paymentMode}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Transaction Ref: </span>
              <strong className="font-mono">{activeReceiptToPrint.transactionId || '-'}</strong>
            </div>
          </div>

          <div className="p-2.5 bg-slate-50 border-2 border-black rounded mb-2 flex justify-between items-center gap-2">
            <div>
              <div className="text-[0.82em] uppercase font-bold text-[#111827]">Amount Received</div>
              <div className="font-bold text-[0.9em] text-black">
                {convertNumberToWordsEnglish(activeReceiptToPrint.amount)}
              </div>
            </div>
            <div className="text-[1.5em] font-black font-mono text-black whitespace-nowrap">
              Rs. {activeReceiptToPrint.amount}
            </div>
          </div>

          <div className="flex justify-between items-end gap-2 text-[0.88em] pt-2 border-t border-black text-black mt-auto">
            <div>
              Bill Net Payable: <strong>Rs. {netPayable}</strong> • Balance Remaining:{' '}
              <strong>Rs. {balanceDue}</strong>
            </div>
            {billPageSetup.showSignature !== false && (
              <div className="text-center shrink-0">
                {billPageSetup.showSignatureImage && billPageSetup.signatureImageDataUrl ? (
                  <img
                    src={billPageSetup.signatureImageDataUrl}
                    alt="Signature / Stamp"
                    className="mx-auto block object-contain bg-white mb-1"
                    style={{
                      height: `${Math.max(6, Math.min(32, billPageSetup.signatureImageHeightMm || 14))}mm`,
                      maxWidth: '42mm',
                    }}
                  />
                ) : billPageSetup.leaveBlankSignatureSpace ? (
                  <div style={{ height: `${billAutoScale.signatureSpaceMm}mm` }} aria-hidden="true" />
                ) : null}
                <div className="font-black border-t border-black pt-0.5 px-2">
                  {billPageSetup.signatoryLabel || 'Authorized Signatory'}
                </div>
                {effSignatory && <div className="text-[0.85em]">{effSignatory}</div>}
              </div>
            )}
          </div>
        </div>
      ) : activeRefundToPrint ? (
        <div
          className="invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 border border-[#D4DEE6] print:border-none w-[148mm] max-w-[210mm] p-6 text-[10.5pt] relative break-inside-avoid"
          style={{
            backgroundColor: '#FFFFFF',
            color: '#000000',
            fontFamily: '"Noto Sans Devanagari", "Mukta", "Noto Sans", "Nirmala UI", sans-serif',
          }}
        >
          <div className="border-b-2 border-black pb-2.5 mb-3 flex justify-between items-start">
            <div>
              <h1 className="text-[16pt] font-black uppercase text-black">{settings.labName}</h1>
              <p className="text-[10pt] text-[#111827]">
                {settings.address} • Tel: {settings.phone}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[10.5pt] font-black uppercase border border-black px-2.5 py-0.5 bg-slate-100 text-black">
                REFUND VOUCHER
              </div>
              <div className="font-mono font-bold text-[10.5pt] mt-1 text-black">
                {activeRefundToPrint.refundReceiptNumber || 'RFD-001'}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 py-2.5 border-b border-black mb-3 text-[10.5pt]">
            <div>
              <span className="text-[#111827] font-semibold">Patient Name: </span>
              <strong>{invoice.patientName}</strong> (#{invoice.patientId})
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Bill Number: </span>
              <strong className="font-mono">{invoice.billNumber}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Refund Date: </span>
              <strong className="font-mono">{activeRefundToPrint.refundDate}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Refund Method: </span>
              <strong>{activeRefundToPrint.paymentMode}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Recipient: </span>
              <strong>{activeRefundToPrint.recipient || invoice.patientName}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Reference: </span>
              <strong className="font-mono">{activeRefundToPrint.transactionRef || '-'}</strong>
            </div>
          </div>
          <div className="space-y-1.5 text-[10.5pt] mb-3 p-3 bg-slate-50 border border-black rounded text-black">
            <div className="flex justify-between">
              <span>Completed Test Charges Deducted:</span>
              <strong className="font-mono">
                Rs. {activeRefundToPrint.completedTestCharges || 0}
              </strong>
            </div>
            <div className="flex justify-between">
              <span>Actual Lab Expenses Deducted:</span>
              <strong className="font-mono">
                Rs. {activeRefundToPrint.actualExpensesDeducted || 0}
              </strong>
            </div>
            <div className="flex justify-between text-[12pt] font-black border-t border-black pt-1.5 mt-1.5">
              <span>Net Refunded Amount:</span>
              <span className="font-mono">Rs. {activeRefundToPrint.amount}</span>
            </div>
          </div>
          <div className="flex justify-between text-[10pt] pt-3 border-t border-black text-black">
            <div>Reason: {activeRefundToPrint.reason}</div>
            <div className="font-bold">Processed By: {activeRefundToPrint.processedBy}</div>
          </div>
        </div>
      ) : (
        /* UNIFIED AUTO-SCALING & MULTI-PAGE BILL / INVOICE SHEETS */
        (() => {
          const m = paginatedBill.isMultiPage ? paginatedBill.metrics : billAutoScale;
          const billPages = paginatedBill.pages;
          const isMultiPageBill = paginatedBill.isMultiPage;
          const borderMode = billPageSetup.borderStyle || 'solid';
          const boxBorderStyle =
            borderMode === 'none'
              ? 'none'
              : borderMode === 'minimal'
              ? `${m.borderPx}px solid #94A3B8`
              : `${m.borderPx}px solid #000000`;
          const dividerBorderStyle =
            borderMode === 'none' ? 'none' : `${Math.max(0.75, m.borderPx * 1.4)}px solid #000000`;
          const rowDividerStyle =
            borderMode === 'none' ? 'none' : `${Math.max(0.5, m.borderPx * 0.7)}px solid #CBD5E1`;
          const showHeader = billPageSetup.showLabHeader !== false;
          const showBillBox = billPageSetup.showBillBox !== false;
          const showBarcode =
            billPageSetup.showBarcode !== false && billPageSettings.showQRCode !== false;
          const showDoctor = billPageSetup.showDoctorName !== false && !effHideDoctor;
          const showPatientId = billPageSetup.showPatientId !== false;
          const showAgeSex = billPageSetup.showAgeSex !== false;
          const showWords = billPageSetup.showAmountInWords !== false;
          const showPayMode = billPageSetup.showPaymentMode !== false;
          const showPayStatus = Boolean(billPageSetup.showPaymentStatusBadge);
          const showTerms = billPageSetup.showTerms !== false;
          const showThankYou = billPageSetup.showThankYou !== false;
          const showSig = billPageSetup.showSignature !== false;
          const showPaymentQr =
            Boolean(billPageSetup.showPaymentQr) &&
            strictQrPolicy.allowQr &&
            Boolean(resolvedPaymentQr.dataUrl);
          const isQrForNetPayable = showPaymentQr && strictQrPolicy.label === 'Bill Amount';
          const isQrForBalanceDue = showPaymentQr && strictQrPolicy.label === 'Balance Due';
          const showQrStatusBox =
            Boolean(billPageSetup.showPaymentQr) && !strictQrPolicy.allowQr;
          const qrPos = billPageSetup.paymentQrPosition || 'bottom-left';
          const sigPos = billPageSetup.signatoryPosition || 'right';
          const effFontStack = resolvePdfCssFontStack(
            billPageSetup.fontFamily || billPageSettings.fontFamily
          );
          const contactParts = [
            billPageSetup.showLabAddress !== false ? settings.address : '',
            billPageSetup.showLabContact !== false && settings.phone
              ? `Tel: ${settings.phone}`
              : '',
            billPageSetup.showLabEmail && settings.email ? settings.email : '',
          ].filter(Boolean);

          const paymentStatusLabel = isCancelled
            ? 'CANCELLED'
            : balanceDue === 0
            ? 'PAID'
            : totalPaid > 0
            ? 'PARTIAL DUE'
            : 'UNPAID';

          const paymentQrCard = showPaymentQr ? (
            <div
              className="inline-flex flex-col items-center text-center bg-white shrink-0"
              style={{
                border:
                  billPageSetup.paymentQrShowBorder !== false
                    ? `${Math.max(1, m.borderPx * 1.2)}px solid ${billPal.qrBorder}`
                    : 'none',
                borderRadius: `${Math.max(2, Math.round(4 * m.scale))}px`,
                padding: `${Math.max(2, Math.round(4 * m.scale))}px`,
                maxWidth: '100%',
              }}
            >
              {(billPageSetup.paymentQrTitle || 'Scan & Pay via UPI') && (() => {
                const qrTitle = billPageSetup.paymentQrTitle || 'Scan & Pay via UPI';
                const isAsciiOnly = /^[\x00-\x7F\s•|&\-+.,/()]+$/.test(qrTitle);
                return (
                  <div
                    className={`font-black leading-tight ${isAsciiOnly ? 'uppercase' : ''}`}
                    style={{
                      fontSize: '0.72em',
                      marginBottom: `${Math.max(1, Math.round(2 * m.scale))}px`,
                      color: billPal.qrTitle,
                    }}
                  >
                    {qrTitle}
                  </div>
                );
              })()}
              <div
                className="bg-white"
                style={{
                  padding: `${Math.max(1, Math.round(1.5 * m.scale))}mm`,
                }}
              >
                <img
                  src={resolvedPaymentQr.dataUrl}
                  alt="Payment QR Code"
                  className="block object-contain bg-white"
                  style={{
                    width: `${m.qrSizeMm}mm`,
                    height: `${m.qrSizeMm}mm`,
                    imageRendering: resolvedPaymentQr.source === 'upi' ? 'pixelated' : 'auto',
                    filter:
                      resolvedPaymentQr.source === 'image' && billPageSetup.paymentQrHighContrast !== false
                        ? 'contrast(1.12)'
                        : undefined,
                  }}
                />
              </div>
              {billPageSetup.paymentQrShowAmountText !== false && (
                <div
                  className="font-black text-black leading-tight whitespace-nowrap"
                  style={{
                    fontSize: '0.78em',
                    fontWeight: 900,
                    color: '#000000',
                    letterSpacing: '0.01em',
                    marginTop: `${Math.max(1, Math.round(1.5 * m.scale))}px`,
                  }}
                >
                  Pay: Rs. {strictQrPolicy.amount} ({strictQrPolicy.label})
                </div>
              )}
              {billPageSetup.paymentQrShowPayeeName !== false &&
                (billPageSetup.paymentQrPayeeName || settings.labName) && (
                  <div
                    className="font-bold text-black leading-tight text-center"
                    style={{
                      fontSize: '0.56em',
                      maxWidth: `${Math.max(m.qrSizeMm + 24, 52)}mm`,
                      marginTop: `${Math.max(1, Math.round(1.5 * m.scale))}px`,
                      whiteSpace:
                        String(billPageSetup.paymentQrPayeeName || settings.labName || '').trim().length <= 32
                          ? 'nowrap'
                          : 'normal',
                    }}
                  >
                    {billPageSetup.paymentQrPayeeName || settings.labName}
                  </div>
                )}
              {billPageSetup.paymentQrShowUpiText !== false && billPageSetup.paymentQrUpiId && (
                <div
                  className="font-mono font-semibold text-black whitespace-nowrap leading-tight"
                  style={{ fontSize: '0.52em' }}
                >
                  {billPageSetup.paymentQrUpiId}
                </div>
              )}
              {billPageSetup.paymentQrSubtext && (
                <div
                  className="font-medium text-black whitespace-nowrap leading-tight"
                  style={{ fontSize: '0.48em' }}
                >
                  {billPageSetup.paymentQrSubtext}
                </div>
              )}
            </div>
          ) : showQrStatusBox && strictQrPolicy.blockedReason === 'paid' ? (
            <div
              className="inline-flex flex-col items-center text-center bg-slate-50 text-black shrink-0"
              style={{
                border: `${Math.max(1, m.borderPx)}px solid #000000`,
                borderRadius: `${Math.max(2, Math.round(4 * m.scale))}px`,
                padding: `${Math.max(2, Math.round(4 * m.scale))}px ${Math.max(4, Math.round(7 * m.scale))}px`,
              }}
            >
              <div className="font-black uppercase leading-tight" style={{ fontSize: '0.72em' }}>
                PAID • Rs. 0 Due
              </div>
            </div>
          ) : showQrStatusBox && strictQrPolicy.blockedReason === 'partial' ? (
            <div
              className="inline-flex flex-col items-center text-center bg-slate-50 text-black shrink-0"
              style={{
                border: `${Math.max(1, m.borderPx)}px solid #000000`,
                borderRadius: `${Math.max(2, Math.round(4 * m.scale))}px`,
                padding: `${Math.max(2, Math.round(4 * m.scale))}px ${Math.max(4, Math.round(7 * m.scale))}px`,
                maxWidth: `${Math.max(m.qrSizeMm + 12, 34)}mm`,
              }}
            >
              <div className="font-black uppercase leading-tight" style={{ fontSize: '0.68em' }}>
                PARTIAL • Bal Rs. {balanceDue}
              </div>
              <div className="font-semibold text-[#111827] leading-tight" style={{ fontSize: '0.6em' }}>
                QR disabled for partial due
              </div>
            </div>
          ) : showQrStatusBox && strictQrPolicy.blockedReason === 'mismatch' ? (
            <div
              className="no-print inline-flex flex-col items-center text-center bg-red-50 text-red-700 border border-red-400 rounded shrink-0"
              style={{
                padding: `${Math.max(2, Math.round(4 * m.scale))}px ${Math.max(4, Math.round(7 * m.scale))}px`,
                fontSize: '0.68em',
                maxWidth: `${Math.max(m.qrSizeMm + 12, 34)}mm`,
              }}
            >
              <div className="font-black leading-tight">
                {isMr ? '⚠️ रक्कम तफावत — QR बंद केला आहे' : '⚠️ Amount Mismatch — QR Blocked'}
              </div>
            </div>
          ) : null;

          const signatureBlock = showSig ? (
            <div
              className="text-center shrink-0 flex flex-col items-center"
              style={{
                minWidth: `${m.signatureMinWidthPx}px`,
              }}
            >
              {billPageSetup.showSignatureImage && billPageSetup.signatureImageDataUrl ? (
                <img
                  src={billPageSetup.signatureImageDataUrl}
                  alt="Signature / Stamp"
                  className="block object-contain bg-white"
                  style={{
                    height: `${Math.max(
                      6,
                      Math.min(32, billPageSetup.signatureImageHeightMm || 14)
                    ) * Math.max(0.55, m.scale)}mm`,
                    maxWidth: `${Math.max(24, m.signatureMinWidthPx * 0.35)}mm`,
                    marginBottom: `${Math.max(1, Math.round(1.5 * m.scale))}px`,
                  }}
                />
              ) : (
                <div style={{ height: `${Math.max(m.signatureSpaceMm || 0, 18)}mm` }} aria-hidden="true" />
              )}
              <div
                className="w-full font-black text-black leading-tight"
                style={{
                  borderTop: borderMode === 'none' ? 'none' : `${m.borderPx}px solid #000000`,
                  paddingTop: `${Math.max(1.5, Math.round(2 * m.scale))}px`,
                  fontSize: '0.88em',
                }}
              >
                {billPageSetup.signatoryLabel || 'Authorized Signatory'}
              </div>
              {effSignatory && (
                <div className="text-[#111827] leading-tight" style={{ fontSize: '0.8em' }}>
                  {effSignatory}
                </div>
              )}
            </div>
          ) : null;

          const thankYouBlock = showThankYou ? (
            <div
              className="text-[#111827] font-semibold leading-tight break-words max-w-full"
              style={{ fontSize: '0.8em' }}
            >
              {billPageSetup.thankYouText || 'Thank you for visiting!'}
            </div>
          ) : null;

          return (
            <div className="space-y-6 print:space-y-0">
              <style>{`
                @media print {
                  @page {
                    size: ${m.widthMm}mm ${
                billPageSetup.autoHeight ? 'auto' : `${m.heightMm}mm`
              };
                    margin: 0mm;
                  }
                  .invoice-print-container {
                    width: ${m.widthMm}mm !important;
                    max-width: 100% !important;
                    ${
                      billPageSetup.autoHeight
                        ? 'height: auto !important; max-height: none !important; overflow: visible !important;'
                        : `height: auto !important; min-height: ${Math.max(40, m.heightMm - 4)}mm !important; max-height: ${Math.max(40, m.heightMm - 2)}mm !important; overflow: visible !important;`
                    }
                    display: flex !important;
                    flex-direction: column !important;
                    box-sizing: border-box !important;
                    zoom: 1 !important;
                    transform: none !important;
                    margin: 0 !important;
                    box-shadow: none !important;
                    border: none !important;
                    page-break-after: always !important;
                    break-after: page !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                  }
                  .invoice-print-container.invoice-print-last {
                    page-break-after: auto !important;
                    break-after: auto !important;
                  }
                }
              `}</style>

              {billPages.map((pg) => (
                <div key={pg.pageNumber} className="w-full">
                  {isMultiPageBill && (
                    <div className="no-print max-w-full mx-auto mb-1.5 flex items-center justify-between text-xs font-bold text-[#17324D] px-1" style={{ width: `${m.widthMm}mm` }}>
                      <span>
                        {isMr
                          ? `बिल पान ${pg.pageNumber} / ${pg.totalPages} ${pg.isFirstPage ? '(मुख्य पान)' : pg.isLastPage ? '(अंतिम पान - टोटल व QR)' : '(पुढील यादी)'}`
                          : `Bill Page ${pg.pageNumber} of ${pg.totalPages} ${pg.isFirstPage ? '(First Page)' : pg.isLastPage ? '(Final Page - Totals & QR)' : '(Continued)'}`}
                      </span>
                      <span className="font-mono text-[#0F766E]">#{effBillNumber}</span>
                    </div>
                  )}

                  <div
                    className={`invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 print:border-none relative flex flex-col box-border overflow-hidden max-w-full ${
                      pg.isLastPage ? 'invoice-print-last' : ''
                    }`}
                    style={{
                      width: `${m.widthMm}mm`,
                      minHeight: billPageSetup.autoHeight ? undefined : `${m.heightMm}mm`,
                      paddingTop: `${billPageSetup.marginTopMm}mm`,
                      paddingRight: `${billPageSetup.marginRightMm}mm`,
                      paddingBottom: `${billPageSetup.marginBottomMm}mm`,
                      paddingLeft: `${billPageSetup.marginLeftMm}mm`,
                      fontSize: `${m.effectiveFontPt}pt`,
                      lineHeight: m.lineHeight,
                      letterSpacing: billPageSettings.letterSpacingPx
                        ? `${billPageSettings.letterSpacingPx}px`
                        : undefined,
                      fontFamily: effFontStack,
                      backgroundColor: '#FFFFFF',
                      color: '#000000',
                      wordBreak: 'break-word',
                    }}
                  >
                    {billLetterhead &&
                      billLetterhead.mode !== 'default' &&
                      billLetterhead.mode !== 'preprinted' &&
                      billLetterhead.backgroundImageDataUrl && (
                        <img
                          src={billLetterhead.backgroundImageDataUrl}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full pointer-events-none select-none z-0"
                          style={{
                            objectFit: 'fill',
                            opacity: Math.max(
                              0.05,
                              Math.min(1, (billLetterhead.backgroundOpacityPct ?? 100) / 100)
                            ),
                          }}
                        />
                      )}
                    {billLetterhead?.watermark?.enabled &&
                      ((billLetterhead.watermark.type === 'logo' && billLetterhead.logoDataUrl) ||
                        (billLetterhead.watermark.type === 'text' &&
                          (billLetterhead.watermark.text || settings.labName).trim())) && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
                        >
                          <div
                            style={{
                              transform: `rotate(${billLetterhead.watermark.angleDeg ?? -35}deg)`,
                              opacity: Math.max(
                                0.03,
                                Math.min(0.3, (billLetterhead.watermark.opacityPct ?? 10) / 100)
                              ),
                            }}
                          >
                            {billLetterhead.watermark.type === 'logo' && billLetterhead.logoDataUrl ? (
                              <img
                                src={billLetterhead.logoDataUrl}
                                alt=""
                                style={{
                                  width: `${Math.max(20, Math.min(110, billLetterhead.watermark.sizePct ?? 55)) * 1.1}mm`,
                                  height: 'auto',
                                  objectFit: 'contain',
                                }}
                              />
                            ) : (
                              <div
                                className="font-black uppercase tracking-widest text-slate-900 whitespace-nowrap"
                                style={{
                                  fontSize: `${Math.max(12, Math.round((billLetterhead.watermark.sizePct ?? 55) * 0.52))}pt`,
                                }}
                              >
                                {(billLetterhead.watermark.text || settings.labName).trim()}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    {isCancelled && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10">
                        <div
                          className="text-[#B91C1C] font-black uppercase tracking-widest transform -rotate-12 opacity-25"
                          style={{
                            border: `${Math.max(2, Math.round(4 * m.scale))}px solid #B91C1C`,
                            padding: `${Math.round(8 * m.scale)}px ${Math.round(24 * m.scale)}px`,
                            fontSize: '2.8em',
                            borderRadius: `${Math.round(10 * m.scale)}px`,
                          }}
                        >
                          CANCELLED
                        </div>
                      </div>
                    )}

              {printDuplicateBill && (
                <div
                  className="self-start inline-block font-black uppercase tracking-widest text-black border border-black bg-white"
                  style={{
                    fontSize: '0.72em',
                    padding: `${Math.max(1, Math.round(1.5 * m.scale))}px ${Math.max(4, Math.round(7 * m.scale))}px`,
                    marginBottom: `${Math.max(2, Math.round(3 * m.scale))}px`,
                  }}
                >
                  DUPLICATE COPY
                </div>
              )}

              {/* 1. FULL HEADER (Page 1) OR COMPACT CONTINUATION HEADER (Page 2+) */}
              {!pg.isFirstPage ? (
                <div style={{ marginBottom: `${m.sectionGapPx}px` }}>
                  {!showHeader && m.headerReserveMm > 0 && (
                    <div style={{ height: `${Math.max(4, Math.round(m.headerReserveMm * 0.45))}mm` }} aria-hidden="true" />
                  )}
                  <div
                    className="flex justify-between items-center"
                    style={{
                      borderBottom: dividerBorderStyle,
                      paddingBottom: `${Math.max(2, Math.round(4 * m.scale))}px`,
                      marginBottom: `${Math.max(2, Math.round(4 * m.scale))}px`,
                      gap: `${Math.max(3, Math.round(6 * m.scale))}px`,
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-black text-black uppercase leading-tight" style={{ fontSize: '1.08em' }}>
                        {settings.labName}
                      </div>
                      <div className="font-bold text-[#111827] uppercase tracking-wide leading-tight" style={{ fontSize: '0.72em' }}>
                        {settings.enableGst ? 'TAX BILL — CONTINUATION SHEET' : 'BILL / RECEIPT — CONTINUATION SHEET'}
                      </div>
                    </div>
                    <div className="text-right font-mono leading-tight shrink-0" style={{ fontSize: '0.74em' }}>
                      <div className="font-black text-black">Bill No: #{effBillNumber}</div>
                      <div className="text-[#111827]">
                        Date: {formatDisplayDate(effBillDate, settings.dateFormat || 'DD-MM-YYYY')}
                      </div>
                      <div className="font-bold text-black">
                        Page {pg.pageNumber} of {pg.totalPages}
                      </div>
                    </div>
                  </div>
                  <div
                    className="flex flex-wrap justify-between items-center bg-slate-50 box-border"
                    style={{
                      border: boxBorderStyle,
                      borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                      padding: `${Math.max(2, Math.round(3 * m.scale))}px ${m.boxPadPx}px`,
                      fontSize: '0.82em',
                      gap: `${Math.max(2, Math.round(4 * m.scale))}px`,
                    }}
                  >
                    <span className="truncate">
                      <span className="font-semibold text-[#111827]">Patient: </span>
                      <span className="font-bold text-black">{capitalizeProperly(effPatientName || '-')}</span>
                    </span>
                    {showPatientId && (
                      <span className="font-mono">
                        <span className="font-semibold text-[#111827]">PID: </span>
                        <span className="font-bold text-black">#{effPatientId}</span>
                        {effUhid && (
                          <>
                            <span className="text-[#64748B] mx-1">|</span>
                            <span className="font-semibold text-[#111827]">UHID: </span>
                            <span className="font-bold text-black">{effUhid}</span>
                          </>
                        )}
                      </span>
                    )}
                    {showDoctor && (
                      <span className="truncate">
                        <span className="font-semibold text-[#111827]">Ref. Dr.: </span>
                        <span className="font-bold text-black">
                          {capitalizeProperly((effDoctorName || 'Self').replace('/ स्वतः', '').trim() || 'Self')}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              ) : showHeader ? (
                <div
                  style={{
                    borderBottom: dividerBorderStyle,
                    paddingBottom: `${m.sectionGapPx}px`,
                    marginBottom: `${m.sectionGapPx}px`,
                  }}
                >
                  <div
                    className="relative z-10 flex justify-between items-start"
                    style={{ gap: `${Math.max(3, Math.round(8 * m.scale))}px` }}
                  >
                    {billLetterhead?.mode === 'preprinted' ? (
                      <div className="flex-1" style={{ height: `${Math.max(10, billLetterhead.headerImageHeightMm || 18)}mm` }} />
                    ) : billLetterhead?.mode === 'images' && billLetterhead.headerImageDataUrl ? (
                      <div className="flex-1 min-w-0 flex items-center justify-start">
                        <img
                          src={billLetterhead.headerImageDataUrl}
                          alt={settings.labName}
                          className="max-w-full block object-contain"
                          style={{ height: `${Math.max(8, Math.min(40, billLetterhead.headerImageHeightMm || 18))}mm`, width: 'auto' }}
                        />
                      </div>
                    ) : billLetterhead?.mode === 'manual' && billLetterhead.headerLines.some((l) => l.text.trim()) ? (
                      <div
                        className={`flex-1 min-w-0 flex items-center gap-2 ${
                          billLetterhead.logoPosition === 'right'
                            ? 'flex-row-reverse'
                            : billLetterhead.logoPosition === 'center'
                            ? 'flex-col text-center'
                            : 'flex-row'
                        }`}
                      >
                        {billLetterhead.logoDataUrl && (
                          <img
                            src={billLetterhead.logoDataUrl}
                            alt="Logo"
                            className="shrink-0 object-contain"
                            style={{ height: `${Math.max(5, Math.min(28, billLetterhead.logoHeightMm || 12))}mm`, width: 'auto' }}
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          {billLetterhead.headerLines
                            .filter((ln) => ln.text.trim())
                            .map((ln) => (
                              <div
                                key={ln.id}
                                style={{
                                  fontFamily: ln.fontFamily || 'Arial, sans-serif',
                                  fontSize: `${Math.max(6, (ln.fontSizePt || 9) * Math.min(1.05, m.scale))}pt`,
                                  fontWeight: ln.bold ? 800 : 400,
                                  fontStyle: ln.italic ? 'italic' : 'normal',
                                  color: effectiveBillColorMode === 'bw' && billLetterhead.colorMode !== 'color' ? '#000000' : ln.color || '#0F172A',
                                  textAlign: ln.align || 'left',
                                  lineHeight: 1.2,
                                }}
                              >
                                {ln.text}
                              </div>
                            ))}
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`min-w-0 flex-1 flex items-center gap-2 ${
                          billLetterhead?.logoPosition === 'right' ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        {billLetterhead?.logoDataUrl && (
                          <img
                            src={billLetterhead.logoDataUrl}
                            alt="Logo"
                            className="shrink-0 object-contain"
                            style={{ height: `${Math.max(5, Math.min(28, billLetterhead.logoHeightMm || 12))}mm`, width: 'auto' }}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h1
                            className="font-black uppercase tracking-tight leading-tight"
                            style={{ fontSize: '1.52em', color: billPal.headerTitle }}
                          >
                            {settings.labName}
                          </h1>
                          {billPageSetup.showLabTagline !== false && settings.tagline && (
                            <p
                              className="font-bold text-[#111827] leading-snug"
                              style={{ fontSize: '0.84em', marginTop: `${Math.max(1, Math.round(2 * m.scale))}px` }}
                            >
                              {settings.tagline}
                            </p>
                          )}
                          {contactParts.length > 0 && (
                            <p
                              className="text-[#111827] leading-snug"
                              style={{ fontSize: '0.82em', marginTop: `${Math.max(1, Math.round(1.5 * m.scale))}px` }}
                            >
                              {contactParts.join(' • ')}
                            </p>
                          )}
                          {billPageSetup.showRegGstin !== false && (
                            <p
                              className="text-[#111827] font-mono leading-snug"
                              style={{ fontSize: '0.78em', marginTop: `${Math.max(1, Math.round(1.5 * m.scale))}px` }}
                            >
                              Reg: {settings.regNumber || '-'}
                              {settings.enableGst && settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {(showBillBox || showBarcode) && (
                      <div
                        className="shrink-0 flex flex-col items-end"
                        style={{
                          width: `${m.billBoxWidthPct}%`,
                          gap: `${Math.max(2, Math.round(3 * m.scale))}px`,
                        }}
                      >
                        {showBillBox && (
                          <div
                            className="w-full bg-white text-right box-border overflow-hidden"
                            style={{
                              border: boxBorderStyle,
                              borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                              padding: `${Math.max(2, Math.round(3 * m.scale))}px ${Math.max(3, Math.round(5 * m.scale))}px`,
                            }}
                          >
                            <div
                              className="uppercase font-black tracking-wide text-center leading-tight"
                              style={{
                                fontSize: '0.74em',
                                borderBottom: borderMode === 'none' ? 'none' : '0.5px solid rgba(0,0,0,0.35)',
                                paddingBottom: `${Math.max(1, Math.round(1.5 * m.scale))}px`,
                                marginBottom: `${Math.max(1, Math.round(1.5 * m.scale))}px`,
                                backgroundColor: billPal.billHeaderBg,
                                color: billPal.billHeaderText,
                              }}
                            >
                              {settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'}
                            </div>
                            <div
                              className="font-black font-mono text-black leading-tight break-words"
                              style={{ fontSize: '0.68em', overflowWrap: 'anywhere' }}
                            >
                              Bill No: #{effBillNumber}
                            </div>
                            <div
                              className="text-[#111827] font-mono leading-tight break-words"
                              style={{ fontSize: '0.68em' }}
                            >
                              Date: {formatDisplayDate(effBillDate, settings.dateFormat || 'DD-MM-YYYY')}
                            </div>
                          </div>
                        )}
                        {showBarcode && (
                          <div className="max-w-full overflow-hidden">
                            <BarcodeSvg
                              value={effBillNumber || effPatientId || '1'}
                              size="standard"
                              widthPx={m.barcodeWidthPx}
                              heightPx={m.barcodeHeightPx}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Pre-printed Letterhead Reserved Header Space + Compact Bill Ref */
                <div style={{ marginBottom: `${m.sectionGapPx}px` }}>
                  {m.headerReserveMm > 0 && <div style={{ height: `${m.headerReserveMm}mm` }} aria-hidden="true" />}
                  {(showBillBox || showBarcode) && (
                    <div
                      className="flex justify-between items-center"
                      style={{
                        borderBottom: dividerBorderStyle,
                        paddingBottom: `${Math.max(2, Math.round(4 * m.scale))}px`,
                        gap: `${Math.max(3, Math.round(6 * m.scale))}px`,
                      }}
                    >
                      <div className="font-black uppercase text-black" style={{ fontSize: '0.92em' }}>
                        {settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'}
                      </div>
                      <div className="flex items-center" style={{ gap: `${Math.max(3, Math.round(8 * m.scale))}px` }}>
                        {showBillBox && (
                          <div className="font-mono font-bold text-black text-right" style={{ fontSize: '0.88em' }}>
                            #{effBillNumber} • {formatDisplayDate(effBillDate, settings.dateFormat || 'DD-MM-YYYY')}
                          </div>
                        )}
                        {showBarcode && (
                          <BarcodeSvg
                            value={effBillNumber || effPatientId || '1'}
                            size="standard"
                            widthPx={Math.round(m.barcodeWidthPx * 0.85)}
                            heightPx={Math.max(12, Math.round(m.barcodeHeightPx * 0.85))}
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. UNIFIED 2-COLUMN PATIENT & DOCTOR BOX (Wider 64% left column for full name + Dr degree, NO middle line, crisp left-aligned right stack) */}
              {pg.isFirstPage && (
              <div
                className="grid break-inside-avoid overflow-hidden"
                style={{
                  gridTemplateColumns: '58% 42%',
                  border: boxBorderStyle,
                  borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                  marginBottom: `${m.sectionGapPx}px`,
                  fontSize: '0.92em',
                }}
              >
                <div
                  className="min-w-0"
                  style={{
                    padding: `${m.boxPadPx * 0.72}px ${Math.max(4, Math.round(m.boxPadPx * 0.8))}px ${m.boxPadPx * 0.72}px ${m.boxPadPx}px`,
                  }}
                >
                  <div className="leading-snug break-words">
                    <span className="text-[#111827] font-semibold">Patient: </span>
                    <span className="font-bold text-black">
                      {capitalizeProperly(effPatientName || '-')}
                    </span>
                  </div>
                  {showDoctor && (
                    <div className="leading-snug break-words" style={{ marginTop: `${Math.max(1, Math.round(2 * m.scale))}px` }}>
                      <span className="text-[#111827] font-semibold">Ref. Doctor: </span>
                      <span className="font-bold text-black">
                        {capitalizeProperly(
                          (effDoctorName || 'Self').replace('/ स्वतः', '').trim() || 'Self'
                        )}
                      </span>
                    </div>
                  )}
                </div>

                <div
                  className="min-w-0 text-left"
                  style={{
                    padding: `${m.boxPadPx * 0.72}px ${m.boxPadPx}px ${m.boxPadPx * 0.72}px ${Math.max(6, Math.round(m.boxPadPx * 1.1))}px`,
                  }}
                >
                  {showPatientId && (
                    <div className="leading-snug whitespace-nowrap">
                      <span className="text-[#111827] font-semibold">Patient ID: </span>
                      <span className="font-mono font-bold text-black">#{effPatientId}</span>
                      {effUhid && (
                        <>
                          <span className="text-[#64748B] mx-1">|</span>
                          <span className="text-[#111827] font-semibold">UHID: </span>
                          <span className="font-mono font-bold text-black">{effUhid}</span>
                        </>
                      )}
                    </div>
                  )}
                  {showAgeSex && (
                    <div className="leading-snug whitespace-nowrap" style={{ marginTop: `${Math.max(1, Math.round(2 * m.scale))}px` }}>
                      <span className="text-[#111827] font-semibold">Age / Sex: </span>
                      <span className="font-bold text-black">{effAgeSex}</span>
                    </div>
                  )}
                </div>
              </div>
              )}

              {/* Slim Brought Forward Bar on Continuation Pages (closed border, zero half-cut lines) */}
              {!pg.isFirstPage && pg.broughtForwardAmount > 0 && (
                <div
                  className="flex items-center justify-between bg-white font-bold text-black box-border"
                  style={{
                    border: boxBorderStyle,
                    borderBottom: 'none',
                    padding: `${Math.max(1.5, m.cellPadYpx * 0.6)}px ${m.cellPadXpx}px`,
                    fontSize: '0.82em',
                  }}
                >
                  <span className="uppercase tracking-wide">
                    Brought Forward from Page {pg.pageNumber - 1}
                  </span>
                  <span className="font-mono font-black whitespace-nowrap">
                    Rs. {pg.broughtForwardAmount}
                  </span>
                </div>
              )}

              {/* 3. UNIFIED 3-COLUMN ITEMS TABLE (Closed 4-sided border on EVERY page) */}
              {pg.rows.length > 0 && (
              <div style={{ marginBottom: `${m.sectionGapPx}px` }}>
                <table
                  className="w-full text-left border-collapse table-fixed"
                  style={{
                    fontSize: '0.92em',
                    border: boxBorderStyle,
                  }}
                >
                  <thead>
                    <tr
                      className="font-black"
                      style={{
                        borderBottom: boxBorderStyle,
                        backgroundColor: billPal.billHeaderBg,
                        color: billPal.billHeaderText,
                      }}
                    >
                      <th
                        className="text-center"
                        style={{
                          width: `${m.srColWidthPct}%`,
                          padding: `${m.cellPadYpx}px ${m.cellPadXpx * 0.65}px`,
                          borderRight: boxBorderStyle,
                        }}
                      >
                        Sr.
                      </th>
                      <th
                        style={{
                          padding: `${m.cellPadYpx}px ${m.cellPadXpx}px`,
                          borderRight: boxBorderStyle,
                        }}
                      >
                        Test Name
                      </th>
                      <th
                        className="text-right"
                        style={{
                          width: `${m.amtColWidthPct}%`,
                          padding: `${m.cellPadYpx}px ${m.cellPadXpx}px`,
                        }}
                      >
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pg.rows.map((item, rIdx) => (
                      <tr
                        key={`${pg.pageNumber}-${item.srNo}-${rIdx}`}
                        className="break-inside-avoid"
                        style={{
                          borderBottom: rIdx === pg.rows.length - 1 ? 'none' : rowDividerStyle,
                        }}
                      >
                        <td
                          className="text-center font-mono font-bold text-black align-top"
                          style={{
                            padding: `${m.cellPadYpx}px ${m.cellPadXpx * 0.65}px`,
                            borderRight: boxBorderStyle,
                          }}
                        >
                          {item.srNo}
                        </td>
                        <td
                          className="font-semibold text-black align-top leading-snug"
                          style={{
                            padding: `${m.cellPadYpx}px ${m.cellPadXpx}px`,
                            borderRight: boxBorderStyle,
                          }}
                        >
                          {item.name}
                        </td>
                        <td
                          className="text-right font-mono font-bold text-black align-top whitespace-nowrap"
                          style={{
                            padding: `${m.cellPadYpx}px ${m.cellPadXpx}px`,
                          }}
                        >
                          Rs. {item.amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}

              {/* 4. UNIFIED 2-COLUMN SUMMARY & FINANCIAL BOX (Final page ONLY) */}
              {pg.isLastPage && (
              <div
                className="flex justify-between items-start break-inside-avoid"
                style={{
                  gap: `${Math.max(3, Math.round(9 * m.scale))}px`,
                  marginBottom: `${m.sectionGapPx}px`,
                }}
              >
                {/* Left Info Column */}
                <div
                  className="flex-1 min-w-0"
                  style={{ display: 'flex', flexDirection: 'column', gap: `${Math.max(2, Math.round(4 * m.scale))}px` }}
                >
                  {showWords && (
                    <div
                      className="bg-white"
                      style={{
                        border: boxBorderStyle,
                        borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                        padding: `${m.boxPadPx * 0.7}px ${m.boxPadPx * 0.85}px`,
                        fontSize: '0.86em',
                      }}
                    >
                      <div className="font-bold text-[#111827] uppercase leading-tight" style={{ fontSize: '0.84em' }}>
                        Amount in Words:
                      </div>
                      <div className="font-black text-black leading-snug" style={{ marginTop: '1px' }}>
                        {effAmountInWords}
                      </div>
                    </div>
                  )}

                  {showPayMode && (
                    <div className="text-black leading-snug" style={{ fontSize: '0.88em' }}>
                      <span className="font-bold">Payment Mode: </span>
                      <span>{effPaymentMode}</span>
                      {showPayStatus && (
                        <span
                          className="font-black font-mono uppercase inline-block ml-1.5"
                          style={{
                            fontSize: '0.82em',
                            padding: '0 4px',
                            border: `1px solid ${paymentStatusLabel === 'PAID' ? billPal.billPaidBadge : billPal.billDueBadge}`,
                            color: paymentStatusLabel === 'PAID' ? billPal.billPaidBadge : billPal.billDueBadge,
                            borderRadius: '2px',
                          }}
                        >
                          {paymentStatusLabel}
                        </span>
                      )}
                    </div>
                  )}

                  {!showPayMode && showPayStatus && (
                    <div className="text-black leading-snug" style={{ fontSize: '0.86em' }}>
                      <span className="font-bold">Status: </span>
                      <span
                        className="font-black font-mono uppercase inline-block"
                        style={{
                          fontSize: '0.84em',
                          padding: '0 4px',
                          border: `1px solid ${paymentStatusLabel === 'PAID' ? billPal.billPaidBadge : billPal.billDueBadge}`,
                          color: paymentStatusLabel === 'PAID' ? billPal.billPaidBadge : billPal.billDueBadge,
                          borderRadius: '2px',
                        }}
                      >
                        {paymentStatusLabel}
                      </span>
                    </div>
                  )}

                  {showTerms && effTerms && (
                    <div className="text-[#111827] leading-snug" style={{ fontSize: '0.82em' }}>
                      <span className="font-bold text-black">Terms: </span>
                      {effTerms}
                    </div>
                  )}
                </div>

                {/* Right Totals Table Box */}
                <div
                  className="overflow-hidden text-black shrink-0 box-border"
                  style={{
                    width: `${m.totalsBoxWidthPct}%`,
                    border: boxBorderStyle,
                    borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                    fontSize: '0.9em',
                  }}
                >
                  <div
                    className="flex justify-between items-center gap-1"
                    style={{
                      padding: `${m.cellPadYpx * 0.72}px ${m.cellPadXpx * 0.85}px`,
                      borderBottom: rowDividerStyle,
                    }}
                  >
                    <span className="font-semibold">Gross Amount:</span>
                    <span className="font-mono font-bold whitespace-nowrap">Rs. {grossTotal}</span>
                  </div>

                  <div
                    className="flex justify-between items-center gap-1"
                    style={{
                      padding: `${m.cellPadYpx * 0.72}px ${m.cellPadXpx * 0.85}px`,
                      borderBottom: rowDividerStyle,
                    }}
                  >
                    <span className="font-semibold">Discount:</span>
                    <span className="font-mono font-bold whitespace-nowrap">
                      {discountVal > 0 ? `- Rs. ${discountVal}` : 'Rs. 0'}
                    </span>
                  </div>

                  {concessionVal > 0 && (
                    <div
                      className="flex justify-between items-center gap-1 font-bold"
                      style={{
                        padding: `${m.cellPadYpx * 0.7}px ${m.cellPadXpx * 0.85}px`,
                        borderBottom: rowDividerStyle,
                        fontSize: '0.88em',
                      }}
                    >
                      <span className="truncate">Waived ({invoice.concessionBeneficiary || 'Concession'}):</span>
                      <span className="font-mono whitespace-nowrap">- Rs. {concessionVal}</span>
                    </div>
                  )}

                  {gstVal > 0 && (
                    <div
                      className="flex justify-between items-center gap-1"
                      style={{
                        padding: `${m.cellPadYpx * 0.72}px ${m.cellPadXpx * 0.85}px`,
                        borderBottom: rowDividerStyle,
                      }}
                    >
                      <span className="font-semibold">GST ({settings.gstRate}%):</span>
                      <span className="font-mono font-bold whitespace-nowrap">+ Rs. {gstVal}</span>
                    </div>
                  )}

                  <div
                    className={`flex justify-between items-center gap-1 ${
                      isQrForNetPayable
                        ? 'font-black'
                        : isQrForBalanceDue
                        ? 'font-semibold'
                        : 'font-black'
                    }`}
                    style={{
                      padding: `${m.cellPadYpx * 0.85}px ${m.cellPadXpx * 0.85}px`,
                      borderBottom: boxBorderStyle,
                      fontSize: isQrForNetPayable ? '1.1em' : '1.04em',
                      fontWeight: isQrForNetPayable ? 900 : isQrForBalanceDue ? 600 : 800,
                      backgroundColor: billPal.billNetBg,
                      color: isQrForBalanceDue ? '#475569' : billPal.billNetText,
                    }}
                  >
                    <span>Net Payable:</span>
                    <span className="font-mono whitespace-nowrap">Rs. {netPayable}</span>
                  </div>

                  {(invoice.overpaymentRetained || 0) > 0 && (
                    <div
                      className="flex justify-between items-center gap-1 font-bold"
                      style={{
                        padding: `${m.cellPadYpx * 0.7}px ${m.cellPadXpx * 0.85}px`,
                        borderBottom: rowDividerStyle,
                        fontSize: '0.88em',
                      }}
                    >
                      <span>Retained Extra:</span>
                      <span className="font-mono whitespace-nowrap">Rs. {invoice.overpaymentRetained}</span>
                    </div>
                  )}

                  <div
                    className="flex justify-between items-center gap-1 font-bold"
                    style={{
                      padding: `${m.cellPadYpx * 0.72}px ${m.cellPadXpx * 0.85}px`,
                      borderBottom: rowDividerStyle,
                    }}
                  >
                    <span>Paid Amount:</span>
                    <span className="font-mono font-black whitespace-nowrap">Rs. {totalPaid}</span>
                  </div>

                  {overpaidDue > 0 && (
                    <div
                      className="flex justify-between items-center gap-1 font-bold"
                      style={{
                        padding: `${m.cellPadYpx * 0.7}px ${m.cellPadXpx * 0.85}px`,
                        borderBottom: rowDividerStyle,
                        fontSize: '0.88em',
                      }}
                    >
                      <span>Extra Paid / Refund:</span>
                      <span className="font-mono whitespace-nowrap">Rs. {overpaidDue}</span>
                    </div>
                  )}

                  <div
                    className={`flex justify-between items-center gap-1 ${
                      isQrForBalanceDue
                        ? 'font-black text-black'
                        : isQrForNetPayable
                        ? 'font-semibold text-slate-600'
                        : 'font-black text-black'
                    }`}
                    style={{
                      padding: `${m.cellPadYpx * 0.72}px ${m.cellPadXpx * 0.85}px`,
                      fontSize: isQrForBalanceDue ? '1.1em' : undefined,
                      fontWeight: isQrForBalanceDue ? 900 : isQrForNetPayable ? 600 : 800,
                      color: isQrForBalanceDue ? '#000000' : isQrForNetPayable ? '#475569' : '#000000',
                    }}
                  >
                    <span>Balance Due:</span>
                    <span className="font-mono whitespace-nowrap">Rs. {balanceDue}</span>
                  </div>
                </div>
              </div>
              )}

              {/* 5A. INTERMEDIATE PAGE CLEAN CLOSING FOOTER (Zero half-cut boxes / orphan lines) */}
              {!pg.isLastPage && (
                <div
                  className="mt-auto break-inside-avoid text-black"
                  style={{
                    borderTop: borderMode === 'none' ? '1px dashed #64748B' : dividerBorderStyle,
                    paddingTop: `${Math.max(3, Math.round(6 * m.scale))}px`,
                    paddingBottom: m.footerReserveMm > 0 ? `${Math.round(m.footerReserveMm * 0.4)}mm` : undefined,
                  }}
                >
                  <div
                    className="flex items-center justify-between bg-white box-border"
                    style={{
                      border: boxBorderStyle,
                      borderRadius: `${Math.max(2, Math.round(3 * m.scale))}px`,
                      padding: `${Math.max(2.5, m.cellPadYpx * 0.8)}px ${m.cellPadXpx}px`,
                      fontSize: '0.82em',
                      gap: `${Math.max(3, Math.round(8 * m.scale))}px`,
                    }}
                  >
                    <span className="font-bold text-black">
                      Continued on Page {pg.pageNumber + 1} →
                    </span>
                    <span className="font-mono font-black text-black whitespace-nowrap">
                      Subtotal c/f: Rs. {pg.carriedForwardAmount}
                    </span>
                    <span className="font-mono font-bold text-[#111827] whitespace-nowrap">
                      Page {pg.pageNumber} of {pg.totalPages}
                    </span>
                  </div>
                </div>
              )}

              {/* 5B. FINAL PAGE UNIFIED FOOTER WITH CRISP SCANNABLE BOTTOM PAYMENT QR & SIGNATURE */}
              {pg.isLastPage && (
              <div
                className="mt-auto break-inside-avoid text-black"
                style={{
                  borderTop: borderMode === 'none' ? 'none' : boxBorderStyle,
                  paddingTop: `${Math.max(3, Math.round(6 * m.scale))}px`,
                  paddingBottom: m.footerReserveMm > 0 ? `${m.footerReserveMm}mm` : undefined,
                }}
              >
                {(showPaymentQr || showQrStatusBox) && qrPos === 'bottom-center' ? (
                  <div
                    className="flex flex-col items-center text-center"
                    style={{ gap: `${Math.max(3, Math.round(5 * m.scale))}px` }}
                  >
                    {paymentQrCard}
                    <div
                      className="w-full flex items-end justify-between"
                      style={{ gap: `${Math.max(4, Math.round(8 * m.scale))}px` }}
                    >
                      <div className="min-w-0 flex-1 text-left">
                        {sigPos === 'left' ? signatureBlock : null}
                      </div>
                      <div className="min-w-0 shrink-0 text-center">
                        {sigPos === 'center' ? signatureBlock : null}
                      </div>
                      <div className="min-w-0 flex-1 text-right">
                        {sigPos === 'right' ? signatureBlock : null}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex items-end justify-between w-full overflow-hidden"
                    style={{ gap: `${Math.max(4, Math.round(8 * m.scale))}px` }}
                  >
                    {/* Left Slot */}
                    <div className="flex flex-col items-start gap-1 min-w-0 max-w-[48%]">
                      {(showPaymentQr || showQrStatusBox) && qrPos === 'bottom-left' && paymentQrCard}
                      {sigPos === 'left' && signatureBlock}
                    </div>

                    {/* Center Slot */}
                    <div className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0 px-1 text-center overflow-hidden">
                      {sigPos === 'center' && signatureBlock}
                    </div>

                    {/* Right Slot */}
                    <div className="flex flex-col items-end gap-1 min-w-0 max-w-[48%]">
                      {(showPaymentQr || showQrStatusBox) && qrPos === 'bottom-right' && paymentQrCard}
                      {sigPos === 'right' && signatureBlock}
                    </div>
                  </div>
                )}
                {thankYouBlock && (
                  <div
                    className="w-full text-center"
                    style={{ marginTop: `${Math.max(3, Math.round(5 * m.scale))}px` }}
                  >
                    {thankYouBlock}
                  </div>
                )}
                {billLetterhead &&
                  billLetterhead.mode !== 'default' &&
                  billLetterhead.mode !== 'preprinted' && (
                    <div className="relative z-10 w-full pt-1 space-y-1">
                      {billLetterhead.mode === 'images' && billLetterhead.footerImageDataUrl && (
                        <img
                          src={billLetterhead.footerImageDataUrl}
                          alt=""
                          className="w-full block object-contain"
                          style={{
                            height: `${Math.max(6, Math.min(28, billLetterhead.footerImageHeightMm || 12))}mm`,
                          }}
                        />
                      )}
                      {billLetterhead.mode === 'manual' &&
                        billLetterhead.footerLines.some((ln) => ln.text.trim()) && (
                          <div className="space-y-0.5">
                            {billLetterhead.footerLines
                              .filter((ln) => ln.text.trim())
                              .map((ln) => (
                                <div
                                  key={ln.id}
                                  style={{
                                    fontFamily: ln.fontFamily || 'Arial, sans-serif',
                                    fontSize: `${Math.max(5.5, (ln.fontSizePt || 7) * Math.min(1, m.scale))}pt`,
                                    fontWeight: ln.bold ? 700 : 400,
                                    fontStyle: ln.italic ? 'italic' : 'normal',
                                    color:
                                      effectiveBillColorMode === 'bw' && billLetterhead.colorMode !== 'color'
                                        ? '#000000'
                                        : ln.color || '#475569',
                                    textAlign: ln.align || 'center',
                                    lineHeight: 1.2,
                                  }}
                                >
                                  {ln.text}
                                </div>
                              ))}
                          </div>
                        )}
                      {billLetterhead.footerPhotos.length > 0 && (
                        <div className="flex items-center justify-center flex-wrap gap-2 pt-0.5">
                          {billLetterhead.footerPhotos.map((ph) => (
                            <img
                              key={ph.id}
                              src={ph.dataUrl}
                              alt={ph.label || 'Badge'}
                              className="block object-contain"
                              style={{
                                height: `${Math.max(5, Math.min(18, billLetterhead.footerPhotoHeightMm || 9))}mm`,
                                width: 'auto',
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                {isMultiPageBill && (
                  <div
                    className="w-full text-right font-mono font-bold text-[#111827]"
                    style={{
                      fontSize: '0.72em',
                      marginTop: `${Math.max(2, Math.round(3 * m.scale))}px`,
                    }}
                  >
                    Page {pg.pageNumber} of {pg.totalPages}
                  </div>
                )}
              </div>
              )}
                  </div>
                </div>
              ))}
            </div>
          );
        })()
      )}

      {/* Bottom Action Bar directly after Bill */}
      <div className="no-print pt-4 pb-12 flex flex-wrap justify-center items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] flex items-center gap-2 px-5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white font-bold text-sm rounded-xl shadow-sm transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isMr ? '← मुख्य फॉर्मकडे परत जा' : '← Back to Editor'}</span>
        </button>

        <button
          type="button"
          onClick={activeReceiptToPrint ? handleTriggerReceiptDuplicatePrint : handlePrint}
          className="min-h-[46px] flex items-center gap-2 px-6 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm rounded-xl shadow-md transition cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>{isMr ? 'बिल प्रिंट करा' : 'Print Bill'}</span>
        </button>

        {onGoToEntryBilling && (
          <button
            type="button"
            onClick={onGoToEntryBilling}
            className="min-h-[46px] flex items-center gap-2 px-5 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white font-bold text-sm rounded-xl shadow-md transition cursor-pointer"
          >
            <span>{isMr ? 'एंट्री व बिलिंग पेजवर जा →' : 'Go to Entry & Billing →'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
