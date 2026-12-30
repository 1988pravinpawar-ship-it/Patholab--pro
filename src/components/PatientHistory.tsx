import React, { useState, useMemo, useEffect } from 'react';
import { handleRowArrowNav } from '../utils/keyboardNav';
import { LabSettings, PatientLabReport } from '../types/pathology';
import { formatINR } from '../utils/calculator';
import { exportPatientsToExcelCSV, getStoredSettings } from '../utils/storage';
import {
  formatNumericUhid,
  getPatientHistoryGroupKey,
  normalizeNameForUhidMatch,
} from '../utils/uhidHelper';
import {
  buildDirectWhatsAppUrl,
  openDirectWhatsApp,
} from '../utils/whatsappHelper';
import { buildWhatsAppReportNotificationText } from '../utils/pdfReportGenerator';
import {
  Search,
  FileText,
  Receipt,
  Edit,
  Trash2,
  Copy,
  User,
  Users,
  List,
  Filter,
  FileSpreadsheet,
  BarChart3,
  PieChart as PieChartIcon,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  IndianRupee,
} from 'lucide-react';
import { QuickPayModal } from './QuickPayModal';

export type PatientHistoryStatusFilter =
  | 'All'
  | 'Completed'
  | 'Draft'
  | 'Delivered'
  | 'Unpaid'
  | 'BadDebt'
  | 'Cancelled';

interface PatientHistoryProps {
  reports: PatientLabReport[];
  onSelectReportToPrint: (report: PatientLabReport, mode: 'report' | 'invoice') => void;
  onEditReport: (report: PatientLabReport) => void;
  onDuplicateReport: (report: PatientLabReport) => void;
  onDeleteReport: (reportId: string) => void;
  language: 'mr' | 'en';
  controlledStatusFilter?: PatientHistoryStatusFilter;
  onStatusFilterChange?: (status: PatientHistoryStatusFilter) => void;
  settings?: LabSettings;
  onPaymentUpdated?: () => void;
}

