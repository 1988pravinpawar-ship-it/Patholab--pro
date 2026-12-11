import React, { useState, useMemo, useEffect } from 'react';
import {
  PatientLabReport,
  LabSettings,
  LabInvoice,
  PaymentRecord,
  RefundRecord,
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
} from '../utils/storage';
import { capitalizeProperly } from '../utils/textFormatting';
import { generateInvoicePdf, resolvePdfCssFontStack } from '../utils/pdfReportGenerator';
import { generateWordBillDocx } from '../utils/wordReportGenerator';
import { saveDocumentLazilyToArchive } from '../utils/documentArchive';
import { BarcodeSvg } from './BarcodeSvg';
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
} from 'lucide-react';

interface PrintableInvoiceProps {
  report: PatientLabReport;
  settings: LabSettings;
  onBack: () => void;
  onInvoiceUpdated?: () => void;
  language: 'mr' | 'en';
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
  language,
}) => {
  const isMr = language === 'mr';
  const { patient, results, billing } = report;

  // Section 10.3: A5 Compact Layout Default (grows up to A4 max)
  const [invoiceFormat, setInvoiceFormat] = useState<'A5' | 'A4' | 'thermal'>('A5');

  // Load or sync invoice object
  const [invoice, setInvoice] = useState<LabInvoice>(() => syncInvoiceFromReport(report));
  const [mutationError, setMutationError] = useState<string | null>(null);

  useEffect(() => {
    setInvoice(syncInvoiceFromReport(report));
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

  const billRows = useMemo(() => {
    const rows: PrintableBillRow[] = [];
    let count = 1;

    if (hasCbcPanel) {
      const cbcFee = billing.cbcPackageFee !== undefined ? billing.cbcPackageFee : 350;
      rows.push({
        srNo: count++,
        name: 'Complete Blood Count (CBC Profile)',
        subtext: `Hemogram Profile (${cbcTests.length} parameters)`,
        rate: cbcFee,
        qty: 1,
        amount: cbcFee,
      });
    } else if (cbcTests.length === 1) {
      const t = cbcTests[0];
      rows.push({
        srNo: count++,
        name: t.testName,
        rate: t.fee || 0,
        qty: 1,
        amount: t.fee || 0,
      });
    }

    nonCbcTests.forEach((t) => {
      rows.push({
        srNo: count++,
        name: t.testName,
        rate: t.fee || 0,
        qty: 1,
        amount: t.fee || 0,
      });
    });

    return rows;
  }, [hasCbcPanel, cbcTests, nonCbcTests, billing.cbcPackageFee]);

  const grossTotal = invoice.totalAmount || billRows.reduce((sum, r) => sum + r.amount, 0);
  const discountVal = invoice.discountAmount || 0;
  const concessionVal = invoice.concessionAmount || 0;
  const gstVal = invoice.gstAmount || 0;
  const netPayable = invoice.netPayable;
  const totalPaid = invoice.paidAmount;
  const balanceDue = invoice.balanceAmount;
  const isCancelled = invoice.status === 'Cancelled';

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
        report,
        invoice,
        settings,
        billRows,
        amountInWords: convertNumberToWordsEnglish(netPayable),
        pageConfig: { ...billPageSettings, pageSize: invoiceFormat === 'A4' ? 'A4' : 'A5' },
      });
      triggerBillDownload(blob, filename);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: invoice.billDate || patient.reportDate,
        filename,
        bytes,
        kind: 'bill-pdf',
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
        report,
        invoice,
        settings,
        billRows,
        amountInWords: convertNumberToWordsEnglish(netPayable),
      });
      triggerBillDownload(blob, filename);
      const arc = await saveDocumentLazilyToArchive({
        settings,
        dateStr: invoice.billDate || patient.reportDate,
        filename,
        bytes,
        kind: 'bill-docx',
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

  const handlePrint = () => {
    window.print();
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

  const waSummaryText = `${settings.labName}\nBill No: ${invoice.billNumber}\nDate: ${invoice.billDate}\nPatient: ${invoice.patientName} (PID #${invoice.patientId})\nNet Payable: Rs.${netPayable}\nPaid: Rs.${totalPaid}\nBalance Due: Rs.${balanceDue}\nThank you!`;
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
      recipientName: patient.fullName,
      confirmed: waConfirmed,
      sentBy: settings.currentUser || 'Staff',
      notes: 'Bill PDF / Summary shared via WhatsApp',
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
            <span>Bill #{invoice.billNumber}</span>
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
            <button
              type="button"
              onClick={() => {
                setActiveReceiptToPrint(null);
                setActiveRefundToPrint(null);
                setInvoiceFormat('A5');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg transition cursor-pointer ${
                !activeReceiptToPrint && !activeRefundToPrint && invoiceFormat === 'A5'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              A5 Default
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveReceiptToPrint(null);
                setActiveRefundToPrint(null);
                setInvoiceFormat('A4');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg transition cursor-pointer ${
                !activeReceiptToPrint && !activeRefundToPrint && invoiceFormat === 'A4'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveReceiptToPrint(null);
                setActiveRefundToPrint(null);
                setInvoiceFormat('thermal');
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg transition cursor-pointer ${
                !activeReceiptToPrint && !activeRefundToPrint && invoiceFormat === 'thermal'
                  ? 'bg-[#0F766E] text-white'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              80mm
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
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
            {invoice.hideDoctorOnBill ? (
              <EyeOff className="w-4 h-4 text-amber-300" />
            ) : (
              <Eye className="w-4 h-4 text-emerald-300" />
            )}
            <span>
              {invoice.hideDoctorOnBill
                ? isMr
                  ? 'डॉ. लपवले'
                  : 'Dr Hidden'
                : isMr
                ? 'डॉ. दाखवा'
                : 'Dr Shown'}
            </span>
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
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] text-sm font-bold rounded-xl border border-amber-400 cursor-pointer"
              title={
                isMr
                  ? 'तोच बिल नंबर ठेवून बिल दुरुस्त करा'
                  : 'Edit existing bill keeping same Bill No'
              }
            >
              <Edit3 className="w-4 h-4" />
              <span>{isMr ? 'बिल दुरुस्ती' : 'Correct Bill'}</span>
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
            className="bg-white rounded-2xl max-w-md w-full overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between">
              <h3 className="font-bold text-lg">Send Bill via WhatsApp</h3>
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
              <div className="flex flex-wrap items-center gap-2.5 bg-[#DCFCE7] p-3 rounded-xl border border-emerald-300">
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center px-4 py-2 bg-[#166534] hover:bg-emerald-800 text-white rounded-xl text-sm font-bold"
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
                  className="min-h-[42px] px-3.5 py-2 bg-white border border-emerald-400 text-[#166534] rounded-xl text-sm font-bold cursor-pointer"
                >
                  {waCopied ? '✓ Copied!' : 'Copy Summary'}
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
        /* OFFICIAL ENGLISH BILL / INVOICE SHEET */
        <div
          className={`invoice-print-container mx-auto bg-white text-black shadow-md print:shadow-none print:m-0 print:border-none relative flex flex-col ${
            invoiceFormat === 'thermal'
              ? 'w-[80mm] p-3 text-[9.5pt]'
              : invoiceFormat === 'A5'
              ? 'w-full max-w-[144mm] min-h-[195mm] p-6 text-[10pt]'
              : 'w-full max-w-[190mm] p-7 text-[10.5pt] min-h-[260mm]'
          }`}
          style={{
            backgroundColor: '#FFFFFF',
            color: '#000000',
            lineHeight: 1.4,
            letterSpacing: billPageSettings.letterSpacingPx ? `${billPageSettings.letterSpacingPx}px` : undefined,
            fontFamily: resolvePdfCssFontStack(billPageSettings.fontFamily),
          }}
        >
          {isCancelled && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none z-10">
              <div className="text-[#B91C1C] border-4 border-[#B91C1C] px-8 py-3 rounded-2xl text-4xl font-black uppercase tracking-widest transform -rotate-12 opacity-25">
                CANCELLED
              </div>
            </div>
          )}

          {/* 1. Bill Header */}
          <div className="border-b-2 border-black pb-2.5 mb-2.5">
            <div className="flex justify-between items-start gap-4">
              <div>
                <h1 className="text-[18pt] font-black text-black uppercase tracking-tight leading-tight">
                  {settings.labName}
                </h1>
                <p className="text-[10.5pt] font-bold text-[#111827] mt-0.5">{settings.tagline}</p>
                <p className="text-[10pt] text-[#111827] mt-0.5 leading-snug">
                  {settings.address} • Contact: {settings.phone}
                </p>
                <p className="text-[9.5pt] text-[#111827] font-mono mt-0.5">
                  Reg: {settings.regNumber}{' '}
                  {settings.enableGst && settings.gstin ? `| GSTIN: ${settings.gstin}` : ''}
                </p>
              </div>

              <div className="text-right shrink-0">
                <div className="bg-slate-100 border border-black px-3 py-1.5 rounded text-right">
                  <div className="text-[9pt] uppercase font-black text-black tracking-wide">
                    {settings.enableGst ? 'TAX BILL / RECEIPT' : 'BILL / RECEIPT'}
                  </div>
                  <div className="text-[11.5pt] font-black font-mono text-black">
                    Bill No: #{invoice.billNumber}
                  </div>
                  <div className="text-[9.5pt] text-[#111827] font-mono">
                    Date: {invoice.billDate}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Patient Demographics Block */}
          <div className="py-2 mb-3 text-[10.5pt] leading-snug break-inside-avoid grid grid-cols-2 gap-x-6 items-start border-b border-black/30">
            <div className="space-y-1.5 min-w-0">
              <div className="break-words">
                <span className="text-[#111827] font-semibold">Patient Name: </span>
                <span className="font-bold text-black">
                  {capitalizeProperly(patient.fullName || '-')}
                </span>
              </div>
              {!invoice.hideDoctorOnBill && (
                <div className="break-words">
                  <span className="text-[#111827] font-semibold">Ref. Doctor: </span>
                  <span className="font-bold text-black">
                    {capitalizeProperly(
                      (invoice.doctorName || patient.referringDoctor || 'Self')
                        .replace('/ स्वतः', '')
                        .trim() || 'Self'
                    )}
                  </span>
                </div>
              )}
              {billPageSettings.showQRCode !== false && (
                <div className="pt-1">
                  <BarcodeSvg
                    value={invoice.billNumber || patient.patientId || '1'}
                    label={billPageSettings.showBarcodeLabel === false ? undefined : `BILL #${invoice.billNumber}`}
                    size={billPageSettings.billBarcodeScale || 'standard'}
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5 justify-self-end text-left min-w-[175px]">
              <div>
                <span className="text-[#111827] font-semibold">Patient ID: </span>
                <span className="font-mono font-bold text-black">#{patient.patientId}</span>
              </div>
              <div>
                <span className="text-[#111827] font-semibold">Date: </span>
                <span className="font-bold font-mono text-black">
                  {invoice.billDate || patient.reportDate}
                </span>
              </div>
              <div>
                <span className="text-[#111827] font-semibold">Age / Sex: </span>
                <span className="font-bold text-black">
                  {patient.age} {patient.ageUnit === 'years' ? 'Yrs' : patient.ageUnit} /{' '}
                  {patient.gender}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Bill Items Table */}
          <div className="mb-3">
            <table className="w-full text-left text-[10.5pt] border-collapse">
              <thead>
                <tr className="border-b-2 border-black text-black font-black bg-slate-100">
                  <th className="py-1.5 px-2 w-10 text-center">Sr.</th>
                  <th className="py-1.5 px-2">Investigation / Profile Particulars</th>
                  <th className="py-1.5 px-2 w-20 text-right">Rate</th>
                  <th className="py-1.5 px-2 w-12 text-center">Qty</th>
                  <th className="py-1.5 px-2 w-24 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {billRows.map((item) => (
                  <tr key={item.srNo} className="break-inside-avoid">
                    <td className="py-1.5 px-2 text-center font-mono font-bold text-black">
                      {item.srNo}
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="font-bold text-black">{item.name}</div>
                      {item.subtext && (
                        <div className="text-[9.5pt] text-[#111827]">{item.subtext}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-black">
                      Rs.{item.rate}
                    </td>
                    <td className="py-1.5 px-2 text-center font-mono text-black">{item.qty}</td>
                    <td className="py-1.5 px-2 text-right font-mono font-bold text-black">
                      Rs.{item.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 4. Financial Calculations & Summary Box */}
          <div className="border-t-2 border-black pt-2.5 mb-3 break-inside-avoid">
            <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
              <div className="flex-1 space-y-2">
                <div className="p-2.5 bg-slate-50 border border-black rounded text-[10.5pt]">
                  <div className="text-[9.5pt] font-bold text-[#111827] uppercase">
                    Amount in Words:
                  </div>
                  <div className="font-black text-black mt-0.5">
                    {convertNumberToWordsEnglish(netPayable)}
                  </div>
                </div>

                {invoice.paymentHistory && invoice.paymentHistory.length > 0 && (
                  <div className="p-2.5 bg-slate-50 border border-slate-400 rounded text-[10pt] space-y-1">
                    <div className="font-black text-black uppercase flex justify-between">
                      <span>Payment Entries:</span>
                      <span className="font-mono">{invoice.paymentHistory.length} entries</span>
                    </div>
                    {invoice.paymentHistory.map((p, idx) => (
                      <div key={p.id} className="flex justify-between items-center text-black">
                        <span>
                          {idx + 1}. {p.receiptNumber || ''} • {p.paymentDate} • {p.paymentMode}{' '}
                          {p.transactionId ? `(${p.transactionId})` : ''}
                        </span>
                        <strong className="font-mono">Rs.{p.amount}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="w-full sm:w-72 bg-slate-50 border-2 border-black p-2.5 rounded space-y-1 text-[10.5pt] text-black">
                <div className="flex justify-between items-center font-semibold">
                  <span>Gross Amount:</span>
                  <span className="font-mono font-bold">Rs.{grossTotal}</span>
                </div>

                {discountVal > 0 && (
                  <div className="flex justify-between items-center font-semibold">
                    <span>Discount:</span>
                    <span className="font-mono font-bold">- Rs.{discountVal}</span>
                  </div>
                )}

                {gstVal > 0 && (
                  <div className="flex justify-between items-center font-semibold">
                    <span>GST ({settings.gstRate}%):</span>
                    <span className="font-mono font-bold">+ Rs.{gstVal}</span>
                  </div>
                )}

                <div className="flex justify-between items-center border-t border-black pt-1.5 text-[11.5pt] font-black text-black">
                  <span>Grand Total / Payable:</span>
                  <span className="font-mono">Rs.{netPayable}</span>
                </div>

                {concessionVal > 0 && (
                  <div className="flex justify-between items-center text-[10pt] font-bold border-t border-dashed border-black pt-1">
                    <span>Waived / Free ({invoice.concessionBeneficiary || 'Concession'}):</span>
                    <span className="font-mono">Rs.{concessionVal}</span>
                  </div>
                )}

                {(invoice.overpaymentRetained || 0) > 0 && (
                  <div className="flex justify-between items-center text-[10pt] font-bold">
                    <span>Retained Extra Amount:</span>
                    <span className="font-mono">Rs.{invoice.overpaymentRetained}</span>
                  </div>
                )}

                <div className="flex justify-between items-center text-black font-bold border-t border-black pt-1">
                  <span>Total Paid:</span>
                  <span className="font-mono font-black">Rs.{totalPaid}</span>
                </div>

                <div className="flex justify-between items-center font-black">
                  <span>Pending Balance:</span>
                  <span className="font-mono">Rs.{balanceDue}</span>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Footer */}
          <div className="mt-auto pt-3 border-t-2 border-black text-[10pt] text-black break-inside-avoid">
            <div className="flex items-end justify-between gap-4 mb-2">
              <div className="space-y-0.5 text-[9.5pt] text-[#111827] max-w-sm">
                <div className="font-bold text-black uppercase">Terms & Conditions:</div>
                <p>1. Computer-generated official laboratory bill.</p>
                <p>2. Please bring this bill / Patient ID for report collection.</p>
              </div>

              <div className="text-center min-w-[150px]">
                <div className="h-7 flex items-center justify-center font-serif italic text-[#111827] text-[10.5pt]">
                  [{settings.technicianName || 'Cashier'}]
                </div>
                <div className="border-t border-black pt-0.5 font-black text-black text-[10.5pt]">
                  {settings.technicianName || 'Authorized Cashier'}
                </div>
                <div className="text-[9.5pt] text-[#111827]">Authorized Signatory</div>
              </div>
            </div>

            <div className="text-[9.5pt] text-center text-[#111827] font-medium pt-1.5">
              Thank you for choosing {settings.labName}. Wishing you good health!
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
