import React, { useState } from 'react';
import { APP_VERSION } from '../utils/appVersion';
import { safeCopyText } from '../utils/safeClipboard';
import {
  LabSettings,
  BillPageSetup,
  DailyBackupSnapshot,
  ScreenLayoutPreferences,
  UiFontSizeMode,
} from '../types/pathology';
import {
  exportBackupV2,
  inspectBackupPayloadV2,
  atomicRestoreFromBackup,
  getDailySnapshots,
  executeDailyBackup,
  restoreFromDailySnapshot,
  getEffectiveScreenLayouts,
  getNextSequentialPatientId,
  getNextSequentialUhid,
  getNextBillNumber,
  setNextPidOverride,
  setNextUhidOverride,
  setNextBillOverride,
  getPreV400UpgradeSnapshot,
  getStoredReports,
  getStoredTests,
  getStoredBillPageSettings,
  saveStoredBillPageSettings,
} from '../utils/storage';
import type { InspectedBackupV2 } from '../utils/backupCrypto';
import { DEFAULT_ONLINE_ORIGIN } from '../utils/appVersion';
import {
  pickArchiveRootFolder,
  openArchiveRootFolder,
  listDesktopDrives,
  getArchiveWriteLogs,
  executeDailyPdfBackup,
} from '../utils/documentArchive';
import {
  Settings,
  Building2,
  UserCheck,
  Percent,
  Download,
  Upload,
  Check,
  Shield,
  CalendarCheck,
  RotateCcw,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Hash,
  Globe,
  FolderOpen,
  FileText,
  QrCode,
  Barcode,
  Calendar,
} from 'lucide-react';
import { DATE_FORMAT_OPTIONS, DisplayDateFormat } from '../utils/dateFormat';
import {
  runCoreSelfCheckAndRepair,
  verifyAllCoreInvariants,
  CoreInvariantCheckResult,
} from '../core/coreSystemPolicy';
import {
  buildDiagnosticReportText,
  clearOfflineErrorQueue,
  downloadDiagnosticReportFile,
  ERROR_QUEUE_UPDATED_EVENT,
  getErrorReportGuidance,
  getOfflineErrorQueue,
} from '../core/offlineErrorQueue';
import { GovernanceTabId } from './SystemGovernanceModal';
import { ScreenLayoutSettingsSection } from './ScreenLayoutSettingsSection';
import { UnifiedPrintLetterheadPanel } from './UnifiedPrintLetterheadPanel';
import { handleFormKeyboardNav } from '../utils/keyboardNav';

