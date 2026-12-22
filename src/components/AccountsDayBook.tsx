import React, { useState, useMemo, useEffect } from 'react';
import { PatientLabReport, ExpenseEntry, LabSettings } from '../types/pathology';
import {
  addStoredExpense,
  deleteStoredExpense,
  checkExpenseDoubleDeductionRisk,
} from '../utils/storage';
import { DateInputDMY } from './DateInputDMY';
import {
  Wallet,
  TrendingDown,
  TrendingUp,
  Plus,
  Trash2,
  Printer,
  Download,
  Calendar,
  QrCode,
  Banknote,
  CheckCircle,
  AlertTriangle,
} from 'lucide-react';

interface AccountsDayBookProps {
  reports: PatientLabReport[];
  expenses: ExpenseEntry[];
  onExpensesChange: (updated: ExpenseEntry[]) => void;
  settings: LabSettings;
  language: 'mr' | 'en';
}

export const AccountsDayBook: React.FC<AccountsDayBookProps> = ({
  reports,
  expenses,
  onExpensesChange,
  settings,
  language,
}) => {
  const isMr = language === 'mr';
  const todayStr = new Date().toISOString().slice(0, 10);

  // View Mode: Daily vs Periodic Range (Section 13)
  const [viewMode, setViewMode] = useState<'daily' | 'periodic'>('daily');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [startDate, setStartDate] = useState(todayStr.slice(0, 8) + '01');
  const [endDate, setEndDate] = useState(todayStr);

  // New Expense form state with Zero-Double-Deduction support
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expDate, setExpDate] = useState(todayStr);
  const [expName, setExpName] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseEntry['category']>('Reagent / Kits');
  const [expDeductionMode, setExpDeductionMode] =
    useState<NonNullable<ExpenseEntry['deductionMode']>>('lab_accounting_only');
  const [linkedReportId, setLinkedReportId] = useState('');
  const [linkedTestName, setLinkedTestName] = useState('');
  const [expDescription, setExpDescription] = useState('');
  const [expRemarks, setExpRemarks] = useState('');
  const [expAmount, setExpAmount] = useState<number | ''>('');
  const [expPaymentMode, setExpPaymentMode] = useState<ExpenseEntry['paymentMode']>('Cash');
  const [expEnteredBy, setExpEnteredBy] = useState(settings.currentUser || 'Admin');

  useEffect(() => {
    if (!showAddExpense) {
      setExpDate(selectedDate);
    }
  }, [selectedDate, showAddExpense]);

  const inSelectedRange = (dStr: string) => {
    if (viewMode === 'daily') return dStr === selectedDate;
    return dStr >= startDate && dStr <= endDate;
  };

  // Filter reports and expenses for selected date or date range
  const dayReports = useMemo(() => {
    return reports.filter((r) => inSelectedRange(r.patient.reportDate || r.createdAt.slice(0, 10)));
  }, [reports, viewMode, selectedDate, startDate, endDate]);

  const dayExpenses = useMemo(() => {
    return expenses.filter((e) => inSelectedRange(e.date || e.createdAt.slice(0, 10)));
  }, [expenses, viewMode, selectedDate, startDate, endDate]);

  const linkedReport = useMemo(() => {
    if (!linkedReportId) return undefined;
    return reports.find((r) => r.id === linkedReportId);
  }, [reports, linkedReportId]);

  const doubleDeductionRisk = useMemo(() => {
    return checkExpenseDoubleDeductionRisk(
      linkedReport,
      Number(expAmount) || 0,
      expDeductionMode,
      linkedTestName || undefined
    );
  }, [linkedReport, expAmount, expDeductionMode, linkedTestName]);

  // Payment Mode Breakdown: Exclude Cancelled reports & deduct Refunds accurately
  const paymentBreakdown = useMemo(() => {
    let cash = 0;
    let online = 0;
    let totalCollected = 0;
    let totalBilled = 0;
    let totalPending = 0;
    let totalRefunded = 0;
    let cancelledCount = 0;

    dayReports.forEach((r) => {
      const isCancelled = r.reportStatus === 'Cancelled';
      if (isCancelled) {
        cancelledCount += 1;
        return;
      }

      const paid = r.billing.paidAmount || 0;
      totalBilled += r.billing.netPatientPayable || 0;
      totalCollected += paid;
      totalPending += r.billing.balanceAmount || 0;

      if (
        r.billing.paymentMode === 'Split Payment' &&
        Array.isArray(r.billing.splitPayments) &&
        r.billing.splitPayments.length > 0
      ) {
        r.billing.splitPayments.forEach((sp) => {
          if (sp.mode === 'Cash') cash += sp.amount || 0;
          else online += sp.amount || 0;
        });
      } else {
        const mode = (r.billing.paymentMode || '').toLowerCase();
        if (
          mode.includes('upi') ||
          mode.includes('google') ||
          mode.includes('gpay') ||
          mode.includes('phonepe') ||
          mode.includes('paytm') ||
          mode.includes('qr') ||
          mode.includes('online') ||
          mode.includes('card') ||
          mode.includes('neft') ||
          mode.includes('rtgs') ||
          mode.includes('imps') ||
          mode.includes('bank') ||
          mode.includes('cheque') ||
          mode.includes('check')
        ) {
          online += paid;
        } else if (mode.includes('due') || mode.includes('pending')) {
          if (paid > 0) cash += paid;
        } else {
          cash += paid;
        }
      }

      if (Array.isArray(r.billing.refundHistory) && r.billing.refundHistory.length > 0) {
        r.billing.refundHistory.forEach((rf) => {
          const refAmt = Number(rf.amount) || 0;
          if (refAmt <= 0) return;
          totalRefunded += refAmt;
          totalCollected -= refAmt;
          if (rf.paymentMode === 'Online') {
            online -= refAmt;
          } else {
            cash -= refAmt;
          }
        });
      }
    });

    const round2 = (n: number) => Math.round(n * 100) / 100;
    return {
      cash: round2(cash),
      online: round2(online),
      totalCollected: round2(totalCollected),
      totalBilled: round2(totalBilled),
      totalPending: round2(totalPending),
      totalRefunded: round2(totalRefunded),
      cancelledCount,
    };
  }, [dayReports]);

  // Expenses Breakdown
  const expensesBreakdown = useMemo(() => {
    let cashExp = 0;
    let onlineExp = 0;
    let totalExp = 0;
    let commBaseLinkedExp = 0;
    let labOverheadExp = 0;

    dayExpenses.forEach((e) => {
      const amt = e.amount || 0;
      totalExp += amt;
      if (e.deductionMode === 'commission_base_deduction') {
        commBaseLinkedExp += amt;
      } else {
        labOverheadExp += amt;
      }
      if (e.paymentMode === 'Cash') {
        cashExp += amt;
      } else {
        onlineExp += amt;
      }
    });

    return { cashExp, onlineExp, totalExp, commBaseLinkedExp, labOverheadExp };
  }, [dayExpenses]);

  // Net Day Balance
  const netDayCashInHand = paymentBreakdown.cash - expensesBreakdown.cashExp;
  const netDayProfit = paymentBreakdown.totalCollected - expensesBreakdown.totalExp;

  const [expenseError, setExpenseError] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);

  const handleAddExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedDesc = expDescription.trim() || expName.trim();
    if (!resolvedDesc || !expAmount || Number(expAmount) <= 0) {
      setExpenseError(
        isMr
          ? 'कृपया खर्चाचे नाव/तपशील व योग्य रक्कम टाका.'
          : 'Please enter expense name/description and valid amount.'
      );
      return;
    }

    if (expDeductionMode === 'commission_base_deduction' && !linkedReportId) {
      setExpenseError(
        isMr
          ? 'कमीशन बेस कपातीसाठी संबंधित रुग्ण / बिल निवडणे आवश्यक आहे.'
          : 'Please select the linked Patient / Bill for a commission-base direct expense deduction.'
      );
      return;
    }

    try {
      const updated = addStoredExpense(
        {
          date: expDate || selectedDate,
          expenseName: expName.trim() || resolvedDesc,
          category: expCategory,
          deductionMode: expDeductionMode,
          reportId: linkedReportId || undefined,
          patientId: linkedReport?.patient.patientId,
          patientName: linkedReport?.patient.fullName,
          testName: linkedTestName || undefined,
          description: resolvedDesc,
          remarks: expRemarks.trim() || undefined,
          enteredBy: expEnteredBy.trim() || settings.currentUser || 'Admin',
          amount: Number(expAmount),
          paymentMode: expPaymentMode,
        },
        {
          applyToLinkedReport: expDeductionMode === 'commission_base_deduction' && !!linkedReportId,
        }
      );

      onExpensesChange(updated);
      setExpName('');
      setExpDescription('');
      setExpRemarks('');
      setExpAmount('');
      setLinkedReportId('');
      setLinkedTestName('');
      setExpDeductionMode('lab_accounting_only');
      setExpenseError(null);
      setShowAddExpense(false);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.startsWith('ACCOUNT_MONTH_CLOSED')) {
        setExpenseError(
          isMr
            ? '🔒 हा हिशेबाचा महिना बंद (Closed) केला आहे. बंद महिन्यात खर्च नोंदवता येत नाही.'
            : '🔒 Accounting month is closed. Expenses cannot be added to a closed period.'
        );
      } else {
        setExpenseError(msg || 'Failed to save expense.');
      }
    }
  };

  const handleDeleteExpense = (id: string) => {
    try {
      const updated = deleteStoredExpense(id);
      onExpensesChange(updated);
      setConfirmDeleteExpenseId(null);
      setExpenseError(null);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.startsWith('ACCOUNT_MONTH_CLOSED')) {
        setExpenseError(
          isMr
            ? '🔒 हा हिशेबाचा महिना बंद (Closed) केला आहे. खर्च हटवता येत नाही.'
            : '🔒 Accounting month is closed. Expenses cannot be deleted from a closed period.'
        );
      } else {
        setExpenseError(msg || 'Failed to delete expense.');
      }
      setConfirmDeleteExpenseId(null);
    }
  };

  const handleExportCSV = () => {
    const BOM = '\uFEFF';
    const periodLabel = viewMode === 'daily' ? selectedDate : `${startDate} to ${endDate}`;
    const activeDayReports = dayReports.filter(
      (r) => r.reportStatus !== 'Cancelled'
    );
    const lines = [
      `"${settings.labName} - Accounts Summary (${periodLabel})"`,
      `"Period: ${periodLabel}"`,
      '',
      '"--- PATIENT COLLECTIONS (ACTIVE BILLS) ---"',
      '"Patient ID","Name","Doctor","Billed Amount","Paid Amount","Refunded","Net Collected","Balance Due","Payment Mode"',
      ...activeDayReports.map((r) => {
        const refunded = (r.billing.refundHistory || []).reduce((s, rf) => s + (Number(rf.amount) || 0), 0);
        const netPaid = (r.billing.paidAmount || 0) - refunded;
        return `"${r.patient.patientId}","${r.patient.fullName}","${r.patient.referringDoctor || 'Self'}",${r.billing.netPatientPayable},${r.billing.paidAmount},${refunded},${netPaid},${r.billing.balanceAmount},"${r.billing.paymentMode}"`;
      }),
      '',
      '"--- EXPENSES ---"',
      '"Date","Expense Name","Category","Deduction Mode","Linked Patient","Linked Test","Description","Amount","Payment Mode","Remarks","Entered By"',
      ...dayExpenses.map(
        (e) =>
          `"${e.date}","${e.expenseName || e.description}","${e.category}","${
            e.deductionMode === 'commission_base_deduction'
              ? 'Commission Base Deduction'
              : 'Lab Accounting Only'
          }","${e.patientName || '-'}","${e.testName || '-'}","${e.description}",${e.amount},"${e.paymentMode}","${e.remarks || '-'}","${e.enteredBy || 'Admin'}"`
      ),
      '',
      '"--- SUMMARY ---"',
      `"Total Billed",${paymentBreakdown.totalBilled}`,
      `"Total Receipts Collected",${paymentBreakdown.totalCollected}`,
      `"Total Cash Receipts",${paymentBreakdown.cash}`,
      `"Total Online Receipts (GPay/PhonePe/Paytm/UPI)",${paymentBreakdown.online}`,
      `"Total Pending Balance",${paymentBreakdown.totalPending}`,
      `"Total Expenses",${expensesBreakdown.totalExp}`,
      `"Commission-Base Direct Expenses",${expensesBreakdown.commBaseLinkedExp}`,
      `"Lab Accounting Only Expenses",${expensesBreakdown.labOverheadExp}`,
      `"Cash Expenses",${expensesBreakdown.cashExp}`,
      `"Net Cash in Hand",${netDayCashInHand}`,
      `"Net Period Balance",${netDayProfit}`,
    ];

    const blob = new Blob([BOM + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `DayBook_${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3.5">
      {/* 1. Header & Date Selection */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-xs border border-[#D4DEE6] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-[#17324D] text-white rounded-xl shadow-xs shrink-0">
            <Wallet className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#263746] tracking-tight">
              {isMr ? 'दैनिक हिशोब व डे-बुक (Accounts & Day Book)' : 'Accounts & Daily Cash Book'}
            </h2>
            <p className="text-sm text-[#4B5563] font-medium">
              {settings.labName} •{' '}
              {isMr
                ? 'रोख, यूपीआय जमा व खर्चाचा पारदर्शक ताळेबंद'
                : 'Cash, UPI collection & zero-double-deduction expense ledger'}
            </p>
          </div>
        </div>

        {/* Date Selector, Mode Toggle & Export */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="flex items-center bg-[#F3F6F8] p-1 rounded-xl border border-[#D4DEE6] text-sm font-bold">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg cursor-pointer ${
                viewMode === 'daily' ? 'bg-[#0F766E] text-white' : 'text-[#263746]'
              }`}
            >
              {isMr ? 'दैनिक (Daily)' : 'Daily'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('periodic')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg cursor-pointer ${
                viewMode === 'periodic' ? 'bg-[#0F766E] text-white' : 'text-[#263746]'
              }`}
            >
              {isMr ? 'तारीख रेंज (Periodic)' : 'Date Range'}
            </button>
          </div>

          {viewMode === 'daily' ? (
            <div className="min-h-[42px] flex items-center gap-2 bg-[#F3F6F8] px-3 py-1.5 rounded-xl border border-[#D4DEE6] text-sm">
              <Calendar className="w-4 h-4 text-[#4B5563]" />
              <span className="font-bold text-[#263746]">{isMr ? 'तारीख:' : 'Date:'}</span>
              <DateInputDMY
                value={selectedDate}
                onChange={setSelectedDate}
                language={language}
                compact={true}
                className="w-36 font-bold"
              />
            </div>
          ) : (
            <div className="min-h-[42px] flex items-center gap-2 bg-[#F3F6F8] px-3 py-1.5 rounded-xl border border-[#D4DEE6] text-sm">
              <DateInputDMY
                value={startDate}
                onChange={setStartDate}
                language={language}
                compact={true}
                className="w-36 font-bold"
              />
              <span className="text-[#4B5563] font-bold">→</span>
              <DateInputDMY
                value={endDate}
                onChange={setEndDate}
                language={language}
                compact={true}
                className="w-36 font-bold"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#17324D] hover:bg-[#1E3F60] text-white text-sm font-bold rounded-xl transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isMr ? 'एक्सेल CSV' : 'Export'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isMr ? 'प्रिंट' : 'Print'}</span>
          </button>
        </div>
      </div>

      {/* 2. Collection & Expenses Key Figures */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <div className="flex items-center justify-between text-[#4B5563] text-sm font-bold">
            <span>{isMr ? 'एकूण रोख जमा' : 'Total Cash Receipts'}</span>
            <Banknote className="w-5 h-5 text-[#166534]" />
          </div>
          <div className="text-2xl font-black text-[#166534] mt-1 font-mono">₹{paymentBreakdown.cash}</div>
          <div className="text-sm text-[#4B5563] mt-0.5">
            {dayReports.length} {isMr ? 'रुग्ण नोंदी' : 'patients'}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <div className="flex items-center justify-between text-[#4B5563] text-sm font-bold">
            <span>{isMr ? 'ऑनलाईन जमा' : 'Total Online Receipts'}</span>
            <QrCode className="w-5 h-5 text-[#1D4ED8]" />
          </div>
          <div className="text-2xl font-black text-[#1D4ED8] mt-1 font-mono">₹{paymentBreakdown.online}</div>
          <div className="text-sm text-[#4B5563] mt-0.5">GPay • PhonePe • Paytm • UPI</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <div className="flex items-center justify-between text-[#4B5563] text-sm font-bold">
            <span>{isMr ? 'एकूण जमा / येणे बाकी' : 'Total Receipts / Due'}</span>
            <TrendingUp className="w-5 h-5 text-[#17324D]" />
          </div>
          <div className="text-2xl font-black text-[#17324D] mt-1 font-mono">
            ₹{paymentBreakdown.totalCollected}
          </div>
          <div className="text-sm text-[#B91C1C] font-bold mt-0.5">
            {isMr ? 'बाकी:' : 'Due:'} ₹{paymentBreakdown.totalPending}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <div className="flex items-center justify-between text-[#4B5563] text-sm font-bold">
            <span>{isMr ? 'नोंदलेला खर्च' : 'Recorded Expenses'}</span>
            <TrendingDown className="w-5 h-5 text-[#B91C1C]" />
          </div>
          <div className="text-2xl font-black text-[#B91C1C] mt-1 font-mono">₹{expensesBreakdown.totalExp}</div>
          <div className="text-xs text-[#4B5563] mt-0.5 font-semibold">
            {isMr
              ? `लॅब: ₹${expensesBreakdown.labOverheadExp} • बिल संलग्न: ₹${expensesBreakdown.commBaseLinkedExp}`
              : `Lab: ₹${expensesBreakdown.labOverheadExp} • Bill-linked: ₹${expensesBreakdown.commBaseLinkedExp}`}
          </div>
        </div>
      </div>

      {/* 3. Net Summary Closing Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="bg-[#17324D] text-white p-4 rounded-xl shadow-xs flex items-center justify-between border border-[#102438]">
          <div>
            <span className="text-sm font-bold text-teal-200">
              {isMr ? 'गल्ल्यात शिल्लक रोख रक्कम (Net Cash in Hand):' : 'Closing Cash in Drawer:'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-300 font-mono mt-1">
              ₹{netDayCashInHand}
            </div>
            <div className="text-sm text-slate-200 mt-1">
              ({isMr
                ? `रोख जमा ₹${paymentBreakdown.cash} - रोख खर्च ₹${expensesBreakdown.cashExp}`
                : `Cash In ₹${paymentBreakdown.cash} - Cash Out ₹${expensesBreakdown.cashExp}`})
            </div>
          </div>
          <div className="p-3 bg-[#0F766E] text-white rounded-xl shrink-0">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-[#17324D] text-white p-4 rounded-xl shadow-xs flex items-center justify-between border border-[#102438]">
          <div>
            <span className="text-sm font-bold text-teal-200">
              {isMr ? 'दिवसाची निव्वळ शिल्लक (जमा - सर्व खर्च):' : 'Net Day Cash Flow (In - Expenses):'}
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white font-mono mt-1">₹{netDayProfit}</div>
            <div className="text-sm text-slate-200 mt-1">
              ({isMr
                ? `जमा ₹${paymentBreakdown.totalCollected} - लॅब ₹${expensesBreakdown.labOverheadExp} - संलग्न ₹${expensesBreakdown.commBaseLinkedExp}`
                : `In ₹${paymentBreakdown.totalCollected} - Lab ₹${expensesBreakdown.labOverheadExp} - Bill-linked ₹${expensesBreakdown.commBaseLinkedExp}`})
            </div>
          </div>
          <div className="p-3 bg-[#1E3F60] text-teal-300 rounded-xl border border-[#35618C] shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* 4. Two Column Layout: Patient Collections vs Zero-Double-Deduction Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Left Col: Patient Collections */}
        <div className="bg-white rounded-xl shadow-xs border border-[#D4DEE6] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
            <h3 className="font-extrabold text-base sm:text-lg text-[#263746] flex items-center gap-2">
              <Banknote className="w-5 h-5 text-[#166534]" />
              <span>
                {isMr ? 'आजची रुग्ण बिले व जमा (' : 'Patient Collections ('}
                {dayReports.length})
              </span>
            </h3>
            <span className="text-base font-mono font-extrabold text-[#166534]">
              ₹{paymentBreakdown.totalCollected}
            </span>
          </div>

          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left text-[15px] border-collapse">
              <thead>
                <tr className="border-b border-[#D4DEE6] text-sm font-bold text-[#263746] bg-[#F3F6F8]">
                  <th className="py-2.5 px-2.5">PID</th>
                  <th className="py-2.5 px-2.5">{isMr ? 'रुग्ण नाव' : 'Patient'}</th>
                  <th className="py-2.5 px-2.5 text-right">{isMr ? 'बिल' : 'Bill'}</th>
                  <th className="py-2.5 px-2.5 text-right">{isMr ? 'जमा' : 'Paid'}</th>
                  <th className="py-2.5 px-2.5">{isMr ? 'पद्धत' : 'Mode'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {dayReports.map((r) => {
                  const isCancelled = r.reportStatus === 'Cancelled';
                  const refundedAmt = (r.billing.refundHistory || []).reduce(
                    (s, rf) => s + (Number(rf.amount) || 0),
                    0
                  );
                  const netCollectedRow = (r.billing.paidAmount || 0) - refundedAmt;
                  return (
                    <tr key={r.id} className={isCancelled ? 'bg-rose-50/40 opacity-75' : 'hover:bg-[#F3F6F8]'}>
                      <td className="py-2.5 px-2.5 font-mono font-bold text-[#17324D]">{r.patient.patientId}</td>
                      <td className="py-2.5 px-2.5 font-semibold text-[#263746]">
                        <span>{r.patient.fullName}</span>
                        {isCancelled && (
                          <span className="ml-2 px-1.5 py-0.5 text-[10px] font-black uppercase bg-rose-100 text-rose-800 border border-rose-300 rounded">
                            CANCELLED
                          </span>
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-mono font-semibold text-[#263746] ${
                          isCancelled ? 'line-through text-slate-400' : ''
                        }`}
                      >
                        ₹{r.billing.netPatientPayable}
                      </td>
                      <td
                        className={`py-2.5 px-2.5 text-right font-mono font-black ${
                          isCancelled ? 'line-through text-slate-400' : 'text-[#166534]'
                        }`}
                      >
                        ₹{isCancelled ? 0 : netCollectedRow}
                        {!isCancelled && refundedAmt > 0 && (
                          <div className="text-[10px] font-bold text-rose-700">
                            (-₹{refundedAmt} refund)
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-sm text-[#4B5563] font-medium">{r.billing.paymentMode}</td>
                    </tr>
                  );
                })}
                {dayReports.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#4B5563] text-base">
                      {isMr ? 'या तारखेला कोणतेही रुग्ण बिल नाही.' : 'No collections recorded for this date.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Col: Daily Expenses List */}
        <div className="bg-white rounded-xl shadow-xs border border-[#D4DEE6] p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
            <h3 className="font-extrabold text-base sm:text-lg text-[#263746] flex items-center gap-2">
              <TrendingDown className="w-5 h-5 text-[#B91C1C]" />
              <span>
                {isMr ? 'खर्च नोंदी (' : 'Expenses ('}
                {dayExpenses.length})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAddExpense(!showAddExpense)}
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-800 text-white text-sm font-bold rounded-xl transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isMr ? '+ खर्च जोडा' : '+ Add Expense'}</span>
            </button>
          </div>

          {showAddExpense && (
            <form
              onSubmit={handleAddExpenseSubmit}
              className="bg-[#FEE2E2]/40 p-3.5 rounded-xl border border-[#FCA5A5] space-y-3 text-base"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'खर्चाचे नाव (Expense Name):*' : 'Expense Name:*'}
                  </label>
                  <input
                    type="text"
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    placeholder={isMr ? 'उदा. होम व्हिजिट पेट्रोल / रिएजंट किट' : 'e.g. Home Visit Travel / Reagent Pack'}
                    required
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-semibold text-[#263746]"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'खर्चाची तारीख:' : 'Expense Date:'}
                  </label>
                  <DateInputDMY
                    value={expDate}
                    onChange={setExpDate}
                    language={language}
                    compact={true}
                    className="w-full font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'प्रवर्ग (Category):' : 'Category:'}
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseEntry['category'])}
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-semibold text-[#263746]"
                  >
                    <option value="Reagent / Kits">Reagent / Kits</option>
                    <option value="Consumables">Consumables (Syringe/Tubes)</option>
                    <option value="Direct Patient / Test Expense">Direct Patient / Test Expense</option>
                    <option value="Outsourced Test Expense">Outsourced Test Expense</option>
                    <option value="Electricity / Power">Electricity / Power</option>
                    <option value="Rent">Rent</option>
                    <option value="Staff Salary">Staff Salary</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'रक्कम (₹ Amount):*' : 'Amount (₹):*'}
                  </label>
                  <input
                    type="number"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value ? Number(e.target.value) : '')}
                    placeholder="उदा. 450"
                    required
                    min={1}
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white/80 p-2.5 rounded-xl border border-[#CBD5E1]">
                <div>
                  <label className="text-xs font-extrabold text-[#17324D] block mb-1">
                    {isMr ? 'खर्च वजावट प्रकार (Deduction Mode):' : 'Accounting / Deduction Mode:'}
                  </label>
                  <select
                    value={expDeductionMode}
                    onChange={(e) =>
                      setExpDeductionMode(e.target.value as NonNullable<ExpenseEntry['deductionMode']>)
                    }
                    className="w-full min-h-[40px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-sm font-bold text-[#263746]"
                  >
                    <option value="lab_accounting_only">
                      {isMr ? 'फक्त लॅब खाते खर्च (Lab Overhead Only)' : 'Lab Accounting Only (Overhead)'}
                    </option>
                    <option value="commission_base_deduction">
                      {isMr ? 'कमीशन बेसपूर्व थेट वजावट (Pre-Comm Deduction)' : 'Pre-Commission Base Deduction'}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-extrabold text-[#17324D] block mb-1">
                    {isMr ? 'संबंधित रुग्ण / बिल (ऐच्छिक):' : 'Link Patient / Bill (Optional):'}
                  </label>
                  <select
                    value={linkedReportId}
                    onChange={(e) => {
                      setLinkedReportId(e.target.value);
                      setLinkedTestName('');
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold text-[#263746]"
                  >
                    <option value="">
                      {isMr ? '-- सर्वसाधारण लॅब खर्च --' : '-- General Lab Expense (Unlinked) --'}
                    </option>
                    {reports.slice(0, 60).map((r) => (
                      <option key={r.id} value={r.id}>
                        PID #{r.patient.patientId} • {r.patient.fullName} (₹{r.billing.grossAmount})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {linkedReport && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-bold text-[#263746] block mb-1">
                      {isMr ? 'संबंधित चाचणी (Test Name - ऐच्छिक):' : 'Linked Test (Optional):'}
                    </label>
                    <select
                      value={linkedTestName}
                      onChange={(e) => setLinkedTestName(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-sm text-[#263746]"
                    >
                      <option value="">{isMr ? '-- संपूर्ण बिल --' : '-- Entire Bill --'}</option>
                      {linkedReport.results.map((t, idx) => (
                        <option key={`${t.testId}-${idx}`} value={t.testName}>
                          {t.testName}{' '}
                          {t.isOutsourced
                            ? `(Outsourced ₹${t.externalLabCharge ?? t.cost ?? 0})`
                            : `(Cost ₹${t.cost ?? 0})`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-[#263746] block mb-1">
                      {isMr ? 'नोंद करणारा (Entered By):' : 'Entered By:'}
                    </label>
                    <input
                      type="text"
                      value={expEnteredBy}
                      onChange={(e) => setExpEnteredBy(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1 bg-white border border-[#CBD5E1] rounded-lg text-sm font-semibold text-[#263746]"
                    />
                  </div>
                </div>
              )}

              {doubleDeductionRisk.hasRisk && (
                <div className="bg-amber-50 border border-amber-400 rounded-xl p-2.5 flex items-start gap-2 text-xs font-bold text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{isMr ? doubleDeductionRisk.reasonMr : doubleDeductionRisk.reasonEn}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'तपशील (Description):' : 'Description:'}
                  </label>
                  <input
                    type="text"
                    value={expDescription}
                    onChange={(e) => setExpDescription(e.target.value)}
                    placeholder={isMr ? 'खर्चाचा संक्षिप्त तपशील...' : 'Short description...'}
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm text-[#263746]"
                  />
                </div>
                <div>
                  <label className="text-sm font-bold text-[#263746] block mb-1">
                    {isMr ? 'शेरा (Remarks):' : 'Remarks:'}
                  </label>
                  <input
                    type="text"
                    value={expRemarks}
                    onChange={(e) => setExpRemarks(e.target.value)}
                    placeholder={isMr ? 'पावती / बिल क्रमांक इ.' : 'Receipt / reference note...'}
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm text-[#263746]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#263746]">{isMr ? 'पेमेंट:' : 'Mode:'}</span>
                  <select
                    value={expPaymentMode}
                    onChange={(e) => setExpPaymentMode(e.target.value as ExpenseEntry['paymentMode'])}
                    className="min-h-[40px] px-3 py-1 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                  >
                    <option value="Cash">Cash (रोख)</option>
                    <option value="UPI">Online / UPI (Google Pay/PhonePe)</option>
                    <option value="Bank">Bank / Cheque</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddExpense(false);
                      setExpenseError(null);
                    }}
                    className="min-h-[40px] px-4 py-1.5 bg-white border border-[#CBD5E1] hover:bg-[#F3F6F8] text-[#263746] text-sm font-bold rounded-xl cursor-pointer"
                  >
                    {isMr ? 'रद्द' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="min-h-[40px] px-4 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl shadow-xs cursor-pointer"
                  >
                    {isMr ? 'जतन करा' : 'Save'}
                  </button>
                </div>
              </div>

              {expenseError && (
                <div className="text-sm font-bold text-[#B91C1C] bg-[#FEE2E2] border border-[#FCA5A5] rounded-xl px-3 py-2">
                  ⚠️ {expenseError}
                </div>
              )}
            </form>
          )}

          {/* Expenses Table */}
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-left text-[15px] border-collapse">
              <thead>
                <tr className="border-b border-[#D4DEE6] text-sm font-bold text-[#263746] bg-[#F3F6F8]">
                  <th className="py-2.5 px-2.5">{isMr ? 'प्रवर्ग / प्रकार' : 'Category & Mode'}</th>
                  <th className="py-2.5 px-2.5">{isMr ? 'तपशील / रुग्ण' : 'Details / Link'}</th>
                  <th className="py-2.5 px-2.5 text-right">{isMr ? 'रक्कम' : 'Amount'}</th>
                  <th className="py-2.5 px-2.5">{isMr ? 'पेमेंट' : 'Pay'}</th>
                  <th className="py-2.5 px-2.5 text-center">{isMr ? 'हटवा' : 'Del'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {dayExpenses.map((e) => (
                  <tr key={e.id} className="hover:bg-[#F3F6F8]">
                    <td className="py-2.5 px-2.5 text-xs">
                      <div className="font-bold text-[#263746]">{e.category}</div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                          e.deductionMode === 'commission_base_deduction'
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                        }`}
                      >
                        {e.deductionMode === 'commission_base_deduction'
                          ? isMr
                            ? 'कमीशन बेस वजावट'
                            : 'Comm-Base Deducted'
                          : isMr
                          ? 'लॅब खाते खर्च'
                          : 'Lab Overhead'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-sm text-[#263746]">
                      <div className="font-bold">{e.expenseName || e.description}</div>
                      {e.patientName && (
                        <div className="text-xs text-[#1D4ED8] font-semibold">
                          PID #{e.patientId} • {e.patientName}
                          {e.testName ? ` (${e.testName})` : ''}
                        </div>
                      )}
                      {e.remarks && <div className="text-xs text-[#4B5563]">{e.remarks}</div>}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono font-black text-[#B91C1C]">₹{e.amount}</td>
                    <td className="py-2.5 px-2.5 text-xs text-[#4B5563]">
                      <div className="font-semibold">{e.paymentMode}</div>
                      {e.enteredBy && <div className="text-[10px]">{e.enteredBy}</div>}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      {confirmDeleteExpenseId === e.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(e.id)}
                            className="min-h-[38px] px-2.5 bg-[#B91C1C] text-white rounded-lg text-sm font-bold cursor-pointer"
                          >
                            {isMr ? 'होय' : 'Yes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpenseId(null)}
                            className="min-h-[38px] px-2.5 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-lg text-sm font-bold cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteExpenseId(e.id)}
                          className="min-h-[38px] px-2 text-[#B91C1C] hover:bg-[#FEE2E2] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {dayExpenses.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[#4B5563] text-base">
                      {isMr ? 'या तारखेला कोणताही खर्च नोंदवलेला नाही.' : 'No expenses recorded for this date.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
