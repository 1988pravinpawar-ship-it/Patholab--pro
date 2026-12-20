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
  incrementReceiptReprint,
  addInvoiceDeliveryRecord,
  writeOffInvoiceBadDebt,
  isOwnerAuthorizedForBadDebt,
  getStoredPrintPageSettings,
  getStoredBillPageSettings,
  saveStoredBillPageSettings,
  getBillPrintOverride,
  saveBillPrintOverride,
  clearBillPrintOverride,
  applyFullInvoiceEditWithAccounts,
} from '../utils/storage';
import { capitalizeProperly } from '../utils/textFormatting';
import {
  generateInvoicePdf,
  resolvePdfCssFontStack,
  buildWhatsAppBillText,
} from '../utils/pdfReportGenerator';
import { generateWordBillDocx } from '../utils/wordReportGenerator';
import { markAutoSavedLogicalKey, saveDocumentLazilyToArchive } from '../utils/documentArchive';
import { computeBillLogicalSignature } from '../utils/documentFilename';
import { getBillShortTestName } from '../utils/testDisplay';
import { localizeText } from '../utils/englishText';
import { BarcodeSvg } from './BarcodeSvg';
import { BillSearchModal } from './BillSearchModal';
import { DateInputDMY } from './DateInputDMY';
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
} from 'lucide-react';

interface PrintableInvoiceProps {
  report: PatientLabReport;
  settings: LabSettings;
  onBack: () => void;
  onInvoiceUpdated?: () => void;
  onSelectBillReport?: (report: PatientLabReport, target?: 'invoice' | 'report') => void;
  language: 'mr' | 'en';
  autoTriggerPrint?: boolean;
  onAutoTriggerPrintConsumed?: () => void;
}

