import React, { useEffect, useMemo, useState } from 'react';
import { handleRowArrowNav } from '../utils/keyboardNav';
import { Calendar, Edit, FileText, IndianRupee, Receipt, Search, X } from 'lucide-react';
import { LabInvoice, PatientLabReport } from '../types/pathology';
import { getStoredBillPrintOverrides, getStoredInvoices, getStoredReports } from '../utils/storage';
import { capitalizeProperly } from '../utils/textFormatting';
import { DateInputDMY } from './DateInputDMY';
import { QuickPayModal } from './QuickPayModal';

export interface BillSearchModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  onSelectRecord: (report: PatientLabReport, target: 'invoice' | 'report') => void;
  onEditRecord?: (report: PatientLabReport) => void;
  onPaymentUpdated?: () => void;
  language: 'mr' | 'en';
  variant?: 'modal' | 'inline';
  currentReportId?: string;
}

interface BillSearchRow {
  report: PatientLabReport;
  invoice?: LabInvoice;
  billNumber: string;
  billDate: string;
  patientName: string;
  patientId: string;
  doctorName: string;
  contact: string;
  netPayable: number;
  paidAmount: number;
  balanceAmount: number;
  status: string;
  hasPrintOverride: boolean;
}

function toIsoDateOffset(daysDelta: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}

