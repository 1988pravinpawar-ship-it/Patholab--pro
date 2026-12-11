import React, { useState, useMemo, useEffect } from 'react';
import {
  PatientLabReport,
  TestParameter,
  ProfilePackage,
  ExpenseEntry,
  LabSettings,
  ReagentItem,
  DoctorProfile,
} from '../types/pathology';
import {
  getStoredDoctorProfiles,
  getStoredDoctorPayments,
  computeDoctorMonthlyLedger,
  getStoredInventory,
  getStoredInvoices,
  isInventoryItemLowOrOut,
  isDoctorNameSelf,
} from '../utils/storage';
import {
  detectSystemErrors,
  getLocalStorageUsageStats,
} from '../utils/srdVerification';
import {
  Receipt,
  Wallet,
  Clock,
  CheckCircle2,
  AlertCircle,
  FlaskConical,
  Layers,
  TrendingUp,
  Calendar,
  PlusCircle,
  Printer,
  Search,
  FileCheck,
  ChevronRight,
  ArrowUpRight,
  Stethoscope,
  ShieldAlert,
  HardDrive,
  Database,
  XCircle,
  LayoutGrid,
  Sparkles,
  Users,
} from 'lucide-react';
import { PatientHistoryStatusFilter } from './PatientHistory';

export type DashboardNavigateTab =
  | 'new-report'
  | 'patient-history'
  | 'test-master'
  | 'profile-builder'
  | 'settings'
  | 'accounts'
  | 'inventory';

export interface DashboardNavigateOptions {
  stage?: 1 | 2 | 3;
  historyFilter?: PatientHistoryStatusFilter;
}

interface DashboardProps {
  reports: PatientLabReport[];
  testMasters: TestParameter[];
  profiles: ProfilePackage[];
  expenses: ExpenseEntry[];
  inventory?: ReagentItem[];
  doctorProfiles?: DoctorProfile[];
  settings: LabSettings;
  language: 'mr' | 'en';
  onNavigateTab: (tab: DashboardNavigateTab, options?: DashboardNavigateOptions) => void;
  onSelectReportToPrint: (rep: PatientLabReport, mode: 'report' | 'invoice') => void;
  onNewPatientClick: () => void;
  onOpenDoctorLedger?: () => void;
  onUpdateSettings?: (updated: LabSettings) => void;
  onOpenGovernance?: (tab?: 'backup' | 'recycle' | 'security' | 'verification') => void;
  onOpenAiAssistant?: () => void;
}

const DEFAULT_DASHBOARD_WIDGETS = [
  { id: 'actions', label: 'Fast Action Launchpad (जलद बटणे)', visible: true, order: 1 },
  { id: 'metrics', label: 'Key KPI Metric Tiles (मुख्य आकडेवारी)', visible: true, order: 2 },
  { id: 'profitBar', label: 'Net Period Profit Bar (निव्वळ नफा पट्टी)', visible: true, order: 3 },
  { id: 'recentPatients', label: 'Recent Patients & Quick Search (अलीकडील रुग्ण)', visible: true, order: 4 },
  { id: 'quickProfiles', label: 'Top Profiles & System Card (प्रोफाईल्स व माहिती)', visible: true, order: 5 },
];