export const PatientHistory: React.FC<PatientHistoryProps> = ({
  reports,
  onSelectReportToPrint,
  onEditReport,
  onDuplicateReport,
  onDeleteReport,
  language,
  controlledStatusFilter,
  onStatusFilterChange,
  settings,
  onPaymentUpdated,
}) => {
  const [quickPayReport, setQuickPayReport] = useState<PatientLabReport | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [internalStatusFilter, setInternalStatusFilter] =
    useState<PatientHistoryStatusFilter>('All');
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const statusFilter = controlledStatusFilter ?? internalStatusFilter;
  const setStatusFilter = (next: PatientHistoryStatusFilter) => {
    setInternalStatusFilter(next);
    onStatusFilterChange?.(next);
  };

  const [exportColumnMode, setExportColumnMode] = useState<'visible' | 'all'>('visible');
  const [showCharts, setShowCharts] = useState(true);
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);
  const isMr = language === 'mr';

  useEffect(() => {
    if (!confirmDeleteReportId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setConfirmDeleteReportId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteReportId]);

  const handleDirectWhatsAppFromHistory = (rep: PatientLabReport) => {
    const mobile = (rep.patient?.contact || '').trim();
    const safeSettings: LabSettings = settings || getStoredSettings();
    const msg = buildWhatsAppReportNotificationText(rep, safeSettings);
    const url = buildDirectWhatsAppUrl(mobile, msg);
    openDirectWhatsApp(url);
  };

  // Last 30 days traffic data calculation
  const trafficData = useMemo(() => {
    const daysMap = new Map<string, { count: number; dateDisplay: string; fullDate: string }>();
    const now = new Date();

    for (let i = 29; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const isoKey = d.toISOString().slice(0, 10);
      const dateDisplay = d.toLocaleDateString(isMr ? 'mr-IN' : 'en-US', {
        day: '2-digit',
        month: 'short',
      });
      daysMap.set(isoKey, { count: 0, dateDisplay, fullDate: isoKey });
    }

    reports.forEach((rep) => {
      let repDateKey = '';
      if (rep.createdAt) {
        repDateKey = rep.createdAt.slice(0, 10);
      } else if (rep.patient.reportDate) {
        if (rep.patient.reportDate.includes('-')) {
          repDateKey = rep.patient.reportDate.slice(0, 10);
        } else if (rep.patient.reportDate.includes('/')) {
          const parts = rep.patient.reportDate.split('/');
          if (parts.length === 3) {
            repDateKey = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
          }
        }
      }

      if (repDateKey && daysMap.has(repDateKey)) {
        const item = daysMap.get(repDateKey)!;
        item.count += 1;
      }
    });

    return Array.from(daysMap.values());
  }, [reports, isMr]);

  // Gender distribution data calculation
  const genderData = useMemo(() => {
    let maleCount = 0;
    let femaleCount = 0;
    let otherCount = 0;

    reports.forEach((rep) => {
      const g = (rep.patient.gender || '').toLowerCase();
      if (g.startsWith('m') || g.includes('पुरुष')) {
        maleCount += 1;
      } else if (g.startsWith('f') || g.includes('स्त्री') || g.includes('महिला')) {
        femaleCount += 1;
      } else {
        otherCount += 1;
      }
    });

    const list = [
      { name: isMr ? 'पुरुष (Male)' : 'Male', value: maleCount, color: '#0284c7' },
      { name: isMr ? 'स्त्री (Female)' : 'Female', value: femaleCount, color: '#ec4899' },
    ];

    if (otherCount > 0) {
      list.push({ name: isMr ? 'इतर (Other)' : 'Other', value: otherCount, color: '#8b5cf6' });
    }

    return list;
  }, [reports, isMr]);

  const rawSearch = searchTerm.trim().toLowerCase();
  const normSearchName = normalizeNameForUhidMatch(searchTerm);
  const normSearchNum = formatNumericUhid(searchTerm).toLowerCase();

  const filtered = reports.filter((rep) => {
    let matchesSearch = true;
    if (rawSearch) {
      const fullNameLow = (rep.patient.fullName || '').toLowerCase();
      const normName = normalizeNameForUhidMatch(rep.patient.fullName);
      const pidLow = String(rep.patient.patientId || '').toLowerCase();
      const pidClean = pidLow.replace(/^#/, '');
      const uhidLow = String(rep.patient.uhid || '').toLowerCase();
      const uhidNum = formatNumericUhid(rep.patient.uhid).toLowerCase();
      const billLow = String(rep.billing?.billNumber || '').toLowerCase();
      const contactRaw = String(rep.patient.contact || '');
      const docLow = String(rep.patient.referringDoctor || '').toLowerCase();
      matchesSearch =
        fullNameLow.includes(rawSearch) ||
        (Boolean(normSearchName) && normName.includes(normSearchName)) ||
        pidLow.includes(rawSearch) ||
        pidClean === normSearchNum ||
        uhidLow.includes(rawSearch) ||
        (Boolean(uhidNum) && (uhidNum === normSearchNum || uhidNum.includes(rawSearch))) ||
        billLow.includes(rawSearch) ||
        contactRaw.includes(rawSearch) ||
        docLow.includes(rawSearch);
    }
    const matchesStatus =
      statusFilter === 'All'
        ? true
        : statusFilter === 'Unpaid'
        ? rep.reportStatus !== 'Cancelled' && (rep.billing.balanceAmount || 0) > 0
        : statusFilter === 'BadDebt'
        ? (rep.billing.badDebtWrittenOff || 0) > 0
        : statusFilter === 'Cancelled'
        ? rep.reportStatus === 'Cancelled'
        : rep.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Group filtered reports by patient (UHID first, safe name+mobile fallback for legacy records)
  const groupedPatients = useMemo(() => {
    const map = new Map<
      string,
      {
        groupKey: string;
        uhidDisplay: string;
        fullName: string;
        contact: string;
        ageSex: string;
        referringDoctor: string;
        reports: PatientLabReport[];
        totalBilled: number;
        totalPaid: number;
        totalDue: number;
        latestDate: string;
      }
    >();

    const sorted = [...filtered].sort((a, b) => {
      const da = a.patient.reportDate || a.createdAt || '';
      const db = b.patient.reportDate || b.createdAt || '';
      return db.localeCompare(da);
    });

    for (const rep of sorted) {
      const gKey = getPatientHistoryGroupKey(rep.patient);
      const uhidD = formatNumericUhid(rep.patient.uhid);
      const active = rep.reportStatus !== 'Cancelled';
      const billed = active ? rep.billing?.netPatientPayable || 0 : 0;
      const paid = active ? rep.billing?.paidAmount || 0 : 0;
      const due = active ? rep.billing?.balanceAmount || 0 : 0;
      const existing = map.get(gKey);
      if (existing) {
        existing.reports.push(rep);
        if (!existing.uhidDisplay && uhidD) existing.uhidDisplay = uhidD;
        if (!existing.contact && rep.patient.contact) existing.contact = rep.patient.contact;
        existing.totalBilled += billed;
        existing.totalPaid += paid;
        existing.totalDue += due;
      } else {
        map.set(gKey, {
          groupKey: gKey,
          uhidDisplay: uhidD,
          fullName: rep.patient.fullName || '-',
          contact: rep.patient.contact || '',
          ageSex: `${rep.patient.age || '-'} ${
            rep.patient.ageUnit === 'years' ? 'Yrs' : rep.patient.ageUnit
          } / ${rep.patient.gender}`,
          referringDoctor: rep.patient.referringDoctor || 'Self',
          reports: [rep],
          totalBilled: billed,
          totalPaid: paid,
          totalDue: due,
          latestDate: rep.patient.reportDate || (rep.createdAt || '').slice(0, 10),
        });
      }
    }
    return Array.from(map.values());
  }, [filtered]);

  // Export Visible Filtered Rows/Core Columns vs All Columns Database
  const handleExcelExport = () => {
    if (exportColumnMode === 'all') {
      exportPatientsToExcelCSV();
      return;
    }
    const BOM = '\uFEFF';
    const headers = [
      'UHID',
      'Patient ID',
      'Report Date',
      'Patient Name',
      'Age & Gender',
      'Contact',
      'Referring Doctor',
      'Tests Conducted',
      'Net Bill (INR)',
      'Paid (INR)',
      'Balance Due (INR)',
      'Status',
    ];
    const rows = filtered.map((r) => [
      `"${formatNumericUhid(r.patient.uhid)}"`,
      `"${r.patient.patientId}"`,
      `"${r.patient.reportDate}"`,
      `"${(r.patient.fullName || '').replace(/"/g, '""')}"`,
      `"${r.patient.age} ${r.patient.ageUnit} / ${r.patient.gender}"`,
      `"${r.patient.contact || ''}"`,
      `"${(r.patient.referringDoctor || 'Self').replace(/"/g, '""')}"`,
      `"${r.results.map((t) => t.testName).join('; ').replace(/"/g, '""')}"`,
      r.billing.netPatientPayable || 0,
      r.billing.paidAmount || 0,
      r.billing.balanceAmount || 0,
      `"${r.reportStatus === 'Cancelled' ? 'Cancelled' : r.status}"`,
    ]);
    const csvContent = BOM + [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PathoLab_Visible_Patients_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Calculate statistics (exclude Cancelled records from revenue/due totals, matching DayBook & Dashboard)
  const activeReports = reports.filter((r) => r.reportStatus !== 'Cancelled');
  const totalBilled = activeReports.reduce((acc, r) => acc + (r.billing.netPatientPayable || 0), 0);
  const totalCollected = activeReports.reduce((acc, r) => {
    const refunded = Array.isArray(r.billing.refundHistory)
      ? r.billing.refundHistory.reduce((s, rf) => s + (Number(rf.amount) || 0), 0)
      : 0;
    return acc + (r.billing.paidAmount || 0) - refunded;
  }, 0);
  const totalDue = activeReports.reduce((acc, r) => acc + (r.billing.balanceAmount || 0), 0);
  const totalLabNet = activeReports.reduce((acc, r) => acc + (r.billing.netLabIncome || 0), 0);

  return (
    <div onKeyDown={handleRowArrowNav} className="space-y-3">
      {/* Metrics Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl shadow-2xs border border-[#D4DEE6]">
          <p className="text-sm font-bold text-[#4B5563]">
            {isMr ? 'एकूण रुग्ण नोंदी' : 'Total Reports'}
          </p>
          <p className="text-2xl font-black text-[#263746] mt-1 font-mono">{reports.length}</p>
          <p className="text-sm text-[#4B5563] mt-0.5">
            {isMr ? 'डेटाबेसमध्ये सेव्ह' : 'Stored in database'}
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-2xs border border-[#D4DEE6]">
          <p className="text-sm font-bold text-[#166534]">
            {isMr ? 'एकूण जमा रक्कम' : 'Total Collected'}
          </p>
          <p className="text-2xl font-black text-[#166534] mt-1 font-mono">
            {formatINR(totalCollected)}
          </p>
          <p className="text-sm text-[#4B5563] mt-0.5">
            {isMr ? 'एकूण बिल:' : 'Total billed:'} {formatINR(totalBilled)}
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-2xs border border-[#D4DEE6]">
          <p className="text-sm font-bold text-[#B91C1C]">
            {isMr ? 'उर्वरित बाकी' : 'Total Outstanding'}
          </p>
          <p className="text-2xl font-black text-[#B91C1C] mt-1 font-mono">
            {formatINR(totalDue)}
          </p>
          <p className="text-sm text-[#4B5563] mt-0.5">
            {isMr ? 'रुग्णांकडून येणे बाकी' : 'Pending payment'}
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl shadow-2xs border border-[#D4DEE6]">
          <p className="text-sm font-bold text-[#92400E]">
            {isMr ? 'निव्वळ लॅब उत्पन्न' : 'Net Lab Revenue'}
          </p>
          <p className="text-2xl font-black text-[#92400E] mt-1 font-mono">
            {formatINR(totalLabNet)}
          </p>
          <p className="text-sm text-[#4B5563] mt-0.5">
            {isMr ? 'खर्च वजा जाता नफा' : 'Post expense profit'}
          </p>
        </div>
      </div>

      {/* Analytics Dashboard Section */}
      <div className="bg-white rounded-2xl shadow-xs border border-[#D4DEE6] overflow-hidden">
        <div className="p-4 bg-[#17324D] text-white border-b border-[#102438] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shadow-xs shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-white text-base sm:text-lg">
                {isMr ? 'लॅब ॲनालिटिक्स व रुग्ण विश्लेषण' : 'Lab Analytics Dashboard'}
              </h3>
              <p className="text-sm text-slate-200">
                {isMr
                  ? 'मागील ३० दिवसांचा रुग्ण ओघ व लिंगनिहाय वर्गीकरण'
                  : 'Last 30 days patient traffic & gender distribution'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCharts(!showCharts)}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#1E3F60] border border-[#35618C] hover:bg-[#264F77] text-white text-sm font-bold rounded-xl shadow-2xs transition cursor-pointer shrink-0"
          >
            <span>
              {showCharts
                ? isMr
                  ? 'चार्ट्स लपवा'
                  : 'Hide Charts'
                : isMr
                ? 'चार्ट्स पहा'
                : 'View Charts'}
            </span>
            {showCharts ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>

        {showCharts && (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 30 Days Traffic Bar Chart */}
            <div className="lg:col-span-2 bg-slate-50/70 p-4 rounded-xl border border-slate-200/90 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-[#0F766E]" />
                  <h4 className="font-bold text-base text-[#263746]">
                    {isMr ? 'मागील ३० दिवसांचा रुग्ण ओघ' : 'Last 30 Days Patient Traffic'}
                  </h4>
                </div>
                <span className="text-sm font-bold text-[#263746] bg-white px-2.5 py-1 rounded-lg border border-[#D4DEE6]">
                  {isMr ? 'दैनिक रुग्ण संख्या' : 'Daily Count'}
                </span>
              </div>

              <div className="h-64 w-full flex flex-col justify-end">
                {(() => {
                  const maxCount = Math.max(1, ...trafficData.map((d) => d.count));
                  return (
                    <div className="w-full h-full flex flex-col justify-end">
                      <div className="flex-1 flex items-end gap-1 px-1 border-b border-[#CBD5E1] pb-1">
                        {trafficData.map((item, idx) => {
                          const heightPct = Math.max(
                            item.count > 0 ? 8 : 2,
                            Math.round((item.count / maxCount) * 100)
                          );
                          return (
                            <div
                              key={idx}
                              className="flex-1 flex flex-col items-center justify-end h-full group relative"
                            >
                              <div className="absolute bottom-full mb-1 hidden group-hover:flex flex-col items-center z-20 pointer-events-none">
                                <div className="bg-[#17324D] text-white text-sm py-1.5 px-2.5 rounded-lg shadow-md whitespace-nowrap">
                                  <div className="text-slate-200">{item.fullDate}</div>
                                  <div className="font-bold text-teal-300">
                                    {isMr ? 'रुग्ण:' : 'Patients:'} {item.count}
                                  </div>
                                </div>
                              </div>
                              <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-full rounded-t transition-all ${
                                  item.count > 0
                                    ? 'bg-[#0F766E] group-hover:bg-[#115E59]'
                                    : 'bg-[#D4DEE6]'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-sm font-mono text-[#4B5563] pt-1.5 px-1">
                        <span>{trafficData[0]?.dateDisplay || ''}</span>
                        <span>
                          {trafficData[Math.floor(trafficData.length / 2)]?.dateDisplay || ''}
                        </span>
                        <span>{trafficData[trafficData.length - 1]?.dateDisplay || ''}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Gender Distribution Pie Chart */}
            <div className="bg-[#F3F6F8] p-4 rounded-xl border border-[#D4DEE6] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <PieChartIcon className="w-5 h-5 text-[#1D4ED8]" />
                    <h4 className="font-bold text-base text-[#263746]">
                      {isMr ? 'लिंगनिहाय प्रमाण' : 'Gender Distribution'}
                    </h4>
                  </div>
                  <span className="text-sm font-bold text-[#263746] bg-white px-2.5 py-1 rounded-lg border border-[#D4DEE6]">
                    {reports.length} {isMr ? 'एकूण' : 'Total'}
                  </span>
                </div>

                <div className="h-48 w-full flex items-center justify-center">
                  {reports.length === 0 ? (
                    <div className="text-center text-[#4B5563] text-base py-10">
                      {isMr ? 'विश्लेषणासाठी डेटा उपलब्ध नाही' : 'No patient data yet'}
                    </div>
                  ) : (
                    <div className="relative flex items-center justify-center">
                      {(() => {
                        const total = reports.length || 1;
                        let accumulatedAngle = 0;
                        const radius = 55;
                        const center = 75;

                        return (
                          <svg
                            width="150"
                            height="150"
                            viewBox="0 0 150 150"
                            className="rotate-[-90deg]"
                          >
                            {genderData.map((item, idx) => {
                              const sliceAngle = (item.value / total) * 360;
                              if (sliceAngle <= 0) return null;

                              const startAngle = accumulatedAngle;
                              const endAngle = accumulatedAngle + sliceAngle;
                              accumulatedAngle += sliceAngle;

                              if (sliceAngle >= 359.9) {
                                return (
                                  <circle
                                    key={idx}
                                    cx={center}
                                    cy={center}
                                    r={radius}
                                    fill="none"
                                    stroke={item.color}
                                    strokeWidth="28"
                                  />
                                );
                              }

                              const startRad = (startAngle * Math.PI) / 180;
                              const endRad = (endAngle * Math.PI) / 180;
                              const x1 = center + radius * Math.cos(startRad);
                              const y1 = center + radius * Math.sin(startRad);
                              const x2 = center + radius * Math.cos(endRad);
                              const y2 = center + radius * Math.sin(endRad);
                              const largeArc = sliceAngle > 180 ? 1 : 0;

                              const pathData = `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`;

                              return (
                                <path
                                  key={idx}
                                  d={pathData}
                                  fill="none"
                                  stroke={item.color}
                                  strokeWidth="28"
                                  className="transition-all hover:opacity-80"
                                />
                              );
                            })}
                          </svg>
                        );
                      })()}
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                        <span className="text-lg font-black text-[#263746]">{reports.length}</span>
                        <span className="text-sm font-bold text-[#4B5563]">
                          {isMr ? 'रुग्ण' : 'Total'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Legend & Summary Statistics */}
              <div className="mt-2 pt-2 border-t border-[#D4DEE6] grid grid-cols-2 gap-2 text-sm">
                {genderData.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 bg-white p-2 rounded-lg border border-[#D4DEE6]"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-[#4B5563] truncate font-semibold">{item.name}</p>
                      <p className="font-black text-[#263746] text-sm">
                        {item.value}{' '}
                        <span className="font-normal text-[#4B5563]">
                          (
                          {reports.length > 0
                            ? Math.round((item.value / reports.length) * 100)
                            : 0}
                          %)
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main archive table */}
      <div className="bg-white rounded-xl shadow-xs border border-[#D4DEE6] overflow-hidden">
        {/* Search & Filters Bar */}
        <div className="p-3.5 bg-[#F3F6F8] border-b border-[#D4DEE6] space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
            {/* Primary Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#0F766E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  isMr
                    ? 'UHID, रुग्णाचे नाव, मोबाईल, बिल नं, PID किंवा डॉक्टर शोधा...'
                    : 'Search by UHID, name, mobile, bill no, PID, or doctor...'
                }
                className="w-full min-h-[44px] pl-9 pr-9 py-2 bg-white border border-[#CBD5E1] focus:border-[#1D4ED8] rounded-xl text-base font-medium text-[#263746] placeholder:text-[#4B5563] focus:ring-2 focus:ring-[#1D4ED8] transition outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  title={isMr ? 'सर्च साफ करा' : 'Clear search'}
                  className="min-h-[36px] min-w-[36px] absolute right-2 top-1/2 -translate-y-1/2 text-[#4B5563] hover:text-[#263746] text-base font-bold rounded-lg hover:bg-[#F3F6F8] cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Quick Filter Buttons & Controls */}
            <div className="flex items-center flex-wrap gap-2 shrink-0">
              {/* Status Filter */}
              <div className="min-h-[44px] flex items-center gap-1.5 bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5">
                <Filter className="w-4 h-4 text-[#4B5563]" />
                <span className="text-sm font-bold text-[#4B5563] hidden sm:inline">
                  {isMr ? 'स्थिती:' : 'Status:'}
                </span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as PatientHistoryStatusFilter)}
                  className="bg-transparent text-base font-bold text-[#263746] outline-none cursor-pointer"
                >
                  <option value="All">{isMr ? 'सर्व (All)' : 'All'}</option>
                  <option value="Completed">{isMr ? 'पूर्ण (Completed)' : 'Completed'}</option>
                  <option value="Draft">{isMr ? 'मसुदा (Draft)' : 'Draft'}</option>
                  <option value="Delivered">{isMr ? 'दिलेला (Delivered)' : 'Delivered'}</option>
                  <option value="Unpaid">{isMr ? 'बाकी / उधारी (Unpaid)' : 'Unpaid / Due'}</option>
                  <option value="BadDebt">{isMr ? 'बॅड डेट (Bad Debt)' : 'Bad Debt'}</option>
                  <option value="Cancelled">{isMr ? 'रद्द (Cancelled)' : 'Cancelled'}</option>
                </select>
              </div>

              {/* Excel Export Column Mode Selector */}
              <div className="min-h-[44px] flex items-center gap-1 bg-white border border-[#CBD5E1] rounded-xl px-3 py-1.5 text-base">
                <select
                  value={exportColumnMode}
                  onChange={(e) => setExportColumnMode(e.target.value as 'visible' | 'all')}
                  className="bg-transparent font-bold text-[#263746] outline-none cursor-pointer"
                  title={isMr ? 'एक्सेल कॉलम निवडा' : 'Excel Export Columns Mode'}
                >
                  <option value="visible">
                    {isMr ? 'दिसणारे कॉलम' : 'Visible Columns'}
                  </option>
                  <option value="all">{isMr ? 'सर्व कॉलम (DB)' : 'All Columns'}</option>
                </select>
              </div>

              {/* Excel CSV Download */}
              <button
                type="button"
                onClick={handleExcelExport}
                className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm font-bold shadow-xs transition cursor-pointer"
                title={
                  isMr
                    ? 'रुग्णांची माहिती एक्सेल फाइलमध्ये सेव्ह करा'
                    : 'Download Excel CSV report'
                }
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>{isMr ? 'एक्सेल शीट' : 'Excel CSV'}</span>
              </button>
            </div>
          </div>

          {/* Result summary & view mode toggle */}
          <div className="flex items-center justify-between gap-2 flex-wrap text-sm text-[#4B5563]">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-[#263746]">
                {isMr ? 'शोध निकाल:' : 'Showing:'}{' '}
                <span className="text-[#1D4ED8] font-extrabold">{filtered.length}</span>{' '}
                {isMr ? 'नोंदी' : 'visits'}
                {viewMode === 'grouped' && (
                  <span className="text-[#0F766E] font-bold">
                    {' '}({groupedPatients.length} {isMr ? 'पेशंट' : 'patients'})
                  </span>
                )}
                {' '}/ {reports.length}
              </span>
              {searchTerm && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] text-sm font-bold border border-[#BFDBFE]">
                  "{searchTerm}"
                  <button
                    onClick={() => setSearchTerm('')}
                    className="hover:text-[#17324D] font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}
              {statusFilter !== 'All' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-sm font-bold border border-[#FCD34D]">
                  {statusFilter}
                  <button
                    onClick={() => setStatusFilter('All')}
                    className="hover:text-[#263746] font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex rounded-xl border border-[#CBD5E1] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer transition ${
                    viewMode === 'grouped'
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#263746] hover:bg-[#F3F6F8]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{isMr ? 'पेशंटनुसार एकत्र (UHID)' : 'Grouped by Patient'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('flat')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer transition ${
                    viewMode === 'flat'
                      ? 'bg-[#17324D] text-white'
                      : 'text-[#263746] hover:bg-[#F3F6F8]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>{isMr ? 'सर्व नोंदी' : 'All Visits'}</span>
                </button>
              </div>

              {(searchTerm || statusFilter !== 'All') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('All');
                  }}
                  className="min-h-[36px] px-2.5 text-sm text-[#1D4ED8] font-bold hover:underline cursor-pointer"
                >
                  {isMr ? 'रीसेट' : 'Reset'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Table / Grouped View */}
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-[#4B5563]">
            <User className="w-8 h-8 mx-auto text-[#4B5563] mb-2" />
            <p className="font-bold text-base">
              {isMr ? 'कोणतेही रेकॉर्ड सापडले नाहीत.' : 'No matching records found.'}
            </p>
          </div>
        ) : viewMode === 'grouped' ? (
          <div className="divide-y divide-[#CBD5E1]">
            {groupedPatients.map((grp) => {
              const isSearching = Boolean(rawSearch);
              const isExpanded =
                isSearching ||
                expandedGroups[grp.groupKey] !== undefined
                  ? isSearching || expandedGroups[grp.groupKey]
                  : grp.reports.length <= 3 && groupedPatients.length <= 5;
              return (
                <div key={grp.groupKey} className="bg-white">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedGroups((prev) => ({
                        ...prev,
                        [grp.groupKey]: !isExpanded,
                      }))
                    }
                    className="w-full px-4 py-3 bg-[#F8FAFC] hover:bg-[#EFF6FF] transition flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {grp.uhidDisplay ? (
                          <span className="font-mono text-xs sm:text-sm font-black px-2 py-0.5 rounded-lg bg-[#0F766E] text-white">
                            UHID: {grp.uhidDisplay}
                          </span>
                        ) : (
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-lg bg-[#E2E8F0] text-[#334155]">
                            {isMr ? 'जुनी नोंद' : 'Legacy'}
                          </span>
                        )}
                        <span className="font-extrabold text-[#17324D] text-base sm:text-lg">
                          {grp.fullName}
                        </span>
                        <span className="text-xs sm:text-sm font-bold px-2 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                          {grp.reports.length} {isMr ? 'रिपोर्ट / बिले' : 'visits'}
                        </span>
                      </div>
                      <div className="text-sm text-[#4B5563] mt-0.5">
                        {grp.ageSex}
                        {grp.contact ? ` • 📞 ${grp.contact}` : ''}
                        {grp.latestDate ? ` • ${isMr ? 'शेवटची भेट:' : 'Last:'} ${grp.latestDate}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right font-mono text-sm">
                        <div className="font-bold text-[#263746]">
                          {isMr ? 'एकूण बिल:' : 'Total:'} {formatINR(grp.totalBilled)}
                        </div>
                        {grp.totalDue > 0 ? (
                          <div className="font-bold text-[#B91C1C]">
                            {isMr ? 'बाकी:' : 'Due:'} {formatINR(grp.totalDue)}
                          </div>
                        ) : (
                          <div className="font-bold text-[#166534]">
                            {isMr ? 'जमा पूर्ण' : 'Paid'}
                          </div>
                        )}
                      </div>
                      <span className="text-[#17324D]">
                        {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="overflow-x-auto border-t border-[#E2E8F0]">
                      <table className="w-full text-left text-sm sm:text-[15px] border-collapse">
                        <tbody className="divide-y divide-[#E9EEF2]">
                          {grp.reports.map((item) => (
                            <tr key={item.id} className="hover:bg-[#F3F6F8] transition">
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                <div className="font-mono font-bold text-[#17324D]">
                                  PID #{item.patient.patientId}
                                  {item.billing?.billNumber ? ` • Bill #${item.billing.billNumber}` : ''}
                                </div>
                                <div className="text-xs sm:text-sm text-[#4B5563] font-mono">
                                  {item.patient.reportDate} • Ref: {item.patient.referringDoctor || 'Self'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 min-w-[160px]">
                                <span className="font-bold text-[#263746] bg-[#F3F6F8] px-2 py-0.5 rounded-lg text-xs border border-[#D4DEE6] mr-1.5">
                                  {item.results.length} {isMr ? 'चाचण्या' : 'tests'}
                                </span>
                                <span className="text-sm text-[#4B5563]">
                                  {item.results.map((r) => r.testName).join(', ')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono whitespace-nowrap">
                                <div className="font-bold text-[#263746]">
                                  {formatINR(item.billing.netPatientPayable)}
                                </div>
                                {item.billing.balanceAmount > 0 ? (
                                  <div className="text-xs font-bold text-[#B91C1C]">
                                    {isMr ? 'बाकी:' : 'Due:'} {formatINR(item.billing.balanceAmount)}
                                  </div>
                                ) : (
                                  <div className="text-xs font-bold text-[#166534]">
                                    {isMr ? 'निल' : 'Paid'}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    data-kbd-row-action="true"
                                    onClick={() => onEditReport(item)}
                                    title={isMr ? 'एडिट करा' : 'Edit'}
                                    className="min-h-[38px] px-2.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] rounded-lg border border-[#F59E0B]/70 cursor-pointer flex items-center gap-1 text-xs font-extrabold"
                                  >
                                    <Edit className="w-4 h-4" />
                                    <span className="hidden md:inline">{isMr ? 'एडिट' : 'Edit'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setQuickPayReport(item)}
                                    title={isMr ? 'झटपट पैसे जमा करा (Quick Pay)' : 'Quick Pay — Add Payment'}
                                    className="min-h-[38px] px-2.5 bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] rounded-lg border border-[#0F766E]/40 cursor-pointer flex items-center gap-1 text-xs font-extrabold"
                                  >
                                    <IndianRupee className="w-3.5 h-3.5" />
                                    <span className="hidden md:inline">{isMr ? 'जमा' : 'Pay'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSelectReportToPrint(item, 'report')}
                                    title={isMr ? 'रिपोर्ट प्रिंट करा' : 'Print Report'}
                                    className="min-h-[38px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] rounded-lg border border-[#BFDBFE] cursor-pointer flex items-center gap-1 text-xs font-bold"
                                  >
                                    <FileText className="w-4 h-4" />
                                    <span className="hidden md:inline">{isMr ? 'रिपोर्ट' : 'Report'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onSelectReportToPrint(item, 'invoice')}
                                    title={isMr ? 'बिल प्रिंट करा' : 'Print Bill'}
                                    className="min-h-[38px] px-2.5 bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] rounded-lg border border-[#86EFAC] cursor-pointer flex items-center gap-1 text-xs font-bold"
                                  >
                                    <Receipt className="w-4 h-4" />
                                    <span className="hidden md:inline">{isMr ? 'बिल' : 'Bill'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDirectWhatsAppFromHistory(item)}
                                    title={isMr ? 'थेट WhatsApp ला पाठवा' : 'Send Direct on WhatsApp'}
                                    className="min-h-[38px] px-2.5 bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#15803D] rounded-lg border border-[#86EFAC] cursor-pointer flex items-center gap-1 text-xs font-bold"
                                  >
                                    <MessageCircle className="w-4 h-4" />
                                    <span className="hidden md:inline">WA</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDuplicateReport(item)}
                                    title={isMr ? 'याच UHID वर नवीन भेट' : 'New Visit (Same UHID)'}
                                    className="min-h-[38px] px-2 bg-[#EFF6FF] hover:bg-blue-100 text-[#17324D] rounded-lg border border-[#BFDBFE] cursor-pointer flex items-center"
                                  >
                                    <Copy className="w-4 h-4" />
                                  </button>
                                  {confirmDeleteReportId === item.id ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onDeleteReport(item.id);
                                          setConfirmDeleteReportId(null);
                                        }}
                                        className="min-h-[38px] px-2.5 bg-[#B91C1C] text-white rounded-lg text-xs font-bold cursor-pointer"
                                      >
                                        {isMr ? 'हटवा' : 'Confirm'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteReportId(null)}
                                        className="min-h-[38px] px-2 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-lg text-xs font-bold cursor-pointer"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteReportId(item.id)}
                                      title={isMr ? 'हटवा' : 'Delete'}
                                      className="min-h-[38px] px-2 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] rounded-lg border border-[#FCA5A5] cursor-pointer flex items-center"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[15px] border-collapse">
              <thead>
                <tr className="bg-[#F3F6F8] text-[#263746] font-bold border-b border-[#D4DEE6] text-sm">
                  <th className="py-3 px-3">{isMr ? 'UHID / आयडी / तारीख' : 'UHID / PID / Date'}</th>
                  <th className="py-3 px-3 min-w-[170px]">
                    {isMr ? 'रुग्णाचे नाव' : 'Patient Name'}
                  </th>
                  <th className="py-3 px-3">{isMr ? 'चाचण्या (Tests)' : 'Tests'}</th>
                  <th className="py-3 px-3 text-right">{isMr ? 'बिल रक्कम' : 'Bill'}</th>
                  <th className="py-3 px-3 text-right">{isMr ? 'जमा / बाकी' : 'Paid / Due'}</th>
                  <th className="py-3 px-3 text-center">{isMr ? 'स्थिती' : 'Status'}</th>
                  <th className="py-3 px-3 text-center min-w-[260px]">
                    {isMr ? 'कृती (Actions)' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EEF2]">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-[#F3F6F8] transition">
                    {/* UHID, PID & Date */}
                    <td className="py-3 px-3">
                      {formatNumericUhid(item.patient.uhid) && (
                        <span className="font-mono text-xs font-black px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] border border-[#7DD3FC] inline-block mb-0.5">
                          UHID: {formatNumericUhid(item.patient.uhid)}
                        </span>
                      )}
                      <span className="font-mono font-bold text-[#17324D] block text-[15px]">
                        #{item.patient.patientId}
                      </span>
                      <span className="text-sm text-[#4B5563] font-mono">
                        {item.patient.reportDate}
                      </span>
                    </td>

                    {/* Patient Name */}
                    <td className="py-3 px-3">
                      <div className="font-bold text-[#263746] text-base">
                        {item.patient.fullName}
                      </div>
                      <div className="text-sm text-[#4B5563]">
                        {item.patient.age}{' '}
                        {item.patient.ageUnit === 'years' ? 'Yrs' : item.patient.ageUnit} •{' '}
                        {item.patient.gender} • {item.patient.contact}
                      </div>
                      <div className="text-sm text-[#1D4ED8] font-semibold">
                        Ref: {item.patient.referringDoctor || 'Self'}
                      </div>
                    </td>

                    {/* Tests */}
                    <td className="py-3 px-3">
                      <span className="font-bold text-[#263746] bg-[#F3F6F8] px-2.5 py-0.5 rounded-lg text-sm border border-[#D4DEE6] inline-block mb-1">
                        {item.results.length} {isMr ? 'चाचण्या' : 'tests'}
                      </span>
                      <div className="text-sm text-[#4B5563] max-w-[210px] truncate">
                        {item.results.map((r) => r.testName).join(', ')}
                      </div>
                    </td>

                    {/* Bill */}
                    <td className="py-3 px-3 text-right font-mono text-[15px]">
                      <div className="font-bold text-[#263746]">
                        {formatINR(item.billing.netPatientPayable)}
                      </div>
                      {item.billing.discountAmount > 0 && (
                        <div className="text-sm text-[#1D4ED8]">
                          -{formatINR(item.billing.discountAmount)} (
                          {item.billing.discountPercentage}%)
                        </div>
                      )}
                    </td>

                    {/* Paid & Due */}
                    <td className="py-3 px-3 text-right font-mono text-[15px]">
                      <div className="font-bold text-[#166534]">
                        {formatINR(item.billing.paidAmount)}
                      </div>
                      {item.billing.balanceAmount > 0 ? (
                        <div className="text-sm text-[#B91C1C] font-bold">
                          बाकी: {formatINR(item.billing.balanceAmount)}
                        </div>
                      ) : (
                        <div className="text-sm text-[#166534] font-semibold">निल (Clear)</div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-1 rounded-lg text-sm font-bold border ${
                          item.status === 'Completed'
                            ? 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]'
                            : item.status === 'Draft'
                            ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
                            : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Edit FIRST */}
                        <button
                          type="button"
                          data-kbd-row-action="true"
                          onClick={() => onEditReport(item)}
                          title={isMr ? 'एडिट करा (बदल करा)' : 'Edit'}
                          className="min-h-[42px] px-2.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] rounded-lg transition border border-[#F59E0B]/70 cursor-pointer flex items-center gap-1 text-xs font-extrabold"
                        >
                          <Edit className="w-4 h-4" />
                          <span className="hidden xl:inline">{isMr ? 'एडिट' : 'Edit'}</span>
                        </button>

                        {/* Quick Pay */}
                        <button
                          type="button"
                          onClick={() => setQuickPayReport(item)}
                          title={isMr ? 'झटपट पैसे जमा करा (Quick Pay)' : 'Quick Pay — Add Payment'}
                          className="min-h-[42px] px-2.5 bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] rounded-lg transition border border-[#0F766E]/40 cursor-pointer flex items-center gap-1 text-xs font-extrabold"
                        >
                          <IndianRupee className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">{isMr ? 'जमा' : 'Pay'}</span>
                        </button>

                        {/* Print Report */}
                        <button
                          type="button"
                          onClick={() => onSelectReportToPrint(item, 'report')}
                          title={isMr ? 'लॅब रिपोर्ट प्रिंट करा' : 'Print Lab Report'}
                          className="min-h-[42px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] rounded-lg transition border border-[#BFDBFE] cursor-pointer flex items-center"
                        >
                          <FileText className="w-4 h-4" />
                        </button>

                        {/* Print Receipt */}
                        <button
                          type="button"
                          onClick={() => onSelectReportToPrint(item, 'invoice')}
                          title={isMr ? 'बिल / पावती प्रिंट करा' : 'Print Receipt'}
                          className="min-h-[42px] px-2.5 bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] rounded-lg transition border border-[#86EFAC] cursor-pointer flex items-center"
                        >
                          <Receipt className="w-4 h-4" />
                        </button>

                        {/* Direct WhatsApp */}
                        <button
                          type="button"
                          onClick={() => handleDirectWhatsAppFromHistory(item)}
                          title={isMr ? 'थेट WhatsApp ला पाठवा' : 'Send Direct on WhatsApp'}
                          className="min-h-[42px] px-2.5 bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#15803D] rounded-lg transition border border-[#86EFAC] cursor-pointer flex items-center"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>

                        {/* Duplicate */}
                        <button
                          type="button"
                          onClick={() => onDuplicateReport(item)}
                          title={isMr ? 'पुन्हा चाचणीसाठी कॉपी करा' : 'Duplicate for New Visit'}
                          className="min-h-[42px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#17324D] rounded-lg transition border border-[#BFDBFE] cursor-pointer flex items-center"
                        >
                          <Copy className="w-4 h-4" />
                        </button>

                        {/* Delete */}
                        {confirmDeleteReportId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteReport(item.id);
                                setConfirmDeleteReportId(null);
                              }}
                              className="min-h-[42px] px-3 bg-[#B91C1C] text-white rounded-lg text-sm font-bold cursor-pointer"
                            >
                              {isMr ? 'हटवा' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReportId(null)}
                              className="min-h-[42px] px-2.5 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-lg text-sm font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReportId(item.id)}
                            title={isMr ? 'हटवा (Delete)' : 'Delete'}
                            className="min-h-[42px] px-2.5 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] rounded-lg transition border border-[#FCA5A5] cursor-pointer flex items-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {quickPayReport && (
        <QuickPayModal
          report={quickPayReport}
          language={language}
          onClose={() => setQuickPayReport(null)}
          onPaymentSaved={() => {
            onPaymentUpdated?.();
          }}
        />
      )}
    </div>
  );
};