interface SettingsModalProps {
  settings: LabSettings;
  onSaveSettings: (settings: LabSettings) => void;
  language: 'mr' | 'en';
  onOpenGovernance?: (tab?: GovernanceTabId) => void;
  onOpenAiAssistant?: () => void;
  effectiveLayouts?: ScreenLayoutPreferences;
  currentTheme?: 'light' | 'dark' | 'colorful';
  onToggleTheme?: (
    theme: 'light' | 'dark' | 'colorful',
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => void;
  uiFontSize?: UiFontSizeMode;
  onChangeUiFontSize?: (size: UiFontSizeMode) => void;
  onApplyLayouts?: (
    nextLayouts: ScreenLayoutPreferences,
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => void;
  onRevertPreviousLayout?: () => void;
  onNumberingReset?: (target: 'patient' | 'uhid' | 'bill' | 'both' | 'all', nextVal: number) => void;
  onOpenBarcodeStudio?: (tab?: 'stickers' | 'design' | 'log' | 'scanner') => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSaveSettings,
  language,
  onOpenGovernance,
  onOpenAiAssistant,
  effectiveLayouts,
  currentTheme = settings.theme || 'light',
  onToggleTheme,
  uiFontSize = settings.uiFontSize || 'normal',
  onChangeUiFontSize,
  onApplyLayouts,
  onRevertPreviousLayout,
  onNumberingReset,
  onOpenBarcodeStudio,
}) => {
  const [formData, setFormData] = useState<LabSettings>({ ...settings });
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<DailyBackupSnapshot[]>(getDailySnapshots);
  const [dailyActionStatus, setDailyActionStatus] = useState<string | null>(null);
  const [confirmRestoreDate, setConfirmRestoreDate] = useState<string | null>(null);
  const [nextPidInput, setNextPidInput] = useState<number>(settings.patientIdStartFrom ?? 1);
  const [nextUhidInput, setNextUhidInput] = useState<number>(settings.uhidStartFrom ?? 0);
  const [nextBillInput, setNextBillInput] = useState<number>(settings.billNumberStartFrom ?? 1);
  const [numberingStatus, setNumberingStatus] = useState<string | null>(null);
  const [, setPreviewTick] = useState(0);
  const [backupPassword, setBackupPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [pendingRestoreJson, setPendingRestoreJson] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<InspectedBackupV2 | null>(null);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  const isMr = language === 'mr';

  const [pdfAutoSaveStatus, setPdfAutoSaveStatus] = useState<string | null>(null);
  const [isPdfBackupBusy, setIsPdfBackupBusy] = useState(false);
  const [billSetup, setBillSetup] = useState<BillPageSetup>(() => getStoredBillPageSettings());
  const [qrQuickStatus, setQrQuickStatus] = useState<string | null>(null);
  const [coreCheck, setCoreCheck] = useState<CoreInvariantCheckResult>(() => verifyAllCoreInvariants());
  const [errorQueueCount, setErrorQueueCount] = useState<number>(() => getOfflineErrorQueue().length);
  const [coreStatusMsg, setCoreStatusMsg] = useState<string | null>(null);
  const [availableDrives, setAvailableDrives] = useState<string[]>([]);

  React.useEffect(() => {
    const syncQueue = () => setErrorQueueCount(getOfflineErrorQueue().length);
    window.addEventListener(ERROR_QUEUE_UPDATED_EVENT, syncQueue);
    return () => window.removeEventListener(ERROR_QUEUE_UPDATED_EVENT, syncQueue);
  }, []);

  React.useEffect(() => {
    let active = true;
    void listDesktopDrives().then((drives) => {
      if (active && drives.length > 0) setAvailableDrives(drives);
    });
    return () => {
      active = false;
    };
  }, []);

  const updateBillQrQuick = (patch: Partial<BillPageSetup>, msgMr: string, msgEn: string) => {
    const next: BillPageSetup = { ...getStoredBillPageSettings(), ...billSetup, ...patch };
    setBillSetup(next);
    saveStoredBillPageSettings(next);
    setQrQuickStatus(isMr ? msgMr : msgEn);
    setTimeout(() => setQrQuickStatus(null), 3500);
  };

  React.useEffect(() => {
    setFormData({ ...settings });
    setNextPidInput(settings.patientIdStartFrom ?? 1);
    setNextBillInput(settings.billNumberStartFrom ?? 1);
    setNextUhidInput(settings.uhidStartFrom ?? 0);
    setSnapshots(getDailySnapshots());
    setBillSetup(getStoredBillPageSettings());
  }, [settings]);

  React.useEffect(() => {
    const onBillSync = () => setBillSetup(getStoredBillPageSettings());
    window.addEventListener('patholab:bill-settings-updated', onBillSync);
    return () => window.removeEventListener('patholab:bill-settings-updated', onBillSync);
  }, []);

  const handleTriggerDailyBackupNow = () => {
    const res = executeDailyBackup(true);
    setSnapshots(getDailySnapshots());
    setDailyActionStatus(
      isMr
        ? `✅ आजचा दैनिक ऑटो-बॅकअप यशस्वीरीत्या तयार झाला (${res.patientCount} रुग्णांचे रेकॉर्ड्स)! फाईल कॉम्प्युटरवर डाऊनलोड झाली आहे.`
        : `✅ Daily auto-backup created successfully (${res.patientCount} records)! File downloaded.`
    );
    setTimeout(() => setDailyActionStatus(null), 5000);
  };

  const handleTriggerDailyPdfBackupNow = async () => {
    setIsPdfBackupBusy(true);
    setPdfAutoSaveStatus(null);
    try {
      const res = await executeDailyPdfBackup({
        reports: getStoredReports(),
        settings: formData,
        testMasters: getStoredTests(),
        triggerDownload: true,
        forceDownload: true,
      });
      if (res.reportCount === 0) {
        setPdfAutoSaveStatus(
          isMr
            ? 'ℹ️ आजच्या तारखेचे निकाल भरलेले रिपोर्ट अद्याप नाहीत.'
            : 'ℹ️ No filled patient reports found for today yet.'
        );
      } else if (res.success) {
        setPreviewTick((t) => t + 1);
        setPdfAutoSaveStatus(
          isMr
            ? `✅ आजचे ${res.reportCount} रिपोर्ट PDF कॉम्प्युटरवर सुरक्षितरीत्या ऑटो-सेव्ह झाले (${res.filename || res.mode})!`
            : `✅ Saved ${res.reportCount} today's report(s) PDF to PC (${res.filename || res.mode})!`
        );
      } else {
        setPdfAutoSaveStatus(
          isMr
            ? '⚠️ PDF तयार झाली पण ब्राउझर डाउनलोड ब्लॉक झाले असू शकते — कृपया पॉपनअप/डाउनलोड परवानगी तपासा.'
            : '⚠️ Could not save PDF automatically — please check browser download permission.'
        );
      }
    } finally {
      setIsPdfBackupBusy(false);
      setTimeout(() => setPdfAutoSaveStatus(null), 6000);
    }
  };

  const handleRestoreSnapshot = (dateStr: string) => {
    const ok = restoreFromDailySnapshot(dateStr);
    setConfirmRestoreDate(null);
    if (ok) {
      setDailyActionStatus(
        isMr
          ? `✅ ${dateStr} चा बॅकअप यशस्वीरीत्या रिस्टोअर झाला! पेज रिफ्रेश होत आहे...`
          : `✅ Successfully restored snapshot from ${dateStr}! Refreshing page...`
      );
      setTimeout(() => window.location.reload(), 1200);
    } else {
      setDailyActionStatus(isMr ? 'त्रुटी: बॅकअप रिस्टोअर करता आला नाही.' : 'Error: Failed to restore snapshot.');
    }
  };

  const handleChange = (key: keyof LabSettings, val: unknown) => {
    setFormData((prev) => ({ ...prev, [key]: val }));
  };

  const handleApplyNumbering = (
    target: 'patient' | 'uhid' | 'bill' | 'both' | 'all',
    customPid?: number,
    customBill?: number,
    customUhid?: number
  ) => {
    const year = new Date().getFullYear();
    const pidVal = Math.max(1, Math.floor(Number(customPid ?? nextPidInput) || 1));
    const parsedUhid = Number(customUhid ?? nextUhidInput);
    const uhidVal = Number.isFinite(parsedUhid) ? Math.max(0, Math.floor(parsedUhid)) : 0;
    const billVal = Math.max(1, Math.floor(Number(customBill ?? nextBillInput) || 1));
    const nextSettings: LabSettings = { ...formData };

    if (target === 'patient' || target === 'both' || target === 'all') {
      setNextPidOverride(pidVal, year);
      setNextPidInput(pidVal);
      nextSettings.patientIdStartFrom = pidVal;
    }
    if (target === 'uhid' || target === 'all') {
      setNextUhidOverride(uhidVal);
      setNextUhidInput(uhidVal);
      nextSettings.uhidStartFrom = uhidVal;
    }
    if (target === 'bill' || target === 'both' || target === 'all') {
      setNextBillOverride(billVal);
      setNextBillInput(billVal);
      nextSettings.billNumberStartFrom = billVal;
    }

    setFormData(nextSettings);
    onSaveSettings(nextSettings);
    setPreviewTick((t) => t + 1);
    onNumberingReset?.(
      target,
      target === 'bill' ? billVal : target === 'uhid' ? uhidVal : pidVal
    );

    const msg =
      target === 'patient'
        ? isMr
          ? `✅ नवीन वर्ष ${year} साठी पुढील Patient ID #${pidVal} पासून सुरू होईल! (जुने रिपोर्ट सुरक्षित आहेत)`
          : `✅ Next ${year} Patient ID set to start from #${pidVal}! (Older reports stay untouched)`
        : target === 'uhid'
        ? isMr
          ? `✅ पुढील UHID क्रमांक ${uhidVal} पासून सुरू होईल! (जुने पेशंट सुरक्षित आहेत)`
          : `✅ Next UHID set to start from ${uhidVal}! (Existing patients stay untouched)`
        : target === 'bill'
        ? isMr
          ? `✅ पुढील Bill No ${year}/${billVal} पासून सुरू होईल!`
          : `✅ Next Bill No set to start from ${year}/${billVal}!`
        : isMr
        ? `✅ Patient ID (#${pidVal}), UHID (${uhidVal}) व Bill No (${year}/${billVal}) लागू झाले!`
        : `✅ Patient ID (#${pidVal}), UHID (${uhidVal}) & Bill No (${year}/${billVal}) applied!`;

    setNumberingStatus(msg);
    setTimeout(() => setNumberingStatus(null), 5000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: LabSettings = {
      ...formData,
      patientIdStartFrom: Math.max(1, Math.floor(Number(nextPidInput) || 1)),
      uhidStartFrom: Math.max(0, Math.floor(Number(nextUhidInput) || 0)),
      billNumberStartFrom: Math.max(1, Math.floor(Number(nextBillInput) || 1)),
    };
    setFormData(updated);
    onSaveSettings(updated);
    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 3000);
  };

  const handleExportV2 = async () => {
    setIsBackupBusy(true);
    setImportStatus(null);
    try {
      const pw = backupPassword.trim();
      const res = await exportBackupV2({ password: pw || undefined });
      const blob = new Blob([res.jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateTag = new Date().toISOString().slice(0, 10);
      a.download = `PathoLab_Pro_Backup_v2_${res.encrypted ? 'Encrypted' : 'Plain'}_${dateTag}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setImportStatus(
        isMr
          ? `✅ बॅकअप v2.0 (${res.encrypted ? 'AES-256-GCM' : 'Plain'}) डाऊनलोड झाला (${res.manifest.meta.counts.reports || 0} रिपोर्ट्स) • Checksum: ${res.checksum.slice(0, 18)}...`
          : `✅ Backup v2.0 (${res.encrypted ? 'AES-256-GCM' : 'Plain'}) exported (${res.manifest.meta.counts.reports || 0} reports) • Checksum: ${res.checksum.slice(0, 18)}...`
      );
    } catch (err: any) {
      setImportStatus(`❌ Backup export error: ${err?.message || 'Failed'}`);
    } finally {
      setIsBackupBusy(false);
    }
  };

  const inspectBackupText = async (text: string, pw?: string) => {
    setIsBackupBusy(true);
    setImportStatus(null);
    try {
      const inspected = await inspectBackupPayloadV2(text, { password: pw?.trim() || undefined });
      setPendingRestoreJson(text);
      setRestorePreview(inspected);
      setImportStatus(
        isMr
          ? `🔍 बॅकअप तपासणी पूर्ण (${inspected.sourceFormat}). खालील सारांश तपासून रिस्टोअरची पुष्टी करा.`
          : `🔍 Backup verified (${inspected.sourceFormat}). Review summary below and confirm restore.`
      );
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg === 'PASSWORD_REQUIRED') {
        setPendingRestoreJson(text);
        setRestorePreview(null);
        setImportStatus(
          isMr
            ? '🔐 ही बॅकअप फाइल पासवर्ड-संरक्षित आहे. खालील Restore Password बॉक्समध्ये पासवर्ड टाकून "फाइल तपासा" दाबा.'
            : '🔐 Encrypted backup detected. Enter Restore Password below and click "Verify File".'
        );
      } else if (msg === 'INVALID_PASSWORD_OR_CORRUPT' || msg === 'CHECKSUM_MISMATCH') {
        setRestorePreview(null);
        setImportStatus(
          isMr
            ? '❌ चुकीचा पासवर्ड किंवा फाइल खराब झाली आहे (Integrity Check Failed).'
            : '❌ Wrong password or corrupted backup file (Integrity Check Failed).'
        );
      } else {
        setPendingRestoreJson(null);
        setRestorePreview(null);
        setImportStatus(isMr ? '❌ अवैध बॅकअप फाइल स्वरूप.' : '❌ Invalid backup file format.');
      }
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = String(event.target?.result || '');
      void inspectBackupText(text, restorePassword);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmAtomicRestore = async () => {
    if (!pendingRestoreJson || !restorePreview) return;
    setIsBackupBusy(true);
    try {
      const res = await atomicRestoreFromBackup(pendingRestoreJson, {
        password: restorePassword.trim() || undefined,
      });
      setPendingRestoreJson(null);
      setRestorePreview(null);
      setImportStatus(
        isMr
          ? `✅ बॅकअप यशस्वीरीत्या रिस्टोअर झाला (${res.counts.reports || 0} रिपोर्ट्स)! पेज रिफ्रेश होत आहे...`
          : `✅ Atomic restore succeeded (${res.counts.reports || 0} reports)! Refreshing...`
      );
      setTimeout(() => window.location.reload(), 1200);
    } catch (err: any) {
      setImportStatus(`❌ Restore rolled back safely: ${err?.message || 'Error'}`);
    } finally {
      setIsBackupBusy(false);
    }
  };

  return (
    <div onKeyDown={handleFormKeyboardNav} className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white p-5 rounded-2xl shadow-sm border border-[#D4DEE6] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-[#E6F4F1] text-[#0F766E] rounded-xl border border-[#0F766E]/20">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-bold text-[#263746] text-xl sm:text-2xl leading-snug">
              {isMr ? 'लॅब माहिती, थीम व बिलिंग सेटिंग्स' : 'Laboratory, Theme & Billing Settings'}
            </h2>
            <p className="text-sm text-[#4B5563]">
              {isMr
                ? 'थीम, अक्षर आकार, स्क्रीन रचना, लॅबचे नाव, डॉक्टरांचे तपशील आणि बॅकअप येथे व्यवस्थापित करा.'
                : 'Configure appearance, font size, screen layouts, laboratory profile, signatories, and backup.'}
            </p>
          </div>
        </div>

        {showSavedToast && (
          <div className="flex items-center gap-2 px-4 py-2 bg-[#DCFCE7] text-[#166534] border border-[#166534]/30 text-sm font-bold rounded-xl">
            <Check className="w-4 h-4 text-[#166534]" />
            <span>{isMr ? 'बदल जतन झाले!' : 'Settings Saved!'}</span>
          </div>
        )}
      </div>

      {/* 1-Click Payment QR Quick Settings (Top-level — no deep digging needed) */}
      <div className="bg-[#EFF6FF] p-4 sm:p-5 rounded-2xl shadow-sm border-2 border-blue-200 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[#1D4ED8] text-white rounded-xl shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-[#17324D] text-base sm:text-lg leading-tight">
                {isMr ? 'पेमेंट QR झटपट कंट्रोल (1-Click Settings)' : 'Payment QR Quick Controls (1-Click)'}
              </h3>
              <p className="text-xs text-[#1E3A8A]">
                {isMr
                  ? 'आत बिल सेटअपमध्ये न जाता बाहेरून एका क्लिकवर QR नियम आणि रक्कम टेक्स्ट बदला.'
                  : 'Switch QR amount rule and amount caption visibility with one click.'}
              </p>
            </div>
          </div>
          {qrQuickStatus && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[#DCFCE7] text-[#166534] border border-[#166534]/30 text-xs font-bold rounded-lg">
              <Check className="w-3.5 h-3.5" />
              <span>{qrQuickStatus}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* 1-Click QR Amount Rule Buttons */}
          <div className="bg-white p-3 rounded-xl border border-blue-200 space-y-2">
            <div className="text-xs font-bold text-[#17324D]">
              {isMr ? 'QR कोणत्या रकमेचा तयार व्हावा?' : 'Which Amount Should QR Use?'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateBillQrQuick(
                    { paymentQrAmountBasis: 'net_payable' },
                    'Net Payable QR चालू झाले!',
                    'Switched to Net Payable QR!'
                  )
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer text-left leading-tight ${
                  (billSetup.paymentQrAmountBasis || 'net_payable') === 'net_payable'
                    ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                    : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-blue-400'
                }`}
              >
                <div>{isMr ? 'Net Payable QR' : 'Net Payable QR'}</div>
                <div className="text-[11px] opacity-90 font-medium mt-0.5">
                  {isMr ? 'एकूण बिल रक्कम' : 'Full Bill Amount'}
                </div>
              </button>
              <button
                type="button"
                onClick={() =>
                  updateBillQrQuick(
                    { paymentQrAmountBasis: 'balance_due' },
                    'Balance Due QR चालू झाले!',
                    'Switched to Balance Due QR!'
                  )
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer text-left leading-tight ${
                  billSetup.paymentQrAmountBasis === 'balance_due'
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-teal-500'
                }`}
              >
                <div>{isMr ? 'Balance Due QR' : 'Balance Due QR'}</div>
                <div className="text-[11px] opacity-90 font-medium mt-0.5">
                  {isMr ? 'फक्त बाकी रक्कम' : 'Pending Balance Only'}
                </div>
              </button>
            </div>
            <div className="text-[11px] text-[#475569] leading-snug">
              {(billSetup.paymentQrAmountBasis || 'net_payable') === 'net_payable'
                ? isMr
                  ? 'Paid व Unpaid बिलावर एकूण रकमेचा QR दिसेल; अर्धे भरलेल्या (Balance Due) बिलावर QR बंद राहील.'
                  : 'Shows QR for full bill amount on Paid/Unpaid bills; blocked on partial balance due.'
                : isMr
                ? 'फक्त बाकी रक्कम असलेल्या बिलावर QR दिसेल; पूर्ण Paid बिलावर QR बंद राहील.'
                : 'Shows QR only for unpaid balance due; blocked on fully paid bills.'}
            </div>
          </div>

          {/* 1-Click Show / Hide "Pay: Rs. Amount" Text Below QR */}
          <div className="bg-white p-3 rounded-xl border border-blue-200 space-y-2">
            <div className="text-xs font-bold text-[#17324D]">
              {isMr ? 'QR खालील "Pay: Rs. Amount" ओळ' : '"Pay: Rs. Amount" Text Below QR'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  updateBillQrQuick(
                    { paymentQrShowAmountText: true },
                    'QR खाली रक्कम टेक्स्ट दाखवले!',
                    'Pay: Rs. Amount text shown!'
                  )
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer ${
                  billSetup.paymentQrShowAmountText !== false
                    ? 'bg-[#0F766E] text-white border-[#0F766E]'
                    : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-teal-500'
                }`}
              >
                {isMr ? 'दाखवा (Show)' : 'Show'}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateBillQrQuick(
                    { paymentQrShowAmountText: false },
                    'QR खाली रक्कम टेक्स्ट लपवले!',
                    'Pay: Rs. Amount text hidden!'
                  )
                }
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border-2 transition cursor-pointer ${
                  billSetup.paymentQrShowAmountText === false
                    ? 'bg-[#17324D] text-white border-[#17324D]'
                    : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-slate-500'
                }`}
              >
                {isMr ? 'लपवा (Hide)' : 'Hide'}
              </button>
            </div>
            <div className="text-[11px] text-[#475569] leading-snug">
              {isMr
                ? 'हा बदल फक्त QR खाली दिसणाऱ्या मजकुरासाठी आहे; स्कॅन केल्यावर येणारी QR रक्कम व सुरक्षा नियम अबाधित राहतात.'
                : 'Only hides/shows the printed caption under the QR; locked UPI amount & safety rules stay intact.'}
            </div>
          </div>
        </div>
      </div>

      {/* Unified Print Margins, Color/B&W Hub & Separate Report/Bill Digital Letterhead Designers */}
      <UnifiedPrintLetterheadPanel
        settings={formData}
        onSaveSettings={(updated) => {
          setFormData(updated);
          onSaveSettings(updated);
        }}
        language={language}
      />

      {/* Global Date Format & Barcode / Sticker Studio Quick Controls */}
      <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-[#17324D] text-white rounded-xl shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#17324D]">
                {isMr ? 'ग्लोबल तारीख फॉरमॅट आणि बारकोड स्टुडिओ' : 'Global Date Format & Barcode Studio'}
              </h3>
              <p className="text-xs text-[#475569]">
                {isMr
                  ? 'अॅप प्रिंट, PDF, Word, बिल, WhatsApp व स्टिकर्सवर एकच तारीख फॉरमॅट लागू होईल.'
                  : 'Single consistent date format across App Print, PDF, Word, Bills, WhatsApp & Stickers.'}
              </p>
            </div>
          </div>
          {onOpenBarcodeStudio && (
            <button
              type="button"
              onClick={() => onOpenBarcodeStudio('stickers')}
              className="min-h-[42px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-bold rounded-xl shadow-xs flex items-center gap-2 transition cursor-pointer"
            >
              <Barcode className="w-4 h-4" />
              <span>{isMr ? 'Barcode & Sticker Studio उघडा' : 'Open Barcode & Sticker Studio'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="lg:col-span-2 bg-white p-3 rounded-xl border border-slate-200 space-y-2">
            <div className="text-xs font-bold text-[#17324D]">
              {isMr ? 'तारीख फॉरमॅट निवडा (Default: DD-MM-YYYY)' : 'Select Date Format (Default: DD-MM-YYYY)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DATE_FORMAT_OPTIONS.map((opt) => {
                const active = (formData.dateFormat || 'DD-MM-YYYY') === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      const nextFmt: DisplayDateFormat = opt.value;
                      const updated: LabSettings = { ...formData, dateFormat: nextFmt };
                      setFormData(updated);
                      onSaveSettings(updated);
                      setShowSavedToast(true);
                      setTimeout(() => setShowSavedToast(false), 2500);
                    }}
                    className={`min-h-[46px] px-2.5 py-2 rounded-xl border-2 text-left transition cursor-pointer ${
                      active
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'bg-[#F8FAFC] text-[#17324D] border-[#CBD5E1] hover:border-teal-500'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{opt.value}</div>
                    <div className="text-[11px] opacity-90">{opt.example}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {onOpenBarcodeStudio && (
            <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col justify-between gap-2">
              <div className="text-xs font-bold text-[#17324D]">
                {isMr ? 'बारकोड त्वरित शॉर्टकट्स' : 'Barcode Quick Shortcuts'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenBarcodeStudio('design')}
                  className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#17324D] text-xs font-bold border border-slate-300 transition cursor-pointer"
                >
                  {isMr ? 'पोझिशन / डिझाइन' : 'Position / Design'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenBarcodeStudio('scanner')}
                  className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#17324D] text-xs font-bold border border-slate-300 transition cursor-pointer"
                >
                  {isMr ? 'स्कॅनर लुकअप' : 'Scanner Lookup'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Locked Core System Protection, Self-Heal & Offline Error Queue */}
      <div className="bg-emerald-50/70 border-2 border-emerald-300 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-700 text-white rounded-xl shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#17324D]">
                {isMr
                  ? 'कोर सिस्टीम लॉक, ऑफलाइन सुरक्षा व एरर डायग्नोस्टिक्स'
                  : 'Core System Locks, Offline Safety & Error Queue'}
              </h3>
              <p className="text-xs text-[#475569]">
                {isMr
                  ? '१००% ऑफलाइन मोड, झिरो डेटा लॉस, QR, बारकोड व तारीख फॉरमॅट कोरमध्ये लॉक आहेत.'
                  : '100% offline mode, zero data loss, QR, barcode & date format rules are locked in core.'}
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border ${
              coreCheck.ok
                ? 'bg-emerald-700 text-white border-emerald-800'
                : 'bg-rose-600 text-white border-rose-700'
            }`}
          >
            {coreCheck.ok
              ? isMr
                ? 'सर्व नियम सुरक्षित ✓'
                : 'All Core Locks OK ✓'
              : isMr
              ? 'दुरुस्ती आवश्यक'
              : 'Needs Repair'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          {[
            { ok: coreCheck.checks.storageAndOffline.ok, labelMr: '100% ऑफलाइन व डेटा सुरक्षा', labelEn: '100% Offline & Data Safety' },
            { ok: coreCheck.checks.qrPayment.ok, labelMr: 'QR पेमेंट लॉक', labelEn: 'QR Payment Lock' },
            { ok: coreCheck.checks.barcodeAndDate.ok, labelMr: 'बारकोड व DD-MM-YYYY', labelEn: 'Barcode & Date Lock' },
            { ok: coreCheck.checks.reportUi.ok, labelMr: 'पेज-शिफ्ट बाण नियम', labelEn: 'Shift-Arrow Rules' },
          ].map((item) => (
            <div
              key={item.labelEn}
              className={`px-2.5 py-2 rounded-xl border font-bold flex items-center justify-between gap-1 ${
                item.ok
                  ? 'bg-white border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <span className="truncate">{isMr ? item.labelMr : item.labelEn}</span>
              <span>{item.ok ? '✓' : '!'}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-emerald-200">
          <div className="text-xs text-[#17324D]">
            <span className="font-bold">
              {isMr ? 'नोंद झालेल्या ऑफलाइन त्रुटी:' : 'Queued Offline Errors:'}
            </span>{' '}
            <span className="font-mono font-extrabold text-teal-800">{errorQueueCount}</span>
            {coreStatusMsg && (
              <span className="ml-2 text-emerald-700 font-bold">{coreStatusMsg}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const res = runCoreSelfCheckAndRepair();
                setCoreCheck(res.verified);
                setCoreStatusMsg(
                  res.repairedKeys.length > 0
                    ? isMr
                      ? `✅ ${res.repairedKeys.length} सेटिंग्स सुरक्षितपणे दुरुस्त केल्या!`
                      : `✅ Safely repaired ${res.repairedKeys.length} config key(s)!`
                    : isMr
                    ? '✅ सर्व कोर सिस्टीम तपासल्या — कोणतीही अडचण नाही!'
                    : '✅ All core checks passed cleanly!'
                );
                setTimeout(() => setCoreStatusMsg(null), 4000);
              }}
              className="min-h-[36px] px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold rounded-lg transition cursor-pointer"
            >
              {isMr ? 'स्वयं-तपासणी व दुरुस्ती' : 'Self-Check & Repair'}
            </button>
            <button
              type="button"
              onClick={async () => {
                const ok = await safeCopyText(buildDiagnosticReportText());
                if (ok) {
                  setCoreStatusMsg(
                    isMr ? '✅ रिपोर्ट कॉपी झाला! चॅटमध्ये पेस्ट करा.' : '✅ Diagnostics copied to clipboard!'
                  );
                } else {
                  downloadDiagnosticReportFile();
                  setCoreStatusMsg(
                    isMr ? '✅ रिपोर्ट JSON डाउनलोड झाला!' : '✅ Diagnostics JSON downloaded!'
                  );
                }
                setTimeout(() => setCoreStatusMsg(null), 4000);
              }}
              className="min-h-[36px] px-3 py-1.5 bg-[#17324D] hover:bg-[#1E4163] text-white text-xs font-bold rounded-lg transition cursor-pointer"
            >
              {isMr ? 'एरर रिपोर्ट कॉपी' : 'Copy Error Report'}
            </button>
            <button
              type="button"
              onClick={() => {
                downloadDiagnosticReportFile();
                setCoreStatusMsg(
                  isMr ? '✅ JSON डाउनलोड झाला!' : '✅ JSON downloaded!'
                );
                setTimeout(() => setCoreStatusMsg(null), 3500);
              }}
              className="min-h-[36px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-[#17324D] border border-slate-300 text-xs font-bold rounded-lg transition cursor-pointer"
            >
              {isMr ? 'JSON डाउनलोड' : 'Download JSON'}
            </button>
            {errorQueueCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  clearOfflineErrorQueue();
                  setErrorQueueCount(0);
                  setCoreStatusMsg(isMr ? 'लॉग साफ केला.' : 'Error queue cleared.');
                  setTimeout(() => setCoreStatusMsg(null), 3000);
                }}
                className="min-h-[36px] px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg transition cursor-pointer"
              >
                {isMr ? 'लॉग साफ करा' : 'Clear Log'}
              </button>
            )}
          </div>
        </div>

        {(() => {
          const guide = getErrorReportGuidance(language);
          return (
            <div className="bg-white p-3 rounded-xl border border-teal-200 space-y-1.5">
              <div className="text-xs font-extrabold text-[#17324D]">{guide.title}</div>
              <div className="space-y-1 text-xs text-[#334155] leading-relaxed">
                {guide.steps.map((s) => (
                  <div key={s}>{s}</div>
                ))}
              </div>
              <div className="text-[11px] font-semibold text-emerald-800 pt-0.5">{guide.privacyNote}</div>
            </div>
          );
        })()}
      </div>

      {/* Quick Launch Cards for Governance Center & Offline AI Assistant */}
      {(onOpenGovernance || onOpenAiAssistant) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {onOpenGovernance && (
            <button
              type="button"
              onClick={() => onOpenGovernance('backup')}
              className="min-h-[68px] p-4 bg-[#17324D] hover:bg-[#1E4163] text-white rounded-2xl shadow-sm border border-[#2B4C6F] flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[#0F766E] rounded-xl shrink-0">
                  <ShieldCheck className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="font-bold text-base">
                    {isMr ? 'गव्हर्नन्स, एन्क्रिप्टेड बॅकअप व सुरक्षा केंद्र' : 'Governance, Encrypted Backup & Tests'}
                  </div>
                  <div className="text-sm text-slate-200">
                    {isMr ? '९०-दिवस रिसायकल बिन, सही मास्टर व गणित चाचण्या' : 'Recycle Bin, Signatories & Integrity Suite'}
                  </div>
                </div>
              </div>
              <ExternalLink className="w-5 h-5 text-teal-300 shrink-0" />
            </button>
          )}

          {onOpenAiAssistant && (
            <button
              type="button"
              onClick={onOpenAiAssistant}
              className="min-h-[68px] p-4 bg-[#1E3A5F] hover:bg-[#244672] text-white rounded-2xl shadow-sm border border-[#335C8E] flex items-center justify-between gap-3 text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-400 text-[#17324D] rounded-xl shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <div className="font-bold text-base">
                    {isMr ? 'ऑफलाइन बहुभाषिक AI मदतनीस' : 'Offline Multilingual AI Assistant'}
                  </div>
                  <div className="text-sm text-slate-200">
                    {isMr ? 'मराठी / हिंदी / English मदत व रिपोर्ट समजावणी' : 'Voice Control & Patient Report Explainer'}
                  </div>
                </div>
              </div>
              <ExternalLink className="w-5 h-5 text-amber-300 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* Theme, Display Font Scale, and Screen Layout Options */}
      <ScreenLayoutSettingsSection
        settings={settings}
        effectiveLayouts={effectiveLayouts || getEffectiveScreenLayouts(settings)}
        currentTheme={currentTheme}
        onToggleTheme={onToggleTheme}
        uiFontSize={uiFontSize}
        onChangeUiFontSize={onChangeUiFontSize}
        onUpdateDisplaySettings={(patch) => {
          const updated = { ...settings, ...patch };
          setFormData((prev) => ({ ...prev, ...patch }));
          onSaveSettings(updated);
        }}
        onApplyLayouts={
          onApplyLayouts ||
          ((nextLayouts, options) => {
            onSaveSettings({
              ...settings,
              previousScreenLayouts: effectiveLayouts || settings.screenLayouts,
              screenLayouts: nextLayouts,
              allowUserLayoutOverride: options?.allowUserOverride ?? settings.allowUserLayoutOverride,
            });
          })
        }
        onRevertPreviousLayout={onRevertPreviousLayout || (() => {})}
        language={language}
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Lab Profile */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#E9EEF2] pb-3">
            <Building2 className="w-5 h-5 text-[#0F766E]" />
            <h3 className="font-bold text-[#263746] text-lg">
              {isMr ? '१. लॅब व क्लिनिक तपशील (Lab Branding)' : '1. Laboratory Details'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-base">
            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'लॅबचे नाव (मराठी) *' : 'Lab Name (Marathi) *'}</label>
              <input
                type="text"
                required
                value={formData.labNameMarathi}
                onChange={(e) => handleChange('labNameMarathi', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'लॅबचे नाव (English) *' : 'Lab Name (English) *'}</label>
              <input
                type="text"
                required
                value={formData.labName}
                onChange={(e) => handleChange('labName', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-semibold"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'टॅगलाईन / ब्रीदवाक्य' : 'Tagline'}</label>
              <input
                type="text"
                value={formData.tagline}
                onChange={(e) => handleChange('tagline', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'पत्ता (Address) *' : 'Address *'}</label>
              <input
                type="text"
                required
                value={formData.address}
                onChange={(e) => handleChange('address', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'फोन / मोबाईल *' : 'Phone / Mobile *'}</label>
              <input
                type="text"
                required
                value={formData.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'ईमेल (Email)' : 'Email'}</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'रजिस्ट्रेशन नंबर (Reg. No)' : 'Registration No.'}</label>
              <input
                type="text"
                value={formData.regNumber}
                onChange={(e) => handleChange('regNumber', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">
                {isMr ? 'जीएसटी नंबर (GSTIN — ऐच्छिक)' : 'GSTIN (Optional)'}
              </label>
              <input
                type="text"
                value={formData.gstin || ''}
                onChange={(e) => handleChange('gstin', e.target.value)}
                placeholder={isMr ? 'लागू असल्यासच भरा (रिकामे ठेवता येते)' : 'Leave blank if GST is not applicable'}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-mono"
              />
            </div>
          </div>
        </div>

        {/* 2. Signatories & Staff */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#E9EEF2] pb-3">
            <UserCheck className="w-5 h-5 text-[#166534]" />
            <h3 className="font-bold text-[#263746] text-lg">
              {isMr ? '२. पॅथॉलॉजिस्ट व तंत्रज्ञ तपशील (Signatories)' : '2. Signatories & Staff'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-base">
            <div className="sm:col-span-2 bg-[#F0FDFA] border border-[#0F766E]/30 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="font-bold text-[#263746] text-base flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.showPathologistOnPrint !== false}
                    onChange={(e) => handleChange('showPathologistOnPrint', e.target.checked)}
                    className="cursor-pointer"
                  />
                  <span>
                    {isMr
                      ? 'रिपोर्टवर पॅथॉलॉजिस्टचे नाव व सही दाखवा (Show Pathologist on Report)'
                      : 'Show Pathologist Name & Signature on Report'}
                  </span>
                </label>
                <p className="text-sm text-[#4B5563] mt-1 ml-7">
                  {isMr
                    ? 'हे अनचेक केल्यास किंवा रिकामे ठेवल्यास रिपोर्टवर पॅथॉलॉजिस्टचे नाव येणार नाही (फक्त टेक्निशियनची सही दिसेल).'
                    : 'Unchecking this will hide the Pathologist signature section and display only the Lab Technologist.'}
                </p>
              </div>
              <span
                className={`text-sm font-bold px-3 py-1 rounded-lg self-start sm:self-center shrink-0 ${
                  formData.showPathologistOnPrint === false
                    ? 'bg-[#E2E8F0] text-[#263746]'
                    : 'bg-[#DCFCE7] text-[#166534] border border-[#166534]/30'
                }`}
              >
                {formData.showPathologistOnPrint === false
                  ? isMr ? 'लपवले' : 'Hidden'
                  : isMr ? 'सक्रिय (दाखवा)' : 'Active'}
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'पॅथॉलॉजिस्ट डॉक्टर नाव (ऐच्छिक)' : 'Consultant Pathologist Name (Optional)'}</label>
              <input
                type="text"
                value={formData.pathologistName}
                onChange={(e) => handleChange('pathologistName', e.target.value)}
                placeholder={isMr ? 'उदा. डॉ. सचिन एम. कुलकर्णी' : 'e.g. Dr. S. M. Kulkarni'}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'पदवी / शिक्षण (Degree)' : 'Degrees / Qualifications'}</label>
              <input
                type="text"
                value={formData.pathologistDegree}
                onChange={(e) => handleChange('pathologistDegree', e.target.value)}
                placeholder="e.g. M.B.B.S., M.D. (Pathology)"
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'लॅब टेक्निशियन नाव (Lab Technologist) *' : 'Lab Technologist Name *'}</label>
              <input
                type="text"
                required
                value={formData.technicianName}
                onChange={(e) => handleChange('technicianName', e.target.value)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746]"
              />
            </div>
          </div>
        </div>

        {/* 3. Default Financial & Expense Naming Configuration */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#E9EEF2] pb-3">
            <Percent className="w-5 h-5 text-[#92400E]" />
            <h3 className="font-bold text-[#263746] text-lg">
              {isMr ? '३. डीफॉल्ट खर्च व सवलत सेटिंग (Default Expense & Discount)' : '3. Default Expense & Discount'}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-base">
            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'खर्चाचे डीफॉल्ट नाव:' : 'Default Expense Name:'}</label>
              <input
                type="text"
                required
                value={formData.defaultExpenseName}
                onChange={(e) => handleChange('defaultExpenseName', e.target.value)}
                placeholder={isMr ? 'उदा. लॅब प्रक्रिया व इतर खर्च' : 'e.g. Lab Processing Expense'}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-semibold"
              />
              <p className="text-sm text-[#4B5563]">
                {isMr ? 'हे नाव बिलिंग कॅल्क्युलेटरवर दिसेल.' : 'This label appears in the 1-click calculator.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'डीफॉल्ट खर्च टक्केवारी (%):' : 'Default Expense %:'}</label>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={formData.defaultExpensePercentage}
                onChange={(e) => handleChange('defaultExpensePercentage', parseFloat(e.target.value) || 0)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base">{isMr ? 'डीफॉल्ट सवलत टक्केवारी (%):' : 'Default Discount %:'}</label>
              <input
                type="number"
                min="0"
                max="100"
                step="1"
                value={formData.defaultDiscountPercentage}
                onChange={(e) => handleChange('defaultDiscountPercentage', parseFloat(e.target.value) || 0)}
                className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-bold"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E9EEF2] space-y-3 text-base">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#D4DEE6] cursor-pointer">
              <div>
                <p className="font-bold text-[#263746]">{isMr ? 'प्रिंट रिपोर्टवर क्लिनिकल इंडिकेशन्स दाखवा' : 'Print Clinical Indications on Reports'}</p>
                <p className="text-[#4B5563] text-sm">{isMr ? 'असामान्य चाचण्यांसाठी कारणे व नोंदी प्रिंट पानावर छापल्या जातील.' : 'Prints clinical notes for flagged parameters.'}</p>
              </div>
              <input
                type="checkbox"
                checked={formData.showIndicationsOnPrint}
                onChange={(e) => handleChange('showIndicationsOnPrint', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#FEF3C7]/70 p-3 rounded-xl border border-[#F59E0B] cursor-pointer">
              <div>
                <p className="font-bold text-[#92400E]">{isMr ? 'पेमेंट बाकी असल्यास रिपोर्ट प्रिंट Hold करा' : 'Hold Unpaid Report Before Print'}</p>
                <p className="text-[#92400E] text-sm">{isMr ? 'बाकी रक्कम शिल्लक असल्यास प्रिंटिंग थांबते (Admin कारणासह Override करू शकतो).' : 'Holds report printing when balance > 0 unless authorized by Admin.'}</p>
              </div>
              <input
                type="checkbox"
                checked={formData.requirePaymentBeforePrint !== false}
                onChange={(e) => handleChange('requirePaymentBeforePrint', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer">
              <div>
                <p className="font-bold text-[#263746]">{isMr ? 'बिलावर डॉक्टरचे नाव लपवा' : 'Hide Referring Doctor Name on Bill'}</p>
                <p className="text-[#4B5563] text-sm">{isMr ? 'डीफॉल्ट डॉक्टर नाव बिलावर दिसते; गरज असल्यास बंद करू शकता.' : 'Shown by default on bills; check to hide on printed bills.'}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(formData.hideDoctorOnBill)}
                onChange={(e) => handleChange('hideDoctorOnBill', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer">
              <div>
                <p className="font-bold text-[#263746]">{isMr ? 'GST बिलिंग चालू करा (सध्या बंद)' : 'Enable GST on Bills (OFF by default)'}</p>
                <p className="text-[#4B5563] text-sm">{isMr ? 'भविष्यात आवश्यक असल्यास GST कर सुरू करू शकता.' : 'Future configurable GST feature (disabled by default).'}</p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(formData.enableGst)}
                onChange={(e) => handleChange('enableGst', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[#E9EEF2] space-y-3">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-[#166534]" />
              <h4 className="font-bold text-[#263746] text-base">
                {isMr ? 'प्रत्येक दिवसाचा ऑटो-बॅकअप पर्याय (Daily Auto-Backup)' : 'Daily Auto-Backup Preferences'}
              </h4>
            </div>

            <label className="flex items-center justify-between gap-3 text-base bg-[#DCFCE7]/60 p-3.5 rounded-xl border border-[#166534]/30 cursor-pointer">
              <div>
                <p className="font-bold text-[#166534]">
                  {isMr ? 'प्रत्येक दिवसाचा ऑटो-बॅकअप चालू ठेवा' : 'Enable Daily Automatic Backup'}
                </p>
                <p className="text-[#166534] text-sm">
                  {isMr
                    ? 'दररोज सॉफ्टवेअर चालू केल्यावर किंवा नवीन रुग्ण जोडल्यावर आपोआप संपूर्ण दिवसाचा सुरक्षित बॅकअप घेतला जाईल.'
                    : 'Automatically creates daily snapshots of patients, tests, and billing every single day.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.autoBackupDaily ?? true}
                onChange={(e) => handleChange('autoBackupDaily', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-base bg-[#F8FAFC] p-3.5 rounded-xl border border-[#D4DEE6] cursor-pointer">
              <div>
                <p className="font-bold text-[#263746]">
                  {isMr ? 'दररोज कॉम्प्युटरवर .JSON फाईल आपोआप डाऊनलोड करा' : 'Auto-download daily JSON backup file on PC'}
                </p>
                <p className="text-[#4B5563] text-sm">
                  {isMr
                    ? 'प्रत्येक दिवसाचा बॅकअप कॉम्प्युटरच्या डाउनलोड्स फोल्डरमध्ये आपोआप सेव्ह होईल.'
                    : 'Saves a daily JSON backup directly to your computer Downloads folder.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.autoDownloadDailyFile ?? true}
                onChange={(e) => handleChange('autoDownloadDailyFile', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-base bg-[#E6F4F1]/70 p-3.5 rounded-xl border border-[#0F766E]/35 cursor-pointer">
              <div>
                <p className="font-bold text-[#0F766E]">
                  {isMr
                    ? 'दररोज व रिपोर्ट सेव्ह केल्यावर PC वर PDF आपोआप सेव्ह करा (Auto-Save PDF)'
                    : 'Enable Daily & On-Save PDF Auto-Backup on PC'}
                </p>
                <p className="text-[#115E59] text-sm">
                  {isMr
                    ? 'दैनिक JSON बॅकअपप्रमाणेच प्रत्येक रुग्णाचा रिपोर्ट PDF आणि दिवसाचे सर्व रिपोर्ट्स कॉम्प्युटरवर आपोआप सेव्ह होतील.'
                    : 'Just like daily JSON backup, saves patient report PDFs directly onto your PC automatically.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.autoPdfBackupDaily ?? true}
                onChange={(e) => handleChange('autoPdfBackupDaily', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-base bg-[#F8FAFC] p-3.5 rounded-xl border border-[#D4DEE6] cursor-pointer">
              <div>
                <p className="font-bold text-[#263746]">
                  {isMr
                    ? 'कॉम्प्युटरच्या Downloads / Archive फोल्डरमध्ये PDF आपोआप डाऊनलोड करा'
                    : 'Auto-download report PDF file to PC Downloads when no folder is linked'}
                </p>
                <p className="text-[#4B5563] text-sm">
                  {isMr
                    ? 'डेस्कटॉप अ‍ॅपमध्ये Year/Month/Date फोल्डरमध्ये, तर ब्राउझरमध्ये थेट PC Downloads मध्ये PDF सेव्ह होईल.'
                    : 'Saves into Year/Month/Date archive in Desktop mode or directly to PC Downloads in browser mode.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.autoDownloadDailyPdfFile ?? true}
                onChange={(e) => handleChange('autoDownloadDailyPdfFile', e.target.checked)}
                className="cursor-pointer shrink-0"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs sm:text-sm text-[#4B5563]">
                {formData.lastDailyPdfBackupDate
                  ? isMr
                    ? `शेवटचा PDF ऑटो-सेव्ह: ${formData.lastDailyPdfBackupDate}`
                    : `Last Daily PDF Backup: ${formData.lastDailyPdfBackupDate}`
                  : isMr
                  ? 'प्रत्येक रिपोर्ट सेव्ह केल्यावर किंवा दररोज ऑटो-सेव्ह चालू आहे.'
                  : 'Automatic PDF backup runs on report save & daily check.'}
              </span>
              <button
                type="button"
                disabled={isPdfBackupBusy}
                onClick={() => void handleTriggerDailyPdfBackupNow()}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-bold rounded-xl shadow-xs transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>
                  {isPdfBackupBusy
                    ? isMr
                      ? 'PDF सेव्ह होत आहे...'
                      : 'Saving PDF...'
                    : isMr
                    ? 'आजचे सर्व रिपोर्ट PDF कॉम्प्युटरवर आत्ता सेव्ह करा'
                    : "Save Today's Reports PDF to PC Now"}
                </span>
              </button>
            </div>

            {pdfAutoSaveStatus && (
              <div className="p-3 bg-[#DCFCE7] border border-[#166534]/40 text-[#166534] rounded-xl text-sm font-bold">
                {pdfAutoSaveStatus}
              </div>
            )}
          </div>
        </div>

        {/* 3B. Patient ID & Bill Number Start Counter + Online OTA URL */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E9EEF2] pb-3">
            <div className="flex items-center gap-2.5">
              <Hash className="w-5 h-5 text-[#1D4ED8]" />
              <div>
                <h3 className="font-bold text-[#263746] text-lg">
                  {isMr ? '३ ब. पेशंट आयडी व बिल नंबर सुरुवात सेटिंग (Start from 1)' : '3B. Patient ID & Bill Number Start Counter'}
                </h3>
                <p className="text-sm text-[#4B5563]">
                  {isMr
                    ? 'Patient ID किंवा Bill Number १ पासून (किंवा कोणत्याही क्रमांकापासून) सुरू करण्यासाठी सेट करा.'
                    : 'Start or reset sequential Patient ID and Bill Number from 1 or any custom starting number.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono font-bold">
              <span className="px-2.5 py-1 bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] rounded-lg">
                Next PID ({new Date().getFullYear()}): #{getNextSequentialPatientId()}
              </span>
              <span className="px-2.5 py-1 bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] rounded-lg">
                Next UHID: {getNextSequentialUhid()}
              </span>
              <span className="px-2.5 py-1 bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] rounded-lg">
                Next Bill: {getNextBillNumber()}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl space-y-2.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base block">
                {isMr ? `पुढील Patient ID (${new Date().getFullYear()}):` : `Next Patient ID (${new Date().getFullYear()}):`}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={nextPidInput}
                  onChange={(e) => setNextPidInput(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-24 min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746]"
                />
                <button
                  type="button"
                  onClick={() => handleApplyNumbering('patient', 1)}
                  className="min-h-[42px] px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{isMr ? 'PID १ पासून सुरू करा' : 'Reset PID to 1'}</span>
                </button>
              </div>
              <p className="text-[11px] text-[#475569]">
                {isMr ? 'नवीन वर्षाला आपोआप १ पासून सुरू होते.' : 'Automatically resets to 1 each calendar year.'}
              </p>
            </div>

            <div className="p-4 bg-[#FFFBEB] border border-amber-200 rounded-xl space-y-2.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base block">
                {isMr ? 'पुढील UHID क्रमांक (0 पासून):' : 'Next UHID Start No (from 0):'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={nextUhidInput}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setNextUhidInput(Number.isFinite(n) ? Math.max(0, n) : 0);
                  }}
                  className="w-24 min-h-[42px] px-3 py-1.5 bg-white border border-amber-300 rounded-xl text-base font-mono font-bold text-[#263746]"
                />
                <button
                  type="button"
                  onClick={() => handleApplyNumbering('uhid', undefined, undefined, 0)}
                  className="min-h-[42px] px-3 py-1.5 bg-[#B45309] hover:bg-amber-800 text-white text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{isMr ? 'UHID ० पासून सुरू करा' : 'Start UHID from 0'}</span>
                </button>
              </div>
              <p className="text-[11px] text-[#78350F]">
                {isMr ? '०, १, २... अशी नवीन मालिका सुरू होईल (जुने रेकॉर्ड सुरक्षित राहतील).' : 'Starts fresh 0, 1, 2... sequence without deleting old records.'}
              </p>
            </div>

            <div className="p-4 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl space-y-2.5">
              <label className="font-bold text-[#263746] text-sm sm:text-base block">
                {isMr ? 'पुढील Bill Number क्रमांक:' : 'Next Bill Number Start No:'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  value={nextBillInput}
                  onChange={(e) => setNextBillInput(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-24 min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746]"
                />
                <button
                  type="button"
                  onClick={() => handleApplyNumbering('bill', undefined, 1)}
                  className="min-h-[42px] px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{isMr ? 'Bill No १ पासून सुरू करा' : 'Reset Bill No to 1'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs sm:text-sm text-[#4B5563]">
              {isMr
                ? 'टीप: जुने सेव्ह केलेले सर्व रिपोर्ट, बिले व पेशंट सुरक्षित राहतील; फक्त नवीन नोंदी निवडलेल्या क्रमांकापासून सुरू होतील.'
                : 'Note: All existing saved reports, bills & patients stay untouched; new entries increment from the chosen numbers.'}
            </span>
            <button
              type="button"
              onClick={() => handleApplyNumbering('all')}
              className="min-h-[42px] px-4 py-2 bg-[#17324D] hover:bg-[#102438] text-white text-sm font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>{isMr ? 'सर्व नंबरिंग लागू करा' : 'Apply All Numbering'}</span>
            </button>
          </div>

          {numberingStatus && (
            <div className="p-3 bg-[#DCFCE7] border border-[#166534]/40 text-[#166534] rounded-xl text-sm sm:text-base font-bold">
              {numberingStatus}
            </div>
          )}

          <div className="pt-3 border-t border-[#E9EEF2] space-y-1.5">
            <label className="font-bold text-[#263746] text-sm sm:text-base flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#0F766E]" />
              <span>{isMr ? 'ऑनलाइन अपडेट व Gemini AI सर्व्हर लिंक (PC Offline App साठी):' : 'Online Update & Gemini AI Server URL (for PC Offline App):'}</span>
            </label>
            <input
              type="url"
              value={formData.onlineServerUrl ?? DEFAULT_ONLINE_ORIGIN}
              onChange={(e) => handleChange('onlineServerUrl', e.target.value)}
              placeholder={DEFAULT_ONLINE_ORIGIN}
              className="w-full px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl focus:bg-white text-[#263746] font-mono text-sm"
            />
            <p className="text-xs text-[#4B5563]">
              {isMr
                ? 'विंडोज कॉम्प्युटरवरून .html किंवा .exe चालवताना इंटरनेट असल्यास थेट Live Update व Online Gemini AI या सर्व्हरद्वारे चालते.'
                : 'Enables direct Live OTA Updates and multi-turn Online Gemini AI when running from offline Windows PC builds.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#E9EEF2]">
            <div className="p-3.5 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl space-y-1.5">
              <label className="font-bold text-[#263746] text-sm block">
                {isMr ? 'आर्थिक वर्ष व बिल नंबर पद्धत (Financial Year Mode):' : 'Financial Year Numbering Mode:'}
              </label>
              <select
                value={formData.financialYearMode || 'fy-apr-mar'}
                onChange={(e) => handleChange('financialYearMode', e.target.value as 'fy-apr-mar' | 'calendar')}
                className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746] cursor-pointer"
              >
                <option value="fy-apr-mar">
                  {isMr ? 'एप्रिल – मार्च (Indian FY • उदा. 2026-27/1)' : 'April – March (Indian FY • e.g. 2026-27/1)'}
                </option>
                <option value="calendar">
                  {isMr ? 'कॅलेंडर वर्ष जानेवारी – डिसेंबर (e.g. 2026/1)' : 'Calendar Year Jan – Dec (e.g. 2026/1)'}
                </option>
              </select>
            </div>

            <div className="p-3.5 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-[#263746] text-sm">
                  {isMr ? 'सुरू होताना आपोआप ऑनलाइन अपडेट तपासा' : 'Auto-Check Online Updates on Startup'}
                </div>
                <p className="text-xs text-[#4B5563] mt-0.5">
                  {isMr
                    ? 'डीफॉल्ट चालू: सुरू होताना व दर ३० मिनिटांनी GitHub वरून आपोआप अपडेट तपासून पॉप-अप दाखवले जाते.'
                    : 'On by default: checks GitHub on startup and every 30 minutes, then shows a safe update popup.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={formData.autoCheckUpdates !== false}
                onChange={(e) => handleChange('autoCheckUpdates', e.target.checked)}
                className="w-5 h-5 accent-[#0F766E] rounded cursor-pointer shrink-0"
              />
            </div>
          </div>
        </div>

        {/* 3C. PathoLab Pro v4.0.0 — Word/PDF Auto-Save, Option A Lazy Archive & Baseline Snapshot */}
        {(() => {
          const pilot = formData.v4PilotConfig || {
            experimentalModeEnabled: true,
            autoSaveWordReport: true,
            autoSavePdfReport: true,
            autoSaveBillDocument: true,
            autoSaveFormat: 'both' as const,
            archiveFolderPath: '',
            archiveFolderLabel: '',
          };
          const updatePilot = (patch: Partial<typeof pilot>) => {
            setFormData((prev) => ({
              ...prev,
              v4PilotConfig: { ...pilot, ...patch },
            }));
          };
          const preSnap = getPreV400UpgradeSnapshot();
          const recentLogs = getArchiveWriteLogs().slice(0, 4);

          return (
            <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#0F766E]/40 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EEF2] pb-3">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-6 h-6 text-[#0F766E]" />
                  <div>
                    <h3 className="font-bold text-[#17324D] text-lg">
                      {isMr
                        ? `३ क. PathoLab Pro v${APP_VERSION} — ऑटो Word/PDF रिपोर्ट व बिल फोल्डर संग्रह`
                        : `3C. PathoLab Pro v${APP_VERSION} — Auto Word/PDF Archive & Lazy Folder Setup`}
                    </h3>
                    <p className="text-sm text-[#4B5563]">
                      {isMr
                        ? 'पर्याय अ (Lazy Folders): फक्त प्रत्यक्ष रिपोर्ट किंवा बिल सेव्ह झाल्यावर Year / Month / YYYY-MM-DD फोल्डर तयार होतात.'
                        : 'Option A Lazy Folders: Root/Year/Month/YYYY-MM-DD directories are created only when saving a real document.'}
                    </p>
                  </div>
                </div>
                {onOpenGovernance && (
                  <button
                    type="button"
                    onClick={() => onOpenGovernance('verification')}
                    className="min-h-[38px] px-3.5 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    {isMr ? `v${APP_VERSION} चाचणी व Snapshot तपासा` : `Open v${APP_VERSION} Verification & Snapshot`}
                  </button>
                )}
              </div>

              {preSnap && (
                <div className="p-3 bg-[#DCFCE7]/70 border border-emerald-400 rounded-xl text-xs sm:text-sm text-[#166534] font-semibold flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {isMr
                      ? `🛡️ डेटा Snapshot सुरक्षित आहे (${preSnap.reportsCount} रिपोर्ट्स, ${preSnap.invoicesCount} बिले, ${preSnap.testsCount} चाचण्या).`
                      : `🛡️ Data Snapshot Protected (${preSnap.reportsCount} reports, ${preSnap.invoicesCount} bills, ${preSnap.testsCount} tests).`}
                  </span>
                  <span className="font-mono text-xs">{preSnap.checksum.slice(0, 22)}...</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
                <label className="flex items-center justify-between gap-2 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer font-bold">
                  <span>{isMr ? 'ऑटो-सेव्ह चालू' : 'Auto-Archive Active'}</span>
                  <input
                    type="checkbox"
                    checked={pilot.experimentalModeEnabled}
                    onChange={(e) => updatePilot({ experimentalModeEnabled: e.target.checked })}
                    className="w-5 h-5 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer font-bold">
                  <span>{isMr ? 'Word (.docx) रिपोर्ट' : 'Auto Word Report'}</span>
                  <input
                    type="checkbox"
                    checked={pilot.autoSaveWordReport}
                    onChange={(e) => updatePilot({ autoSaveWordReport: e.target.checked })}
                    className="w-5 h-5 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer font-bold">
                  <span>{isMr ? 'PDF रिपोर्ट ऑटो-सेव्ह' : 'Auto PDF Report'}</span>
                  <input
                    type="checkbox"
                    checked={pilot.autoSavePdfReport}
                    onChange={(e) => updatePilot({ autoSavePdfReport: e.target.checked })}
                    className="w-5 h-5 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 bg-[#F8FAFC] p-3 rounded-xl border border-[#D4DEE6] cursor-pointer font-bold">
                  <span>{isMr ? 'बिल (Word + PDF)' : 'Auto-Save Bills'}</span>
                  <input
                    type="checkbox"
                    checked={pilot.autoSaveBillDocument}
                    onChange={(e) => updatePilot({ autoSaveBillDocument: e.target.checked })}
                    className="w-5 h-5 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-2 bg-[#E6F4F1]/70 p-3 rounded-xl border border-[#0F766E]/35 cursor-pointer font-bold sm:col-span-2 lg:col-span-4">
                  <span className="text-[#0F766E]">
                    {isMr
                      ? 'PC Downloads PDF ऑटो-सेव्ह (फोल्डर निवडलेला नसल्यास थेट कॉम्प्युटरवर PDF सेव्ह करा)'
                      : 'PC Downloads PDF Fallback (Auto-download PDF to PC when no folder is picked)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={pilot.autoDownloadPdfToPc ?? true}
                    onChange={(e) => updatePilot({ autoDownloadPdfToPc: e.target.checked })}
                    className="w-5 h-5 accent-[#0F766E]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-[#263746] mb-1">
                    {isMr ? 'ऑटो-सेव्ह फॉरमॅट:' : 'Auto-Save File Formats:'}
                  </label>
                  <select
                    value={pilot.autoSaveFormat || 'both'}
                    onChange={(e) => updatePilot({ autoSaveFormat: e.target.value as 'docx' | 'pdf' | 'both' })}
                    className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-bold text-[#263746]"
                  >
                    <option value="both">Word (.docx) + PDF</option>
                    <option value="docx">Word (.docx) Only</option>
                    <option value="pdf">PDF Only</option>
                  </select>
                </div>

                <div className="space-y-3">
                  {/* Separate Reports & Bills Toggle */}
                  <label className="flex items-start gap-2.5 p-2.5 bg-[#E6F4F1] border border-[#0F766E]/30 rounded-xl cursor-pointer text-xs sm:text-sm font-bold text-[#17324D]">
                    <input
                      type="checkbox"
                      checked={pilot.separateReportBillFolders !== false}
                      onChange={(e) => {
                        const updatedCfg = {
                          ...pilot,
                          separateReportBillFolders: e.target.checked,
                        };
                        const nextSettings = { ...formData, v4PilotConfig: updatedCfg };
                        setFormData(nextSettings);
                        onSaveSettings(nextSettings);
                      }}
                      className="mt-0.5 w-4 h-4 accent-[#0F766E]"
                    />
                    <span>
                      {isMr
                        ? 'रिपोर्ट आणि बिल वेगवेगळ्या फोल्डरमध्ये सेव्ह करा (Reports आणि Bills वेगळे)'
                        : 'Save Reports and Bills in separate folders (Reports / Bills)'}
                    </span>
                  </label>

                  {/* Quick Windows Drive Switcher */}
                  <div className="p-2.5 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl space-y-1.5">
                    <div className="text-xs font-bold text-[#17324D]">
                      {isMr
                        ? 'ड्राईव्ह बदला (C: ऐवजी D: किंवा I: ठेवल्यास Windows फॉरमॅट झाला तरी डेटा सुरक्षित राहील):'
                        : 'Quick Drive Switcher (prefer D:/I: over C: so data survives Windows reinstall):'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(availableDrives.length > 0 ? availableDrives : ['C:', 'D:', 'E:', 'I:']).map((drv) => {
                        const selected = (pilot.archiveDriveLetter || '').toUpperCase() === drv.toUpperCase();
                        return (
                          <button
                            key={drv}
                            type="button"
                            onClick={() => {
                              const base = `${drv}\\PathoLab Pro Archive`;
                              const repDir = `${drv}\\PathoLab Pro Archive\\Reports`;
                              const billDir = `${drv}\\PathoLab Pro Archive\\Bills`;
                              const updatedCfg = {
                                ...pilot,
                                archiveDriveLetter: drv,
                                archiveFolderPath: base,
                                archiveFolderLabel: base,
                                separateReportBillFolders: true,
                                reportArchiveFolderPath: repDir,
                                reportArchiveFolderLabel: repDir,
                                billArchiveFolderPath: billDir,
                                billArchiveFolderLabel: billDir,
                              };
                              const nextSettings = { ...formData, v4PilotConfig: updatedCfg };
                              setFormData(nextSettings);
                              onSaveSettings(nextSettings);
                              setNumberingStatus(
                                isMr
                                  ? `✅ सेव्ह ड्राईव्ह ${drv} वर सेट केला: ${repDir} आणि ${billDir}`
                                  : `✅ Archive drive set to ${drv}: ${repDir} & ${billDir}`
                              );
                            }}
                            className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-mono font-black border cursor-pointer transition ${
                              selected
                                ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                                : 'bg-white text-[#17324D] border-[#CBD5E1] hover:bg-[#EFF6FF]'
                            }`}
                          >
                            {drv}\
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Separate Reports & Bills paths when enabled */}
                  {pilot.separateReportBillFolders !== false ? (
                    <div className="space-y-2.5">
                      {/* Report Folder */}
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#1D4ED8]">
                          {isMr ? 'रिपोर्ट फोल्डर पाथ (Reports Folder):' : 'Reports Folder Path:'}
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={pilot.reportArchiveFolderPath || ''}
                            onChange={(e) =>
                              updatePilot({
                                reportArchiveFolderPath: e.target.value,
                                reportArchiveFolderLabel: e.target.value,
                              })
                            }
                            placeholder="D:\PathoLab Pro Archive\Reports"
                            className="flex-1 min-w-[180px] min-h-[40px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#263746]"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const picked = await pickArchiveRootFolder(
                                pilot.reportArchiveFolderPath ||
                                  (pilot.archiveDriveLetter ? `${pilot.archiveDriveLetter}\\` : undefined)
                              );
                              if (picked.ok) {
                                const updatedCfg = {
                                  ...pilot,
                                  separateReportBillFolders: true,
                                  reportArchiveFolderPath: picked.folderPath || '',
                                  reportArchiveFolderLabel: picked.label || picked.folderPath || '',
                                };
                                const nextSettings = { ...formData, v4PilotConfig: updatedCfg };
                                setFormData(nextSettings);
                                onSaveSettings(nextSettings);
                              } else if (picked.error) {
                                setNumberingStatus(picked.error);
                              }
                            }}
                            className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>{isMr ? 'निवडा' : 'Browse'}</span>
                          </button>
                          {typeof (window as any)?.patholabDesktop?.openArchiveFolder === 'function' && (
                            <button
                              type="button"
                              onClick={() => void openArchiveRootFolder(pilot.reportArchiveFolderPath || pilot.archiveFolderPath)}
                              className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] text-xs font-bold rounded-xl cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Bill Folder */}
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-[#166534]">
                          {isMr ? 'बिल फोल्डर पाथ (Bills Folder):' : 'Bills Folder Path:'}
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <input
                            type="text"
                            value={pilot.billArchiveFolderPath || ''}
                            onChange={(e) =>
                              updatePilot({
                                billArchiveFolderPath: e.target.value,
                                billArchiveFolderLabel: e.target.value,
                              })
                            }
                            placeholder="D:\PathoLab Pro Archive\Bills"
                            className="flex-1 min-w-[180px] min-h-[40px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#263746]"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const picked = await pickArchiveRootFolder(
                                pilot.billArchiveFolderPath ||
                                  (pilot.archiveDriveLetter ? `${pilot.archiveDriveLetter}\\` : undefined)
                              );
                              if (picked.ok) {
                                const updatedCfg = {
                                  ...pilot,
                                  separateReportBillFolders: true,
                                  billArchiveFolderPath: picked.folderPath || '',
                                  billArchiveFolderLabel: picked.label || picked.folderPath || '',
                                };
                                const nextSettings = { ...formData, v4PilotConfig: updatedCfg };
                                setFormData(nextSettings);
                                onSaveSettings(nextSettings);
                              } else if (picked.error) {
                                setNumberingStatus(picked.error);
                              }
                            }}
                            className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold rounded-xl cursor-pointer"
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                            <span>{isMr ? 'निवडा' : 'Browse'}</span>
                          </button>
                          {typeof (window as any)?.patholabDesktop?.openArchiveFolder === 'function' && (
                            <button
                              type="button"
                              onClick={() => void openArchiveRootFolder(pilot.billArchiveFolderPath || pilot.archiveFolderPath)}
                              className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] text-xs font-bold rounded-xl cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-[#263746] mb-1">
                          {isMr ? 'निवडलेला मुख्य फोल्डर (Root Archive):' : 'Configured Root Folder:'}
                        </label>
                        <input
                          type="text"
                          value={pilot.archiveFolderPath || ''}
                          onChange={(e) =>
                            updatePilot({
                              archiveFolderPath: e.target.value,
                              archiveFolderLabel: e.target.value,
                            })
                          }
                          placeholder="Documents/PathoLab Pro Archive (Desktop Default)"
                          className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-xs font-mono text-[#263746]"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const picked = await pickArchiveRootFolder(
                              pilot.archiveFolderPath ||
                                (pilot.archiveDriveLetter ? `${pilot.archiveDriveLetter}\\` : undefined)
                            );
                            if (picked.ok) {
                              const updatedCfg = {
                                ...pilot,
                                archiveFolderPath: picked.folderPath || '',
                                archiveFolderLabel: picked.label || picked.folderPath || '',
                              };
                              const nextSettings = { ...formData, v4PilotConfig: updatedCfg };
                              setFormData(nextSettings);
                              onSaveSettings(nextSettings);
                            } else if (picked.error) {
                              setNumberingStatus(picked.error);
                            }
                          }}
                          className="min-h-[42px] flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl cursor-pointer"
                        >
                          <FolderOpen className="w-4 h-4" />
                          <span>{isMr ? 'फोल्डर निवडा' : 'Choose Folder'}</span>
                        </button>

                        {typeof (window as any)?.patholabDesktop?.openArchiveFolder === 'function' && (
                          <button
                            type="button"
                            onClick={() => void openArchiveRootFolder(pilot.archiveFolderPath)}
                            className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] text-sm font-bold rounded-xl cursor-pointer"
                          >
                            <ExternalLink className="w-4 h-4" />
                            <span>{isMr ? 'फोल्डर उघडा' : 'Open'}</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {recentLogs.length > 0 && (
                <div className="bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl p-3 text-xs space-y-1">
                  <div className="font-bold text-[#17324D]">
                    {isMr ? 'अलीकडील ऑटो-सेव्ह नोंदी (Lazy Atomic Writes):' : 'Recent Archive Write Log:'}
                  </div>
                  {recentLogs.map((log) => (
                    <div key={log.id} className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-[#334155]">
                      <span>[{log.mode}] {log.relativePath}</span>
                      <span>{(log.bytes / 1024).toFixed(1)} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* Save button */}
        <div className="flex justify-end">
          <button
            type="submit"
            className="min-h-[48px] px-7 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-md transition cursor-pointer flex items-center gap-2"
          >
            <Check className="w-5 h-5" />
            <span>{isMr ? 'सर्व बदल सेव्ह करा (Save Configuration)' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>

      {/* 4. Daily Auto-Backup History & 30-Day Recovery Section */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EEF2] pb-3">
          <div className="flex items-center gap-2.5">
            <CalendarCheck className="w-6 h-6 text-[#166534]" />
            <div>
              <h3 className="font-bold text-[#263746] text-lg">
                {isMr ? '४. प्रत्येक दिवसाचा ऑटो-बॅकअप व ३० दिवसांचा इतिहास' : '4. Daily Auto-Backup & 30-Day Recovery Archive'}
              </h3>
              <p className="text-sm text-[#4B5563]">
                {isMr
                  ? 'प्रत्येक दिवसाचा बॅकअप येथे सुरक्षित संग्रहित राहतो. कोणत्याही दिवसाचा डेटा १-क्लिकवर पूर्ववत (Restore) करू शकता.'
                  : 'Daily auto-snapshots are retained for 30 days. Restore or download any previous day in 1 click.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTriggerDailyBackupNow}
            className="min-h-[44px] flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-base font-bold rounded-xl shadow-sm transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{isMr ? 'आजचा बॅकअप आताच घ्या' : 'Run Daily Backup Now'}</span>
          </button>
        </div>

        {dailyActionStatus && (
          <div className="p-3.5 bg-[#DCFCE7] border border-[#166534]/40 text-[#166534] rounded-xl text-base font-semibold">
            {dailyActionStatus}
          </div>
        )}

        {snapshots.length > 0 ? (
          <div className="border border-[#D4DEE6] rounded-xl overflow-hidden text-sm sm:text-base">
            <div className="bg-[#F3F6F8] px-4 py-2.5 font-bold text-[#263746] grid grid-cols-12 gap-2 border-b border-[#D4DEE6]">
              <span className="col-span-3">{isMr ? 'बॅकअप तारीख' : 'Backup Date'}</span>
              <span className="col-span-3">{isMr ? 'वेळ' : 'Time'}</span>
              <span className="col-span-3">{isMr ? 'रुग्ण संख्या' : 'Patients Saved'}</span>
              <span className="col-span-3 text-right">{isMr ? 'कृती' : 'Actions'}</span>
            </div>
            <div className="divide-y divide-[#E9EEF2] max-h-60 overflow-y-auto">
              {snapshots.map((snap) => (
                <div key={snap.date} className="px-4 py-3 grid grid-cols-12 gap-2 items-center hover:bg-[#F8FAFC]">
                  <span className="col-span-3 font-bold text-[#263746] font-mono">
                    {snap.date}
                  </span>
                  <span className="col-span-3 text-[#4B5563] text-sm font-mono">
                    {new Date(snap.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="col-span-3 font-semibold text-[#166534]">
                    {snap.patientCount} {isMr ? 'रुग्ण' : 'patients'}
                  </span>
                  <div className="col-span-3 flex items-center justify-end gap-2">
                    {confirmRestoreDate === snap.date ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRestoreSnapshot(snap.date)}
                          className="min-h-[38px] px-3 py-1 bg-[#B45309] hover:bg-[#92400E] text-white font-bold rounded-lg text-sm cursor-pointer"
                        >
                          {isMr ? 'रिस्टोअर करा' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreDate(null)}
                          className="min-h-[38px] px-2.5 py-1 bg-[#E2E8F0] hover:bg-[#CBD5E1] text-[#263746] font-bold rounded-lg text-sm cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreDate(snap.date)}
                        className="min-h-[38px] px-3 py-1 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] border border-[#F59E0B] font-bold rounded-lg text-sm transition cursor-pointer flex items-center gap-1.5"
                        title={isMr ? 'हा बॅकअप रिस्टोअर करा' : 'Restore this snapshot'}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isMr ? 'रिस्टोअर' : 'Restore'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([JSON.stringify(snap.data, null, 2)], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `PathoLab_Backup_${snap.date}.json`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="min-h-[38px] px-3 py-1 bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] font-semibold rounded-lg text-sm transition cursor-pointer flex items-center gap-1"
                      title={isMr ? 'डाऊनलोड करा' : 'Download JSON'}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-4 bg-[#F8FAFC] border border-[#D4DEE6] rounded-xl text-center text-base text-[#4B5563]">
            {isMr ? 'अजून कोणताही दैनिक बॅकअप घेतलेला नाही. "आजचा बॅकअप आताच घ्या" वर क्लिक करा!' : 'No daily snapshots yet. Click "Run Daily Backup Now"!'}
          </div>
        )}
      </div>

      {/* 5. Manual Data Backup & Restore Section */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-sm border border-[#D4DEE6] space-y-4">
        <div className="flex items-center gap-2.5 border-b border-[#E9EEF2] pb-3">
          <Shield className="w-6 h-6 text-[#1D4ED8]" />
          <h3 className="font-bold text-[#263746] text-lg">
            {isMr ? '५. मॅन्युअल एन्क्रिप्टेड डेटा बॅकअप व अ‍ॅटॉमिक रिस्टोअर (Schema v2.0)' : '5. Encrypted Backup & Atomic Restore (Schema v2.0)'}
          </h3>
        </div>

        <p className="text-sm sm:text-base text-[#4B5563]">
          {isMr
            ? 'सर्व रुग्णांचे रिपोर्ट, बिले, डॉक्टर लेजर, युजर खाती आणि लॅब सेटिंग्स SHA-256 तपासणी व ऐच्छिक AES-256-GCM एन्क्रिप्शनसह जतन करा. पासवर्ड दिल्यास पासवर्ड विसरल्यावर फाइल रिकव्हर करता येत नाही — कृपया पासवर्ड सुरक्षित लिहून ठेवा.'
            : 'Exports all patient reports, billing, doctor ledger, user accounts, and settings with SHA-256 verification and optional AES-256-GCM encryption. If you encrypt with a password, a lost password cannot be recovered.'}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-[#F8FAFC] p-3.5 rounded-xl border border-[#D4DEE6]">
          <div>
            <label className="block text-xs font-bold text-[#263746] mb-1">
              {isMr ? 'एक्सपोर्ट पासवर्ड (ऐच्छिक — AES-256-GCM साठी):' : 'Export Encryption Password (optional):'}
            </label>
            <input
              type="password"
              value={backupPassword}
              onChange={(e) => setBackupPassword(e.target.value)}
              placeholder={isMr ? 'रिकामे ठेवल्यास साधा SHA-256 JSON' : 'Leave blank for plain SHA-256 JSON'}
              className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#263746] mb-1">
              {isMr ? 'रिस्टोअर पासवर्ड (फाइल एन्क्रिप्टेड असल्यास):' : 'Restore Password (if file is encrypted):'}
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
                placeholder={isMr ? 'रिस्टोअर पासवर्ड...' : 'Enter decryption password...'}
                className="flex-1 min-h-[40px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-lg text-sm"
              />
              {pendingRestoreJson && !restorePreview && (
                <button
                  type="button"
                  disabled={isBackupBusy}
                  onClick={() => void inspectBackupText(pendingRestoreJson, restorePassword)}
                  className="px-3 py-1.5 bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  {isMr ? 'फाइल तपासा' : 'Verify File'}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={isBackupBusy}
            onClick={() => void handleExportV2()}
            className="min-h-[46px] flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-base font-bold rounded-xl shadow-sm transition cursor-pointer"
          >
            <Download className="w-5 h-5" />
            <span>{isMr ? 'संपूर्ण डेटा बॅकअप v2.0 डाउनलोड करा (.json)' : 'Export Backup v2.0 (.json)'}</span>
          </button>

          <label className="min-h-[46px] flex items-center gap-2 px-5 py-2.5 bg-[#F3F6F8] hover:bg-[#E2E8F0] text-[#263746] text-base font-bold rounded-xl border border-[#CBD5E1] transition cursor-pointer">
            <Upload className="w-5 h-5 text-[#263746]" />
            <span>{isMr ? 'बॅकअप फाइल तपासा व रिस्टोअर करा' : 'Inspect & Restore Backup File'}</span>
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>
        </div>

        {restorePreview && (
          <div className="p-4 bg-amber-50 border-2 border-amber-400 rounded-xl space-y-3 text-sm text-[#263746]">
            <div className="font-black text-amber-950">
              {isMr ? 'रिस्टोअर पूर्व तपासणी सारांश (Pre-Restore Summary):' : 'Pre-Restore Summary & Verification:'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
              <div className="bg-white p-2 rounded border border-amber-200">Format: <strong>{restorePreview.sourceFormat}</strong></div>
              <div className="bg-white p-2 rounded border border-amber-200">Reports: <strong>{restorePreview.manifest.meta.counts.reports || 0}</strong></div>
              <div className="bg-white p-2 rounded border border-amber-200">Tests: <strong>{restorePreview.manifest.meta.counts.tests || 0}</strong></div>
              <div className="bg-white p-2 rounded border border-amber-200">Billed Net: <strong>₹{restorePreview.manifest.meta.financialSums.totalReportNet}</strong></div>
            </div>
            {restorePreview.warnings.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-amber-900 font-semibold space-y-0.5">
                {restorePreview.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isBackupBusy}
                onClick={() => void handleConfirmAtomicRestore()}
                className="min-h-[40px] px-4 py-2 bg-[#B45309] hover:bg-[#92400E] text-white font-bold rounded-xl cursor-pointer"
              >
                {isMr ? 'पुष्टी करा व अ‍ॅटॉमिक रिस्टोअर करा' : 'Confirm Atomic Restore'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingRestoreJson(null);
                  setRestorePreview(null);
                  setImportStatus(null);
                }}
                className="min-h-[40px] px-4 py-2 bg-white border border-slate-300 text-[#263746] font-bold rounded-xl cursor-pointer"
              >
                {isMr ? 'रद्द करा' : 'Cancel'}
              </button>
            </div>
          </div>
        )}

        {importStatus && (
          <p className="text-base font-semibold text-[#1D4ED8] bg-[#EFF6FF] p-3 rounded-xl border border-[#93C5FD]">
            {importStatus}
          </p>
        )}
      </div>
    </div>
  );
};