// English-only Number to Words converter for Official Printed Bills & Receipts (SRD 11.6)
function convertNumberToWordsEnglish(amount: number): string {
  if (amount <= 0) return 'Zero Rupees Only';

  const a = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const b = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  function inWords(num: number): string {
    if (num < 20) return a[num];
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${b[tens]} ${a[ones]}`.trim();
  }

  const rounded = Math.floor(amount);
  const crore = Math.floor(rounded / 10000000);
  const lakh = Math.floor((rounded % 10000000) / 100000);
  const thousand = Math.floor((rounded % 100000) / 1000);
  const hundred = Math.floor((rounded % 1000) / 100);
  const rest = rounded % 100;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${inWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${inWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${inWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${inWords(hundred)} Hundred`);
  if (rest > 0) parts.push(inWords(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export const PrintableInvoice: React.FC<PrintableInvoiceProps> = ({
  report,
  settings,
  onBack,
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

  const updateBillPageSetup = (patch: Partial<BillPageSetup>) => {
    setBillPageSetup((prev) => {
      const next: BillPageSetup = { ...prev, ...patch };
      saveStoredBillPageSettings(next);
      return next;
    });
  };

  const applyPresetBillFormat = (format: BillPageSetup['format']) => {
    if (format === 'A5') {
      updateBillPageSetup({
        format: 'A5',
        widthMm: 148,
        heightMm: 210,
        autoHeight: false,
        marginTopMm: 6,
        marginRightMm: 7,
        marginBottomMm: 6,
        marginLeftMm: 7,
        fontSizePt: 10,
      });
    } else if (format === 'A4') {
      updateBillPageSetup({
        format: 'A4',
        widthMm: 210,
        heightMm: 297,
        autoHeight: false,
        marginTopMm: 8,
        marginRightMm: 10,
        marginBottomMm: 8,
        marginLeftMm: 10,
        fontSizePt: 10.5,
      });
    } else if (format === '80mm') {
      updateBillPageSetup({
        format: '80mm',
        widthMm: 80,
        heightMm: 180,
        autoHeight: true,
        marginTopMm: 3,
        marginRightMm: 3,
        marginBottomMm: 3,
        marginLeftMm: 3,
        fontSizePt: 9,
      });
    } else if (format === '58mm') {
      updateBillPageSetup({
        format: '58mm',
        widthMm: 58,
        heightMm: 160,
        autoHeight: true,
        marginTopMm: 2,
        marginRightMm: 2,
        marginBottomMm: 2,
        marginLeftMm: 2,
        fontSizePt: 8,
      });
    } else {
      updateBillPageSetup({ format: 'Custom' });
    }
  };

  // Load or sync invoice object & print-only override snapshot
  const [invoice, setInvoice] = useState<LabInvoice>(() => syncInvoiceFromReport(report));
  const [activeOverride, setActiveOverride] = useState<BillPrintOverrideSnapshot | null>(() =>
    getBillPrintOverride(report.id)
  );
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    const synced = syncInvoiceFromReport(report);
    setInvoice(synced);
    setActiveOverride(getBillPrintOverride(synced.id));
    setWaMobile(report.patient.contact || '');
    setRefundRecipient(report.patient.fullName || 'Patient');
  }, [report]);

  // Print Sub-Mode: 'bill' | 'receipt' | 'refund-receipt'
  const [activeReceiptToPrint, setActiveReceiptToPrint] = useState<PaymentRecord | null>(null);
  const [activeRefundToPrint, setActiveRefundToPrint] = useState<RefundRecord | null>(null);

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
    }, 1800);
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

  const billPageSettings = useMemo(() => getStoredPrintPageSettings(), []);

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

  const [badDebtError, setBadDebtError] = useState<string | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  const isCbcTest = (res: { category: string; testId: string; testName: string }) =>
    res.category === 'Complete Blood Count (CBC)' ||
    res.testId.startsWith('cbc-') ||
    res.testName.toLowerCase().includes('cbc');

  const cbcTests = results.filter(isCbcTest);
  const nonCbcTests = results.filter((r) => !isCbcTest(r));
  const hasCbcPanel = cbcTests.length > 1;

  interface PrintableBillRow {
    srNo: number;
    name: string;
    subtext?: string;
    rate: number;
    qty: number;
    amount: number;
  }

  const baseBillRows = useMemo(() => {
    if (invoice.customItemsEdited && invoice.items && invoice.items.length > 0) {
      return invoice.items.map((it, i) => ({
        srNo: it.srNo || i + 1,
        name: it.name,
        rate: it.rate ?? it.netAmount,
        qty: it.quantity || 1,
        amount: it.netAmount,
      }));
    }

    const rows: PrintableBillRow[] = [];
    let count = 1;

    if (hasCbcPanel) {
      const cbcFee = billing.cbcPackageFee !== undefined ? billing.cbcPackageFee : 350;
      rows.push({
        srNo: count++,
        name: 'Complete Blood Count (CBC)',
        rate: cbcFee,
        qty: 1,
        amount: cbcFee,
      });
    } else if (cbcTests.length === 1) {
      const t = cbcTests[0];
      rows.push({
        srNo: count++,
        name: getBillShortTestName(t.testId, t.testName),
        rate: t.fee || 0,
        qty: 1,
        amount: t.fee || 0,
      });
    }

    nonCbcTests.forEach((t) => {
      rows.push({
        srNo: count++,
        name: getBillShortTestName(t.testId, t.testName),
        rate: t.fee || 0,
        qty: 1,
        amount: t.fee || 0,
      });
    });

    return rows;
  }, [invoice.customItemsEdited, invoice.items, hasCbcPanel, cbcTests, nonCbcTests, billing.cbcPackageFee]);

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

  const grossTotal = activeOverride
    ? activeOverride.grossAmount
    : invoice.totalAmount || billRows.reduce((sum, r) => sum + r.amount, 0);
  const discountVal = activeOverride ? activeOverride.discountAmount : invoice.discountAmount || 0;
  const concessionVal = activeOverride ? activeOverride.concessionAmount : invoice.concessionAmount || 0;
  const gstVal = activeOverride ? activeOverride.gstAmount : invoice.gstAmount || 0;
  const netPayable = activeOverride ? activeOverride.netPayable : invoice.netPayable;
  const totalPaid = activeOverride ? activeOverride.paidAmount : invoice.paidAmount;
  const balanceDue = activeOverride ? activeOverride.balanceAmount : invoice.balanceAmount;
  const effPaymentMode = activeOverride
    ? activeOverride.paymentMode
    : (invoice.paymentHistory && invoice.paymentHistory.length > 0
        ? invoice.paymentHistory[invoice.paymentHistory.length - 1].paymentMode
        : invoice.paymentMode || billing.paymentMode) || 'Cash';
  const effAmountInWords = activeOverride
    ? activeOverride.amountInWords
    : invoice.amountInWordsOverride || convertNumberToWordsEnglish(netPayable);
  const effSignatory = localizeText(
    activeOverride
      ? activeOverride.signatoryName
      : invoice.signatoryName !== undefined
      ? invoice.signatoryName
      : settings.technicianName || '',
    language,
    ''
  );
  const effTerms = activeOverride
    ? activeOverride.termsText || 'Bring this bill / PID for report collection.'
    : invoice.termsText || 'Bring this bill / PID for report collection.';
  const isCancelled = invoice.status === 'Cancelled';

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
      pageSize: (billPageSetup.format === 'A4' ? 'A4' : 'A5') as 'A5' | 'A4',
    }),
    [billPageSettings, billPageSetup.format]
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
      window.setTimeout(runPostSaveOnce, 2500);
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
    if ((p.receiptReprintCount || 0) >= 0 && activeReceiptToPrint?.id === p.id) {
      const updated = incrementReceiptReprint(invoice.id, p.id);
      if (updated) {
        setInvoice(updated);
        const found = updated.paymentHistory.find((x) => x.id === p.id);
        if (found) setActiveReceiptToPrint(found);
      }
      setTimeout(() => window.print(), 80);
    } else {
      setActiveRefundToPrint(null);
      setActiveReceiptToPrint(p);
    }
  };

  const handleTriggerReceiptDuplicatePrint = () => {
    if (!activeReceiptToPrint) return;
    window.print();
    const updated = incrementReceiptReprint(invoice.id, activeReceiptToPrint.id);
    if (updated) {
      setInvoice(updated);
      const found = updated.paymentHistory.find((x) => x.id === activeReceiptToPrint.id);
      if (found) setActiveReceiptToPrint(found);
    }
  };

  const showInvoiceMutationError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('ACCOUNT_MONTH_CLOSED')) {
      setMutationError(
        isMr
          ? '🔒 हा हिशोब महिना बंद (Account Month Closed) आहे. बदल करण्यासाठी आधी महिना Reopen करा.'
          : `🔒 ${msg}`
      );
    } else {
      setMutationError(isMr ? `⚠️ बिल अद्ययावत करताना त्रुटी: ${msg || 'Unknown error'}` : `⚠️ Failed: ${msg || 'Unknown error'}`);
    }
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('ACCOUNT_MONTH_CLOSED')) {
        setShowBadDebtModal(false);
        showInvoiceMutationError(err);
      } else {
        setBadDebtError(
          isMr ? '⚠️ मालकाची मंजुरी आवश्यक आहे.' : '⚠️ Owner authorization required.'
        );
      }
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
  const waTargetPhone = waMobile.replace(/\D/g, '');
  const waHref =
    waTargetPhone.length >= 10
      ? `https://wa.me/${
          waTargetPhone.length === 10 ? `91${waTargetPhone}` : waTargetPhone
        }?text=${encodeURIComponent(waSummaryText)}`
      : `https://wa.me/?text=${encodeURIComponent(waSummaryText)}`;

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
      {/* Top Action & Mode Switcher Bar (Clean Clinical Contrast) */}
      <div className="no-print bg-[#17324D] text-white p-4 rounded-2xl shadow-lg border border-[#102438] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm sm:text-base font-bold rounded-xl shadow-xs transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isMr ? 'मुख्य फॉर्म' : 'Back to Editor'}</span>
          </button>

          <div className="min-h-[42px] flex items-center gap-2 px-3.5 py-1.5 bg-[#102438] text-white border border-white/20 rounded-xl text-sm font-bold font-mono">
            <Receipt className="w-4 h-4 text-teal-300" />
            <span>Bill #{effBillNumber}</span>
          </div>

          <div
            className={`min-h-[42px] flex items-center px-3.5 py-1.5 rounded-xl text-sm font-bold border ${
              isCancelled
                ? 'bg-[#FEE2E2] text-[#B91C1C] border-red-400'
                : balanceDue === 0
                ? 'bg-[#DCFCE7] text-[#166534] border-emerald-400'
                : totalPaid > 0
                ? 'bg-[#FEF3C7] text-[#92400E] border-amber-400'
                : 'bg-[#FEE2E2] text-[#B91C1C] border-red-400'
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

          {invoice.badDebtAmount && invoice.badDebtAmount > 0 && (
            <span className="min-h-[40px] inline-flex items-center px-3 py-1 bg-[#EFF6FF] text-[#1D4ED8] border border-blue-400 rounded-xl text-sm font-bold">
              BAD DEBT WRITTEN OFF (₹{invoice.badDebtAmount})
            </span>
          )}
        </div>

        {/* Right side controls */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center bg-[#102438] p-1 rounded-xl border border-white/20 text-sm font-bold">
            {(['A5', 'A4', '80mm', '58mm'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => {
                  setActiveReceiptToPrint(null);
                  setActiveRefundToPrint(null);
                  applyPresetBillFormat(fmt);
                }}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                  !activeReceiptToPrint && !activeRefundToPrint && billPageSetup.format === fmt
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                {fmt}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowPageSetupDrawer((v) => !v)}
              className={`min-h-[38px] flex items-center gap-1 px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                showPageSetupDrawer || billPageSetup.format === 'Custom'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-200 hover:text-white'
              }`}
              title={isMr ? 'कस्टम पेपर साईज, मार्जिन व फॉन्ट सेटिंग' : 'Custom Page Size, Margins & Word Auto-Save'}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{isMr ? 'पेज सेटअप' : 'Page Setup'}</span>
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
            className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#102438] hover:bg-white/15 text-white text-sm font-bold rounded-xl border border-white/25 cursor-pointer"
            title={isMr ? 'बिलावर डॉक्टर नाव दाखवा/लपवा' : 'Toggle Doctor Name on Bill'}
          >
            {effHideDoctor ? (
              <EyeOff className="w-4 h-4 text-amber-300" />
            ) : (
              <Eye className="w-4 h-4 text-emerald-300" />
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
              className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#102438] hover:bg-white/15 text-amber-200 text-sm font-bold rounded-xl border border-amber-400/40 cursor-pointer"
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
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#166534] hover:bg-emerald-800 text-white text-sm font-bold rounded-xl border border-emerald-400/50 transition cursor-pointer"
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
                className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-sm font-bold rounded-xl cursor-pointer"
                title={isMr ? 'मालकाच्या मंजुरीने बुडीत बाकी नोंदवा' : 'Bad Debt Write-off'}
              >
                <AlertTriangle className="w-4 h-4" />
                <span>{isMr ? 'बुडीत बाकी' : 'Bad Debt'}</span>
              </button>
            )}

          <button
            type="button"
            onClick={() => setShowWhatsAppModal(true)}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#166534] hover:bg-emerald-800 text-white text-sm font-bold rounded-xl border border-emerald-400/50 cursor-pointer"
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
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] text-sm font-bold rounded-xl border border-red-400 transition cursor-pointer"
            >
              <Ban className="w-4 h-4" />
              <span>{isMr ? 'रद्द / रिफंड' : 'Cancel / Refund'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetPrint}
            className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#102438] hover:bg-amber-900/60 text-amber-200 text-sm font-bold rounded-xl border border-amber-400/40 transition cursor-pointer"
            title={
              isMr
                ? 'अडकलेली प्रिंट स्थिती रिसेट करा'
                : 'Reset Stuck Print / Clear Windows Queue'
            }
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isMr ? 'प्रिंट रिसेट' : 'Reset Print'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBillPdf}
            disabled={isExportingBill}
            className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold rounded-xl border border-blue-400/40 transition cursor-pointer"
            title={isMr ? 'बिल PDF फाईल डाउनलोड करा' : 'Download Official Bill PDF'}
          >
            <Download className="w-4 h-4" />
            <span>{isExportingBill ? '...' : 'Bill PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadBillDocx}
            disabled={isExportingBill}
            className="min-h-[42px] flex items-center gap-1.5 px-3 py-1.5 bg-[#0369A1] hover:bg-sky-800 disabled:opacity-60 text-white text-sm font-bold rounded-xl border border-sky-300/40 transition cursor-pointer"
            title={isMr ? 'बिल Word (.docx) फाईल डाउनलोड करा' : 'Download Official Bill Word (.docx)'}
          >
            <FileText className="w-4 h-4" />
            <span>Word (.docx)</span>
          </button>

          <button
            type="button"
            onClick={activeReceiptToPrint ? handleTriggerReceiptDuplicatePrint : handlePrint}
            className="min-h-[44px] flex items-center gap-2 px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-base font-bold rounded-xl shadow-sm border border-teal-400/50 transition cursor-pointer"
          >
            <Printer className="w-5 h-5" />
            <span>
              {activeReceiptToPrint
                ? isMr
                  ? 'पावती प्रिंट करा (Receipt)'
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

      {/* Customizable Bill Page Setup Drawer */}
      {showPageSetupDrawer && (
        <div className="no-print bg-white border-2 border-[#17324D] rounded-2xl p-4 shadow-md space-y-3 text-sm text-[#263746]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9EEF2] pb-2">
            <div className="font-black text-base text-[#17324D] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#0F766E]" />
              <span>
                {isMr
                  ? 'कस्टम बिल पेज सेटअप (80mm / 58mm / A5 / A4 / कस्टम आकार व मार्जिन)'
                  : 'Custom Bill Page Setup (Width, Height, Margins & Font)'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyPresetBillFormat('A5')}
                className="px-2.5 py-1 bg-[#F3F6F8] hover:bg-slate-200 border border-[#CBD5E1] rounded-lg text-xs font-bold cursor-pointer"
              >
                Reset A5 Default
              </button>
              <button
                type="button"
                onClick={() => setShowPageSetupDrawer(false)}
                className="px-2.5 py-1 bg-[#17324D] text-white rounded-lg text-xs font-bold cursor-pointer"
              >
                {isMr ? 'बंद करा' : 'Done'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 items-end">
            <div>
              <label className="text-xs font-bold block mb-1">{isMr ? 'रुंदी (Width mm)' : 'Width (mm)'}</label>
              <input
                type="number"
                min={50}
                max={350}
                value={billPageSetup.widthMm}
                onChange={(e) =>
                  updateBillPageSetup({
                    format: 'Custom',
                    widthMm: Math.max(50, Math.min(350, Number(e.target.value) || 80)),
                  })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">{isMr ? 'उंची (Height mm)' : 'Height (mm)'}</label>
              <input
                type="number"
                min={80}
                max={420}
                disabled={billPageSetup.autoHeight}
                value={billPageSetup.heightMm}
                onChange={(e) =>
                  updateBillPageSetup({
                    format: 'Custom',
                    heightMm: Math.max(80, Math.min(420, Number(e.target.value) || 210)),
                  })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold disabled:bg-slate-100"
              />
            </div>

            <label className="min-h-[38px] flex items-center gap-1.5 px-2.5 py-1 bg-[#F3F6F8] border border-[#CBD5E1] rounded-lg text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={billPageSetup.autoHeight}
                onChange={(e) => updateBillPageSetup({ autoHeight: e.target.checked })}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>{isMr ? 'Auto उंची' : 'Auto Height'}</span>
            </label>

            <div>
              <label className="text-xs font-bold block mb-1">{isMr ? 'फॉन्ट (pt)' : 'Font (pt)'}</label>
              <input
                type="number"
                min={7}
                max={16}
                step={0.5}
                value={billPageSetup.fontSizePt}
                onChange={(e) =>
                  updateBillPageSetup({
                    fontSizePt: Math.max(7, Math.min(16, Number(e.target.value) || 10)),
                  })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Top (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={billPageSetup.marginTopMm}
                onChange={(e) =>
                  updateBillPageSetup({ marginTopMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Bottom (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={billPageSetup.marginBottomMm}
                onChange={(e) =>
                  updateBillPageSetup({ marginBottomMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Left (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={billPageSetup.marginLeftMm}
                onChange={(e) =>
                  updateBillPageSetup({ marginLeftMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Right (mm)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={billPageSetup.marginRightMm}
                onChange={(e) =>
                  updateBillPageSetup({ marginRightMm: Math.max(1, Math.min(30, Number(e.target.value) || 4)) })
                }
                className="w-full min-h-[38px] px-2.5 py-1 border border-[#CBD5E1] rounded-lg font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E9EEF2]">
            <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#17324D] cursor-pointer">
              <input
                type="checkbox"
                checked={billPageSetup.autoSaveWordOnPrint !== false}
                onChange={(e) => updateBillPageSetup({ autoSaveWordOnPrint: e.target.checked })}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>
                {isMr
                  ? 'प्रिंट करताना हाच अचूक बिल फॉरमॅट Word (.docx) मध्ये ऑटो-सेव्ह करा'
                  : 'Auto-Save exact Word (.docx) copy on Print'}
              </span>
            </label>
            <div className="text-xs font-mono text-[#4B5563]">
              Active Size: {billPageSetup.widthMm}mm × {billPageSetup.autoHeight ? 'Auto' : `${billPageSetup.heightMm}mm`} ({billPageSetup.format})
            </div>
          </div>
        </div>
      )}

      {/* Active Print-Only Override Banner */}
      {activeOverride && (
        <div className="no-print bg-[#FEF3C7] border-2 border-amber-500 text-[#92400E] px-4 py-2.5 rounded-xl text-sm font-bold flex flex-wrap items-center justify-between gap-2">
          <span>
            {isMr
              ? '⚠️ प्रिंट-ओन्ली बिल प्रत सक्रिय आहे — मुख्य अकाउंट्स व रिपोर्ट बिलात कोणताही बदल केलेला नाही.'
              : '⚠️ Print-Only Bill Copy active — Main Accounts & Report totals were NOT changed.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openFullEditModal}
              className="px-3 py-1 bg-[#17324D] text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              {isMr ? 'पुन्हा एडिट करा' : 'Edit Copy'}
            </button>
            <button
              type="button"
              onClick={() => {
                clearBillPrintOverride(invoice.id);
                setActiveOverride(null);
                setBillArchiveToast(
                  isMr
                    ? '✅ मूळ अकाउंट बिल परत आणले.'
                    : '✅ Reverted to original Account bill.'
                );
              }}
              className="px-3 py-1 bg-[#B91C1C] text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              {isMr ? 'अकाउंट बिल परत आणा' : 'Revert to Account Bill'}
            </button>
          </div>
        </div>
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
              ? '✅ प्रिंट स्थिती रिसेट केली! जर Windows प्रिंटर Queue अडकली असेल तर खालील .bat फाईल Run करा.'
              : '✅ Print state reset! If Windows print queue is stuck, run Clear_Windows_Print_Queue.bat:'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPrintResetBat}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#92400E] hover:bg-amber-800 text-white rounded-lg text-sm font-bold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Clear_Windows_Print_Queue.bat</span>
            </button>
            <button
              type="button"
              onClick={() => setShowResetPrintTip(false)}
              className="px-2 font-black cursor-pointer"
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
          </span>
          {(invoice.paymentHistory || []).length === 0 && (
            <span className="text-[#4B5563] italic">
              {isMr ? 'कोणतीही पेमेंट नोंद नाही' : 'No payments yet'}
            </span>
          )}
          {(invoice.paymentHistory || []).map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handlePrintPaymentReceipt(p)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl border font-bold text-sm flex items-center gap-1.5 cursor-pointer transition ${
                activeReceiptToPrint?.id === p.id
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-[#263746] border-[#CBD5E1] hover:bg-[#E9EEF2]'
              }`}
            >
              <Receipt className="w-4 h-4" />
              <span>
                #{idx + 1} {p.receiptNumber || 'RCPT'} • ₹{p.amount} ({p.paymentMode})
              </span>
              {(p.receiptReprintCount || 0) > 0 && (
                <span className="px-1.5 py-0.5 bg-[#FEF3C7] text-[#92400E] rounded text-sm font-bold">
                  DUP x{p.receiptReprintCount}
                </span>
              )}
            </button>
          ))}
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
              ← {isMr ? 'मुख्य बिल पहा' : 'Back to Main Bill'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-sm text-[#4B5563]">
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
              <h3 className="font-bold text-lg">Bad Debt Write-Off (Owner Approval)</h3>
              <button
                type="button"
                onClick={() => setShowBadDebtModal(false)}
                className="min-h-[38px] px-3 py-1 bg-[#B91C1C] rounded-lg text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="p-3 bg-[#EFF6FF] border border-blue-300 rounded-xl font-bold text-[#1D4ED8] text-base">
                Pending Uncollected Balance: ₹{balanceDue}
              </div>
              {badDebtError && (
                <div className="p-3 bg-[#FEE2E2] border border-red-300 text-[#B91C1C] rounded-xl font-bold text-sm">
                  {badDebtError}
                </div>
              )}
              <div>
                <label className="text-[15px] font-bold block mb-1.5">Owner Approval Name: *</label>
                <input
                  type="text"
                  required
                  value={badDebtApprovedBy}
                  onChange={(e) => setBadDebtApprovedBy(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base"
                />
              </div>
              <div>
                <label className="text-[15px] font-bold block mb-1.5">Write-Off Reason: *</label>
                <input
                  type="text"
                  required
                  value={badDebtReason}
                  onChange={(e) => setBadDebtReason(e.target.value)}
                  placeholder="e.g. Patient unrecoverable after follow-up"
                  className="w-full min-h-[44px] px-3.5 py-2 border border-[#CBD5E1] rounded-xl text-base"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setShowBadDebtModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-sm sm:text-base font-bold cursor-pointer"
                >
                  Approve Write-Off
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
              <div className="flex flex-wrap items-center gap-2 bg-[#DCFCE7] p-3 rounded-xl border border-emerald-300">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] inline-flex items-center px-3.5 py-2 bg-[#166534] hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-bold"
                >
                  Open WhatsApp Chat ↗
                </a>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      navigator.clipboard?.writeText(waSummaryText);
                    } catch {
                      // ignore clipboard error
                    }
                    setWaCopied(true);
                    setTimeout(() => setWaCopied(false), 2000);
                  }}
                  className="min-h-[40px] px-3 py-2 bg-white border border-emerald-400 text-[#166534] rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                >
                  {waCopied ? '✓ Copied!' : 'Copy Exact Bill'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadBillPdf}
                  className="min-h-[40px] px-3 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Bill PDF
                </button>
                <button
                  type="button"
                  onClick={handleDownloadBillDocx}
                  className="min-h-[40px] px-3 py-2 bg-[#0369A1] hover:bg-sky-800 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                >
                  Word (.docx)
                </button>
              </div>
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
          className="invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 border border-[#D4DEE6] print:border-none w-[148mm] max-w-[210mm] p-6 text-[10.5pt] relative break-inside-avoid"
          style={{
            backgroundColor: '#FFFFFF',
            color: '#000000',
            fontFamily: '"Noto Sans Devanagari", "Mukta", "Noto Sans", "Nirmala UI", sans-serif',
          }}
        >
          {(activeReceiptToPrint.receiptReprintCount || 0) > 0 && (
            <div className="border-2 border-black text-black px-3 py-0.5 text-[10pt] font-black tracking-widest uppercase inline-block mb-2">
              DUPLICATE COPY
            </div>
          )}
          <div className="border-b-2 border-black pb-2.5 mb-3 flex justify-between items-start">
            <div>
              <h1 className="text-[16pt] font-black uppercase text-black">{settings.labName}</h1>
              <p className="text-[10pt] text-[#111827]">
                {settings.address} • Tel: {settings.phone}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[10.5pt] font-black uppercase border border-black px-2.5 py-0.5 bg-slate-100 text-black">
                PAYMENT RECEIPT
              </div>
              <div className="font-mono font-bold text-[10.5pt] mt-1 text-black">
                {activeReceiptToPrint.receiptNumber || 'RCPT-001'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 py-2.5 border-b border-black mb-3 text-[10.5pt]">
            <div>
              <span className="text-[#111827] font-semibold">Patient Name: </span>
              <strong>{invoice.patientName}</strong>
            </div>
            <div>
              <span className="text-[#111827] font-semibold">Patient ID: </span>
              <strong className="font-mono">#{invoice.patientId}</strong>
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

          <div className="p-3.5 bg-slate-50 border-2 border-black rounded mb-3 flex justify-between items-center">
            <div>
              <div className="text-[10pt] uppercase font-bold text-[#111827]">Amount Received</div>
              <div className="font-bold text-[10.5pt] text-black">
                {convertNumberToWordsEnglish(activeReceiptToPrint.amount)}
              </div>
            </div>
            <div className="text-[18pt] font-black font-mono text-black">
              Rs. {activeReceiptToPrint.amount}
            </div>
          </div>

          <div className="flex justify-between text-[10.5pt] pt-2.5 border-t border-black text-black">
            <div>
              Bill Net Payable: <strong>Rs. {netPayable}</strong> • Balance Remaining:{' '}
              <strong>Rs. {balanceDue}</strong>
            </div>
            <div className="text-right font-bold">
              Received By:{' '}
              {activeReceiptToPrint.receivedBy || settings.technicianName || 'Cashier'}
            </div>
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
        /* OFFICIAL ENGLISH BILL / INVOICE SHEET (CONFIGURABLE A5 / A4 / 80mm / 58mm / CUSTOM) */
        (() => {
          const isThermalNarrow = billPageSetup.widthMm < 115;
          return (
            <div
              className="invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 print:border-none relative flex flex-col max-w-full"
              style={{
                width: `${billPageSetup.widthMm}mm`,
                minHeight: billPageSetup.autoHeight ? undefined : `${billPageSetup.heightMm}mm`,
                paddingTop: `${billPageSetup.marginTopMm}mm`,
                paddingRight: `${billPageSetup.marginRightMm}mm`,
                paddingBottom: `${billPageSetup.marginBottomMm}mm`,
                paddingLeft: `${billPageSetup.marginLeftMm}mm`,
                fontSize: `${billPageSetup.fontSizePt}pt`,
                backgroundColor: '#FFFFFF',
                color: '#000000',
                lineHeight: 1.35,
                letterSpacing: billPageSettings.letterSpacingPx
                  ? `${billPageSettings.letterSpacingPx}px`
                  : undefined,
                fontFamily: resolvePdfCssFontStack(billPageSettings.fontFamily),
              }}
            >
              <style>{`
                @media print {
                  @page {
                    size: ${billPageSetup.widthMm}mm ${
                billPageSetup.autoHeight ? 'auto' : `${billPageSetup.heightMm}mm`
              };
                    margin: ${billPageSetup.marginTopMm}mm ${billPageSetup.marginRightMm}mm ${billPageSetup.marginBottomMm}mm ${billPageSetup.marginLeftMm}mm;
                  }
                }
              `}</style>
              {isCancelled && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10">
                  <div className="text-[#B91C1C] border-4 border-[#B91C1C] px-8 py-3 rounded-2xl text-4xl font-black uppercase tracking-widest transform -rotate-12 opacity-25">
                    CANCELLED
                  </div>
                </div>
              )}

              {/* 1. Bill Header */}
              <div className="border-b-2 border-black pb-2 mb-2.5">
                <div
                  className={
                    isThermalNarrow
                      ? 'flex flex-col gap-2 text-center items-center'
                      : 'flex justify-between items-start gap-3'
                  }
                >
                  <div className="min-w-0 flex-1">
                    <h1
                      className={`font-black text-black uppercase tracking-tight leading-tight ${
                        isThermalNarrow ? 'text-[12.5pt]' : 'text-[16pt]'
                      }`}
                    >
                      {settings.labName}
                    </h1>
                    {settings.tagline && (
                      <p className="text-[0.85em] font-bold text-[#111827] mt-0.5">
                        {settings.tagline}
                      </p>
                    )}
                    <p className="text-[0.88em] text-[#111827] mt-0.5 leading-snug">
                      {settings.address} • Tel: {settings.phone}
                    </p>
                    <p className="text-[0.82em] text-[#111827] font-mono mt-0.5">
                      Reg: {settings.regNumber || '-'}
                      {settings.enableGst && settings.gstin ? ` | GSTIN: ${settings.gstin}` : ''}
                    </p>
                  </div>

                  <div
                    className={`shrink-0 flex flex-col gap-1 ${
                      isThermalNarrow ? 'w-full items-center' : 'items-end'
                    }`}
                  >
                    <div
                      className={`bg-slate-100 border border-black px-2.5 py-1 rounded ${
                        isThermalNarrow ? 'w-full text-center' : 'text-right min-w-[148px]'
                      }`}
                    >
                      <div className="text-[0.8em] uppercase font-black text-black tracking-wide text-center border-b border-black/30 pb-0.5 mb-0.5">
                        {settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'}
                      </div>
                      <div className="text-[0.95em] font-black font-mono text-black leading-tight">
                        Bill No: #{effBillNumber}
                      </div>
                      <div className="text-[0.85em] text-[#111827] font-mono leading-tight">
                        Date: {effBillDate}
                      </div>
                    </div>
                    {billPageSettings.showQRCode !== false && (
                      <div className="pt-0.5">
                        <BarcodeSvg
                          value={effBillNumber || effPatientId || '1'}
                          size="standard"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Compact Patient & Doctor Box */}
              <div
                className={`mb-2.5 border border-black rounded overflow-hidden break-inside-avoid ${
                  isThermalNarrow ? 'p-2 space-y-1 text-[0.92em]' : 'grid grid-cols-2 text-[0.95em]'
                }`}
              >
                {isThermalNarrow ? (
                  <>
                    <div>
                      <span className="text-[#111827] font-semibold">Patient: </span>
                      <span className="font-bold text-black">
                        {capitalizeProperly(effPatientName || '-')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#111827] font-semibold">Patient ID: </span>
                      <span className="font-mono font-bold text-black">#{effPatientId}</span>
                      {' • '}
                      <span className="font-bold text-black">{effAgeSex}</span>
                    </div>
                    <div>
                      <span className="text-[#111827] font-semibold">Ref. Doctor: </span>
                      <span className="font-bold text-black">
                        {effHideDoctor
                          ? '-'
                          : capitalizeProperly(
                              (effDoctorName || 'Self').replace('/ स्वतः', '').trim() || 'Self'
                            )}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="p-2 border-r border-black space-y-1 min-w-0">
                      <div className="truncate">
                        <span className="text-[#111827] font-semibold">Patient: </span>
                        <span className="font-bold text-black">
                          {capitalizeProperly(effPatientName || '-')}
                        </span>
                      </div>
                      <div className="truncate">
                        <span className="text-[#111827] font-semibold">Ref. Doctor: </span>
                        <span className="font-bold text-black">
                          {effHideDoctor
                            ? '-'
                            : capitalizeProperly(
                                (effDoctorName || 'Self').replace('/ स्वतः', '').trim() || 'Self'
                              )}
                        </span>
                      </div>
                    </div>

                    <div className="p-2 space-y-1 min-w-0">
                      <div className="truncate">
                        <span className="text-[#111827] font-semibold">Patient ID: </span>
                        <span className="font-mono font-bold text-black">#{effPatientId}</span>
                      </div>
                      <div className="truncate">
                        <span className="text-[#111827] font-semibold">Age / Sex: </span>
                        <span className="font-bold text-black">{effAgeSex}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* 3. Clean 3-Column Bill Items Table (Sr. | Test Name | Amount) */}
              <div className="mb-2.5">
                <table className="w-full text-left text-[0.95em] border-collapse border border-black">
                  <thead>
                    <tr className="border-b border-black text-black font-black bg-slate-100">
                      <th
                        className={`py-1 px-1.5 text-center border-r border-black ${
                          isThermalNarrow ? 'w-8' : 'w-12'
                        }`}
                      >
                        Sr.
                      </th>
                      <th className="py-1 px-2 border-r border-black">Test Name</th>
                      <th
                        className={`py-1 px-2 text-right ${
                          isThermalNarrow ? 'w-20' : 'w-28'
                        }`}
                      >
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {billRows.map((item) => (
                      <tr key={item.srNo} className="border-b border-black/15 break-inside-avoid">
                        <td className="py-1 px-1.5 text-center font-mono font-bold text-black border-r border-black">
                          {item.srNo}
                        </td>
                        <td className="py-1 px-2 font-semibold text-black border-r border-black">
                          {item.name}
                        </td>
                        <td className="py-1 px-2 text-right font-mono font-bold text-black">
                          Rs. {item.amount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 4. Financial Calculations & Summary Box */}
              <div className="pt-1 mb-2.5 break-inside-avoid">
                <div
                  className={
                    isThermalNarrow
                      ? 'flex flex-col gap-2.5'
                      : 'flex flex-col sm:flex-row justify-between items-start gap-3'
                  }
                >
                  <div className="flex-1 space-y-1.5 min-w-0 w-full">
                    <div className="p-2 bg-slate-50 border border-black rounded text-[0.9em]">
                      <div className="text-[0.82em] font-bold text-[#111827] uppercase">
                        Amount in Words:
                      </div>
                      <div className="font-black text-black mt-0.5">{effAmountInWords}</div>
                    </div>

                    <div className="text-[0.9em] text-black space-y-0.5">
                      <div>
                        <span className="font-bold">Payment Mode: </span>
                        <span>{effPaymentMode}</span>
                      </div>
                      <div className="text-[0.88em] text-[#111827]">
                        <span className="font-bold text-black">Terms: </span>
                        {effTerms}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`border border-black rounded overflow-hidden text-[0.95em] text-black shrink-0 ${
                      isThermalNarrow ? 'w-full' : 'w-full sm:w-60'
                    }`}
                  >
                    <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30">
                      <span className="font-semibold">Gross Amount:</span>
                      <span className="font-mono font-bold">Rs. {grossTotal}</span>
                    </div>

                    <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30">
                      <span className="font-semibold">Discount:</span>
                      <span className="font-mono font-bold">
                        {discountVal > 0 ? `- Rs. ${discountVal}` : 'Rs. 0'}
                      </span>
                    </div>

                    {gstVal > 0 && (
                      <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30">
                        <span className="font-semibold">GST ({settings.gstRate}%):</span>
                        <span className="font-mono font-bold">+ Rs. {gstVal}</span>
                      </div>
                    )}

                    <div className="flex justify-between items-center px-2.5 py-1.5 bg-slate-100 border-b border-black font-black text-[1.05em]">
                      <span>Net Payable:</span>
                      <span className="font-mono">Rs. {netPayable}</span>
                    </div>

                    {concessionVal > 0 && (
                      <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30 text-[0.9em] font-bold">
                        <span>Waived ({invoice.concessionBeneficiary || 'Concession'}):</span>
                        <span className="font-mono">Rs. {concessionVal}</span>
                      </div>
                    )}

                    {(invoice.overpaymentRetained || 0) > 0 && (
                      <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30 text-[0.9em] font-bold">
                        <span>Retained Extra:</span>
                        <span className="font-mono">Rs. {invoice.overpaymentRetained}</span>
                      </div>
                    )}

                    <div className="flex justify-between items-center px-2.5 py-1 border-b border-black/30 font-bold">
                      <span>Paid Amount:</span>
                      <span className="font-mono font-black">Rs. {totalPaid}</span>
                    </div>

                    <div className="flex justify-between items-center px-2.5 py-1 font-black">
                      <span>Balance Due:</span>
                      <span className="font-mono">Rs. {balanceDue}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. Footer */}
              <div className="mt-auto pt-3 border-t border-black text-[0.9em] text-black break-inside-avoid">
                <div
                  className={
                    isThermalNarrow
                      ? 'flex flex-col items-center gap-3 text-center'
                      : 'flex items-end justify-between gap-4'
                  }
                >
                  <div className="text-[0.92em] text-[#111827] font-medium">
                    Thank you for visiting!
                  </div>

                  <div className="text-center min-w-[140px]">
                    <div className="border-t border-black pt-0.5 font-black text-black text-[0.92em]">
                      Authorized Signatory
                    </div>
                    {effSignatory && (
                      <div className="text-[0.85em] text-[#111827]">{effSignatory}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      )}
    </div>
  );
};