export const BillSearchModal: React.FC<BillSearchModalProps> = ({
  isOpen = true,
  onClose,
  onSelectRecord,
  onEditRecord,
  onPaymentUpdated,
  language,
  variant = 'modal',
  currentReportId,
}) => {
  const isMr = language === 'mr';
  const [query, setQuery] = useState('');
  const [exactDate, setExactDate] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Paid' | 'Partial' | 'Unpaid' | 'Cancelled'>('ALL');
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [quickPayReport, setQuickPayReport] = useState<PatientLabReport | null>(null);

  useEffect(() => {
    if (isOpen) {
      setRefreshTick((t) => t + 1);
    }
  }, [isOpen, currentReportId]);

  useEffect(() => {
    if (!isOpen || variant !== 'modal' || !onClose || quickPayReport) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, variant, onClose, quickPayReport]);

  const rows = useMemo<BillSearchRow[]>(() => {
    void refreshTick;
    const reports = getStoredReports();
    const invoices = getStoredInvoices();
    const overrides = getStoredBillPrintOverrides();
    const invByReportId = new Map<string, LabInvoice>();
    invoices.forEach((inv) => {
      if (inv.reportId) invByReportId.set(inv.reportId, inv);
      invByReportId.set(inv.id, inv);
    });

    return reports
      .filter((r) => !(r as { isDeleted?: boolean }).isDeleted)
      .map((rep) => {
        const inv = invByReportId.get(rep.id);
        const billNo = inv?.billNumber || rep.billing?.billNumber || rep.patient.patientId || '-';
        const billDate = inv?.billDate || rep.patient.reportDate || rep.patient.sampleCollectionDate || '';
        const net = inv ? inv.netPayable : rep.billing?.netPatientPayable || 0;
        const paid = inv ? inv.paidAmount : rep.billing?.paidAmount || 0;
        const bal = inv ? inv.balanceAmount : rep.billing?.balanceAmount || 0;
        const st =
          inv?.status ||
          (rep.reportStatus === 'Cancelled'
            ? 'Cancelled'
            : rep.billing?.paymentStatus ||
              (bal === 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid'));
        return {
          report: rep,
          invoice: inv,
          billNumber: billNo,
          billDate,
          patientName: inv?.patientName || rep.patient.fullName || 'Patient',
          patientId: inv?.patientId || rep.patient.patientId || '',
          doctorName: inv?.doctorName || rep.patient.referringDoctor || 'Self',
          contact: inv?.patientContact || rep.patient.contact || '',
          netPayable: net,
          paidAmount: paid,
          balanceAmount: bal,
          status: st,
          hasPrintOverride: Boolean(inv && overrides[inv.id]),
        };
      })
      .sort((a, b) => {
        const dc = (b.billDate || '').localeCompare(a.billDate || '');
        if (dc !== 0) return dc;
        return (b.report.updatedAt || b.report.createdAt || '').localeCompare(
          a.report.updatedAt || a.report.createdAt || ''
        );
      });
  }, [refreshTick]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (exactDate && row.billDate !== exactDate) return false;
      if (fromDate && row.billDate < fromDate) return false;
      if (toDate && row.billDate > toDate) return false;
      if (!q) return true;
      const haystack = [
        row.billNumber,
        row.patientName,
        row.patientId,
        row.doctorName,
        row.contact,
        row.billDate,
        String(row.netPayable),
        row.status,
        ...(row.report.results || []).map((t) => t.testName),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, query, exactDate, fromDate, toDate, statusFilter]);

  const applyQuickPreset = (preset: 'all' | 'today' | 'yesterday' | '7days' | 'month') => {
    const today = toIsoDateOffset(0);
    if (preset === 'all') {
      setExactDate('');
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setExactDate(today);
      setFromDate('');
      setToDate('');
    } else if (preset === 'yesterday') {
      setExactDate(toIsoDateOffset(-1));
      setFromDate('');
      setToDate('');
    } else if (preset === '7days') {
      setExactDate('');
      setFromDate(toIsoDateOffset(-6));
      setToDate(today);
    } else if (preset === 'month') {
      setExactDate('');
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
  };

  if (variant === 'modal' && !isOpen) return null;

  const totalFilteredNet = filteredRows.reduce((s, r) => s + (r.status === 'Cancelled' ? 0 : r.netPayable), 0);
  const totalFilteredDue = filteredRows.reduce((s, r) => s + (r.status === 'Cancelled' ? 0 : r.balanceAmount), 0);

  if (variant === 'inline') {
    const shouldShowResults = inlineExpanded || query.trim() !== '' || exactDate !== '' || fromDate !== '' || toDate !== '' || statusFilter !== 'ALL';
    return (
      <div className="no-print bg-white border border-[#D4DEE6] rounded-2xl shadow-xs p-3 space-y-2.5 text-[#263746]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setInlineExpanded(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setInlineExpanded(true);
              }}
              placeholder={
                isMr
                  ? 'बिल शोधा: बिल क्र., नाव, PID, डॉक्टर, मोबाईल, रक्कम...'
                  : 'Search Bill No, Patient Name, PID, Doctor, Mobile, Amount...'
              }
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-sm font-semibold focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#17324D]" />
            <DateInputDMY
              value={exactDate}
              onChange={(iso) => {
                setExactDate(iso);
                setFromDate('');
                setToDate('');
                setInlineExpanded(true);
              }}
              language={language}
              compact={true}
              allowClear={true}
              className="w-36 font-bold"
              title={isMr ? 'कोणत्याही तारखेचे बिल शोधा (DD-MM-YYYY)' : 'Filter by exact date (DD-MM-YYYY)'}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as any);
              setInlineExpanded(true);
            }}
            className="min-h-[40px] px-2.5 py-1.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-sm font-bold"
          >
            <option value="ALL">{isMr ? 'सर्व स्थिती' : 'All Status'}</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <button
            type="button"
            onClick={() => applyQuickPreset('today')}
            className="min-h-[40px] px-3 py-1.5 bg-[#E0F2FE] hover:bg-[#BAE6FD] text-[#0369A1] border border-[#7DD3FC] rounded-xl text-xs font-bold cursor-pointer"
          >
            {isMr ? 'आजचे' : 'Today'}
          </button>

          <button
            type="button"
            onClick={() => setInlineExpanded((p) => !p)}
            className="min-h-[40px] px-3 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {shouldShowResults
              ? isMr
                ? `यादी बंद करा (${filteredRows.length})`
                : `Hide (${filteredRows.length})`
              : isMr
              ? `सर्व बिले पहा (${rows.length})`
              : `Browse All (${rows.length})`}
          </button>
        </div>

        {shouldShowResults && (
          <div className="border-t border-[#E2E8F0] pt-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyQuickPreset('all')}
                  className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 font-bold cursor-pointer"
                >
                  {isMr ? 'सर्व तारखा' : 'All Dates'}
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset('yesterday')}
                  className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 font-bold cursor-pointer"
                >
                  {isMr ? 'कालचे' : 'Yesterday'}
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset('7days')}
                  className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 font-bold cursor-pointer"
                >
                  {isMr ? '७ दिवस' : '7 Days'}
                </button>
                <button
                  type="button"
                  onClick={() => applyQuickPreset('month')}
                  className="px-2.5 py-1 rounded-lg bg-[#F1F5F9] hover:bg-slate-200 font-bold cursor-pointer"
                >
                  {isMr ? 'हा महिना' : 'This Month'}
                </button>
                <span className="text-[#4B5563] font-semibold ml-1">
                  {isMr ? 'किंवा रेंज:' : 'Or Range:'}
                </span>
                <DateInputDMY
                  value={fromDate}
                  onChange={(iso) => {
                    setExactDate('');
                    setFromDate(iso);
                  }}
                  language={language}
                  compact={true}
                  allowClear={true}
                  className="w-32"
                />
                <span>–</span>
                <DateInputDMY
                  value={toDate}
                  onChange={(iso) => {
                    setExactDate('');
                    setToDate(iso);
                  }}
                  language={language}
                  compact={true}
                  allowClear={true}
                  className="w-32"
                />
              </div>
              <div className="flex items-center gap-2 font-bold">
                <span>
                  {isMr ? `सापडलेली बिले: ${filteredRows.length}` : `Found: ${filteredRows.length}`} • ₹
                  {totalFilteredNet}
                </span>
                {(query || exactDate || fromDate || toDate || statusFilter !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      applyQuickPreset('all');
                      setStatusFilter('ALL');
                    }}
                    className="px-2 py-0.5 rounded bg-rose-50 text-[#B91C1C] border border-rose-200 cursor-pointer"
                  >
                    {isMr ? 'फिल्टर काढा' : 'Clear'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInlineExpanded(false)}
                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
              {filteredRows.length === 0 ? (
                <div className="p-4 text-center text-sm text-[#4B5563] font-semibold">
                  {isMr ? 'या शोधासाठी कोणतेही बिल सापडले नाही.' : 'No bills found for the selected search/date.'}
                </div>
              ) : (
                filteredRows.slice(0, 50).map((row) => {
                  const isCurrent = row.report.id === currentReportId;
                  return (
                    <div
                      key={row.report.id}
                      className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-sm hover:bg-[#F8FAFC] ${
                        isCurrent ? 'bg-[#F0FDFA]' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-bold">
                          <span className="font-mono text-[#17324D]">#{row.billNumber}</span>
                          <span className="text-xs font-mono text-[#4B5563]">{row.billDate || '-'}</span>
                          <span className="text-black truncate">{capitalizeProperly(row.patientName)}</span>
                          <span className="text-xs font-mono text-[#0F766E]">PID #{row.patientId}</span>
                          {row.hasPrintOverride && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-[#92400E] border border-amber-300">
                              Print Copy
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#4B5563] truncate">
                          Dr. {capitalizeProperly(row.doctorName)} • Net: <strong>₹{row.netPayable}</strong> • Paid:{' '}
                          <strong>₹{row.paidAmount}</strong> • Due:{' '}
                          <strong className={row.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'}>
                            ₹{row.balanceAmount}
                          </strong>{' '}
                          ({row.status})
                        </div>
                      </div>
                      <div className="flex items-center flex-wrap gap-1.5 shrink-0">
                        {onEditRecord && (
                          <button
                            type="button"
                            onClick={() => {
                              onEditRecord(row.report);
                              setInlineExpanded(false);
                            }}
                            className="min-h-[34px] px-2.5 py-1 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-[#F59E0B]/70 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>{isMr ? 'एडिट' : 'Edit'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setQuickPayReport(row.report)}
                          className="min-h-[34px] px-2.5 py-1 bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/40 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span>{isMr ? 'पैसे जमा' : 'Pay'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRecord(row.report, 'invoice');
                            setInlineExpanded(false);
                          }}
                          className="min-h-[34px] px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>{isMr ? 'बिल उघडा' : 'Open Bill'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRecord(row.report, 'report');
                            setInlineExpanded(false);
                          }}
                          className="min-h-[34px] px-2.5 py-1 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>{isMr ? 'रिपोर्ट' : 'Report'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
        {quickPayReport && (
          <QuickPayModal
            report={quickPayReport}
            language={language}
            onClose={() => setQuickPayReport(null)}
            onPaymentSaved={() => {
              setRefreshTick((t) => t + 1);
              onPaymentUpdated?.();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleRowArrowNav}
        className="bg-white rounded-2xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden text-[#263746] border border-[#D4DEE6] shadow-2xl"
      >
        <div className="bg-[#17324D] text-white p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#0F766E] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-extrabold text-lg leading-tight">
                {isMr ? 'बिल व पावती शोध केंद्र (Bill Search)' : 'Quick Bill & Invoice Search'}
              </h2>
              <p className="text-xs text-slate-200">
                {isMr
                  ? 'कोणत्याही तारखेचे, रुग्णाचे, बिल नंबरचे किंवा डॉक्टरांचे बिल थेट शोधा व उघडा (Alt+B)'
                  : 'Search any bill by Date, Date Range, Bill No, Patient Name, PID, Doctor, Mobile, or Amount (Alt+B)'}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 py-1.5 bg-[#B91C1C] hover:bg-red-800 text-white rounded-xl font-bold text-sm flex items-center gap-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>{isMr ? 'बंद करा' : 'Close'}</span>
            </button>
          )}
        </div>

        <div className="p-4 bg-[#F8FAFC] border-b border-[#D4DEE6] space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#0F766E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isMr
                    ? 'बिल क्र., रुग्णाचे नाव, PID, डॉक्टर, मोबाईल, चाचणी, रक्कम...'
                    : 'Bill No, Patient Name, PID, Doctor, Mobile, Test, Amount...'
                }
                className="w-full min-h-[44px] pl-10 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm sm:text-base font-semibold focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3 flex items-center gap-1.5">
              <label className="text-xs font-bold text-[#17324D] shrink-0">
                {isMr ? 'तारीख:' : 'Date:'}
              </label>
              <DateInputDMY
                value={exactDate}
                onChange={(iso) => {
                  setExactDate(iso);
                  setFromDate('');
                  setToDate('');
                }}
                language={language}
                allowClear={true}
                className="w-full font-bold"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold"
              >
                <option value="ALL">{isMr ? 'सर्व स्थिती' : 'All Status'}</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <div className="md:col-span-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  applyQuickPreset('all');
                  setStatusFilter('ALL');
                }}
                className="w-full min-h-[44px] px-3 py-2 bg-white hover:bg-slate-100 border border-[#CBD5E1] rounded-xl text-sm font-bold cursor-pointer"
              >
                {isMr ? 'रिसेट' : 'Reset'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickPreset('all')}
                className={`min-h-[34px] px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                  !exactDate && !fromDate && !toDate
                    ? 'bg-[#17324D] text-white border-[#17324D]'
                    : 'bg-white text-[#263746] border-[#CBD5E1]'
                }`}
              >
                {isMr ? 'सर्व तारखा' : 'All Dates'}
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('today')}
                className={`min-h-[34px] px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                  exactDate === toIsoDateOffset(0)
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white text-[#263746] border-[#CBD5E1]'
                }`}
              >
                {isMr ? 'आज (Today)' : 'Today'}
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('yesterday')}
                className={`min-h-[34px] px-3 py-1 rounded-lg font-bold border cursor-pointer ${
                  exactDate === toIsoDateOffset(-1)
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-white text-[#263746] border-[#CBD5E1]'
                }`}
              >
                {isMr ? 'काल (Yesterday)' : 'Yesterday'}
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('7days')}
                className="min-h-[34px] px-3 py-1 rounded-lg font-bold border bg-white text-[#263746] border-[#CBD5E1] cursor-pointer"
              >
                {isMr ? 'मागील ७ दिवस' : 'Last 7 Days'}
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('month')}
                className="min-h-[34px] px-3 py-1 rounded-lg font-bold border bg-white text-[#263746] border-[#CBD5E1] cursor-pointer"
              >
                {isMr ? 'हा महिना' : 'This Month'}
              </button>

              <div className="flex items-center gap-1.5 ml-1">
                <span className="font-bold text-[#4B5563]">{isMr ? 'पासून:' : 'From:'}</span>
                <DateInputDMY
                  value={fromDate}
                  onChange={(iso) => {
                    setExactDate('');
                    setFromDate(iso);
                  }}
                  language={language}
                  compact={true}
                  allowClear={true}
                  className="w-32 font-bold"
                />
                <span className="font-bold text-[#4B5563]">{isMr ? 'पर्यंत:' : 'To:'}</span>
                <DateInputDMY
                  value={toDate}
                  onChange={(iso) => {
                    setExactDate('');
                    setToDate(iso);
                  }}
                  language={language}
                  compact={true}
                  allowClear={true}
                  className="w-32 font-bold"
                />
              </div>
            </div>

            <div className="font-bold text-[#17324D] bg-white px-3 py-1.5 rounded-lg border border-[#CBD5E1]">
              {isMr ? `एकूण बिले: ${filteredRows.length}` : `Bills: ${filteredRows.length}`} • Net:{' '}
              <span className="font-mono">₹{totalFilteredNet}</span> • Due:{' '}
              <span className="font-mono text-[#B91C1C]">₹{totalFilteredDue}</span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {filteredRows.length === 0 ? (
            <div className="py-12 text-center text-base font-bold text-[#4B5563]">
              {isMr
                ? 'दिलेल्या शोध निकषांसाठी कोणतेही बिल सापडले नाही.'
                : 'No bills match your search criteria.'}
            </div>
          ) : (
            filteredRows.map((row) => (
              <div
                key={row.report.id}
                className="p-3 bg-white border border-[#CBD5E1] hover:border-[#0F766E] rounded-xl flex flex-wrap items-center justify-between gap-3 transition"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 bg-[#17324D] text-white rounded-md font-mono font-bold text-xs">
                      Bill #{row.billNumber}
                    </span>
                    <span className="font-mono text-xs font-bold text-[#4B5563]">{row.billDate || '-'}</span>
                    <span className="font-extrabold text-base text-black">
                      {capitalizeProperly(row.patientName)}
                    </span>
                    <span className="text-xs font-mono font-bold text-[#0F766E]">PID #{row.patientId}</span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded border ${
                        row.status === 'Cancelled'
                          ? 'bg-[#FEE2E2] text-[#B91C1C] border-red-300'
                          : row.status === 'Paid'
                          ? 'bg-[#DCFCE7] text-[#166534] border-emerald-300'
                          : row.status === 'Partial'
                          ? 'bg-[#FEF3C7] text-[#92400E] border-amber-300'
                          : 'bg-[#FEE2E2] text-[#B91C1C] border-red-300'
                      }`}
                    >
                      {row.status}
                    </span>
                    {row.hasPrintOverride && (
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-[#92400E] border border-amber-300">
                        {isMr ? 'प्रिंट कॉपी एडिट केलेली' : 'Print Copy Edited'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm text-[#4B5563] flex flex-wrap gap-x-4 gap-y-0.5">
                    <span>Ref. Dr: {capitalizeProperly(row.doctorName)}</span>
                    {row.contact && <span>Mob: {row.contact}</span>}
                    <span>
                      Net: <strong className="text-black font-mono">₹{row.netPayable}</strong>
                    </span>
                    <span>
                      Paid: <strong className="text-[#166534] font-mono">₹{row.paidAmount}</strong>
                    </span>
                    <span>
                      Balance:{' '}
                      <strong className={`font-mono ${row.balanceAmount > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'}`}>
                        ₹{row.balanceAmount}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-2 shrink-0">
                  {onEditRecord && (
                    <button
                      type="button"
                      data-kbd-row-action="true"
                      onClick={() => {
                        onEditRecord(row.report);
                        onClose?.();
                      }}
                      className="min-h-[40px] px-3.5 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-[#F59E0B]/70 rounded-xl text-sm font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs focus:ring-2 focus:ring-[#0F766E] focus:outline-none"
                    >
                      <Edit className="w-4 h-4" />
                      <span>{isMr ? 'एडिट' : 'Edit'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickPayReport(row.report)}
                    className="min-h-[40px] px-3.5 py-1.5 bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/40 rounded-xl text-sm font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <IndianRupee className="w-4 h-4" />
                    <span>{isMr ? 'पैसे जमा' : 'Quick Pay'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRecord(row.report, 'invoice');
                      onClose?.();
                    }}
                    className="min-h-[40px] px-4 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Receipt className="w-4 h-4" />
                    <span>{isMr ? 'बिल पहा / प्रिंट' : 'Open Bill'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRecord(row.report, 'report');
                      onClose?.();
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <FileText className="w-4 h-4" />
                    <span>{isMr ? 'रिपोर्ट' : 'Report'}</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {quickPayReport && (
        <QuickPayModal
          report={quickPayReport}
          language={language}
          onClose={() => setQuickPayReport(null)}
          onPaymentSaved={() => {
            setRefreshTick((t) => t + 1);
            onPaymentUpdated?.();
          }}
        />
      )}
    </div>
  );
};
