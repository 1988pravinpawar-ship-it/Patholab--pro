import React, { useState, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { PatientLabReport, DoctorProfile, LabSettings, DoctorPayment, DoctorStatementPrintRecord } from '../types/pathology';
import { 
  getStoredDoctorPayments, 
  addDoctorPayment, 
  computeDoctorMonthlyLedger,
  getStoredStatementHistory,
  saveStatementPrintRecord,
  reprintStatementRecord,
  getStoredSettings,
  isAccountMonthClosed,
  closeAccountMonth,
  reopenAccountMonthWithApproval,
  isDoctorNameSelf,
  formatLedgerDateDMY,
  doesDoctorNameMatch
} from '../utils/storage';
import { 
  Stethoscope, 
  UserPlus, 
  Calendar, 
  Printer, 
  Download, 
  Search, 
  ChevronRight, 
  X, 
  Phone, 
  Building2, 
  Plus, 
  CheckCircle, 
  AlertCircle, 
  Wallet, 
  FileSpreadsheet, 
  FileText,
  BarChart3,
  Layers,
  ArrowUpRight,
  ShieldAlert,
  Trash2,
  Pencil,
  Check
} from 'lucide-react';

interface DoctorStatementModalProps {
  doctors: DoctorProfile[];
  reports: PatientLabReport[];
  settings: LabSettings;
  language: 'mr' | 'en';
  isOpen: boolean;
  onClose: () => void;
  onAddDoctor: (doc: Omit<DoctorProfile, 'id'>) => void;
  onUpdateDoctor?: (id: string, patch: Partial<Omit<DoctorProfile, 'id'>>) => void;
  onDeleteDoctor?: (id: string) => void;
}

export const DoctorStatementModal: React.FC<DoctorStatementModalProps> = ({
  doctors,
  reports,
  settings,
  language,
  isOpen,
  onClose,
  onAddDoctor,
  onUpdateDoctor,
  onDeleteDoctor,
}) => {
  const isMr = language === 'mr';
  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMonthStr = todayStr.slice(0, 7); // YYYY-MM
  const prevMonthDate = new Date();
  prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
  const prevMonthStr = prevMonthDate.toISOString().slice(0, 7);

  // Active Report View
  const [activeReportTab, setActiveReportTab] = useState<
    'monthly-statement' | 'date-wise-ledger' | 'patient-reference' | 'payment-history' | 'all-doctors-summary' | 'mom-comparison' | 'statement-history'
  >('monthly-statement');

  // Filters: default to first non-self active doctor so real referred accounts open immediately
  const pickDefaultDoctorId = (list: DoctorProfile[]) => {
    const firstNonSelf = list.find((d) => d.id !== 'doc-self' && !isDoctorNameSelf(d.name));
    return firstNonSelf?.id || list[0]?.id || 'doc-self';
  };
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>(() => pickDefaultDoctorId(doctors));
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthStr);

  // Doctor Payments & Statement Print History from Storage
  const [doctorPayments, setDoctorPayments] = useState<DoctorPayment[]>(getStoredDoctorPayments);
  const [statementHistory, setStatementHistory] = useState<DoctorStatementPrintRecord[]>(getStoredStatementHistory);
  const [printToast, setPrintToast] = useState<string | null>(null);
  const [localSettings, setLocalSettings] = useState<LabSettings>(() => getStoredSettings());
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenOwnerName, setReopenOwnerName] = useState(settings.currentUser || 'Pravin Pawar (Owner)');
  const [reopenReason, setReopenReason] = useState('');
  const isMonthClosed = isAccountMonthClosed(selectedMonth, localSettings);

  // New Doctor Form State
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocQual, setNewDocQual] = useState('');
  const [newDocClinic, setNewDocClinic] = useState('');
  const [newDocPhone, setNewDocPhone] = useState('');
  const [newDocAddress, setNewDocAddress] = useState('');
  const [newDocCommission, setNewDocCommission] = useState<number>(20);

  // Doctor Payment / Adjustment Modal State (Section 28)
  const [showPayModal, setShowPayModal] = useState(false);
  const [payDate, setPayDate] = useState<string>(todayStr);
  const [payEntryType, setPayEntryType] = useState<'Payment' | 'Direct Deduction' | 'Direct Credit'>('Payment');
  const [payAmount, setPayAmount] = useState<number | ''>('');
  const [payMode, setPayMode] = useState<DoctorPayment['paymentMode']>('Cash');
  const [payTxnId, setPayTxnId] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payRemarks, setPayRemarks] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);
  const [isEditingCommission, setIsEditingCommission] = useState(false);
  const [editCommissionVal, setEditCommissionVal] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    setDoctorPayments(getStoredDoctorPayments());
    setStatementHistory(getStoredStatementHistory());
    setLocalSettings(getStoredSettings());
    setReopenOwnerName(settings.currentUser || 'Pravin Pawar (Owner)');
    setConfirmDeleteDocId(null);
    setPayError(null);
    setIsEditingCommission(false);
    setPayDate(todayStr);
  }, [isOpen, settings, todayStr]);

  useEffect(() => {
    if (doctors.length > 0 && !doctors.some((d) => d.id === selectedDoctorId)) {
      setSelectedDoctorId(pickDefaultDoctorId(doctors));
    }
  }, [doctors, selectedDoctorId]);

  const currentDoctor = useMemo(() => {
    return doctors.find((d) => d.id === selectedDoctorId) || doctors[0];
  }, [doctors, selectedDoctorId]);

  // Compute monthly ledger with opening balance, valid charges, payments, and closing balance
  const ledger = useMemo(() => {
    if (!currentDoctor) {
      return {
        openingBalance: 0,
        monthEntries: [],
        totalValidCharges: 0,
        totalPaymentsMade: 0,
        closingBalance: 0,
      };
    }
    return computeDoctorMonthlyLedger(currentDoctor.name, selectedMonth, reports, doctorPayments);
  }, [currentDoctor, selectedMonth, reports, doctorPayments]);

  // Previous Month ledger for Comparison Report
  const prevMonthLedger = useMemo(() => {
    if (!currentDoctor) return { totalValidCharges: 0, totalPaymentsMade: 0, closingBalance: 0 };
    return computeDoctorMonthlyLedger(currentDoctor.name, prevMonthStr, reports, doctorPayments);
  }, [currentDoctor, prevMonthStr, reports, doctorPayments]);

  // All doctors monthly summary
  const allDoctorsSummary = useMemo(() => {
    return doctors.map((doc) => {
      const docLedger = computeDoctorMonthlyLedger(doc.name, selectedMonth, reports, doctorPayments);
      return {
        doctor: doc,
        openingBalance: docLedger.openingBalance,
        totalValidCharges: docLedger.totalValidCharges,
        totalPaymentsMade: docLedger.totalPaymentsMade,
        closingBalance: docLedger.closingBalance,
        patientCount: docLedger.monthEntries.filter(
          (e) => e.entryKind === 'patient' || (!e.entryKind && !e.patientName.startsWith('['))
        ).length,
      };
    });
  }, [doctors, selectedMonth, reports, doctorPayments]);

  if (!isOpen) return null;

  const handleCreateDoctor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocName.trim()) return;
    onAddDoctor({
      name: newDocName.trim(),
      qualification: newDocQual.trim(),
      clinicName: newDocClinic.trim(),
      mobile: newDocPhone.trim(),
      address: newDocAddress.trim(),
      commissionPercentage: Number(newDocCommission) || 0,
      active: true,
    });
    setNewDocName('');
    setNewDocQual('');
    setNewDocClinic('');
    setNewDocPhone('');
    setNewDocAddress('');
    setNewDocCommission(20);
    setShowAddDoc(false);
  };

  const handlePrintAndLogStatement = () => {
    if (currentDoctor) {
      const { record, history } = saveStatementPrintRecord({
        doctorId: currentDoctor.id,
        doctorName: currentDoctor.name,
        month: selectedMonth,
        printedBy: settings.currentUser || 'Pravin Pawar (Owner)',
        openingBalance: ledger.openingBalance,
        totalValidCharges: ledger.totalValidCharges,
        totalPaymentsMade: ledger.totalPaymentsMade,
        closingBalance: ledger.closingBalance,
      });
      setStatementHistory(history);
      setPrintToast(
        isMr
          ? `✅ स्टेटमेंट ${record.statementNumber} (${record.versionType}) प्रिंट हिस्टरीमध्ये नोंदवले!`
          : `✅ Statement ${record.statementNumber} (${record.versionType}) logged in print history!`
      );
      setTimeout(() => setPrintToast(null), 3500);
    }
    setTimeout(() => window.print(), 100);
  };

  const handleReprintFromHistory = (stmtId: string) => {
    const updated = reprintStatementRecord(stmtId, settings.currentUser || 'Pravin Pawar (Owner)');
    setStatementHistory(updated);
    setTimeout(() => window.print(), 100);
  };

  const handleAddDoctorPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payAmount || payAmount <= 0 || !currentDoctor) return;

    try {
      const updated = addDoctorPayment({
        doctorId: currentDoctor.id,
        doctorName: currentDoctor.name,
        paymentDate: payDate || todayStr,
        amount: Number(payAmount),
        entryType: payEntryType,
        paymentMode: payEntryType === 'Payment' ? payMode : 'Adjustment',
        transactionId: payTxnId.trim() || undefined,
        reference: payRef.trim() || `${payEntryType === 'Direct Deduction' ? 'DED' : payEntryType === 'Direct Credit' ? 'CRD' : 'DOC-PAY'}-${Date.now().toString().slice(-4)}`,
        remarks:
          payRemarks.trim() ||
          (payEntryType === 'Direct Deduction'
            ? 'Direct deduction adjustment'
            : payEntryType === 'Direct Credit'
            ? 'Direct credit adjustment'
            : 'Professional service fee settlement'),
      });

      setDoctorPayments(updated);
      setPayAmount('');
      setPayDate(todayStr);
      setPayTxnId('');
      setPayRef('');
      setPayRemarks('');
      setPayError(null);
      setPayEntryType('Payment');
      setShowPayModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('ACCOUNT_MONTH_CLOSED')) {
        setPayError(
          isMr
            ? '🔒 हा हिशोब महिना बंद (Closed) आहे. आधी महिना Reopen करा.'
            : '🔒 This account month is closed. Reopen the month first.'
        );
      } else {
        setPayError(isMr ? 'पेमेंट नोंदवताना त्रुटी आली.' : 'Failed to record payment.');
      }
    }
  };

  const handleExportCSV = () => {
    const BOM = '\uFEFF';
    let lines: string[] = [];

    if (activeReportTab === 'all-doctors-summary') {
      lines = [
        `"${settings.labName} - All Doctors Monthly Summary (${selectedMonth})"`,
        '',
        '"Doctor Name","Clinic","Patient Count","Opening Balance","Valid Charges","Payments Made","Closing Balance"',
        ...allDoctorsSummary.map((d) =>
          `"${d.doctor.name}","${d.doctor.clinicName || '-'}",${d.patientCount},${d.openingBalance},${d.totalValidCharges},${d.totalPaymentsMade},${d.closingBalance}`
        ),
      ];
    } else {
      lines = [
        `"${settings.labName} - Doctor Statement / Ledger"`,
        `"Doctor: ${currentDoctor?.name || 'All'}"`,
        `"Month: ${selectedMonth}"`,
        `"Opening Balance: ₹${ledger.openingBalance}"`,
        '',
        '"Date","Particulars / Patient Reference","Bill No. / Ref","Bill Amount","Valid Charges (₹)","Paid to Doctor (₹)","Running Balance (₹)"',
        ...ledger.monthEntries.map((e) =>
          `"${e.date}","${e.patientName}","${e.billNumber}",${e.billAmount},${e.validCharge},${e.paidToDoctor},${e.balance}`
        ),
        '',
        '"--- SUMMARY ---"',
        `"Opening Balance",${ledger.openingBalance}`,
        `"Total Valid Charges",${ledger.totalValidCharges}`,
        `"Total Payments Made",${ledger.totalPaymentsMade}`,
        `"Closing Balance",${ledger.closingBalance}`,
      ];
    }

    const blob = new Blob([BOM + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Doctor_Statement_${(currentDoctor?.name || 'All').replace(/[^a-zA-Z0-9]/g, '_')}_${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Native Print-Ready Excel (.xlsx) Export — 100% offline via xlsx
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const isAllTab = activeReportTab === 'all-doctors-summary';
    if (isAllTab) {
      const aoa: Array<Array<string | number>> = [
        [`${settings.labName} - All Doctors Monthly Summary`],
        [`Month: ${selectedMonth}`, '', '', `Printed: ${formatLedgerDateDMY(todayStr)}`],
        [],
        ['Doctor Name', 'Clinic / Hospital', 'Rate (%)', 'Patients', 'Opening Balance (INR)', 'Charges (INR)', 'Paid (INR)', 'Closing Balance (INR)'],
        ...allDoctorsSummary.map((d) => [
          d.doctor.name,
          d.doctor.clinicName || '-',
          d.doctor.commissionPercentage ?? 0,
          d.patientCount,
          d.openingBalance,
          d.totalValidCharges,
          d.totalPaymentsMade,
          d.closingBalance,
        ]),
        [],
        [
          'TOTAL',
          '',
          '',
          allDoctorsSummary.reduce((s, d) => s + d.patientCount, 0),
          allDoctorsSummary.reduce((s, d) => s + d.openingBalance, 0),
          allDoctorsSummary.reduce((s, d) => s + d.totalValidCharges, 0),
          allDoctorsSummary.reduce((s, d) => s + d.totalPaymentsMade, 0),
          allDoctorsSummary.reduce((s, d) => s + d.closingBalance, 0),
        ],
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 28 },
        { wch: 22 },
        { wch: 10 },
        { wch: 10 },
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 18 },
      ];
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
      (ws as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
      XLSX.utils.book_append_sheet(wb, ws, 'All Doctors');
      XLSX.writeFile(wb, `All_Doctors_Summary_${selectedMonth}.xlsx`);
    } else {
      const docName = currentDoctor?.name || 'Doctor';
      const rate = currentDoctor?.commissionPercentage ?? 0;
      const aoa: Array<Array<string | number>> = [
        [`${settings.labName} - Doctor Monthly Statement / Ledger`],
        [`Doctor: ${docName}`, '', `Clinic: ${currentDoctor?.clinicName || '-'}`, '', `Rate: ${rate}%`, `Month: ${selectedMonth}`],
        [`Printed On: ${formatLedgerDateDMY(todayStr)}`, '', '', '', `Opening Balance: INR ${ledger.openingBalance}`],
        [],
        ['Date', 'Particulars / Patient Reference', 'Bill / Ref No', 'Status', 'Bill Amount (INR)', 'Charges (INR)', 'Paid to Doctor (INR)', 'Running Balance (INR)'],
        [
          formatLedgerDateDMY(`${selectedMonth}-01`),
          'Opening Balance Brought Forward',
          'B/F',
          '',
          '',
          '',
          '',
          ledger.openingBalance,
        ],
        ...ledger.monthEntries.map((e) => [
          formatLedgerDateDMY(e.date),
          e.patientName,
          e.billNumber,
          e.statusNote || '',
          e.billAmount > 0 ? e.billAmount : '',
          e.validCharge !== 0 ? e.validCharge : '',
          e.paidToDoctor > 0 ? e.paidToDoctor : '',
          e.balance,
        ]),
        [],
        ['', 'SUMMARY (TOTALS)', '', '', '', ledger.totalValidCharges, ledger.totalPaymentsMade, ledger.closingBalance],
        ['', 'Opening Balance (INR)', ledger.openingBalance],
        ['', 'Total Charges / Adjustments (INR)', ledger.totalValidCharges],
        ['', 'Total Payments Made (INR)', ledger.totalPaymentsMade],
        ['', 'Closing Balance (INR)', ledger.closingBalance],
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [
        { wch: 13 },
        { wch: 32 },
        { wch: 16 },
        { wch: 13 },
        { wch: 15 },
        { wch: 14 },
        { wch: 16 },
        { wch: 18 },
      ];
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];
      (ws as Record<string, unknown>)['!pageSetup'] = { paperSize: 9, orientation: 'portrait', fitToWidth: 1, fitToHeight: 0 };
      XLSX.utils.book_append_sheet(wb, ws, 'Doctor Ledger');
      XLSX.writeFile(wb, `Doctor_Ledger_${docName.replace(/[^a-zA-Z0-9]/g, '_')}_${selectedMonth}.xlsx`);
    }
    setPrintToast(
      isMr
        ? 'Excel (.xlsx) फाइल तयार व डाउनलोड झाली — थेट प्रिंट किंवा WhatsApp करता येईल!'
        : 'Excel (.xlsx) file downloaded — print-ready & shareable!'
    );
    setTimeout(() => setPrintToast(null), 3500);
  };

  return (
    <div className="doctor-statement-print-overlay fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body > #root > div > *:not(.doctor-statement-print-overlay) {
            display: none !important;
          }
          .doctor-statement-print-overlay {
            position: static !important;
            inset: auto !important;
            display: block !important;
            background: #ffffff !important;
            padding: 0 !important;
            margin: 0 !important;
            overflow: visible !important;
            width: 100% !important;
            height: auto !important;
            zoom: 1 !important;
            transform: none !important;
          }
          .doctor-statement-print-modal {
            max-width: 100% !important;
            width: 100% !important;
            max-height: none !important;
            height: auto !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }
          .doctor-statement-print-body {
            overflow: visible !important;
            max-height: none !important;
            padding: 0 !important;
          }
          .doctor-statement-print-body .max-h-80,
          .doctor-statement-print-body .max-h-96,
          .doctor-statement-print-body .overflow-y-auto,
          .doctor-statement-print-body .overflow-x-auto {
            max-height: none !important;
            overflow: visible !important;
          }
          .doctor-statement-print-body table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-size: 9.5pt !important;
          }
          .doctor-statement-print-body tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .doctor-statement-print-body button {
            display: none !important;
          }
        }
      `}</style>
      <div className="doctor-statement-print-modal bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-slate-300 flex flex-col max-h-[94vh] overflow-hidden animate-in fade-in text-slate-900">
        {/* Header */}
        <div className="no-print p-3 sm:p-4 pl-chrome-bar flex items-center justify-between border-b-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[#0F766E] rounded-lg text-white shadow-xs border border-[#0A4F49]">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2 text-[#152230]">
                <span>{isMr ? 'डॉक्टर व्यवस्थापन व बिझनेस लेजर (Doctor Accounting)' : 'Doctor Management & Accounting'}</span>
                <span className="text-[10px] bg-white text-[#0F524C] border border-[#0F766E] px-1.5 py-0.5 rounded font-mono font-extrabold">Module 3</span>
              </h2>
              <p className="text-[11px] font-semibold text-[#334155]">
                {isMr ? 'वैध सेवा मानधन, करारानुसार देय रक्कम व पारदर्शक व्यवहार लेजर' : 'Transparent professional fee settlement ledger'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pl-btn-tactile min-h-[36px] min-w-[36px] flex items-center justify-center bg-white hover:bg-[#FEE2E2] text-[#152230] hover:text-[#991B1B] border border-[#64748B] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Ethical & Legal Compliance Notice */}
        <div className="no-print bg-amber-50/90 border-b border-amber-200 px-4 py-2 flex items-center gap-2 text-xs text-amber-950">
          <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
          <p className="leading-tight">
            <strong>{isMr ? 'वैद्यकीय नैतिक व कायदेशीर सूचना:' : 'Ethical Notice:'}</strong>{' '}
            {isMr
              ? 'हे लेजर डॉक्टरांनी प्रत्यक्ष दिलेल्या अधिकृत सेवा, मानधन किंवा कायदेशीर करारानुसार देय रकमांच्या पारदर्शक नोंदीसाठी आहे. अनैतिक कमिशनसाठी सॉफ्टवेअरचा वापर करू नये.'
              : 'This ledger records legitimate professional services, institutional contracts, and official fee settlements in compliance with medical regulations.'}
          </p>
        </div>

        {/* Navigation Tabs for 10 Doctor Reports */}
        <div className="no-print bg-slate-100 border-b border-slate-200 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto text-xs font-bold scrollbar-thin">
          <button
            type="button"
            onClick={() => setActiveReportTab('monthly-statement')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'monthly-statement' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '१. मासिक स्टेटमेंट (Monthly Statement)' : '1. Monthly Statement'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('date-wise-ledger')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'date-wise-ledger' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '२. तारीखनिहाय लेजर' : '2. Date-wise Ledger'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('patient-reference')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'patient-reference' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '३. रुग्ण संदर्भ यादी (अधिकृत)' : '3. Patient List'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('payment-history')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'payment-history' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '४. पेमेंट इतिहास' : '4. Payment History'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('all-doctors-summary')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'all-doctors-summary' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '५. सर्व डॉक्टरांचा सारांश' : '5. All Doctors Summary'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('mom-comparison')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'mom-comparison' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? '६. मागील vs चालू महिना' : '6. MoM Comparison'}
          </button>
          <button
            type="button"
            onClick={() => setActiveReportTab('statement-history')}
            className={`px-3 py-1 rounded-lg transition whitespace-nowrap cursor-pointer ${
              activeReportTab === 'statement-history' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-700 hover:bg-white'
            }`}
          >
            {isMr ? `७. स्टेटमेंट प्रिंट इतिहास (${statementHistory.length})` : `7. Print History (${statementHistory.length})`}
          </button>
        </div>

        {/* Content Body */}
        <div className="doctor-statement-print-body flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {/* Controls Bar: Doctor Select + Month Select + Action Buttons */}
          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center flex-wrap gap-2">
              <span className="font-bold text-slate-700">{isMr ? 'डॉक्टर:' : 'Doctor:'}</span>
              <select
                value={selectedDoctorId}
                onChange={(e) => {
                  setSelectedDoctorId(e.target.value);
                  setIsEditingCommission(false);
                }}
                className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 shadow-2xs"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.clinicName ? `(${d.clinicName})` : ''} {!isDoctorNameSelf(d.name) && d.id !== 'doc-self' ? `• ${d.commissionPercentage ?? 0}%` : ''}
                  </option>
                ))}
              </select>

              {/* Inline Editable Commission % for Selected Non-Self Doctor */}
              {currentDoctor && currentDoctor.id !== 'doc-self' && !isDoctorNameSelf(currentDoctor.name) && (
                isEditingCommission ? (
                  <div className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-300 px-2 py-0.5 rounded-lg">
                    <span className="text-[11px] font-bold text-indigo-900">{isMr ? 'कमिशन %:' : 'Rate %:'}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={0.5}
                      value={editCommissionVal}
                      onChange={(e) => setEditCommissionVal(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                      className="w-14 px-1.5 py-0.5 bg-white border border-indigo-300 rounded font-mono font-bold text-xs text-indigo-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (onUpdateDoctor) {
                          onUpdateDoctor(currentDoctor.id, { commissionPercentage: editCommissionVal });
                        }
                        setIsEditingCommission(false);
                      }}
                      className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer"
                      title={isMr ? 'सेव्ह करा' : 'Save Rate'}
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingCommission(false)}
                      className="px-1.5 py-0.5 bg-white border border-slate-300 text-slate-600 font-bold rounded text-[11px] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!onUpdateDoctor}
                    onClick={() => {
                      setEditCommissionVal(currentDoctor.commissionPercentage ?? 0);
                      setIsEditingCommission(true);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition ${
                      (currentDoctor.commissionPercentage ?? 0) === 0
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-900 hover:bg-indigo-100'
                    } ${onUpdateDoctor ? 'cursor-pointer' : 'cursor-default'}`}
                    title={isMr ? 'या डॉक्टरची कमिशन टक्केवारी बदला' : 'Edit doctor commission %'}
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{currentDoctor.commissionPercentage ?? 0}%</span>
                  </button>
                )
              )}

              <span className="font-bold text-slate-700 ml-1">{isMr ? 'महिना:' : 'Month:'}</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-bold font-mono"
              />

              <button
                type="button"
                onClick={() => setShowAddDoc(!showAddDoc)}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg transition cursor-pointer flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isMr ? '+ नवीन डॉक्टर' : '+ New Doctor'}</span>
              </button>

              {onDeleteDoctor &&
                currentDoctor &&
                currentDoctor.id !== 'doc-self' &&
                !isDoctorNameSelf(currentDoctor.name) && (
                  confirmDeleteDocId === currentDoctor.id ? (
                    <div className="flex items-center gap-1 bg-rose-50 border border-rose-300 px-2 py-0.5 rounded-lg">
                      <span className="text-[11px] font-bold text-rose-900">
                        {isMr ? 'हटवायचे?' : 'Delete?'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteDoctor(currentDoctor.id);
                          setConfirmDeleteDocId(null);
                        }}
                        className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded text-[11px] cursor-pointer"
                      >
                        {isMr ? 'होय' : 'Yes'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDocId(null)}
                        className="px-1.5 py-0.5 bg-white border border-slate-300 text-slate-700 font-bold rounded text-[11px] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteDocId(currentDoctor.id)}
                      className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-lg transition cursor-pointer flex items-center gap-1"
                      title={isMr ? 'निवडलेले डॉक्टर नाव यादीतून हटवा' : 'Delete selected doctor from lists'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isMr ? 'डॉक्टर हटवा' : 'Delete'}</span>
                    </button>
                  )
                )}
            </div>

            <div className="flex items-center flex-wrap gap-1.5">
              {/* PART 10.10 Monthly Account Close / Reopen Lock */}
              {isMonthClosed ? (
                <button
                  type="button"
                  onClick={() => setShowReopenModal(true)}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-lg transition cursor-pointer shadow-xs"
                  title={isMr ? 'हा महिना लॉक आहे; पुन्हा उघडण्यासाठी Owner मंजुरी आवश्यक' : 'Month Closed/Locked; click to Reopen with Owner Approval'}
                >
                  <span>🔒 {isMr ? 'महिना लॉक (Reopen)' : 'Closed (Owner Reopen)'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const nextS = closeAccountMonth(selectedMonth, settings.currentUser || 'Owner');
                    setLocalSettings(nextS);
                    setPrintToast(isMr ? `🔒 ${selectedMonth} चा हिशोब बंद (Close) केला!` : `🔒 Month ${selectedMonth} closed & locked!`);
                    setTimeout(() => setPrintToast(null), 3500);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-white font-bold rounded-lg transition cursor-pointer"
                  title={isMr ? 'महिना हिशोब बंद (Close Month) करा' : 'Close & Lock Month Accounts (PART 10.10)'}
                >
                  <span>🔐 {isMr ? 'महिना क्लोज करा' : 'Close Month'}</span>
                </button>
              )}

              {/* Record Payment Button (Locked when month is closed) */}
              <button
                type="button"
                disabled={isMonthClosed}
                onClick={() => {
                  setPayAmount(ledger.closingBalance > 0 ? ledger.closingBalance : '');
                  setShowPayModal(true);
                }}
                className={`flex items-center gap-1 px-3 py-1.5 font-bold rounded-lg transition shadow-xs ${
                  isMonthClosed
                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                }`}
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{isMr ? '+ मानधन / पेमेंट नोंदवा' : '+ Record Payment'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportExcel}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-teal-700 hover:bg-teal-600 text-white font-bold rounded-lg transition cursor-pointer"
                title={isMr ? 'प्रिंट-रेडी Excel (.xlsx) फाईल डाउनलोड करा' : 'Download Print-Ready Excel (.xlsx)'}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="flex items-center gap-1 px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg transition cursor-pointer"
                title={isMr ? 'CSV फाईल डाउनलोड करा' : 'Export CSV'}
              >
                <Download className="w-3.5 h-3.5" />
                <span className="text-[11px]">CSV</span>
              </button>
              <button
                type="button"
                onClick={handlePrintAndLogStatement}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg transition cursor-pointer"
                title={isMr ? "स्टेटमेंट प्रिंट करा व ९.१३ इतिहासात जतन करा" : "Print Statement & Log History (9.13)"}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isMr ? 'प्रिंट व नोंद' : 'Print'}</span>
              </button>
            </div>
          </div>

          {showReopenModal && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2 text-xs">
              <div className="font-black text-amber-950">
                🔓 {isMr ? `${selectedMonth} महिना पुन्हा उघडा (Owner Approval Required)` : `Reopen Closed Month ${selectedMonth} (Owner Approval)`}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={reopenOwnerName}
                  onChange={(e) => setReopenOwnerName(e.target.value)}
                  placeholder="Owner Name"
                  className="px-2 py-1 bg-white border border-amber-300 rounded font-bold"
                />
                <input
                  type="text"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder={isMr ? 'पुन्हा उघडण्याचे कारण...' : 'Mandatory reason for reopening...'}
                  className="px-2 py-1 bg-white border border-amber-300 rounded"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-3 py-1 bg-slate-200 rounded font-bold cursor-pointer"
                >
                  {isMr ? 'रद्द' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!reopenReason.trim()) return;
                    const nextS = reopenAccountMonthWithApproval(selectedMonth, reopenOwnerName.trim() || 'Owner', reopenReason.trim());
                    setLocalSettings(nextS);
                    setReopenReason('');
                    setShowReopenModal(false);
                    setPrintToast(isMr ? `🔓 ${selectedMonth} महिना Owner मंजुरीने पुन्हा उघडला!` : `🔓 ${selectedMonth} reopened with Owner Approval!`);
                  }}
                  className="px-3 py-1 bg-amber-600 text-white rounded font-bold cursor-pointer"
                >
                  {isMr ? 'मंजुरी देऊन उघडा' : 'Approve & Reopen'}
                </button>
              </div>
            </div>
          )}

          {printToast && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-1.5 rounded-lg text-xs font-bold">
              {printToast}
            </div>
          )}

          {/* Add Doctor Drawer */}
          {showAddDoc && (
            <form onSubmit={handleCreateDoctor} className="bg-indigo-50/60 p-3 rounded-xl border border-indigo-200 space-y-2 text-xs animate-in fade-in">
              <div className="font-bold text-xs text-indigo-950 uppercase">{isMr ? 'नवीन डॉक्टर प्रोफाइल तयार करा' : 'Create Doctor Profile'}</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'नाव:*' : 'Name:*'}</label>
                  <input
                    type="text"
                    required
                    value={newDocName}
                    onChange={(e) => setNewDocName(e.target.value)}
                    placeholder="उदा. Dr. आनंद जोशी"
                    className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'पदवी / शिक्षण:' : 'Degree:'}</label>
                  <input
                    type="text"
                    value={newDocQual}
                    onChange={(e) => setNewDocQual(e.target.value)}
                    placeholder="उदा. M.D. (Medicine)"
                    className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'हॉस्पिटल / क्लिनिक:' : 'Clinic:'}</label>
                  <input
                    type="text"
                    value={newDocClinic}
                    onChange={(e) => setNewDocClinic(e.target.value)}
                    placeholder="उदा. जोशी मल्टिस्पेशालिटी"
                    className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'कमिशन टक्केवारी (%):' : 'Commission %:'}</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newDocCommission}
                    onChange={(e) => setNewDocCommission(Number(e.target.value) || 0)}
                    placeholder="20"
                    className="w-full px-2 py-1 bg-white border border-indigo-300 rounded text-xs font-mono font-bold text-indigo-700"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddDoc(false)}
                  className="px-2.5 py-1 bg-slate-200 text-slate-700 font-bold rounded cursor-pointer"
                >
                  {isMr ? 'रद्द' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-4 py-1 bg-indigo-600 text-white font-bold rounded shadow-xs cursor-pointer"
                >
                  {isMr ? 'डॉक्टर जतन करा' : 'Save Doctor'}
                </button>
              </div>
            </form>
          )}

          {/* Record Doctor Payment Modal */}
          {showPayModal && (
            <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in">
              <form onSubmit={handleAddDoctorPaymentSubmit} className="bg-white rounded-2xl max-w-md w-full p-4 space-y-3 text-slate-900 border border-slate-300 shadow-2xl text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h3 className="font-black text-sm uppercase flex items-center gap-1.5 text-emerald-950">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span>{isMr ? 'मानधन / देयक नोंदवा (Doctor Payment Entry)' : 'Record Doctor Payment'}</span>
                  </h3>
                  <button type="button" onClick={() => setShowPayModal(false)} className="text-slate-400 font-bold">✕</button>
                </div>

                <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 flex justify-between font-bold">
                  <span>{currentDoctor?.name}</span>
                  <span className={ledger.closingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                    {isMr ? 'बाकी देय:' : 'Due:'} ₹{ledger.closingBalance}
                  </span>
                </div>

                {payError && (
                  <div className="bg-rose-50 border border-rose-300 text-rose-900 px-2.5 py-1.5 rounded-lg text-[11px] font-bold">
                    {payError}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-700 block">
                    {isMr ? 'नोंद प्रकार (Entry Type - Sec 28):' : 'Entry Type (Sec 28):'}
                  </label>
                  <select
                    value={payEntryType}
                    onChange={(e) => setPayEntryType(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 bg-indigo-50 border border-indigo-200 rounded-lg text-xs font-black text-indigo-900"
                  >
                    <option value="Payment">{isMr ? 'नियमित पेमेंट (Payment Paid)' : 'Regular Payment Paid'}</option>
                    <option value="Direct Deduction">{isMr ? 'डायरेक्ट वजावट (Direct Deduction -)' : 'Direct Deduction (-)'}</option>
                    <option value="Direct Credit">{isMr ? 'डायरेक्ट क्रेडिट / जमा (Direct Credit +)' : 'Direct Credit (+)'}</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-700 block">{isMr ? 'तारीख (Payment Date):*' : 'Payment Date:*'}</label>
                    <input
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-700 block">{isMr ? 'रक्कम (₹ Amount):*' : 'Amount:*'}</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-sm font-bold font-mono text-emerald-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'पेमेंट पद्धत:' : 'Payment Mode:'}</label>
                    <select
                      value={payMode}
                      onChange={(e) => setPayMode(e.target.value as any)}
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-bold"
                    >
                      <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                      <option value="UPI">UPI (Google Pay/PhonePe)</option>
                      <option value="Cheque">Cheque (धनादेश)</option>
                      <option value="Cash">Cash (रोख)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'व्यवहार आयडी / चेक क्र.:' : 'Txn / Cheque No:'}</label>
                    <input
                      type="text"
                      value={payTxnId}
                      onChange={(e) => setPayTxnId(e.target.value)}
                      placeholder="e.g. UTR-98765432"
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded-md text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">{isMr ? 'तपशील / शेरा (Remarks):' : 'Remarks:'}</label>
                  <input
                    type="text"
                    value={payRemarks}
                    onChange={(e) => setPayRemarks(e.target.value)}
                    placeholder="उदा. ऑक्टोबर महिना कन्सल्टिंग सेवा मानधन..."
                    className="w-full px-2 py-1 bg-white border border-slate-300 rounded-md text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowPayModal(false)}
                    className="px-3 py-1.5 bg-slate-200 text-slate-700 font-bold rounded-lg cursor-pointer"
                  >
                    {isMr ? 'रद्द' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg shadow-xs cursor-pointer"
                  >
                    {isMr ? 'पेमेंट नोंदवा' : 'Save Payment'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* FINANCIAL SUMMARY CARDS (Part 3 Module 4) */}
          {activeReportTab !== 'all-doctors-summary' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {/* Opening Balance */}
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">{isMr ? 'मागील बाकी (Opening Balance)' : 'Opening Balance'}</span>
                  <div className="text-lg font-black text-slate-900 mt-1 font-mono">₹{ledger.openingBalance}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{isMr ? 'मागील महिन्यांची बाकी' : 'Carried forward'}</div>
                </div>

                {/* Current Month Valid Charges */}
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">{isMr ? 'चालू महिना देय मानधन' : 'Valid Charges'}</span>
                  <div className="text-lg font-black text-indigo-700 mt-1 font-mono">₹{ledger.totalValidCharges}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{ledger.monthEntries.filter((e) => e.validCharge !== 0).length} {isMr ? 'व्यवहार' : 'entries'}</div>
                </div>

                {/* Payments Made */}
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">{isMr ? 'लॅबने दिलेले पेमेंट' : 'Payments Made'}</span>
                  <div className="text-lg font-black text-emerald-700 mt-1 font-mono">₹{ledger.totalPaymentsMade}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Paid to Doctor</div>
                </div>

                {/* Closing Balance */}
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">{isMr ? 'अंतिम बाकी (Closing Balance)' : 'Closing Balance'}</span>
                  <div className={`text-lg font-black mt-1 font-mono ${ledger.closingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                    ₹{ledger.closingBalance}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {ledger.closingBalance > 0 ? (isMr ? 'लॅबकडून देणे बाकी' : 'Outstanding') : (isMr ? 'ॲडव्हान्स / निल' : 'Advance / Nil')}
                  </div>
                </div>
              </div>

              {/* Master Commission Accounting Formula Banner + Section 12.4 Clarity */}
              <div className="bg-indigo-50/80 border border-indigo-200 px-3 py-1.5 rounded-lg text-[11px] text-indigo-950 flex flex-wrap items-center justify-between gap-1.5 font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-indigo-900">📊 {isMr ? 'सूत्र:' : 'Formula:'}</span>
                  <span>Commission Base = Collected Bill – Cost – Expense – Discount – Concession – Outsource – Uncollected Due</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] bg-amber-100 text-amber-900 px-1.5 py-0.2 rounded font-bold">
                    {isMr ? '12.4: न वसूल झालेली रुग्ण बाकी स्टेटमेंटमध्ये नाही' : '12.4: Uncollected Due Excluded'}
                  </span>
                  <span className="text-[10px] bg-emerald-100 text-emerald-900 px-1.5 py-0.2 rounded font-bold">
                    Self Patient = 0%
                  </span>
                </div>
              </div>
            </>
          )}

          {/* VIEW 1: MONTHLY STATEMENT & DATE-WISE LEDGER */}
          {(activeReportTab === 'monthly-statement' || activeReportTab === 'date-wise-ledger') && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 uppercase tracking-wider">
                  {currentDoctor?.name} • {selectedMonth} {isMr ? 'लेजर तपशील' : 'Ledger Entries'} ({ledger.monthEntries.length})
                </span>
                <span className="text-[10px] text-slate-500">
                  Total Payable = Opening (₹{ledger.openingBalance}) + Charges (₹{ledger.totalValidCharges})
                </span>
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-100/70">
                      <th className="py-2 px-2.5">{isMr ? 'तारीख' : 'Date'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'तपशील / रुग्ण संदर्भ' : 'Particulars / Patient'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'बिल / संदर्भ क्र.' : 'Bill / Ref No'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'बिल रक्कम (₹)' : 'Bill (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'वैध देय रक्कम (₹)' : 'Charges (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'दिलेले पेमेंट (₹)' : 'Paid (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'शिल्लक बाकी (₹)' : 'Balance (₹)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* Opening Balance Row */}
                    <tr className="bg-slate-50 font-bold text-slate-800">
                      <td className="py-2 px-2.5 font-mono text-[11px]">{formatLedgerDateDMY(`${selectedMonth}-01`)}</td>
                      <td colSpan={5} className="py-2 px-2.5">
                        {isMr ? 'मागील महिन्याची शिल्लक बाकी (Opening Balance B/F)' : 'Opening Balance Brought Forward'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono font-black text-slate-900">₹{ledger.openingBalance}</td>
                    </tr>

                    {ledger.monthEntries.map((e, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 transition">
                        <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">{formatLedgerDateDMY(e.date)}</td>
                        <td className="py-2 px-2.5 font-bold text-slate-900">
                          <span>{e.patientName}</span>
                          {e.statusNote && e.statusNote !== 'OK' && e.statusNote !== 'Paid' && (
                            <span className={`ml-1.5 inline-block px-1.5 py-0.2 rounded text-[9px] font-bold ${
                              e.statusNote === 'Unpaid due'
                                ? 'bg-amber-100 text-amber-900'
                                : e.statusNote === 'Deduction'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              {e.statusNote}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 font-mono text-[11px] text-sky-700 font-semibold">{e.billNumber}</td>
                        <td className="py-2 px-2.5 text-right font-mono text-slate-700">{e.billAmount > 0 ? `₹${e.billAmount}` : '-'}</td>
                        <td className={`py-2 px-2.5 text-right font-mono font-bold ${e.validCharge < 0 ? 'text-rose-700' : 'text-indigo-700'}`}>
                          {e.validCharge !== 0
                            ? e.validCharge < 0
                              ? `-₹${Math.abs(e.validCharge)}`
                              : `₹${e.validCharge}`
                            : '-'}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-black text-emerald-700">{e.paidToDoctor > 0 ? `₹${e.paidToDoctor}` : '-'}</td>
                        <td className="py-2 px-2.5 text-right font-mono font-black text-slate-900">₹{e.balance}</td>
                      </tr>
                    ))}

                    {/* Closing Summary Row */}
                    <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-300">
                      <td colSpan={4} className="py-2 px-2.5 text-right uppercase text-[11px]">
                        {isMr ? 'चालू महिना एकूण (Total) व अंतिम बाकी:' : 'Month Total & Closing Balance:'}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-indigo-800">₹{ledger.totalValidCharges}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-emerald-800">₹{ledger.totalPaymentsMade}</td>
                      <td className={`py-2 px-2.5 text-right font-mono ${ledger.closingBalance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        ₹{ledger.closingBalance}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 2: ALL DOCTORS MONTHLY SUMMARY (Part 3 Module 6 #8) */}
          {activeReportTab === 'all-doctors-summary' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold">
                <span className="uppercase text-slate-800 tracking-wider">
                  {isMr ? `सर्व डॉक्टरांचा मासिक हिशोब सारांश (${selectedMonth})` : `All Doctors Monthly Summary (${selectedMonth})`}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">{allDoctorsSummary.length} {isMr ? 'डॉक्टर' : 'doctors'}</span>
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-100/70">
                      <th className="py-2 px-2.5">{isMr ? 'डॉक्टर नाव' : 'Doctor Name'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'क्लिनिक / हॉस्पिटल' : 'Clinic / Hospital'}</th>
                      <th className="py-2 px-2.5 text-center">{isMr ? 'रुग्ण संख्या' : 'Patients'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'मागील बाकी (₹)' : 'Opening (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'देय मानधन (₹)' : 'Charges (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'दिलेले पेमेंट (₹)' : 'Paid (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'अंतिम बाकी (₹)' : 'Closing (₹)'}</th>
                      {onDeleteDoctor && <th className="py-2 px-2.5 text-center">{isMr ? 'कृती' : 'Action'}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allDoctorsSummary.map((item) => {
                      const canDelete =
                        Boolean(onDeleteDoctor) &&
                        item.doctor.id !== 'doc-self' &&
                        !isDoctorNameSelf(item.doctor.name);
                      return (
                        <tr key={item.doctor.id} className="hover:bg-slate-50 transition">
                          <td className="py-2 px-2.5 font-bold text-slate-900">{item.doctor.name}</td>
                          <td className="py-2 px-2.5 text-slate-600">{item.doctor.clinicName || '-'}</td>
                          <td className="py-2 px-2.5 text-center font-mono font-bold text-sky-800">{item.patientCount}</td>
                          <td className="py-2 px-2.5 text-right font-mono font-semibold text-slate-700">₹{item.openingBalance}</td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-indigo-700">₹{item.totalValidCharges}</td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-emerald-700">₹{item.totalPaymentsMade}</td>
                          <td className={`py-2 px-2.5 text-right font-mono font-black ${item.closingBalance > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                            ₹{item.closingBalance}
                          </td>
                          {onDeleteDoctor && (
                            <td className="py-2 px-2.5 text-center">
                              {canDelete ? (
                                confirmDeleteDocId === item.doctor.id ? (
                                  <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-300 px-1.5 py-0.5 rounded">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeleteDoctor(item.doctor.id);
                                        setConfirmDeleteDocId(null);
                                      }}
                                      className="text-[11px] font-black text-rose-700 cursor-pointer"
                                    >
                                      {isMr ? 'होय' : 'Yes'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteDocId(null)}
                                      className="text-[11px] font-bold text-slate-600 cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteDocId(item.doctor.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                    title={isMr ? 'डॉक्टर हटवा' : 'Delete doctor'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              ) : (
                                <span className="text-[10px] text-slate-400">-</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 3: MoM COMPARISON REPORT (Part 3 Module 6 #10) */}
          {activeReportTab === 'mom-comparison' && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-xs">
              <h3 className="font-black text-xs uppercase text-slate-900 tracking-wider flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-indigo-600" />
                <span>{isMr ? 'मागील महिना vs चालू महिना तुलनात्मक विश्लेषण' : 'Month-over-Month Comparison'}</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="font-bold text-xs text-slate-600 uppercase">
                    {isMr ? 'मागील महिना' : 'Previous Month'} ({prevMonthStr})
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span>{isMr ? 'देय मानधन:' : 'Valid Charges:'}</span>
                    <strong className="font-mono text-indigo-700">₹{prevMonthLedger.totalValidCharges}</strong>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span>{isMr ? 'दिलेले पेमेंट:' : 'Payments Made:'}</span>
                    <strong className="font-mono text-emerald-700">₹{prevMonthLedger.totalPaymentsMade}</strong>
                  </div>
                  <div className="flex justify-between items-center text-xs border-t border-slate-200 pt-1">
                    <span>{isMr ? 'अंतिम बाकी:' : 'Closing Balance:'}</span>
                    <strong className="font-mono text-rose-600">₹{prevMonthLedger.closingBalance}</strong>
                  </div>
                </div>

                <div className="p-3 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2">
                  <div className="font-bold text-xs text-indigo-900 uppercase">
                    {isMr ? 'चालू महिना' : 'Current Month'} ({selectedMonth})
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span>{isMr ? 'देय मानधन:' : 'Valid Charges:'}</span>
                    <strong className="font-mono text-indigo-700">₹{ledger.totalValidCharges}</strong>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span>{isMr ? 'दिलेले पेमेंट:' : 'Payments Made:'}</span>
                    <strong className="font-mono text-emerald-700">₹{ledger.totalPaymentsMade}</strong>
                  </div>
                  <div className="flex justify-between items-center text-xs border-t border-indigo-200 pt-1">
                    <span>{isMr ? 'अंतिम बाकी:' : 'Closing Balance:'}</span>
                    <strong className="font-mono text-rose-600">₹{ledger.closingBalance}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 4: PAYMENT HISTORY */}
          {activeReportTab === 'payment-history' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold">
                <span className="uppercase text-slate-800 tracking-wider">
                  {currentDoctor?.name} • {isMr ? 'डॉक्टर पेमेंट नोंदी' : 'Doctor Payments History'}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">
                  {doctorPayments.filter((p) => p.doctorId === currentDoctor?.id).length} {isMr ? 'नोंदी' : 'records'}
                </span>
              </div>

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-100/70">
                      <th className="py-2 px-2.5">{isMr ? 'तारीख' : 'Date'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'पद्धत' : 'Mode'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'व्यवहार आयडी / संदर्भ' : 'Txn / Ref'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'शेरा' : 'Remarks'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'रक्कम (₹)' : 'Amount (₹)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {doctorPayments
                      .filter((p) => p.doctorId === currentDoctor?.id || (currentDoctor ? doesDoctorNameMatch(currentDoctor.name, p.doctorName) : false))
                      .map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="py-2 px-2.5 font-mono text-slate-600">{formatLedgerDateDMY(p.paymentDate)}</td>
                          <td className="py-2 px-2.5 font-bold text-slate-800">{p.entryType && p.entryType !== 'Payment' ? p.entryType : p.paymentMode}</td>
                          <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600">{p.transactionId || p.reference || '-'}</td>
                          <td className="py-2 px-2.5 text-slate-600">{p.remarks || '-'}</td>
                          <td className={`py-2 px-2.5 text-right font-mono font-black ${p.entryType === 'Direct Deduction' ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {p.entryType === 'Direct Deduction' ? `-₹${p.amount}` : `₹${p.amount}`}
                          </td>
                        </tr>
                      ))}
                    {doctorPayments.filter((p) => p.doctorId === currentDoctor?.id || (currentDoctor ? doesDoctorNameMatch(currentDoctor.name, p.doctorName) : false)).length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400 text-xs">
                          {isMr ? 'या डॉक्टरसाठी अद्याप कोणतीही पेमेंट नोंद नाही.' : 'No payment records found for this doctor.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 5: PATIENT REFERENCE LIST */}
          {activeReportTab === 'patient-reference' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold">
                <span className="uppercase text-slate-800 tracking-wider">
                  {currentDoctor?.name} • {isMr ? 'रुग्ण संदर्भ यादी' : 'Patient Reference List'} ({selectedMonth})
                </span>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-100/70">
                      <th className="py-2 px-2.5">{isMr ? 'तारीख' : 'Date'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'रुग्ण नाव' : 'Patient Name'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'बिल क्र.' : 'Bill No'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'स्थिती' : 'Status'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'एकूण बिल (₹)' : 'Bill (₹)'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'देय मानधन (₹)' : 'Charge (₹)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const patientRows = ledger.monthEntries.filter(
                        (e) => e.entryKind === 'patient' || (!e.entryKind && !e.patientName.startsWith('['))
                      );
                      if (patientRows.length === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="py-6 text-center text-slate-400 text-xs">
                              {isMr
                                ? `${selectedMonth} मध्ये या डॉक्टरचे कोणतेही रुग्ण आढळले नाहीत.`
                                : `No referred patients found for this doctor in ${selectedMonth}.`}
                            </td>
                          </tr>
                        );
                      }
                      return patientRows.map((e, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">{formatLedgerDateDMY(e.date)}</td>
                          <td className="py-2 px-2.5 font-bold text-slate-900">{e.patientName}</td>
                          <td className="py-2 px-2.5 font-mono text-sky-700">{e.billNumber}</td>
                          <td className="py-2 px-2.5 text-[10px]">
                            <span className={`px-1.5 py-0.5 rounded font-bold ${
                              e.statusNote === 'Unpaid due'
                                ? 'bg-amber-100 text-amber-900'
                                : e.statusNote === '0% rate'
                                ? 'bg-slate-100 text-slate-700'
                                : e.statusNote === 'Cancelled'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-emerald-50 text-emerald-800'
                            }`}>
                              {e.statusNote || 'OK'}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-slate-700">₹{e.billAmount}</td>
                          <td className="py-2 px-2.5 text-right font-mono font-bold text-indigo-700">₹{e.validCharge}</td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* VIEW 6: STATEMENT PRINT HISTORY (Section 9.13) */}
          {activeReportTab === 'statement-history' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold">
                <span className="uppercase text-slate-800 tracking-wider">
                  {isMr ? '९.१३ स्टेटमेंट प्रिंट इतिहास व तुलना (Original vs Revised)' : '9.13 Statement Print History & Comparison'}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">{statementHistory.length} records</span>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase bg-slate-100/70">
                      <th className="py-2 px-2.5">Stmt No</th>
                      <th className="py-2 px-2.5">{isMr ? 'डॉक्टर / महिना' : 'Doctor / Month'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'तारीख / युजर' : 'Date / User'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'आवृत्ती (Version)' : 'Version'}</th>
                      <th className="py-2 px-2.5">{isMr ? 'जुने vs सुधारित तुलना (Comparison)' : 'Old vs Revised'}</th>
                      <th className="py-2 px-2.5 text-right">{isMr ? 'अंतिम बाकी' : 'Closing'}</th>
                      <th className="py-2 px-2.5 text-center">{isMr ? 'Reprint' : 'Reprint'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statementHistory.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 font-mono font-black text-indigo-700">{rec.statementNumber}</td>
                        <td className="py-2 px-2.5">
                          <div className="font-bold text-slate-900">{rec.doctorName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{rec.month}</div>
                        </td>
                        <td className="py-2 px-2.5 text-[11px] text-slate-600">
                          <div className="font-mono">{new Date(rec.printedAt).toLocaleString()}</div>
                          <div className="text-[10px] text-slate-500">{rec.printedBy}</div>
                        </td>
                        <td className="py-2 px-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            rec.versionType === 'Revised' ? 'bg-purple-100 text-purple-900' : 'bg-emerald-100 text-emerald-900'
                          }`}>
                            {rec.versionType}
                          </span>
                          {rec.reprintCount > 0 && (
                            <div className="text-[9px] text-slate-500 mt-0.5">Reprinted {rec.reprintCount}x</div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-[11px]">
                          {rec.previousComparison ? (
                            <div className="space-y-0.5">
                              <div className="text-slate-500">
                                Old ({rec.previousComparison.previousStatementNumber}): Chg ₹{rec.previousComparison.previousValidCharges} • Bal ₹{rec.previousComparison.previousClosingBalance}
                              </div>
                              <div className="font-bold text-indigo-800">
                                New: Chg ₹{rec.totalValidCharges} • Bal ₹{rec.closingBalance}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">Initial Original Print (Chg ₹{rec.totalValidCharges})</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-black text-slate-900">₹{rec.closingBalance}</td>
                        <td className="py-2 px-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleReprintFromHistory(rec.id)}
                            className="px-2 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Reprint</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {statementHistory.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400 text-xs">
                          {isMr ? 'अद्याप कोणतेही स्टेटमेंट प्रिंट केलेले नाही. वरच्या प्रिंट बटणावर क्लिक करा.' : 'No statements printed yet. Click Print above to create an immutable record.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-100 border-t border-slate-200 flex justify-between items-center text-xs">
          <span className="text-slate-500 font-medium">
            {settings.labName} • {isMr ? 'अधिकृत व्यावसायिक हिशोब प्रणाली' : 'Official Professional Accounting'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-lg cursor-pointer"
          >
            {isMr ? 'बंद करा' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