export const Dashboard: React.FC<DashboardProps> = ({
  reports,
  testMasters,
  profiles,
  expenses,
  inventory: inventoryProp,
  doctorProfiles: doctorProfilesProp,
  settings,
  language,
  onNavigateTab,
  onSelectReportToPrint,
  onNewPatientClick,
  onOpenDoctorLedger,
  onUpdateSettings,
  onOpenGovernance,
  onOpenAiAssistant,
}) => {
  const isMr = language === 'mr';
  const todayStr = new Date().toISOString().slice(0, 10);
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);
  const currentMonthStr = todayStr.slice(0, 7);

  const [dateFilter, setDateFilter] = useState<'today' | 'yesterday' | 'month' | 'all' | 'custom'>('today');
  const [customStartDate, setCustomStartDate] = useState(todayStr);
  const [customEndDate, setCustomEndDate] = useState(todayStr);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const repDate = r.patient.reportDate || r.createdAt.slice(0, 10);
      if (dateFilter === 'today') return repDate === todayStr;
      if (dateFilter === 'yesterday') return repDate === yesterdayStr;
      if (dateFilter === 'month') return repDate.startsWith(currentMonthStr);
      if (dateFilter === 'custom') return repDate >= customStartDate && repDate <= customEndDate;
      return true;
    });
  }, [reports, dateFilter, todayStr, yesterdayStr, currentMonthStr, customStartDate, customEndDate]);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const expDate = e.date || e.createdAt.slice(0, 10);
      if (dateFilter === 'today') return expDate === todayStr;
      if (dateFilter === 'yesterday') return expDate === yesterdayStr;
      if (dateFilter === 'month') return expDate.startsWith(currentMonthStr);
      if (dateFilter === 'custom') return expDate >= customStartDate && expDate <= customEndDate;
      return true;
    });
  }, [expenses, dateFilter, todayStr, yesterdayStr, currentMonthStr, customStartDate, customEndDate]);

  const getRefundTotal = (r: PatientLabReport) =>
    Array.isArray(r.billing.refundHistory)
      ? r.billing.refundHistory.reduce((s, rf) => s + (Number(rf.amount) || 0), 0)
      : 0;

  const monthlyReports = useMemo(() => {
    return reports.filter((r) => (r.patient.reportDate || r.createdAt.slice(0, 10)).startsWith(currentMonthStr));
  }, [reports, currentMonthStr]);

  const monthlyCollection = useMemo(() => {
    return monthlyReports
      .filter((r) => r.reportStatus !== 'Cancelled')
      .reduce((sum, r) => sum + (r.billing.paidAmount || 0) - getRefundTotal(r), 0);
  }, [monthlyReports]);

  const monthlyBusiness = useMemo(() => {
    return monthlyReports
      .filter((r) => r.reportStatus !== 'Cancelled')
      .reduce((sum, r) => sum + (r.billing.netPatientPayable || 0), 0);
  }, [monthlyReports]);

  const totalDoctorLedgerOutstanding = useMemo(() => {
    try {
      const doctorProfiles = doctorProfilesProp || getStoredDoctorProfiles();
      const doctorPayments = getStoredDoctorPayments();
      let totalBal = 0;
      doctorProfiles.forEach((doc) => {
        if (isDoctorNameSelf(doc.name)) return;
        const ledger = computeDoctorMonthlyLedger(doc.name, currentMonthStr, reports, doctorPayments);
        if (ledger.closingBalance > 0) {
          totalBal += ledger.closingBalance;
        }
      });
      return totalBal;
    } catch {
      return 0;
    }
  }, [reports, currentMonthStr, doctorProfilesProp]);

  const [layoutPreset, setLayoutPreset] = useState<'standard' | 'financial' | 'operations' | 'compact'>(
    settings.dashboardLayout || 'standard'
  );

  useEffect(() => {
    if (settings.dashboardLayout && settings.dashboardLayout !== layoutPreset) {
      setLayoutPreset(settings.dashboardLayout);
    }
  }, [settings.dashboardLayout]);

  const handleChangeLayoutPreset = (preset: 'standard' | 'financial' | 'operations' | 'compact') => {
    setLayoutPreset(preset);
    if (onUpdateSettings) {
      onUpdateSettings({ ...settings, dashboardLayout: preset });
    }
  };

  const showFinanceTiles = layoutPreset === 'standard' || layoutPreset === 'financial' || layoutPreset === 'compact';
  const showOpsTiles = layoutPreset === 'standard' || layoutPreset === 'operations' || layoutPreset === 'compact';
  const isCompactLayout = layoutPreset === 'compact';

  const stats = useMemo(() => {
    const activeFiltered = filteredReports.filter((r) => r.reportStatus !== 'Cancelled');
    const totalPatients = filteredReports.length;
    const todayRegistrations = reports.filter((r) => (r.patient.reportDate || r.createdAt.slice(0, 10)) === todayStr).length;
    const totalBilling = activeFiltered.reduce((sum, r) => sum + (r.billing.netPatientPayable || 0), 0);
    const totalCollection = activeFiltered.reduce(
      (sum, r) => sum + (r.billing.paidAmount || 0) - getRefundTotal(r),
      0
    );
    const totalPending = activeFiltered.reduce((sum, r) => sum + (r.billing.balanceAmount || 0), 0);
    const completedReports = activeFiltered.filter((r) => r.status === 'Completed').length;
    const deliveredReports = activeFiltered.filter((r) => r.status === 'Delivered').length;
    const cancelledReports = filteredReports.filter((r) => r.reportStatus === 'Cancelled').length;
    const pendingReports = activeFiltered.filter((r) => r.status === 'Draft' || !r.status).length;
    const pendingPaymentCount = activeFiltered.filter((r) => (r.billing.balanceAmount || 0) > 0).length;
    const pendingSamplesFollowup = activeFiltered.filter((r) =>
      r.results.some((res) => !res.result || res.result.trim() === '')
    ).length;
    const reportsNotCollected = activeFiltered.filter((r) => r.status === 'Completed' && r.reportStatus !== 'Delivered').length;
    const criticalResultAlerts = activeFiltered.reduce(
      (sum, r) => sum + r.results.filter((res) => res.status === 'critical' && res.result && res.result.trim() !== '').length,
      0
    );

    let outOfStockCount = 0;
    try {
      const inv = inventoryProp || getStoredInventory();
      outOfStockCount = inv.filter((item) => isInventoryItemLowOrOut(item)).length;
    } catch {
      outOfStockCount = 0;
    }

    const totalTestsDone = activeFiltered.reduce((sum, r) => sum + (r.results?.length || 0), 0);
    const labOverheadExp = filteredExpenses
      .filter((e) => e.deductionMode !== 'commission_base_deduction')
      .reduce((sum, e) => sum + (e.amount || 0), 0);
    const commBaseLinkedExp = filteredExpenses
      .filter((e) => e.deductionMode === 'commission_base_deduction')
      .reduce((sum, e) => sum + (e.amount || 0), 0);
    const totalExp = labOverheadExp + commBaseLinkedExp;

    return {
      totalPatients,
      todayRegistrations,
      totalBilling,
      totalCollection,
      totalPending,
      completedReports,
      deliveredReports,
      cancelledReports,
      pendingReports,
      pendingPaymentCount,
      pendingSamplesFollowup,
      reportsNotCollected,
      criticalResultAlerts,
      outOfStockCount,
      totalTestsDone,
      labOverheadExp,
      commBaseLinkedExp,
      totalExp,
      netProfit: totalCollection - totalExp,
    };
  }, [filteredReports, filteredExpenses, reports, todayStr, inventoryProp]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return reports
      .filter((r) => {
        const p = r.patient;
        return (
          p.fullName.toLowerCase().includes(q) ||
          p.patientId.toLowerCase().includes(q) ||
          p.contact.includes(q) ||
          (p.referringDoctor || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [reports, searchQuery]);

  const [showWidgetConfig, setShowWidgetConfig] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  const widgetsConfig = useMemo(() => {
    const saved = settings.dashboardWidgets;
    if (saved && saved.length > 0) return saved;
    return DEFAULT_DASHBOARD_WIDGETS;
  }, [settings.dashboardWidgets]);

  const isWidgetVisible = (id: string) => {
    const w = widgetsConfig.find((item) => item.id === id);
    return w ? w.visible : true;
  };

  const handleToggleWidget = (id: string) => {
    const next = widgetsConfig.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w));
    if (onUpdateSettings) {
      onUpdateSettings({ ...settings, dashboardWidgets: next });
    }
  };

  const systemAlerts = useMemo(() => {
    try {
      const inv = inventoryProp || getStoredInventory();
      return detectSystemErrors(reports, getStoredInvoices(), inv, settings);
    } catch {
      return [];
    }
  }, [reports, settings, inventoryProp]);

  const storageUsage = useMemo(() => getLocalStorageUsageStats(), [reports]);

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* System Error Detector & Auto Remedy Alert Banner */}
      {systemAlerts.length > 0 && (
        <div className="bg-[#FEF3C7] border border-[#F59E0B] rounded-xl p-3.5 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-[#92400E] text-white rounded-xl shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#92400E]">
                  {isMr
                    ? `⚠️ सिस्टम हेल्थ व ऑटो एरर डिटेक्टर (${systemAlerts.length} सूचना आढळल्या)`
                    : `⚠️ System Health & Error Detector (${systemAlerts.length} alert(s))`}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#263746] font-medium mt-0.5">
                  {isMr ? systemAlerts[0].messageMr : systemAlerts[0].message}{' '}
                  <span className="font-bold underline ml-1 text-[#92400E]">
                    {isMr ? `उपाय: ${systemAlerts[0].remedyMr}` : `Remedy: ${systemAlerts[0].remedy}`}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex items-center flex-wrap gap-2">
              {systemAlerts.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowAllAlerts((prev) => !prev)}
                  className="min-h-[42px] px-3.5 py-2 bg-white border border-[#D97706] hover:bg-amber-100 text-[#92400E] rounded-xl text-sm font-bold cursor-pointer"
                >
                  {showAllAlerts
                    ? isMr
                      ? 'लपवा'
                      : 'Hide'
                    : isMr
                    ? `सर्व ${systemAlerts.length} पहा`
                    : `View All (${systemAlerts.length})`}
                </button>
              )}
              {onOpenAiAssistant && (
                <button
                  type="button"
                  onClick={onOpenAiAssistant}
                  className="min-h-[42px] px-3.5 py-2 bg-[#17324D] hover:bg-[#1E3F60] text-white rounded-xl text-sm font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isMr ? 'AI मदत' : 'AI Fix Guide'}</span>
                </button>
              )}
              {onOpenGovernance && (
                <button
                  type="button"
                  onClick={() => onOpenGovernance('backup')}
                  className="min-h-[42px] px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm font-bold cursor-pointer"
                >
                  {isMr ? 'बॅकअप / गव्हर्नन्स' : 'Governance'}
                </button>
              )}
            </div>
          </div>

          {showAllAlerts && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2.5 border-t border-amber-300 text-sm">
              {systemAlerts.map((al) => (
                <div key={al.id} className="bg-white border border-[#D4DEE6] rounded-xl p-3 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#263746] text-[15px]">{al.category}</span>
                    <span
                      className={`text-sm font-extrabold uppercase px-2.5 py-0.5 rounded-lg border ${
                        al.severity === 'high'
                          ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5]'
                          : al.severity === 'medium'
                          ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]'
                          : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                      }`}
                    >
                      {al.severity}
                    </span>
                  </div>
                  <div className="text-[#263746] text-sm">{isMr ? al.messageMr : al.message}</div>
                  <div className="text-[#166534] font-bold text-sm">
                    → {isMr ? al.remedyMr : al.remedy}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top Welcome, Layout Preset & Date Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-xs border border-[#D4DEE6] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-[#17324D] text-white rounded-xl shadow-xs shrink-0">
            <TrendingUp className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#263746] tracking-tight">
              {isMr ? 'पॅथॉलॉजी डॅशबोर्ड व थेट विश्लेषण' : 'Pathology Dashboard & Live Analytics'}
            </h2>
            <p className="text-sm text-[#4B5563] font-medium">
              {settings.labName} • {todayStr}
            </p>
          </div>
        </div>

        {/* Selectable Layout Presets */}
        <div className="flex items-center flex-wrap gap-1.5 bg-[#F3F6F8] p-1.5 rounded-xl border border-[#D4DEE6] text-sm font-bold">
          <span className="text-sm text-[#4B5563] font-bold px-2 hidden md:inline">
            {isMr ? 'मांडणी:' : 'Layout:'}
          </span>
          <button
            type="button"
            onClick={() => handleChangeLayoutPreset('standard')}
            className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
              layoutPreset === 'standard' ? 'bg-[#17324D] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
            }`}
          >
            {isMr ? '१. सर्वंकष' : '1. Standard'}
          </button>
          <button
            type="button"
            onClick={() => handleChangeLayoutPreset('financial')}
            className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
              layoutPreset === 'financial' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
            }`}
          >
            {isMr ? '२. आर्थिक' : '2. Finance'}
          </button>
          <button
            type="button"
            onClick={() => handleChangeLayoutPreset('operations')}
            className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
              layoutPreset === 'operations' ? 'bg-[#92400E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
            }`}
          >
            {isMr ? '३. ऑप्स' : '3. Ops'}
          </button>
          <button
            type="button"
            onClick={() => handleChangeLayoutPreset('compact')}
            className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
              layoutPreset === 'compact' ? 'bg-[#17324D] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
            }`}
          >
            {isMr ? '४. संक्षिप्त' : '4. Compact'}
          </button>
        </div>

        {/* Date Filter Buttons & Widget Customizer */}
        <div className="flex items-center flex-wrap gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowWidgetConfig((prev) => !prev)}
              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#EFF6FF] hover:bg-blue-100 border border-[#BFDBFE] text-[#1D4ED8] rounded-xl text-sm font-bold cursor-pointer"
              title={isMr ? 'डॅशबोर्ड विजेट्स दाखवा/लपवा' : 'Customize Dashboard Widgets'}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>{isMr ? 'विजेट्स' : 'Widgets'}</span>
            </button>
            {showWidgetConfig && (
              <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#CBD5E1] rounded-xl shadow-xl p-3.5 z-40 space-y-2.5 text-sm">
                <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2">
                  <span className="font-extrabold text-[#263746]">
                    {isMr ? 'डॅशबोर्ड विजेट्स निवडा' : 'Dashboard Widgets'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowWidgetConfig(false)}
                    className="min-h-[36px] px-2.5 text-[#4B5563] hover:text-[#263746] font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <div className="space-y-1.5">
                  {widgetsConfig.map((w) => (
                    <label
                      key={w.id}
                      className="flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F3F6F8] p-1.5 rounded-lg"
                    >
                      <span className="text-sm font-semibold text-[#263746]">{w.label}</span>
                      <input
                        type="checkbox"
                        checked={w.visible}
                        onChange={() => handleToggleWidget(w.id)}
                        className="w-5 h-5 text-[#0F766E] rounded cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-1.5 bg-[#F3F6F8] p-1.5 rounded-xl border border-[#D4DEE6] text-sm font-bold">
            <button
              type="button"
              onClick={() => setDateFilter('today')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
                dateFilter === 'today' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
              }`}
            >
              {isMr ? 'आज (Today)' : 'Today'}
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('yesterday')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
                dateFilter === 'yesterday' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
              }`}
            >
              {isMr ? 'काल (Yesterday)' : 'Yesterday'}
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('month')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
                dateFilter === 'month' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
              }`}
            >
              {isMr ? 'चालू महिना' : 'This Month'}
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('all')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
                dateFilter === 'all' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
              }`}
            >
              {isMr ? 'सर्व (All)' : 'All Time'}
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('custom')}
              className={`min-h-[42px] px-3 py-1.5 rounded-lg transition cursor-pointer text-sm ${
                dateFilter === 'custom' ? 'bg-[#0F766E] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
              }`}
            >
              {isMr ? 'तारीख निवडा' : 'Custom'}
            </button>
          </div>
        </div>
      </div>

      {/* Custom Date Range Picker */}
      {dateFilter === 'custom' && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] p-3 rounded-xl flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2 font-bold text-[#17324D]">
            <Calendar className="w-4 h-4 text-[#1D4ED8]" />
            <span>{isMr ? 'तारीख कालावधी:' : 'Date Range:'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#4B5563] font-semibold">{isMr ? 'पासून:' : 'From:'}</span>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#4B5563] font-semibold">{isMr ? 'पर्यंत:' : 'To:'}</span>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-base text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Fast Action Launchpad Grid */}
      {isWidgetVisible('actions') && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <button
            type="button"
            onClick={onNewPatientClick}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl shadow-xs transition cursor-pointer text-center group"
          >
            <PlusCircle className="w-6 h-6 mb-1.5 group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-extrabold leading-tight">
              {isMr ? 'नवीन रुग्ण' : 'New Patient'}
            </span>
            <span className="text-sm text-teal-100 mt-0.5">
              {isMr ? 'नोंदणी व तपासणी' : 'Entry & Token'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('new-report', { stage: 2 })}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-[#17324D] hover:bg-[#1E3F60] text-white rounded-xl shadow-xs transition cursor-pointer text-center group"
          >
            <Receipt className="w-6 h-6 mb-1.5 text-teal-300 group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-extrabold leading-tight">
              {isMr ? 'नवीन बिलिंग' : 'New Billing'}
            </span>
            <span className="text-sm text-slate-200 mt-0.5">
              {isMr ? 'पावती व हिशोब' : 'Receipt Calc'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('test-master')}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-white hover:bg-[#F3F6F8] border border-[#D4DEE6] text-[#263746] rounded-xl shadow-2xs transition cursor-pointer text-center group"
          >
            <FlaskConical className="w-6 h-6 mb-1.5 text-[#0F766E] group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-bold leading-tight">
              {isMr ? 'चाचणी मास्टर' : 'Test Master'}
            </span>
            <span className="text-sm text-[#4B5563] mt-0.5">
              {testMasters.length} {isMr ? 'चाचण्या' : 'Tests'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('profile-builder')}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-white hover:bg-[#F3F6F8] border border-[#D4DEE6] text-[#263746] rounded-xl shadow-2xs transition cursor-pointer text-center group"
          >
            <Layers className="w-6 h-6 mb-1.5 text-[#1D4ED8] group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-bold leading-tight">
              {isMr ? 'प्रोफाईल मास्टर' : 'Profile Master'}
            </span>
            <span className="text-sm text-[#4B5563] mt-0.5">
              {profiles.length} {isMr ? 'पॅकेजेस' : 'Packages'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('new-report', { stage: 3 })}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-white hover:bg-[#F3F6F8] border border-[#D4DEE6] text-[#263746] rounded-xl shadow-2xs transition cursor-pointer text-center group"
          >
            <FileCheck className="w-6 h-6 mb-1.5 text-[#0F766E] group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-bold leading-tight">
              {isMr ? 'निकाल नोंदणी' : 'Result Entry'}
            </span>
            <span className="text-sm text-[#4B5563] mt-0.5">
              {isMr ? 'ऑटो कॅल्क्युलेशन' : 'Auto Math'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('patient-history', { historyFilter: 'All' })}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-white hover:bg-[#F3F6F8] border border-[#D4DEE6] text-[#263746] rounded-xl shadow-2xs transition cursor-pointer text-center group"
          >
            <Users className="w-6 h-6 mb-1.5 text-[#92400E] group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-bold leading-tight">
              {isMr ? 'रुग्ण इतिहास' : 'Patient History'}
            </span>
            <span className="text-sm text-[#4B5563] mt-0.5">
              {reports.length} {isMr ? 'रेकॉर्ड्स' : 'Records'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('accounts')}
            className="min-h-[82px] flex flex-col items-center justify-center p-3 bg-white hover:bg-[#F3F6F8] border border-[#D4DEE6] text-[#263746] rounded-xl shadow-2xs transition cursor-pointer text-center group"
          >
            <Wallet className="w-6 h-6 mb-1.5 text-[#166534] group-hover:scale-110 transition-transform" />
            <span className="text-[15px] font-bold leading-tight">
              {isMr ? 'हिशोब / डे-बुक' : 'Day Book'}
            </span>
            <span className="text-sm text-[#4B5563] mt-0.5">
              {isMr ? 'दैनिक जमा-खर्च' : 'Cash & UPI'}
            </span>
          </button>
        </div>
      )}

      {/* Key KPI Metric Tiles Grid */}
      {isWidgetVisible('metrics') && (
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 ${
            isCompactLayout ? 'gap-2' : 'gap-3'
          }`}
        >
          {/* 1. Today's / Period Patients */}
          <div
            onClick={() => onNavigateTab('patient-history', { historyFilter: 'All' })}
            className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
            title={isMr ? 'सर्व रुग्णांची यादी पाहण्यासाठी क्लिक करा' : 'Click to view patient history'}
          >
            <div>
              <div className="flex items-center gap-1">
                <span className="text-sm font-bold text-[#4B5563]">
                  {dateFilter === 'today'
                    ? isMr
                      ? '१. आजचे रुग्ण'
                      : "1. Today's Patients"
                    : isMr
                    ? '१. एकूण रुग्ण'
                    : '1. Patients'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#1D4ED8]" />
              </div>
              <div className="text-xl font-black text-[#263746] mt-1 font-mono">
                {stats.totalPatients}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center group-hover:bg-[#1D4ED8] group-hover:text-white transition-colors shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>

          {/* 2. Period Billing */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('accounts')}
              className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'हिशोब व डे-बुक उघडण्यासाठी क्लिक करा' : 'Click to open Accounts & Day Book'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {dateFilter === 'today'
                      ? isMr
                        ? '२. आजचे बिलिंग'
                        : "2. Today's Billing"
                      : isMr
                      ? '२. एकूण बिलिंग'
                      : '2. Period Billing'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#1D4ED8]" />
                </div>
                <div className="text-xl font-black text-[#17324D] mt-1 font-mono">
                  ₹{stats.totalBilling}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#17324D] flex items-center justify-center group-hover:bg-[#17324D] group-hover:text-white transition-colors shrink-0">
                <Receipt className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 3. Period Collection */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('accounts')}
              className="bg-white hover:bg-[#DCFCE7]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#166534] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'कलेक्शन व कॅश/UPI नोंद पाहण्यासाठी क्लिक करा' : 'Click to view cash/UPI collection'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {dateFilter === 'today'
                      ? isMr
                        ? '३. आजचे कलेक्शन'
                        : "3. Today's Collection"
                      : isMr
                      ? '३. एकूण जमा'
                      : '3. Collection'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#166534]" />
                </div>
                <div className="text-xl font-black text-[#166534] mt-1 font-mono">
                  ₹{stats.totalCollection}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center group-hover:bg-[#166534] group-hover:text-white transition-colors shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 4. Outstanding */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Unpaid' })}
              className="bg-white hover:bg-[#FEE2E2]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#B91C1C] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'बाकी रक्कम असलेले रुग्ण पाहण्यासाठी क्लिक करा' : 'Click to view outstanding balances'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {dateFilter === 'today'
                      ? isMr
                        ? '४. आजची बाकी'
                        : "4. Today's Due"
                      : isMr
                      ? '४. येणे बाकी'
                      : '4. Outstanding'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#B91C1C]" />
                </div>
                <div className="text-xl font-black text-[#B91C1C] mt-1 font-mono">
                  ₹{stats.totalPending}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center group-hover:bg-[#B91C1C] group-hover:text-white transition-colors shrink-0">
                <AlertCircle className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 5. Pending Pay Patients */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Unpaid' })}
              className="bg-white hover:bg-[#FEF3C7]/60 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#92400E] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'बाकी पेमेंट असलेले रुग्ण पाहण्यासाठी क्लिक करा' : 'Click to view patients with pending payments'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '५. बाकी पेमेंट रुग्ण' : '5. Pending Pay'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#92400E]" />
                </div>
                <div className="text-xl font-black text-[#92400E] mt-1 font-mono">
                  {stats.pendingPaymentCount} {isMr ? 'रुग्ण' : 'pts'}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#92400E] flex items-center justify-center group-hover:bg-[#92400E] group-hover:text-white transition-colors shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 6. Monthly Billing */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('accounts')}
              className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'मासिक हिशोब पाहण्यासाठी क्लिक करा' : 'Click to view monthly accounts'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '६. मासिक बिलिंग' : '6. Monthly Billing'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#1D4ED8]" />
                </div>
                <div className="text-xl font-black text-[#17324D] mt-1 font-mono">
                  ₹{monthlyBusiness}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center group-hover:bg-[#1D4ED8] group-hover:text-white transition-colors shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 7. Monthly Collection */}
          {showFinanceTiles && (
            <div
              onClick={() => onNavigateTab('accounts')}
              className="bg-white hover:bg-[#DCFCE7]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#166534] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'मासिक जमा रक्कम पाहण्यासाठी क्लिक करा' : 'Click to view monthly collection'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '७. मासिक जमा' : '7. Monthly Collection'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#166534]" />
                </div>
                <div className="text-xl font-black text-[#166534] mt-1 font-mono">
                  ₹{monthlyCollection}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center group-hover:bg-[#166534] group-hover:text-white transition-colors shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 8. Doctor Ledger Due */}
          {showFinanceTiles && (
            <div
              onClick={() => (onOpenDoctorLedger ? onOpenDoctorLedger() : onNavigateTab('accounts'))}
              className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#BFDBFE] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'डॉक्टर लेजर, मंथली स्टेटमेंट व हिशोब उघडण्यासाठी क्लिक करा' : 'Click to open Doctor Ledger & Monthly Statements'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#17324D]">
                    {isMr ? '८. डॉक्टर लेजर शिल्लक' : '8. Doctor Ledger Due'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#1D4ED8]" />
                </div>
                <div className="text-xl font-black text-[#1D4ED8] mt-1 font-mono">
                  ₹{totalDoctorLedgerOutstanding}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center group-hover:bg-[#1D4ED8] group-hover:text-white transition-colors shrink-0">
                <Stethoscope className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 9. Pending Reports */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Draft' })}
              className="bg-white hover:bg-[#FEF3C7]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#92400E] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'अपूर्ण / ड्राफ्ट अहवाल पाहण्यासाठी क्लिक करा' : 'Click to view pending reports'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '९. अपूर्ण अहवाल' : '9. Pending Reports'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#92400E]" />
                </div>
                <div className="text-xl font-black text-[#92400E] mt-1 font-mono">
                  {stats.pendingReports}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#92400E] flex items-center justify-center group-hover:bg-[#92400E] group-hover:text-white transition-colors shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 10. Approved Reports */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Completed' })}
              className="bg-white hover:bg-[#DCFCE7]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#166534] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'मंजूर व पूर्ण अहवाल पाहण्यासाठी क्लिक करा' : 'Click to view approved reports'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '१०. मंजूर अहवाल' : '10. Approved Reports'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#166534]" />
                </div>
                <div className="text-xl font-black text-[#166534] mt-1 font-mono">
                  {stats.completedReports}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center group-hover:bg-[#166534] group-hover:text-white transition-colors shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 11. Delivered Reports */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Delivered' })}
              className="bg-white hover:bg-teal-50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#0F766E] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'रुग्णांना वितरित केलेले अहवाल' : 'Delivered reports'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '११. वितरित अहवाल' : '11. Delivered Reports'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#0F766E]" />
                </div>
                <div className="text-xl font-black text-[#0F766E] mt-1 font-mono">
                  {stats.deliveredReports}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#0F766E] flex items-center justify-center group-hover:bg-[#0F766E] group-hover:text-white transition-colors shrink-0">
                <FileCheck className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 12. Ready for Delivery */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Completed' })}
              className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'तयार पण अजून न नेलेले अहवाल' : 'Reports ready but not yet collected'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '१२. तयार / प्रलंबित' : '12. Ready for Delivery'}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#1D4ED8]" />
                </div>
                <div className="text-xl font-black text-[#1D4ED8] mt-1 font-mono">
                  {stats.reportsNotCollected}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center group-hover:bg-[#1D4ED8] group-hover:text-white transition-colors shrink-0">
                <Printer className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 13. Critical Panic Alerts */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'All' })}
              className={`p-3.5 rounded-xl border shadow-2xs transition cursor-pointer flex items-center justify-between group ${
                stats.criticalResultAlerts > 0
                  ? 'bg-[#FEE2E2] border-[#FCA5A5] hover:bg-red-200'
                  : 'bg-white border-[#D4DEE6] hover:bg-[#F3F6F8]'
              }`}
              title={isMr ? 'क्रिटिकल पॅनिक अलर्ट्स पाहण्यासाठी क्लिक करा' : 'Critical Panic Alerts'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span
                    className={`text-sm font-bold ${
                      stats.criticalResultAlerts > 0 ? 'text-[#B91C1C]' : 'text-[#4B5563]'
                    }`}
                  >
                    {isMr ? '१३. क्रिटिकल अलर्ट्स' : '13. Panic Alerts'}
                  </span>
                </div>
                <div
                  className={`text-xl font-black mt-1 font-mono ${
                    stats.criticalResultAlerts > 0 ? 'text-[#B91C1C]' : 'text-[#263746]'
                  }`}
                >
                  {stats.criticalResultAlerts} {isMr ? 'अलर्ट' : 'alerts'}
                </div>
              </div>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  stats.criticalResultAlerts > 0
                    ? 'bg-[#B91C1C] text-white'
                    : 'bg-[#F3F6F8] text-[#4B5563]'
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 14. Low / Out of Stock Inventory */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('inventory')}
              className={`p-3.5 rounded-xl border shadow-2xs transition cursor-pointer flex items-center justify-between group ${
                stats.outOfStockCount > 0
                  ? 'bg-[#FEF3C7] border-[#FCD34D] hover:bg-amber-200'
                  : 'bg-white border-[#D4DEE6] hover:bg-[#F3F6F8]'
              }`}
              title={isMr ? 'कमी / संपलेला रिएजंट स्टॉक पाहण्यासाठी क्लिक करा' : 'Out of stock inventory'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span
                    className={`text-sm font-bold ${
                      stats.outOfStockCount > 0 ? 'text-[#92400E]' : 'text-[#4B5563]'
                    }`}
                  >
                    {isMr ? '१४. संपलेला स्टॉक' : '14. Low / Out of Stock'}
                  </span>
                </div>
                <div
                  className={`text-xl font-black mt-1 font-mono ${
                    stats.outOfStockCount > 0 ? 'text-[#92400E]' : 'text-[#263746]'
                  }`}
                >
                  {stats.outOfStockCount} {isMr ? 'किट्स' : 'items'}
                </div>
              </div>
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  stats.outOfStockCount > 0
                    ? 'bg-[#92400E] text-white'
                    : 'bg-[#F3F6F8] text-[#4B5563]'
                }`}
              >
                <FlaskConical className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 15. Cancelled Reports */}
          {showOpsTiles && (
            <div
              onClick={() => onNavigateTab('patient-history', { historyFilter: 'Cancelled' })}
              className="bg-white hover:bg-[#FEE2E2]/50 p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#B91C1C] shadow-2xs transition cursor-pointer flex items-center justify-between group"
              title={isMr ? 'रद्द केलेले अहवाल' : 'Cancelled reports in period'}
            >
              <div>
                <div className="flex items-center gap-1">
                  <span className="text-sm font-bold text-[#4B5563]">
                    {isMr ? '१५. रद्द अहवाल' : '15. Cancelled'}
                  </span>
                </div>
                <div className="text-xl font-black text-[#B91C1C] mt-1 font-mono">
                  {stats.cancelledReports}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center shrink-0">
                <XCircle className="w-5 h-5" />
              </div>
            </div>
          )}

          {/* 16. Backup Status */}
          <div
            onClick={() => (onOpenGovernance ? onOpenGovernance('backup') : onNavigateTab('settings'))}
            className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
            title={isMr ? 'दैनिक बॅकअप स्थिती व रिस्टोअर सेंटर उघडा' : 'Backup Status & Center'}
          >
            <div>
              <div className="flex items-center gap-1">
                <span className="text-sm font-bold text-[#4B5563]">
                  {isMr ? '१६. बॅकअप स्थिती' : '16. Backup Status'}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#4B5563] group-hover:text-[#1D4ED8]" />
              </div>
              <div className="text-sm font-extrabold text-[#17324D] mt-1 font-mono">
                {settings.lastDailyBackupDate || (isMr ? 'सज्ज (Today)' : 'Ready')}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
          </div>

          {/* 17. LocalStorage Usage */}
          <div
            onClick={() => (onOpenGovernance ? onOpenGovernance('backup') : onNavigateTab('settings'))}
            className="bg-white hover:bg-[#EFF6FF] p-3.5 rounded-xl border border-[#D4DEE6] hover:border-[#1D4ED8] shadow-2xs transition cursor-pointer flex items-center justify-between group"
            title={
              isMr
                ? `ब्राउझर स्टोरेज वापर: ${storageUsage.usedKB} KB / ${storageUsage.quotaKB} KB`
                : `Storage usage: ${storageUsage.usedKB} KB`
            }
          >
            <div>
              <div className="flex items-center gap-1">
                <span className="text-sm font-bold text-[#4B5563]">
                  {isMr ? '१७. स्टोरेज वापर' : '17. Storage Use'}
                </span>
              </div>
              <div
                className={`text-xl font-black mt-1 font-mono ${
                  storageUsage.percentUsed > 80 ? 'text-[#B91C1C]' : 'text-[#263746]'
                }`}
              >
                {storageUsage.percentUsed}%
                <span className="text-sm font-semibold text-[#4B5563] ml-1">
                  ({storageUsage.usedKB}KB)
                </span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
          </div>

          {/* Profit / Expense Summary Bar */}
          {isWidgetVisible('profitBar') && (
            <div className="col-span-2 sm:col-span-3 lg:col-span-5 bg-[#17324D] text-white p-3.5 sm:p-4 rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-3 border border-[#102438]">
              <div className="flex items-center flex-wrap gap-5">
                <div>
                  <span className="text-sm font-bold text-teal-200">
                    {isMr ? 'कालावधीतील निव्वळ नफा (जमा - खर्च)' : 'Net Period Profit (Collection - Expenses)'}
                  </span>
                  <div className="text-2xl font-black text-emerald-300 mt-0.5 font-mono">
                    ₹{stats.netProfit}
                  </div>
                </div>
                <div className="hidden sm:block border-l border-[#2B4C6F] pl-5">
                  <span className="text-sm font-bold text-rose-200">
                    {isMr ? 'झालेला एकूण खर्च' : 'Total Expenses'}
                  </span>
                  <div className="text-base font-bold text-rose-200 mt-0.5 font-mono">
                    ₹{stats.totalExp}
                    {stats.commBaseLinkedExp > 0 && (
                      <span className="text-xs text-slate-300 font-normal ml-1.5">
                        (Lab ₹{stats.labOverheadExp} • Bill-linked ₹{stats.commBaseLinkedExp})
                      </span>
                    )}
                  </div>
                </div>
                <div className="hidden md:block border-l border-[#2B4C6F] pl-5">
                  <span className="text-sm font-bold text-slate-200">
                    {isMr ? 'झालेल्या चाचण्या' : 'Tests Done'}
                  </span>
                  <div className="text-base font-bold text-white mt-0.5 font-mono">
                    {stats.totalTestsDone}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => (onOpenDoctorLedger ? onOpenDoctorLedger() : onNavigateTab('accounts'))}
                  className="min-h-[42px] px-3.5 py-2 bg-[#1E3F60] hover:bg-[#264F77] text-white text-sm font-bold rounded-xl border border-[#35618C] transition cursor-pointer flex items-center gap-1.5"
                >
                  <Stethoscope className="w-4 h-4 text-teal-300" />
                  <span>{isMr ? 'डॉक्टर लेजर' : 'Doctor Ledger'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('accounts')}
                  className="min-h-[42px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <span>{isMr ? 'डे-बुक पाहा' : 'Day Book'}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Middle Row: Quick Patient Search & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {isWidgetVisible('recentPatients') && (
          <div className="lg:col-span-2 bg-white rounded-xl shadow-xs border border-[#D4DEE6] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#0F766E]" />
                <h3 className="font-extrabold text-base sm:text-lg text-[#263746]">
                  {isMr ? 'नुकतेच नोंदणी केलेले रुग्ण (Recent Patients)' : 'Recent Patients'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('patient-history', { historyFilter: 'All' })}
                className="min-h-[42px] px-3 py-1.5 text-sm font-bold text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-lg flex items-center gap-1 cursor-pointer"
              >
                <span>{isMr ? 'सर्व रुग्ण पाहा' : 'View All'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isMr
                    ? 'रुग्णाचे नाव, मोबाईल किंवा आयडीने शोधा...'
                    : 'Search patient by name, mobile, or ID...'
                }
                className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] placeholder:text-[#4B5563] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
              />
            </div>

            {searchQuery.trim() && (
              <div className="bg-[#EFF6FF] p-2.5 rounded-xl border border-[#BFDBFE] text-sm">
                <span className="font-bold text-[#17324D]">
                  {isMr ? `शोध निकाल (${searchResults.length}):` : `Search Results (${searchResults.length}):`}
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[15px] border-collapse">
                <thead>
                  <tr className="border-b border-[#D4DEE6] text-sm font-bold text-[#263746] bg-[#F3F6F8]">
                    <th className="py-2.5 px-2.5">ID</th>
                    <th className="py-2.5 px-2.5">{isMr ? 'रुग्ण नाव' : 'Patient'}</th>
                    <th className="py-2.5 px-2.5">{isMr ? 'डॉक्टर' : 'Doctor'}</th>
                    <th className="py-2.5 px-2.5 text-right">{isMr ? 'बिल' : 'Bill'}</th>
                    <th className="py-2.5 px-2.5 text-right">{isMr ? 'जमा' : 'Paid'}</th>
                    <th className="py-2.5 px-2.5 text-center">{isMr ? 'ॲक्शन' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EEF2]">
                  {(searchQuery.trim() ? searchResults : filteredReports.slice(0, 6)).map((rep) => (
                    <tr key={rep.id} className="hover:bg-[#F3F6F8] transition">
                      <td className="py-2.5 px-2.5 font-mono font-bold text-[#17324D]">
                        {rep.patient.patientId}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-bold text-[#263746]">{rep.patient.fullName}</div>
                        <div className="text-sm text-[#4B5563]">
                          {rep.patient.age} {rep.patient.ageUnit} • {rep.patient.gender} •{' '}
                          {rep.patient.contact || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-[#4B5563] line-clamp-1">
                        {rep.patient.referringDoctor || 'Self'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-bold text-[#263746]">
                        ₹{rep.billing.netPatientPayable}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono font-bold text-[#166534]">
                        ₹{rep.billing.paidAmount}
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectReportToPrint(rep, 'report')}
                            title={isMr ? 'रिपोर्ट प्रिंट' : 'Print Report'}
                            className="min-h-[42px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] rounded-lg border border-[#BFDBFE] transition cursor-pointer flex items-center gap-1 text-sm font-bold"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectReportToPrint(rep, 'invoice')}
                            title={isMr ? 'बिल पावती प्रिंट' : 'Print Receipt'}
                            className="min-h-[42px] px-2.5 bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] rounded-lg border border-[#86EFAC] transition cursor-pointer flex items-center gap-1 text-sm font-bold"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(searchQuery.trim() ? searchResults : filteredReports).length === 0 && (
                    <tr>
                      <td colSpan={6} className="text-center py-6 text-[#4B5563] text-base">
                        {isMr ? 'या कालावधीत कोणताही रुग्ण आढळला नाही.' : 'No patients found for this period.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Right Side: Quick Packages & Lab System Info */}
        {isWidgetVisible('quickProfiles') && (
          <div className="space-y-3.5">
            <div className="bg-white rounded-xl shadow-xs border border-[#D4DEE6] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#0F766E]" />
                  <h4 className="font-extrabold text-base text-[#263746]">
                    {isMr ? 'लोकप्रिय प्रोफाईल्स' : 'Top Profiles'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('profile-builder')}
                  className="min-h-[36px] px-2 text-sm text-[#1D4ED8] font-bold hover:underline cursor-pointer"
                >
                  {isMr ? 'सर्व पाहा' : 'View All'}
                </button>
              </div>
              <div className="space-y-2">
                {profiles.slice(0, 4).map((prof) => (
                  <div
                    key={prof.id}
                    className="p-2.5 bg-[#F3F6F8] hover:bg-[#EFF6FF] rounded-xl border border-[#E9EEF2] flex items-center justify-between text-[15px] transition"
                  >
                    <div>
                      <div className="font-bold text-[#263746] line-clamp-1">
                        {prof.marathiName || prof.name}
                      </div>
                      <div className="text-sm text-[#4B5563]">
                        {prof.testIds.length} {isMr ? 'चाचण्या' : 'tests'}
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <div className="font-mono font-black text-[#0F766E] text-base">
                        ₹{prof.packageRate}
                      </div>
                      {prof.individualRate && (
                        <div className="text-sm line-through text-[#4B5563]">
                          ₹{prof.individualRate}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#17324D] text-white rounded-xl p-4 space-y-2 border border-[#102438]">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-5 h-5 text-teal-300" />
                <div className="font-extrabold text-base text-white">{settings.labName}</div>
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                {isMr
                  ? 'सर्व calculations स्वयंचलित (MCV, MCH, A/G Ratio, Non-HDL, VLDL, eAG) असून ऑफलाइन कार्यक्षम आहेत.'
                  : 'All clinical ratios and formulas calculate automatically.'}
              </p>
              <div className="pt-2 border-t border-[#2B4C6F] flex items-center justify-between text-sm">
                <span className="text-teal-300 font-bold">● 100% Offline Ready</span>
                <span className="text-slate-200 font-mono">v3.4 Master</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
