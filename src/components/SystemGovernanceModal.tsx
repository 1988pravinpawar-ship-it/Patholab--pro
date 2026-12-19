import React, { useState } from 'react';
import {
  LabSettings,
  PatientLabReport,
  ReagentItem,
  BackupHistoryRecord,
  DeletedRecordItem,
  AuditEditHistoryItem,
  UserAccount,
  SignatoryMasterItem,
  SoftwareVersionRecord,
} from '../types/pathology';
import {
  getStoredBackupHistory,
  saveStoredBackupHistory,
  recordBackupHistory,
  exportBackupV2,
  inspectBackupPayloadV2,
  atomicRestoreFromBackup,
  getQuarantinedKeys,
  verifyAuditChainIntegrity,
  getStoredReports,
  getStoredDeletedRecords,
  restoreFromRecycleBin,
  permanentDeleteFromRecycleBin,
  getStoredAuditHistory,
  markAuditRestored,
  getStoredUsers,
  saveStoredUsers,
  getStoredSignatories,
  saveStoredSignatories,
  getStoredSoftwareVersions,
  saveSoftwareVersion,
  saveSettings,
  setActiveTenantId,
  getActiveTenantId,
  getPreV400UpgradeSnapshot,
  restorePreV400UpgradeSnapshot,
  getPreV410UpgradeSnapshot,
  restorePreV410UpgradeSnapshot,
  getStoredSettings,
  PreV400UpgradeSnapshot,
} from '../utils/storage';
import { hashPinPBKDF2 } from '../utils/authCrypto';
import type { InspectedBackupV2 } from '../utils/backupCrypto';
import {
  runSection28FinancialTests,
  runV400ExperimentalTests,
  FinancialTestResult,
  V4ExperimentalTestResult,
  SRD_TRACEABILITY_MATRIX,
  getLocalStorageUsageStats,
} from '../utils/srdVerification';
import {
  ShieldCheck,
  X,
  Database,
  Trash2,
  RotateCcw,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Download,
  Upload,
  Pin,
  FileSpreadsheet,
  KeyRound,
  PenTool,
  Building2,
  GitBranch,
  PlayCircle,
  Plus,
} from 'lucide-react';

export type GovernanceTabId = 'backup' | 'recycle' | 'security' | 'verification';

interface SystemGovernanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: GovernanceTabId;
  settings: LabSettings;
  onUpdateSettings: (s: LabSettings) => void;
  reports: PatientLabReport[];
  onReportsRestored: (reports: PatientLabReport[]) => void;
  onFullDatabaseRefresh?: () => void;
  inventory: ReagentItem[];
  language: 'mr' | 'en';
}

export const SystemGovernanceModal: React.FC<SystemGovernanceModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'backup',
  settings,
  onUpdateSettings,
  reports,
  onReportsRestored,
  onFullDatabaseRefresh,
  language,
}) => {
  const isMr = language === 'mr';
  const [activeTab, setActiveTab] = useState<GovernanceTabId>(initialTab);

  // Sync tab & fresh storage state whenever modal opens
  React.useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setSecurityMode(settings.backupSecurityMode || 'Plain');
    setBackupHistory(getStoredBackupHistory());
    setDeletedRecords(getStoredDeletedRecords());
    setAuditHistory(getStoredAuditHistory());
    setUsers(getStoredUsers());
    setQuarantinedKeys(getQuarantinedKeys());
    setSignatories(getStoredSignatories());
    setVersions(getStoredSoftwareVersions());
    setPreV4Snapshot(getPreV400UpgradeSnapshot());
    setPreV41Snapshot(getPreV410UpgradeSnapshot());
    setPinStatusMsg(null);
    setConfirmPermDeleteId(null);
  }, [isOpen, initialTab, settings.backupSecurityMode]);

  // --- TAB 1: BACKUP & RESTORE (Section 15 / Schema v2.0) ---
  const [backupType, setBackupType] = useState<'Full' | 'Incremental' | 'Differential'>('Full');
  const [backupLocation, setBackupLocation] = useState<'Computer' | 'Pen Drive' | 'External HDD' | 'Google Drive / Cloud'>('Computer');
  const [securityMode, setSecurityMode] = useState<'Plain' | 'Password Protected' | 'Encrypted'>(
    settings.backupSecurityMode || 'Plain'
  );
  const [backupPassword, setBackupPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
  const [dryRunVerifyOnly, setDryRunVerifyOnly] = useState(true);
  const [backupHistory, setBackupHistory] = useState<BackupHistoryRecord[]>(() => getStoredBackupHistory());
  const [backupStatusMsg, setBackupStatusMsg] = useState<string | null>(null);
  const [pendingRawBackupText, setPendingRawBackupText] = useState<string | null>(null);
  const [pendingInspectedBackup, setPendingInspectedBackup] = useState<InspectedBackupV2 | null>(null);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  // --- TAB 2: RECYCLE BIN & AUDIT UNDO (Section 16.3 - 16.4) ---
  const [deletedRecords, setDeletedRecords] = useState<DeletedRecordItem[]>(() => getStoredDeletedRecords());
  const [auditHistory, setAuditHistory] = useState<AuditEditHistoryItem[]>(() => getStoredAuditHistory());
  const [auditIntegrityResult, setAuditIntegrityResult] = useState<{
    valid: boolean;
    total: number;
    brokenAtId?: string;
  } | null>(null);
  const [confirmPermDeleteId, setConfirmPermDeleteId] = useState<string | null>(null);

  // --- TAB 3: SECURITY, SIGNATORIES & FUTURE TOGGLES (10.1, 10.8, 11.8, 18, 19, 20, 24) ---
  const [users, setUsers] = useState<UserAccount[]>(() => getStoredUsers());
  const [draftPins, setDraftPins] = useState<Record<string, string>>({});
  const [pinStatusMsg, setPinStatusMsg] = useState<string | null>(null);
  const [quarantinedKeys, setQuarantinedKeys] = useState(() => getQuarantinedKeys());
  const [signatories, setSignatories] = useState<SignatoryMasterItem[]>(() => getStoredSignatories());
  const [newSigName, setNewSigName] = useState('');
  const [newSigRole, setNewSigRole] = useState<'Pathologist' | 'Lab Technician' | 'Director' | 'Consultant'>('Pathologist');
  const [newSigQual, setNewSigQual] = useState('');

  // --- TAB 4: VERSIONS, TRACEABILITY & SECTION 28 MATH TESTS (23, 27, 28) ---
  const [versions, setVersions] = useState<SoftwareVersionRecord[]>(() => getStoredSoftwareVersions());
  const [newVerId, setNewVerId] = useState('v2.9.1-Custom');
  const [newVerNotes, setNewVerNotes] = useState('');
  const [mathResults, setMathResults] = useState<FinancialTestResult[] | null>(null);
  const [v4PilotResults, setV4PilotResults] = useState<V4ExperimentalTestResult[] | null>(null);
  const [isRunningV4Pilot, setIsRunningV4Pilot] = useState(false);
  const [preV4Snapshot, setPreV4Snapshot] = useState<PreV400UpgradeSnapshot | null>(() => getPreV400UpgradeSnapshot());
  const [preV41Snapshot, setPreV41Snapshot] = useState<PreV400UpgradeSnapshot | null>(() => getPreV410UpgradeSnapshot());
  const [confirmV4Rollback, setConfirmV4Rollback] = useState(false);
  const [confirmV41Rollback, setConfirmV41Rollback] = useState(false);
  const [v4RollbackMessage, setV4RollbackMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const storageStats = getLocalStorageUsageStats();

  const handleCreateBackup = async () => {
    const start = performance.now();
    setIsBackupBusy(true);
    try {
      const needsPw = securityMode !== 'Plain';
      if (needsPw && backupPassword.trim().length < 4) {
        setBackupStatusMsg(isMr ? '⚠️ पासवर्ड किमान ४ अक्षरांचा द्या.' : '⚠️ Enter at least 4 characters password.');
        return;
      }
      const payload = await exportBackupV2({
        password: needsPw ? backupPassword.trim() : undefined,
      });
      const blob = new Blob([payload.jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateTag = new Date().toISOString().slice(0, 10);
      a.download = `PathoLab_${backupType}_v2_${payload.encrypted ? 'AES256' : 'Plain'}_${dateTag}.json`;
      a.click();
      URL.revokeObjectURL(url);

      const durationMs = Math.max(12, Math.round(performance.now() - start));
      const updatedHist = recordBackupHistory({
        user: settings.currentUser || 'Pravin Pawar',
        backupType,
        location: backupLocation,
        sizeBytes: payload.sizeBytes,
        durationMs,
        result: 'Success',
        checksum: payload.checksum,
        securityMode,
        verified: true,
        pinned: backupHistory.filter((b) => b.pinned).length < 1,
      });
      setBackupHistory(updatedHist);
      const updatedSettings = {
        ...settings,
        lastDailyBackupDate: dateTag,
        backupSecurityMode: securityMode,
      };
      onUpdateSettings(updatedSettings);
      saveSettings(updatedSettings);
      setBackupStatusMsg(
        isMr
          ? `✅ ${backupType} बॅकअप v2.0 (${payload.encrypted ? 'AES-256-GCM' : 'Plain'}) यशस्वी! ${payload.manifest.meta.totalKeys} स्टोअर्स • Checksum: ${payload.checksum.slice(0, 22)}...`
          : `✅ ${backupType} backup v2.0 (${payload.encrypted ? 'AES-256-GCM' : 'Plain'}) created! ${payload.manifest.meta.totalKeys} stores • Checksum: ${payload.checksum.slice(0, 22)}...`
      );
    } catch (err: any) {
      setBackupStatusMsg(`❌ Backup failed: ${err?.message || 'Error'}`);
    } finally {
      setIsBackupBusy(false);
    }
  };

  const inspectSelectedBackup = async (rawText: string, pw?: string) => {
    setIsBackupBusy(true);
    try {
      const inspected = await inspectBackupPayloadV2(rawText, {
        password: pw?.trim() || undefined,
      });
      setPendingRawBackupText(rawText);
      setPendingInspectedBackup(inspected);
      const reportCount = inspected.manifest.meta.counts.reports || 0;
      if (dryRunVerifyOnly) {
        setBackupStatusMsg(
          isMr
            ? `✅ Isolated Verification Test यशस्वी! Format: ${inspected.sourceFormat} • ${reportCount} रिपोर्ट्स • ₹${inspected.manifest.meta.financialSums.totalReportNet} बिलिंग. मूळ डेटा बदललेला नाही.`
            : `✅ Dry-Run Verification PASSED! Format: ${inspected.sourceFormat} • ${reportCount} reports • ₹${inspected.manifest.meta.financialSums.totalReportNet} net billed. Live data untouched.`
        );
      } else {
        setBackupStatusMsg(
          isMr
            ? `🔍 बॅकअप तपासणी पूर्ण (${inspected.sourceFormat}, ${reportCount} रिपोर्ट्स). खाली "Confirm Atomic Restore" दाबून रिस्टोअर पूर्ण करा.`
            : `🔍 Verified (${inspected.sourceFormat}, ${reportCount} reports). Click "Confirm Atomic Restore" below to apply.`
        );
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg === 'PASSWORD_REQUIRED') {
        setPendingRawBackupText(rawText);
        setPendingInspectedBackup(null);
        setBackupStatusMsg(
          isMr
            ? '🔐 ही फाइल पासवर्ड-संरक्षित आहे. Restore Password टाकून पुन्हा तपासा.'
            : '🔐 Password required to decrypt this backup file.'
        );
      } else if (msg === 'INVALID_PASSWORD_OR_CORRUPT' || msg === 'CHECKSUM_MISMATCH') {
        setPendingInspectedBackup(null);
        setBackupStatusMsg(
          isMr
            ? '❌ चुकीचा पासवर्ड किंवा फाइल खराब झाली आहे (Checksum Mismatch).'
            : '❌ Wrong password or corrupted file (Checksum Mismatch).'
        );
      } else {
        setPendingRawBackupText(null);
        setPendingInspectedBackup(null);
        setBackupStatusMsg(`❌ Verification failed: ${msg || 'Invalid backup schema.'}`);
      }
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreOrVerifyFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const rawText = String(ev.target?.result || '');
      void inspectSelectedBackup(rawText, restorePassword);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExecuteAtomicRestore = async () => {
    if (!pendingRawBackupText || !pendingInspectedBackup) return;
    setIsBackupBusy(true);
    try {
      const result = await atomicRestoreFromBackup(pendingRawBackupText, {
        password: restorePassword.trim() || undefined,
      });
      onReportsRestored(getStoredReports());
      onFullDatabaseRefresh?.();
      setBackupHistory(getStoredBackupHistory());
      setDeletedRecords(getStoredDeletedRecords());
      setAuditHistory(getStoredAuditHistory());
      setUsers(getStoredUsers());
      setSignatories(getStoredSignatories());
      setPendingRawBackupText(null);
      setPendingInspectedBackup(null);
      setBackupStatusMsg(
        isMr
          ? `✅ अ‍ॅटॉमिक रिस्टोअर यशस्वी (${result.counts.reports || 0} रिपोर्ट्स, ${result.restoredKeys.length} की)!`
          : `✅ Atomic restore completed (${result.counts.reports || 0} reports, ${result.restoredKeys.length} keys)!`
      );
    } catch (err: any) {
      setBackupStatusMsg(`❌ Restore rolled back cleanly: ${err?.message || 'Error'}`);
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleTogglePinBackup = (id: string) => {
    const next = backupHistory.map((b) => (b.id === id ? { ...b, pinned: !b.pinned } : b));
    setBackupHistory(next);
    saveStoredBackupHistory(next);
  };

  const handleExportBackupHistoryCSV = () => {
    const BOM = '\uFEFF';
    const headers = ['Timestamp', 'User', 'Type', 'Location', 'Security', 'Size(B)', 'Checksum', 'Result', 'Pinned'];
    const rows = backupHistory.map((b) => [
      `"${b.timestamp}"`,
      `"${b.user}"`,
      `"${b.backupType}"`,
      `"${b.location}"`,
      `"${b.securityMode}"`,
      b.sizeBytes,
      `"${b.checksum}"`,
      `"${b.result}"`,
      b.pinned ? 'YES' : 'NO',
    ]);
    const csv = BOM + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PathoLab_Backup_History_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Recycle Bin actions
  const handleRestoreDeleted = (id: string) => {
    const res = restoreFromRecycleBin(id);
    setDeletedRecords(res.remaining);
    onReportsRestored(getStoredReports());
    onFullDatabaseRefresh?.();
  };

  const handlePermanentDelete = (id: string) => {
    setDeletedRecords(permanentDeleteFromRecycleBin(id));
    setConfirmPermDeleteId(null);
  };

  // Signatory CRUD
  const handleAddSignatory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSigName.trim()) return;
    const item: SignatoryMasterItem = {
      id: `sig-${Date.now()}`,
      name: newSigName.trim(),
      role: newSigRole,
      designation: newSigRole,
      qualification: newSigQual.trim() || '-',
      signatureText: newSigName.trim(),
      active: true,
      defaultSelected: false,
    };
    const next = [...signatories, item];
    setSignatories(next);
    saveStoredSignatories(next);
    setNewSigName('');
    setNewSigQual('');
  };

  const handleDeleteSignatory = (id: string) => {
    if (signatories.length <= 1) {
      setPinStatusMsg(
        isMr
          ? '⚠️ रिपोर्टवर सहीसाठी किमान एक Signatory असणे आवश्यक आहे.'
          : '⚠️ At least one signatory must remain in the system.'
      );
      return;
    }
    const next = signatories.filter((s) => s.id !== id);
    setSignatories(next);
    saveStoredSignatories(next);
  };

  const handleSaveUserPin = async (id: string) => {
    const clean = (draftPins[id] || '').trim();
    if (clean.length < 4) {
      setPinStatusMsg(isMr ? '⚠️ PIN किमान ४ अक्षरांचा/अंकांचा असावा.' : '⚠️ PIN must be at least 4 characters.');
      return;
    }
    const { pinHash, pinSalt } = await hashPinPBKDF2(clean);
    const next = users.map((u) => {
      if (u.id !== id) return u;
      const updated: UserAccount = {
        ...u,
        pinHash,
        pinSalt,
        failedAttempts: 0,
        lockedUntil: undefined,
        mustChangePin: clean === '1234' || clean === '0000',
      };
      delete updated.pin;
      return updated;
    });
    setUsers(next);
    saveStoredUsers(next);
    setDraftPins((prev) => ({ ...prev, [id]: '' }));
    setPinStatusMsg(isMr ? '✅ PBKDF2 सुरक्षित PIN जतन झाला!' : '✅ PBKDF2-protected PIN updated!');
  };

  const handleUnlockUser = (id: string) => {
    const next = users.map((u) =>
      u.id === id ? { ...u, failedAttempts: 0, lockedUntil: undefined } : u
    );
    setUsers(next);
    saveStoredUsers(next);
    setPinStatusMsg(isMr ? '🔓 खाते अनलॉक केले.' : '🔓 Account lockout cleared.');
  };

  const handleCreateVersionSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVerId.trim()) return;
    const updated = saveSoftwareVersion({
      versionId: newVerId.trim(),
      label: `PathoLab Pro ${newVerId.trim()}`,
      releasedAt: new Date().toISOString(),
      approvedBy: settings.currentUser || 'Pravin Pawar (Owner)',
      notes: newVerNotes.trim() || 'Snapshot created before changes (Section 23)',
      snapshotCreated: true,
      status: 'Stable',
    });
    setVersions(updated);
    setNewVerNotes('');
  };

  const handleRunV4PilotTests = async () => {
    setIsRunningV4Pilot(true);
    try {
      const res = await runV400ExperimentalTests();
      setV4PilotResults(res);
    } finally {
      setIsRunningV4Pilot(false);
    }
  };

  const handleRestorePreV4Snapshot = () => {
    const res = restorePreV400UpgradeSnapshot(settings.currentUser || 'Owner Rollback');
    setConfirmV4Rollback(false);
    if (res.ok) {
      onReportsRestored(getStoredReports());
      onUpdateSettings(getStoredSettings());
      onFullDatabaseRefresh?.();
      setV4RollbackMessage(
        isMr
          ? `✅ v3.4.0 प्री-अपग्रेड डेटा व्हॉल्ट रिस्टोअर झाला (${res.restoredReports} रिपोर्ट्स, ${res.restoredInvoices} बिले).`
          : `✅ Pre-v4.0.0 Vault restored (${res.restoredReports} reports, ${res.restoredInvoices} bills).`
      );
    } else {
      setV4RollbackMessage(
        isMr
          ? '⚠️ प्री-अपग्रेड स्नॅपशॉट उपलब्ध नाही किंवा Checksum जुळला नाही.'
          : '⚠️ Pre-v4.0.0 snapshot unavailable or checksum mismatch.'
      );
    }
  };

  const handleRestorePreV41Snapshot = () => {
    const res = restorePreV410UpgradeSnapshot(settings.currentUser || 'Owner Rollback');
    setConfirmV41Rollback(false);
    if (res.ok) {
      onReportsRestored(getStoredReports());
      onUpdateSettings(getStoredSettings());
      onFullDatabaseRefresh?.();
      setV4RollbackMessage(
        isMr
          ? `✅ v4.0.0 प्री-अपग्रेड डेटा व्हॉल्ट रिस्टोअर झाला (${res.restoredReports} रिपोर्ट्स, ${res.restoredInvoices} बिले).`
          : `✅ Pre-v4.1.0 (v4.0.0) Vault restored (${res.restoredReports} reports, ${res.restoredInvoices} bills).`
      );
    } else {
      setV4RollbackMessage(
        isMr
          ? '⚠️ v4.0.0 स्नॅपशॉट उपलब्ध नाही किंवा Checksum जुळला नाही.'
          : '⚠️ Pre-v4.1.0 snapshot unavailable or checksum mismatch.'
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-6xl rounded-2xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 rounded-xl">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight">
                {isMr
                  ? 'सिस्टीम गव्हर्नन्स, बॅकअप, सुरक्षा व SRD पडताळणी केंद्र'
                  : 'System Governance, Backup, Security & SRD Verification Center'}
              </h2>
              <p className="text-[11px] text-slate-300">
                {isMr
                  ? `स्टोरेज वापर: ${storageStats.percentUsed}% (${storageStats.usedKB} KB) • रिपोर्ट्स: ${reports.length}`
                  : `Storage Usage: ${storageStats.percentUsed}% (${storageStats.usedKB} KB) • Reports: ${reports.length}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white rounded-lg transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex flex-wrap gap-1.5 shrink-0 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'backup' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{isMr ? '१. बॅकअप व रिस्टोअर (Sec 15)' : '1. Backup & Restore (Sec 15)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recycle')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'recycle' ? 'bg-amber-600 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              {isMr ? `२. रिसायकल बिन (${deletedRecords.length}) व ऑडिट` : `2. Recycle Bin (${deletedRecords.length}) & Audit`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'security' ? 'bg-sky-600 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{isMr ? '३. सुरक्षा, सही व फ्युचर टॉगल्स' : '3. Security, Signatories & Toggles'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('verification')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer ${
              activeTab === 'verification' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            <PlayCircle className="w-3.5 h-3.5" />
            <span>{isMr ? '४. व्हर्जन, मॅट्रिक्स व गणित टेस्ट (Sec 28)' : '4. Versions & Sec 28 Math Suite'}</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* TAB 1: BACKUP & RESTORE (Section 15) */}
          {activeTab === 'backup' && (
            <div className="space-y-4">
              {backupStatusMsg && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 text-indigo-950 rounded-xl font-bold">
                  {backupStatusMsg}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Create Backup */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-indigo-600" />
                    <span>{isMr ? 'नवीन बॅकअप तयार करा (Section 15.1–15.4)' : 'Create Verified Backup (Section 15.1–15.4)'}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600">{isMr ? 'बॅकअप प्रकार:' : 'Backup Type:'}</label>
                      <select
                        value={backupType}
                        onChange={(e) => setBackupType(e.target.value as any)}
                        className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                      >
                        <option value="Full">Full Backup (संपूर्ण)</option>
                        <option value="Incremental">Incremental</option>
                        <option value="Differential">Differential</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600">{isMr ? 'ठिकाण (Location):' : 'Target Location:'}</label>
                      <select
                        value={backupLocation}
                        onChange={(e) => setBackupLocation(e.target.value as any)}
                        className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                      >
                        <option value="Computer">Computer Downloads</option>
                        <option value="Pen Drive">Pen Drive (USB)</option>
                        <option value="External HDD">External Hard Disk</option>
                        <option value="Google Drive / Cloud">Google Drive / Cloud</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600">{isMr ? 'सुरक्षा पद्धत:' : 'Security Mode:'}</label>
                      <select
                        value={securityMode}
                        onChange={(e) => setSecurityMode(e.target.value as any)}
                        className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                      >
                        <option value="Plain">Plain JSON</option>
                        <option value="Password Protected">Password Protected</option>
                        <option value="Encrypted">Encrypted Envelope</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600">{isMr ? 'ऑटो वेळापत्रक (15.3):' : 'Auto-Schedule:'}</label>
                      <select
                        value={settings.backupSchedule || 'Daily'}
                        onChange={(e) => onUpdateSettings({ ...settings, backupSchedule: e.target.value as any })}
                        className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold"
                      >
                        <option value="Daily">Daily Auto-Backup</option>
                        <option value="Weekly">Weekly</option>
                        <option value="Monthly">Monthly</option>
                        <option value="Custom">Custom Manual</option>
                      </select>
                    </div>
                  </div>

                  {securityMode !== 'Plain' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600">
                        {isMr ? 'बॅकअप एन्क्रिप्शन पासवर्ड * (AES-256-GCM):' : 'Encryption Password * (AES-256-GCM):'}
                      </label>
                      <input
                        type="password"
                        value={backupPassword}
                        onChange={(e) => setBackupPassword(e.target.value)}
                        placeholder="Enter strong password (min 4 chars)..."
                        className="w-full mt-0.5 px-2.5 py-1.5 bg-white border border-indigo-300 rounded-lg"
                      />
                      <p className="text-[10px] font-semibold text-amber-800">
                        {isMr
                          ? '⚠️ पासवर्ड विसरल्यास एन्क्रिप्टेड बॅकअप रिकव्हर करता येणार नाही.'
                          : '⚠️ Lost passwords cannot decrypt AES-256-GCM backups.'}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isBackupBusy}
                    onClick={() => void handleCreateBackup()}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer"
                  >
                    {isMr ? 'बॅकअप v2.0 डाऊनलोड करा व लॉग जतन करा' : 'Generate Backup v2.0 & Record Checksum'}
                  </button>
                </div>

                {/* Isolated Restore & Verification Test (15.5) */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-emerald-600" />
                    <span>{isMr ? 'बॅकअप तपासणी व अ‍ॅटॉमिक रिस्टोअर (Schema v2.0)' : 'Isolated Verification & Atomic Restore'}</span>
                  </div>

                  <p className="text-[11px] text-slate-600">
                    {isMr
                      ? 'प्रत्यक्ष डेटा बदलण्यापूर्वी SHA-256 Checksum, रुग्ण संख्या व आर्थिक बेरीज तपासली जाते; अपयश आल्यास Automatic Rollback होते.'
                      : 'Verifies SHA-256 checksum, decryption, counts & ₹ totals in memory with automatic rollback protection.'}
                  </p>

                  <label className="flex items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dryRunVerifyOnly}
                      onChange={(e) => setDryRunVerifyOnly(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded"
                    />
                    <span className="font-bold text-slate-800">
                      {isMr
                        ? 'Isolated Verification Test Only (मूळ डेटा बदलू नका)'
                        : 'Isolated Verification Test Only (Dry-Run Verify)'}
                    </span>
                  </label>

                  <div>
                    <label className="text-[11px] font-bold text-slate-600">
                      {isMr ? 'फाईल पासवर्ड (लागू असल्यास):' : 'Decryption Password (if encrypted):'}
                    </label>
                    <div className="flex gap-1.5 mt-0.5">
                      <input
                        type="password"
                        value={restorePassword}
                        onChange={(e) => setRestorePassword(e.target.value)}
                        placeholder="Leave blank for Plain JSON..."
                        className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg"
                      />
                      {pendingRawBackupText && !pendingInspectedBackup && (
                        <button
                          type="button"
                          disabled={isBackupBusy}
                          onClick={() => void inspectSelectedBackup(pendingRawBackupText, restorePassword)}
                          className="px-2.5 py-1.5 bg-indigo-600 text-white rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          {isMr ? 'तपासा' : 'Decrypt'}
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="flex items-center justify-center gap-2 w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{dryRunVerifyOnly ? (isMr ? 'फाइल निवडा व तपासा (Verify)' : 'Select File & Verify Integrity') : (isMr ? 'फाइल निवडा व प्रीव्ह्यू पहा' : 'Select File & Preview Restore')}</span>
                    <input type="file" accept=".json" onChange={handleRestoreOrVerifyFile} className="hidden" />
                  </label>

                  {pendingInspectedBackup && !dryRunVerifyOnly && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg space-y-2 text-[11px]">
                      <div className="font-black text-amber-950">
                        {pendingInspectedBackup.sourceFormat} • Reports: {pendingInspectedBackup.manifest.meta.counts.reports || 0} • Net: ₹{pendingInspectedBackup.manifest.meta.financialSums.totalReportNet}
                      </div>
                      {pendingInspectedBackup.warnings.map((w, i) => (
                        <div key={i} className="text-amber-900 font-semibold">• {w}</div>
                      ))}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBackupBusy}
                          onClick={() => void handleExecuteAtomicRestore()}
                          className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded-lg font-bold cursor-pointer"
                        >
                          {isMr ? 'पुष्टी करा व अ‍ॅटॉमिक रिस्टोअर करा' : 'Confirm Atomic Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingRawBackupText(null);
                            setPendingInspectedBackup(null);
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-bold cursor-pointer"
                        >
                          {isMr ? 'रद्द' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Backup History Log (15.6) */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 flex items-center justify-between">
                  <span className="font-black text-slate-800">
                    {isMr ? `बॅकअप इतिहास व पिन केलेले बॅकअप्स (${backupHistory.length})` : `Backup History & Pinned Snapshots (${backupHistory.length})`}
                  </span>
                  <button
                    type="button"
                    onClick={handleExportBackupHistoryCSV}
                    className="flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg font-bold text-[11px] cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{isMr ? 'इतिहास CSV एक्सपोर्ट' : 'Export History CSV'}</span>
                  </button>
                </div>

                {backupHistory.length === 0 ? (
                  <div className="p-5 text-center text-slate-400">
                    {isMr ? 'अजून कोणतीही मॅन्युअल बॅकअप नोंद नाही.' : 'No backup history entries yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-56">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="py-1.5 px-2.5">Time / User</th>
                          <th className="py-1.5 px-2.5">Type / Location</th>
                          <th className="py-1.5 px-2.5">Security</th>
                          <th className="py-1.5 px-2.5">Checksum / Size</th>
                          <th className="py-1.5 px-2.5 text-center">Pin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {backupHistory.map((b) => (
                          <tr key={b.id} className={b.pinned ? 'bg-amber-50/50' : ''}>
                            <td className="py-1.5 px-2.5">
                              <div className="font-mono font-bold text-slate-800">{new Date(b.timestamp).toLocaleString()}</div>
                              <div className="text-[10px] text-slate-500">{b.user}</div>
                            </td>
                            <td className="py-1.5 px-2.5">
                              <span className="font-bold">{b.backupType}</span> • {b.location}
                            </td>
                            <td className="py-1.5 px-2.5 font-semibold text-indigo-700">{b.securityMode}</td>
                            <td className="py-1.5 px-2.5 font-mono">
                              {b.checksum} ({Math.round(b.sizeBytes / 1024)} KB)
                            </td>
                            <td className="py-1.5 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleTogglePinBackup(b.id)}
                                className={`p-1 rounded cursor-pointer ${b.pinned ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-500'}`}
                                title="Pin to protect from pruning"
                              >
                                <Pin className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: 90-DAY RECYCLE BIN & AUDIT UNDO (Section 16.3 - 16.4) */}
          {activeTab === 'recycle' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 90-day Recycle Bin */}
              <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="bg-amber-50 border-b border-amber-200 px-3 py-2 flex items-center justify-between">
                  <span className="font-black text-amber-950">
                    {isMr ? '९०-दिवस रिसायकल बिन (Soft-Deleted Records)' : '90-Day Recycle Bin'}
                  </span>
                  <span className="text-[10px] font-bold text-amber-800">{deletedRecords.length} items</span>
                </div>
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto p-2 space-y-1.5">
                  {deletedRecords.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">
                      {isMr ? 'रिसायकल बिन रिकामा आहे.' : 'Recycle Bin is empty.'}
                    </div>
                  ) : (
                    deletedRecords.map((item) => (
                      <div key={item.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">{item.title}</div>
                          <div className="text-[11px] text-slate-600">{item.summary}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            Deleted {new Date(item.deletedAt).toLocaleDateString()} by {item.deletedBy}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRestoreDeleted(item.id)}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{isMr ? 'परत आणा' : 'Restore'}</span>
                          </button>
                          {confirmPermDeleteId === item.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handlePermanentDelete(item.id)}
                                className="px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded font-bold text-[10px] cursor-pointer"
                              >
                                {isMr ? 'कायम हटवा' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmPermDeleteId(null)}
                                className="px-1.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded font-bold text-[10px] cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmPermDeleteId(item.id)}
                              className="p-1 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded cursor-pointer"
                              title="Permanent Delete (Owner)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Edit History & Undo + Hash-Chain Verifier */}
              <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-slate-900">
                    {isMr ? 'ऑडिट एडिट इतिहास व Hash-Chain पडताळणी' : 'Audit Trail & Hash-Chain Integrity'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-slate-600">{auditHistory.length} entries</span>
                    <button
                      type="button"
                      onClick={() => setAuditIntegrityResult(verifyAuditChainIntegrity())}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold text-[10px] cursor-pointer"
                    >
                      {isMr ? 'साखळी अखंडता तपासा' : 'Verify Chain'}
                    </button>
                  </div>
                </div>
                {auditIntegrityResult && (
                  <div
                    className={`px-3 py-1.5 text-[11px] font-bold border-b ${
                      auditIntegrityResult.valid
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    {auditIntegrityResult.valid
                      ? `✅ SHA-256 Audit Chain INTACT (${auditIntegrityResult.total} entries verified)`
                      : `❌ Audit Chain Tampering Detected at entry: ${auditIntegrityResult.brokenAtId || 'unknown'}`}
                  </div>
                )}
                <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto p-2 space-y-1.5">
                  {auditHistory.length === 0 ? (
                    <div className="p-6 text-center text-slate-400">
                      {isMr ? 'कोणताही एडिट ऑडिट उपलब्ध नाही.' : 'No audit edits logged yet.'}
                    </div>
                  ) : (
                    auditHistory.map((aud) => (
                      <div key={aud.id} className="p-2 bg-white border border-slate-200 rounded-lg flex items-start justify-between gap-2 text-[11px]">
                        <div>
                          <div className="font-bold text-slate-900">
                            {aud.entityType} #{aud.entityId} — {aud.field}
                          </div>
                          <div className="text-slate-600">
                            Old: <span className="line-through text-rose-600">{aud.oldValue}</span> → New:{' '}
                            <span className="font-bold text-emerald-700">{aud.newValue}</span>
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {new Date(aud.editedAt).toLocaleString()} • {aud.editedBy} {aud.reason ? `• ${aud.reason}` : ''}
                          </div>
                        </div>
                        {aud.restored ? (
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-bold text-[10px]">
                            Undone
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAuditHistory(markAuditRestored(aud.id))}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-bold text-[10px] cursor-pointer shrink-0"
                          >
                            Mark Undone
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SECURITY, SIGNATORIES, BRANCH & FUTURE FEATURE TOGGLES */}
          {activeTab === 'security' && (
            <div className="space-y-4">
              {/* Row 1: Signatory Master (19) & RBAC Users (18) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Signatory Master */}
                <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-slate-50/70">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <PenTool className="w-4 h-4 text-sky-600" />
                    <span>{isMr ? 'सही मास्टर (Signatory Master - Sec 19)' : 'Signatory Master (Sec 19)'}</span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {signatories.map((s) => (
                      <div key={s.id} className="bg-white border border-slate-200 p-2 rounded-lg flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900">{s.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {s.role} • {s.qualification}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSignatory(s.id)}
                          disabled={signatories.length <= 1}
                          title={signatories.length <= 1 ? (isMr ? 'किमान एक सही आवश्यक' : 'Minimum 1 signatory required') : undefined}
                          className="p-1 text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleAddSignatory} className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1 border-t border-slate-200">
                    <input
                      type="text"
                      required
                      value={newSigName}
                      onChange={(e) => setNewSigName(e.target.value)}
                      placeholder={isMr ? 'डॉक्टर / तंत्रज्ञ नाव...' : 'Signatory name...'}
                      className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                    />
                    <select
                      value={newSigRole}
                      onChange={(e) => setNewSigRole(e.target.value as any)}
                      className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px] font-bold"
                    >
                      <option value="Pathologist">Pathologist</option>
                      <option value="Lab Technician">Lab Technician</option>
                      <option value="Consultant">Consultant</option>
                      <option value="Director">Director</option>
                    </select>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={newSigQual}
                        onChange={(e) => setNewSigQual(e.target.value)}
                        placeholder="MD / DMLT"
                        className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-[11px]"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </form>
                </div>

                {/* Multi-User & PIN Roles (Section 18) */}
                <div className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-slate-50/70">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-900 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-indigo-600" />
                      <span>{isMr ? 'मल्टी-युजर भूमिका व पिन लॉक (Sec 18)' : 'Multi-User Roles & PIN Lock (Sec 18)'}</span>
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.enableLoginLock)}
                        onChange={(e) => onUpdateSettings({ ...settings, enableLoginLock: e.target.checked })}
                      />
                      <span>PIN Lock</span>
                    </label>
                  </div>
                  <div className="space-y-1.5">
                    {users.map((u) => {
                      const isLockedOut = Boolean(u.lockedUntil && new Date(u.lockedUntil).getTime() > Date.now());
                      return (
                        <div key={u.id} className="bg-white border border-slate-200 p-2 rounded-lg flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{u.fullName}</span>
                              <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 rounded">{u.role}</span>
                              {u.pinHash && (
                                <span className="text-[10px] px-1.5 py-0.5 bg-emerald-50 text-emerald-700 rounded">PBKDF2</span>
                              )}
                              {isLockedOut && (
                                <span className="text-[10px] px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded font-bold">LOCKED</span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {u.permissions.canApproveBadDebt ? 'Full Financial & Admin Rights' : 'Standard Lab Entry Rights'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {isLockedOut && (
                              <button
                                type="button"
                                onClick={() => handleUnlockUser(u.id)}
                                className="px-2 py-1 bg-amber-600 text-white rounded text-[10px] font-bold cursor-pointer"
                              >
                                Unlock
                              </button>
                            )}
                            <input
                              type="password"
                              maxLength={12}
                              value={draftPins[u.id] || ''}
                              onChange={(e) => setDraftPins((prev) => ({ ...prev, [u.id]: e.target.value }))}
                              placeholder="New PIN..."
                              className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-center text-[11px] font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveUserPin(u.id)}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold cursor-pointer"
                            >
                              Set PIN
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {pinStatusMsg && (
                    <div className="text-[11px] font-bold text-indigo-800 bg-indigo-50 px-2.5 py-1.5 rounded-lg border border-indigo-200">
                      {pinStatusMsg}
                    </div>
                  )}

                  {/* Quarantined Corrupt Storage Keys Inspector */}
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 text-[11px]">
                        {isMr ? `क्वारंटाईन केलेले खराब स्टोरेज की (${quarantinedKeys.length})` : `Quarantined Corrupt Storage Keys (${quarantinedKeys.length})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuarantinedKeys(getQuarantinedKeys())}
                        className="text-[10px] font-bold text-indigo-700 underline cursor-pointer"
                      >
                        Refresh
                      </button>
                    </div>
                    {quarantinedKeys.length === 0 ? (
                      <div className="text-[10px] text-emerald-700 font-semibold">
                        ✓ {isMr ? 'कोणत्याही स्टोरेज की खराब नाहीत.' : 'No corrupted storage keys detected.'}
                      </div>
                    ) : (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {quarantinedKeys.map((q) => (
                          <div key={q.quarantineKey} className="p-1.5 bg-amber-50 border border-amber-200 rounded text-[10px] font-mono">
                            <div className="font-bold text-amber-950">{q.originalKey}</div>
                            <div className="text-amber-800">{q.error} • {new Date(q.quarantinedAt).toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Row 2: Active Rules + Branch Readiness (20) + Section 10.8 & 24 Future Configurable Features */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-3 space-y-2 bg-white">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>{isMr ? 'बिलिंग, रिपोर्ट व शाखा नियम (Sec 10.1, 11.8, 19, 20)' : 'Operational & Branch Controls'}</span>
                  </div>

                  <label className="flex items-center justify-between p-2 bg-slate-50 rounded-lg cursor-pointer">
                    <span className="font-semibold text-slate-800">
                      {isMr ? 'पेमेंट बाकी असल्यास रिपोर्ट प्रिंट Hold करा (Sec 11.8)' : 'Hold Report Print if Payment Unpaid (Sec 11.8)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={settings.requirePaymentBeforePrint !== false}
                      onChange={(e) => onUpdateSettings({ ...settings, requirePaymentBeforePrint: e.target.checked })}
                      className="w-4 h-4 text-sky-600 rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2 bg-slate-50 rounded-lg cursor-pointer">
                    <span className="font-semibold text-slate-800">
                      {isMr ? 'बिलावर डॉक्टरचे नाव लपवा (Hide Doctor on Bill - 10.1)' : 'Hide Doctor Name on Bill (Sec 10.1)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.hideDoctorOnBill)}
                      onChange={(e) => onUpdateSettings({ ...settings, hideDoctorOnBill: e.target.checked })}
                      className="w-4 h-4 text-sky-600 rounded"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2 bg-slate-50 rounded-lg cursor-pointer">
                    <span className="font-semibold text-slate-800">
                      {isMr ? 'रिपोर्टवर सहीसाठी कोरी जागा सोडा (Sec 19)' : 'Leave Blank Signature Space on Report (Sec 19)'}
                    </span>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.leaveBlankSignatureSpace)}
                      onChange={(e) => onUpdateSettings({ ...settings, leaveBlankSignatureSpace: e.target.checked })}
                      className="w-4 h-4 text-sky-600 rounded"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500">Tenant Namespace (PART 1.6)</label>
                      <input
                        type="text"
                        value={settings.tenantId || getActiveTenantId()}
                        onChange={(e) => {
                          const v = e.target.value || 'default';
                          setActiveTenantId(v);
                          onUpdateSettings({ ...settings, tenantId: v });
                        }}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-[11px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500">Branch ID (Sec 20)</label>
                      <input
                        type="text"
                        value={settings.branchId || 'MAIN-01'}
                        onChange={(e) => onUpdateSettings({ ...settings, branchId: e.target.value })}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-[11px] font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500">Reprint Fee ₹ (PART 7.4)</label>
                      <input
                        type="number"
                        min={0}
                        value={settings.reprintFeeAmount ?? 0}
                        onChange={(e) => onUpdateSettings({ ...settings, reprintFeeAmount: Math.max(0, Number(e.target.value) || 0) })}
                        className="w-full px-2 py-1 bg-slate-50 border border-slate-300 rounded text-[11px] font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 10.8 & 24 Future Configurable Features (ALL OFF BY DEFAULT) */}
                <div className="border border-slate-200 rounded-xl p-3 space-y-2 bg-white">
                  <div className="font-black text-slate-900">
                    {isMr
                      ? 'ऐच्छिक भविष्यकालीन सुविधा (Sec 10.8 & 24 — डीफॉल्ट बंद)'
                      : 'Optional Future Toggles (Sec 10.8 & 24 — OFF by Default)'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {[
                      { key: 'enableGst', label: isMr ? 'GST बिलिंग (Sec 10.8)' : 'Enable GST (10.8)' },
                      { key: 'enableBarcodeLabels', label: isMr ? 'बारकोड / QR लेबल' : 'Barcode / QR Sample Labels' },
                      { key: 'enableCollectorCommission', label: isMr ? 'कलेक्टर कमिशन' : 'Collector Commission' },
                      { key: 'enableExpiryTracking', label: isMr ? 'एक्स्पायरी ट्रॅकिंग' : 'Reagent Expiry Tracking' },
                      { key: 'enablePatientPortal', label: isMr ? 'पेशंट पोर्टल' : 'Patient Portal Readiness' },
                      { key: 'enableAutoReportDelivery', label: isMr ? 'ऑटो रिपोर्ट डिलिव्हरी' : 'Auto Report Delivery' },
                    ].map((t) => (
                      <label key={t.key} className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
                        <span className="font-semibold text-slate-800">{t.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean((settings as any)[t.key])}
                          onChange={(e) =>
                            onUpdateSettings({ ...settings, [t.key]: e.target.checked } as LabSettings)
                          }
                          className="w-4 h-4 text-indigo-600 rounded"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: SOFTWARE VERSION CONTROL, TRACEABILITY MATRIX & SECTION 28 MATH TESTS */}
          {activeTab === 'verification' && (
            <div className="space-y-4">
              {/* Section 28 Live Financial Verification Suite */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-emerald-950 text-sm">
                      {isMr
                        ? 'PART 20.2: स्वयंचलित आर्थिक गणित पडताळणी टेस्ट्स (Tests 1 ते 10)'
                        : 'PART 20.2: Automated Financial Math Verification Suite (Tests 1–10)'}
                    </h3>
                    <p className="text-[11px] text-emerald-800">
                      {isMr
                        ? 'कमिशन, कपात, आउटसोर्स, अंशतः पेमेंट, डॉक्टर कलेक्शन, रिसीव्हेबल, अतिरिक्त रक्कम, बॅड डेट, बिल दुरुस्ती व रिफंड तपासा.'
                        : 'Verify Commission, Deductions, Outsource, Partial Pay, Doctor Collection, Receivable, Overpayment, Bad Debt, Bill Edit & Refund.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMathResults(runSection28FinancialTests())}
                    className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black text-xs shadow-sm cursor-pointer"
                  >
                    <PlayCircle className="w-4 h-4" />
                    <span>{isMr ? '१० गणित चाचण्या चालवा (Tests 1–10)' : 'Run Tests 1–10'}</span>
                  </button>
                </div>

                {mathResults && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {mathResults.map((res) => (
                      <div
                        key={res.testId}
                        className={`p-2.5 rounded-xl border text-[11px] ${
                          res.passed ? 'bg-white border-emerald-300' : 'bg-rose-50 border-rose-300'
                        }`}
                      >
                        <div className="flex items-center justify-between font-black">
                          <span className="text-slate-900">
                            {res.testId}: {isMr ? res.titleMr : res.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              res.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {res.passed ? 'PASS ✓' : 'FAIL ✕'}
                          </span>
                        </div>
                        <div className="text-slate-500 mt-1">Expected: {res.expectedSummary}</div>
                        <div className="font-mono font-bold text-slate-800">Actual: {res.actualSummary}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* v4.0.0 Experimental Pilot Verification Suite & v3.4.0 Snapshot Rollback */}
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-indigo-950 text-sm">
                      {isMr
                        ? 'PathoLab Pro v4.0.0 प्रायोगिक चाचणी व v3.4.0 स्नॅपशॉट संरक्षण'
                        : 'PathoLab Pro v4.0.0 Pilot Verification Suite & v3.4.0 Snapshot Vault'}
                    </h3>
                    <p className="text-[11px] text-indigo-800">
                      {isMr
                        ? 'Word (.docx), pdf-lib PDF, Option A Lazy फोल्डर मार्ग, जुना Range Snapshot नियम आणि Test Master सिंक तपासा.'
                        : 'Tests Word (.docx), pdf-lib PDF, Option A Lazy Year/Month/Date paths, legacy range protection & Test Master sync.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isRunningV4Pilot}
                      onClick={() => void handleRunV4PilotTests()}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl font-black text-xs shadow-sm cursor-pointer"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>
                        {isRunningV4Pilot
                          ? isMr
                            ? 'तपासणी सुरू...'
                            : 'Running...'
                          : isMr
                          ? 'v4.0.0 प्रायोगिक टेस्ट चालवा'
                          : 'Run v4.0.0 Pilot Tests'}
                      </span>
                    </button>

                    {preV41Snapshot && !confirmV41Rollback && (
                      <button
                        type="button"
                        onClick={() => setConfirmV41Rollback(true)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-xl font-black text-xs cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isMr ? 'v4.0.0 डेटावर परत जा' : 'Restore v4.0.0 Vault'}</span>
                      </button>
                    )}

                    {confirmV41Rollback && (
                      <div className="flex items-center gap-1.5 bg-emerald-100 border border-emerald-400 px-2.5 py-1 rounded-xl">
                        <button
                          type="button"
                          onClick={handleRestorePreV41Snapshot}
                          className="px-2.5 py-1 bg-emerald-700 text-white rounded-lg font-black text-[11px] cursor-pointer"
                        >
                          {isMr ? 'v4.0.0 पुष्टी (Restore)' : 'Confirm v4.0.0'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmV41Rollback(false)}
                          className="px-2 py-1 bg-white text-slate-700 rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          {isMr ? 'रद्द' : 'Cancel'}
                        </button>
                      </div>
                    )}

                    {preV4Snapshot && !confirmV4Rollback && (
                      <button
                        type="button"
                        onClick={() => setConfirmV4Rollback(true)}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-amber-50 text-amber-900 border border-amber-300 rounded-xl font-black text-xs cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isMr ? 'v3.4.0 डेटावर परत जा' : 'Restore v3.4.0 Vault'}</span>
                      </button>
                    )}

                    {confirmV4Rollback && (
                      <div className="flex items-center gap-1.5 bg-amber-100 border border-amber-400 px-2.5 py-1 rounded-xl">
                        <button
                          type="button"
                          onClick={handleRestorePreV4Snapshot}
                          className="px-2.5 py-1 bg-amber-700 text-white rounded-lg font-black text-[11px] cursor-pointer"
                        >
                          {isMr ? 'पुष्टी करा (Restore)' : 'Confirm Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmV4Rollback(false)}
                          className="px-2 py-1 bg-white text-slate-700 rounded-lg font-bold text-[11px] cursor-pointer"
                        >
                          {isMr ? 'रद्द' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {preV41Snapshot && (
                  <div className="p-2.5 bg-white border border-emerald-200 rounded-lg text-[11px] text-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-800">
                      🛡️ {isMr ? 'v4.0.0 प्री-अपग्रेड व्हॉल्ट सुरक्षित (v4.1.0-Pilot पूर्वी):' : 'Pre-v4.1.0 (v4.0.0) Vault Preserved:'}{' '}
                      {preV41Snapshot.reportsCount} Reports • {preV41Snapshot.invoicesCount} Bills • {preV41Snapshot.testsCount} Tests
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      Captured: {new Date(preV41Snapshot.capturedAt).toLocaleString()} • Checksum: {preV41Snapshot.checksum.slice(0, 14)}...
                    </span>
                  </div>
                )}

                {preV4Snapshot && (
                  <div className="p-2.5 bg-white border border-indigo-200 rounded-lg text-[11px] text-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-indigo-800">
                      🛡️ {isMr ? 'v3.4.0 प्री-अपग्रेड व्हॉल्ट सुरक्षित:' : 'Pre-v4.0.0 Vault Preserved:'}{' '}
                      {preV4Snapshot.reportsCount} Reports • {preV4Snapshot.invoicesCount} Bills • {preV4Snapshot.testsCount} Tests
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      Captured: {new Date(preV4Snapshot.capturedAt).toLocaleString()} • Checksum: {preV4Snapshot.checksum.slice(0, 14)}...
                    </span>
                  </div>
                )}

                {v4RollbackMessage && (
                  <div className="p-2 bg-emerald-100 border border-emerald-300 rounded-lg text-[11px] font-bold text-emerald-950">
                    {v4RollbackMessage}
                  </div>
                )}

                {v4PilotResults && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {v4PilotResults.map((res) => (
                      <div
                        key={res.testId}
                        className={`p-2.5 rounded-xl border text-[11px] ${
                          res.passed ? 'bg-white border-emerald-300' : 'bg-rose-50 border-rose-300'
                        }`}
                      >
                        <div className="flex items-center justify-between font-black">
                          <span className="text-slate-900">
                            {res.testId}: {isMr ? res.titleMr : res.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              res.passed ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-600 text-white'
                            }`}
                          >
                            {res.passed ? 'PASS ✓' : 'FAIL ✕'}
                          </span>
                        </div>
                        <div className="text-slate-500 mt-1">Expected: {res.expectedSummary}</div>
                        <div className="font-mono font-bold text-slate-800">Actual: {res.actualSummary}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 23 Software Version Control */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-3 space-y-2.5">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-indigo-600" />
                    <span>{isMr ? 'सॉफ्टवेअर व्हर्जन इतिहास (Section 23)' : 'Software Version Control (Sec 23)'}</span>
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {versions.map((v) => (
                      <div key={v.versionId} className="p-2 bg-slate-50 border border-slate-200 rounded-lg">
                        <div className="flex items-center justify-between font-bold">
                          <span className="text-indigo-800">{v.label}</span>
                          <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px]">
                            {v.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{v.notes}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {v.approvedBy} • {new Date(v.releasedAt).toLocaleDateString()}
                        </div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleCreateVersionSnapshot} className="flex gap-1.5 pt-1 border-t border-slate-200">
                    <input
                      type="text"
                      value={newVerId}
                      onChange={(e) => setNewVerId(e.target.value)}
                      placeholder="v2.9.1"
                      className="w-24 px-2 py-1 bg-white border border-slate-300 rounded text-[11px] font-mono font-bold"
                    />
                    <input
                      type="text"
                      value={newVerNotes}
                      onChange={(e) => setNewVerNotes(e.target.value)}
                      placeholder={isMr ? 'बदलाची नोंद (Release Notes)...' : 'Release snapshot notes...'}
                      className="flex-1 px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold text-[11px] cursor-pointer"
                    >
                      Save Version
                    </button>
                  </form>
                </div>

                {/* PART 20.1 Complete Traceability Matrix */}
                <div className="border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                  <div className="bg-slate-100 px-3 py-2 font-black text-slate-900">
                    {isMr ? 'PART 20.1: पूर्ण मास्टर SRD (PART 1–20) ट्रेसिबिलिटी मॅट्रिक्स' : 'PART 20.1: Master SRD (PART 1–20) Traceability Matrix'}
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                    {SRD_TRACEABILITY_MATRIX.map((row) => (
                      <div key={row.section} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-black text-indigo-700 mr-1.5">§{row.section}</span>
                          <span className="font-semibold text-slate-800">{row.title}</span>
                          <div className="text-[10px] text-slate-400 font-mono">{row.implementation}</div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] shrink-0 ${
                            row.status === 'Done'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {row.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
