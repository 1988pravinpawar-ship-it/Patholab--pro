import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { APP_VERSION } from './utils/appVersion';
import { StorageHealthBanner } from './components/StorageHealthBanner';
import {
  PatientInfo,
  TestResultValue,
  BillingDetails,
  PatientLabReport,
  LabSettings,
  TestParameter,
  ProfilePackage,
  DoctorProfile,
  ExpenseEntry,
  ReagentItem,
  ScreenLayoutPreferences,
  UiFontSizeMode,
} from './types/pathology';
import {
  getStoredSettings,
  saveSettings,
  getStoredTests,
  saveTests,
  resetTestsToDefault,
  getStoredReports,
  saveReports,
  saveSingleReport,
  deleteReport,
  getNextSequentialPatientId,
  getNextSequentialUhid,
  isPidUsedInSameYear,
  isUhidUsedSinceReset,
  getTodayLocalIsoDate,
  getStoredLanguage,
  saveStoredLanguage,
  checkAndRunDailyAutoBackup,
  executeDailyBackup,
  getStoredProfiles,
  saveStoredProfiles,
  resetProfilesToDefault,
  getStoredExpenses,
  saveStoredExpenses,
  getStoredInventory,
  saveStoredInventory,
  getStoredDoctorProfiles,
  getStoredDoctors,
  addDoctorProfileRecord,
  updateDoctorProfileRecord,
  deleteDoctorProfileRecord,
  isDoctorNameSelf,
  doesDoctorNameMatch,
  isInventoryItemLowOrOut,
  logAuditEdit,
  hydrateFromShadowVault,
  DEFAULT_SCREEN_LAYOUTS,
  isAdminRole,
  getEffectiveTheme,
  saveUserTheme,
  getEffectiveUiFontSize,
  saveUserUiFontSize,
  getEffectiveScreenLayouts,
  saveUserScreenLayouts,
  saveDraftSession,
  loadDraftSession,
  clearDraftSession,
  getQuarantinedKeys,
  recoverInterruptedRestoreIfNeeded,
  ensurePreV400UpgradeSnapshot,
  ensurePreV410UpgradeSnapshot,
  markDefaultTestDeleted,
  syncInvoiceFromReport,
} from './utils/storage';
import { formatNumericUhid, isSamePersonPatient } from './utils/uhidHelper';
import {
  ALLOWED_SCREEN_SCALES,
  WorkspaceExperienceMode,
  ScreenWidthPreset,
  loadWorkspacePreferences,
  saveWorkspacePreferences,
  resolveWorkspaceScreenKey,
  getEffectiveScreenPreference,
  getScreenWidthContainerClass,
} from './utils/workspacePreferences';
import { autoArchivePatientDocuments, checkAndRunDailyAutoPdfSave } from './utils/documentArchive';
import {
  computeBilling,
  calculateReportTotals,
  distributePackageAmount,
  autoComputeMedicalRatios,
  parsePatientAgeYears,
  evaluateResultStatus,
} from './utils/calculator';
import { parseRangeBounds } from './utils/numberFormat';
import { localizeSettingsForLanguage } from './utils/englishText';
import { saveCustomDisplayTestName } from './utils/testDisplay';
import { RangeSyncPayload } from './components/InlineRefRangeEditor';
import {
  getParameterFieldType,
  getParameterDropdownOptions,
  autoCalculateCbcEosinophils,
  validateCbcDifferentialCount,
} from './utils/fieldTypes';
import { getCbcCanonicalRank, expandBilirubinTestIds, ensureBilirubinSerialOrder } from './utils/cbcOrder';
import { normalizeLiveInput } from './utils/textFormatting';
import { Header } from './components/Header';
import { PatientForm } from './components/PatientForm';
import { ResultEntryTable } from './components/ResultEntryTable';
import { BillingCalculator } from './components/BillingCalculator';
import type { PatientHistoryStatusFilter } from './components/PatientHistory';
import type { GovernanceTabId } from './components/SystemGovernanceModal';
import type { SubWindowType } from './components/WindowManager';
import { BottomStatusBar } from './components/BottomStatusBar';
import { GuidedWorkflowStepper } from './components/GuidedWorkflowStepper';
import { LeftNavPanel, NavModuleId } from './components/LeftNavPanel';
import { MultiScreenTabs, WorkspaceScreenTab } from './components/MultiScreenTabs';
import { FastActionToolbar } from './components/FastActionToolbar';
import { SpellingAssistBar } from './components/SpellingAssistBar';
import { SafeLazyBoundary } from './components/SafeLazyBoundary';
import { QuickPayModal } from './components/QuickPayModal';
import {
  loadWorkspaceCardsLayout,
  saveWorkspaceCardsLayout,
  resetWorkspaceCardsLayout,
  cloneWorkspaceCardsLayout,
  areWorkspaceLayoutsEqual,
  type WorkspaceCardConfig,
  type WorkspaceCardId,
  type WorkspaceCardsLayoutMap,
} from './utils/workspaceCardLayout';
import { useBarcodeScanner } from './hooks/useBarcodeScanner';
import { formatPatientBarcode, getStoredBarcodeConfig } from './utils/barcodeEngine';
import { useCloudSync, CLOUD_SYNC_REMOTE_EVENT, RemoteAppliedPayload } from './contexts/CloudSyncContext';
import { OfflineIndicator } from './components/OfflineIndicator';

const PrintableReport = lazy(() =>
  import('./components/PrintableReport').then((m) => ({ default: m.PrintableReport }))
);
const PrintableInvoice = lazy(() =>
  import('./components/PrintableInvoice').then((m) => ({ default: m.PrintableInvoice }))
);
const PatientHistory = lazy(() =>
  import('./components/PatientHistory').then((m) => ({ default: m.PatientHistory }))
);
const TestMasterManager = lazy(() =>
  import('./components/TestMasterManager').then((m) => ({ default: m.TestMasterManager }))
);
const ProfileBuilder = lazy(() =>
  import('./components/ProfileBuilder').then((m) => ({ default: m.ProfileBuilder }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const Dashboard = lazy(() =>
  import('./components/Dashboard').then((m) => ({ default: m.Dashboard }))
);
const AccountsDayBook = lazy(() =>
  import('./components/AccountsDayBook').then((m) => ({ default: m.AccountsDayBook }))
);
const InventoryManager = lazy(() =>
  import('./components/InventoryManager').then((m) => ({ default: m.InventoryManager }))
);
const DoctorStatementModal = lazy(() =>
  import('./components/DoctorStatementModal').then((m) => ({ default: m.DoctorStatementModal }))
);
const AiAssistantModal = lazy(() =>
  import('./components/AiAssistantModal').then((m) => ({ default: m.AiAssistantModal }))
);
const SystemGovernanceModal = lazy(() =>
  import('./components/SystemGovernanceModal').then((m) => ({ default: m.SystemGovernanceModal }))
);
const LoginGateModal = lazy(() =>
  import('./components/LoginGateModal').then((m) => ({ default: m.LoginGateModal }))
);
const WindowManager = lazy(() =>
  import('./components/WindowManager').then((m) => ({ default: m.WindowManager }))
);
const OutsourceTracker = lazy(() =>
  import('./components/OutsourceTracker').then((m) => ({ default: m.OutsourceTracker }))
);
const BillSearchModal = lazy(() =>
  import('./components/BillSearchModal').then((m) => ({ default: m.BillSearchModal }))
);
const BarcodeStudioModal = lazy(() =>
  import('./components/BarcodeStudioModal').then((m) => ({ default: m.BarcodeStudioModal }))
);
import {
  Save,
  Printer,
  Receipt,
  Sparkles,
  Stethoscope,
  Plus,
  ArrowLeft,
  ArrowRight,
  Eye,
  User,
  UserPlus,
  FlaskConical,
  ClipboardCheck,
  AlertTriangle,
  Maximize2,
  SlidersHorizontal,
  IndianRupee,
  Edit,
} from 'lucide-react';

interface PatientSessionData {
  id: string;
  reportId: string;
  stage: 1 | 2 | 3;
  patient: PatientInfo;
  results: TestResultValue[];
  billing: BillingDetails;
  overallInterpretation: string;
  pageShifts?: Record<string, number>;
  reportStatus: PatientLabReport['status'];
  detailedReportStatus: PatientLabReport['reportStatus'];
  criticalContactLogs: NonNullable<PatientLabReport['criticalContactLogs']>;
  resultEditHistory: NonNullable<PatientLabReport['resultEditHistory']>;
}

interface DraftSessionPayload {
  reportId?: string;
  stage?: 1 | 2 | 3;
  patient: PatientInfo;
  results?: TestResultValue[];
  billing?: BillingDetails;
  overallInterpretation?: string;
  pageShifts?: Record<string, number>;
  savedAt?: string;
}

export default function App() {
  const [settings, setSettings] = useState<LabSettings>(getStoredSettings);
  const [testMasters, setTestMasters] = useState<TestParameter[]>(getStoredTests);
  const [reports, setReports] = useState<PatientLabReport[]>(getStoredReports);
  const [profiles, setProfiles] = useState<ProfilePackage[]>(getStoredProfiles);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(getStoredExpenses);
  const [inventory, setInventory] = useState<ReagentItem[]>(getStoredInventory);
  const [doctorProfiles, setDoctorProfiles] = useState<DoctorProfile[]>(getStoredDoctorProfiles);
  const [language, setLanguage] = useState<'mr' | 'en'>(getStoredLanguage);
  const { user: cloudUser, notifyLocalChange: notifyCloudChange } = useCloudSync();
  const isRemoteHydratingRef = useRef(false);

  // Pull live updates arriving from the other device (Mobile <-> PC) into React state
  useEffect(() => {
    const onRemoteApplied = (ev: Event) => {
      const detail = (ev as CustomEvent<RemoteAppliedPayload>).detail;
      if (!detail) return;
      isRemoteHydratingRef.current = true;
      try {
        if (detail.collections.includes('reports')) setReports(getStoredReports());
        if (detail.collections.includes('tests')) setTestMasters(getStoredTests());
        if (detail.collections.includes('profiles')) setProfiles(getStoredProfiles());
        if (detail.collections.includes('expenses')) setExpenses(getStoredExpenses());
        if (detail.collections.includes('inventory')) setInventory(getStoredInventory());
        if (detail.collections.includes('doctors')) setDoctorProfiles(getStoredDoctorProfiles());
        if (detail.metaKeys.includes('settings')) setSettings(getStoredSettings());
      } finally {
        window.setTimeout(() => {
          isRemoteHydratingRef.current = false;
        }, 120);
      }
    };
    window.addEventListener(CLOUD_SYNC_REMOTE_EVENT, onRemoteApplied);
    return () => window.removeEventListener(CLOUD_SYNC_REMOTE_EVENT, onRemoteApplied);
  }, []);

  // Push local mutations (debounced, diff-checked inside CloudSyncContext) when signed in
  useEffect(() => {
    if (!cloudUser || isRemoteHydratingRef.current) return;
    notifyCloudChange();
  }, [cloudUser, reports, testMasters, profiles, expenses, inventory, doctorProfiles, settings, notifyCloudChange]);

  const [activeTab, setActiveTab] = useState<
    | 'dashboard'
    | 'new-report'
    | 'patient-history'
    | 'accounts'
    | 'inventory'
    | 'outsource-tests'
    | 'test-master'
    | 'profile-builder'
    | 'settings'
  >('new-report');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<PatientHistoryStatusFilter>('All');
  const [showDoctorStatementModal, setShowDoctorStatementModal] = useState(false);
  const [showAiAssistantModal, setShowAiAssistantModal] = useState(false);
  const [showGovernanceModal, setShowGovernanceModal] = useState(false);
  const [governanceInitialTab, setGovernanceInitialTab] = useState<GovernanceTabId>('backup');
  const [showGlobalBillSearch, setShowGlobalBillSearch] = useState(false);
  const [showBarcodeStudio, setShowBarcodeStudio] = useState(false);
  const [barcodeStudioTab, setBarcodeStudioTab] = useState<'stickers' | 'design' | 'log' | 'scanner'>('stickers');
  const [scannerToast, setScannerToast] = useState<{ raw: string; report?: PatientLabReport } | null>(null);

  const [printView, setPrintView] = useState<'report' | 'invoice' | null>(null);
  const [reportToPrint, setReportToPrint] = useState<PatientLabReport | null>(null);
  const [autoPrintPending, setAutoPrintPending] = useState<boolean>(false);

  const [activeSubWindow, setActiveSubWindow] = useState<SubWindowType>(null);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [workflowStage, setWorkflowStage] = useState<1 | 2 | 3>(1);
  const [lastAutoSaveTime, setLastAutoSaveTime] = useState<string | null>(null);
  const [layoutTick, setLayoutTick] = useState(0);
  const [paymentConfirmOpen, setPaymentConfirmOpen] = useState(false);
  const [confirmedDueReportKey, setConfirmedDueReportKey] = useState<string | null>(null);

  const [theme, setTheme] = useState<'light' | 'dark' | 'colorful'>(() => getEffectiveTheme(settings));
  const [splitLeftPct, setSplitLeftPct] = useState<number>(() => {
    try {
      const saved = parseFloat(localStorage.getItem('patholab_split_left_pct') || '');
      if (Number.isFinite(saved)) return Math.min(58, Math.max(26, saved));
    } catch {
      // ignore storage errors
    }
    return 34;
  });
  const [isSplitDragging, setIsSplitDragging] = useState(false);
  const [isLgScreen, setIsLgScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsLgScreen(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleStartSplitResize = (
    e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>
  ) => {
    const container = splitContainerRef.current;
    if (!container || !isLgScreen) return;
    e.preventDefault();
    setIsSplitDragging(true);
    let latestPct = splitLeftPct;

    const getClientX = (ev: MouseEvent | TouchEvent) =>
      'touches' in ev && ev.touches.length > 0
        ? ev.touches[0].clientX
        : (ev as MouseEvent).clientX;

    const onMove = (ev: MouseEvent | TouchEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((getClientX(ev) - rect.left) / rect.width) * 100;
      const clamped = Math.min(70, Math.max(18, Math.round(pct * 10) / 10));
      latestPct = clamped;
      setSplitLeftPct(clamped);
    };

    const onEnd = () => {
      setIsSplitDragging(false);
      try {
        localStorage.setItem('patholab_split_left_pct', String(latestPct));
      } catch {
        // ignore storage errors
      }
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
  };

  const handleResetSplitResize = () => {
    setSplitLeftPct(34);
    try {
      localStorage.setItem('patholab_split_left_pct', '34');
    } catch {
      // ignore storage errors
    }
  };
  const [uiFontSize, setUiFontSize] = useState<UiFontSizeMode>(() => getEffectiveUiFontSize(settings));
  const [showFullNotesModal, setShowFullNotesModal] = useState(false);
  const [isScreenLocked, setIsScreenLocked] = useState<boolean>(() => Boolean(getStoredSettings().enableLoginLock));
  const [quarantineBannerDismissed, setQuarantineBannerDismissed] = useState<boolean>(false);
  const [quarantinedCount, setQuarantinedCount] = useState<number>(0);
  const [workspacePrefs, setWorkspacePrefs] = useState(loadWorkspacePreferences);

  const effectiveLayouts = useMemo<ScreenLayoutPreferences>(
    () => getEffectiveScreenLayouts(settings),
    [settings, layoutTick]
  );

  const effectiveSettings = useMemo(
    () => localizeSettingsForLanguage(settings, language),
    [settings, language]
  );

  useEffect(() => {
    document.documentElement.lang = language;
    document.title =
      language === 'mr'
        ? 'PathoLab Pro - रक्त तपासणी व बिलिंग सॉफ्टवेअर'
        : 'PathoLab Pro - Pathology Lab & Billing Software';
  }, [language]);

  const [isDesktopView, setIsDesktopView] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('patholab_desktop_view_mode');
      return v === null || v === 'true';
    } catch {
      return true;
    }
  });

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem('patholab_sidebar_collapsed_v1');
      return v === null || v === 'true';
    } catch {
      return true;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('patholab_sidebar_collapsed_v1', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const [isSplitView, setIsSplitView] = useState<boolean>(false);
  const [splitRightMode, setSplitRightMode] = useState<'report' | 'invoice'>('report');
  const [splitRatio, setSplitRatio] = useState<'60-40' | '50-50' | '40-60'>('50-50');
  const [previewZoom, setPreviewZoom] = useState<number | 'fit'>('fit');
  const [isPreviewMinimized, setIsPreviewMinimized] = useState<boolean>(false);
  const [currentNavModule, setCurrentNavModule] = useState<NavModuleId>('new-report');
  const [quickPayReport, setQuickPayReport] = useState<PatientLabReport | null>(null);

  // Isolated inner workspace card layout editor (never alters outer shell, patient data, or other settings)
  const [cardsLayout, setCardsLayout] = useState<WorkspaceCardsLayoutMap>(() =>
    loadWorkspaceCardsLayout()
  );
  const [layoutEditMode, setLayoutEditMode] = useState<boolean>(false);
  const [cardsLayoutSnapshot, setCardsLayoutSnapshot] =
    useState<WorkspaceCardsLayoutMap | null>(null);
  const [showLayoutSavePrompt, setShowLayoutSavePrompt] = useState<boolean>(false);

  const handleToggleLayoutEditMode = () => {
    if (!layoutEditMode) {
      setCardsLayoutSnapshot(cloneWorkspaceCardsLayout(cardsLayout));
      setLayoutEditMode(true);
      return;
    }
    if (
      cardsLayoutSnapshot &&
      !areWorkspaceLayoutsEqual(cardsLayout, cardsLayoutSnapshot)
    ) {
      setShowLayoutSavePrompt(true);
    } else {
      setLayoutEditMode(false);
      setCardsLayoutSnapshot(null);
    }
  };

  const handleAdjustCard = (
    cardId: WorkspaceCardId,
    patch: Partial<WorkspaceCardConfig>
  ) => {
    setCardsLayout((prev) => ({
      ...prev,
      [cardId]: {
        ...prev[cardId],
        ...patch,
      },
    }));
  };

  const handleMoveCardOrder = (
    cardId: WorkspaceCardId,
    direction: 'up' | 'down'
  ) => {
    setCardsLayout((prev) => {
      const currentOrder = prev[cardId].order;
      const nextOrder = Math.max(0, Math.min(10, currentOrder + (direction === 'up' ? -1 : 1)));
      return {
        ...prev,
        [cardId]: {
          ...prev[cardId],
          order: nextOrder,
        },
      };
    });
  };

  const handleConfirmSaveCardLayout = () => {
    saveWorkspaceCardsLayout(cardsLayout);
    setShowLayoutSavePrompt(false);
    setLayoutEditMode(false);
    setCardsLayoutSnapshot(null);
    showToast(
      language === 'mr'
        ? '✅ चौकटींचा आकार व जागा सेव्ह झाली!'
        : '✅ Card layout saved!'
    );
  };

  const handleCancelCardLayout = () => {
    if (cardsLayoutSnapshot) {
      setCardsLayout(cloneWorkspaceCardsLayout(cardsLayoutSnapshot));
    }
    setShowLayoutSavePrompt(false);
    setLayoutEditMode(false);
    setCardsLayoutSnapshot(null);
  };

  const handleResetCardLayout = () => {
    const def = resetWorkspaceCardsLayout();
    setCardsLayout(def);
    setShowLayoutSavePrompt(false);
    setLayoutEditMode(false);
    setCardsLayoutSnapshot(null);
    showToast(
      language === 'mr'
        ? '↩ मूळ डिफॉल्ट लेआउट एका क्लिकमध्ये परत आले!'
        : '↩ Default card layout restored!'
    );
  };

  const isMr = language === 'mr';

  const experienceMode: WorkspaceExperienceMode = 'pro-pilot';
  const activeScreenKey = resolveWorkspaceScreenKey(activeTab, workflowStage, experienceMode);
  const activeScreenPref = getEffectiveScreenPreference(workspacePrefs, activeScreenKey);

  const handleToggleExperienceMode = (_mode: WorkspaceExperienceMode) => {
    showToast(
      isMr
        ? `PathoLab Pro v${APP_VERSION} सक्रिय आहे.`
        : `PathoLab Pro v${APP_VERSION} is active.`
    );
  };

  const handleChangeScreenWidth = (width: ScreenWidthPreset) => {
    const saved = saveWorkspacePreferences({
      ...workspacePrefs,
      screens: {
        ...workspacePrefs.screens,
        [activeScreenKey]: {
          ...activeScreenPref,
          width,
        },
      },
    });
    setWorkspacePrefs(saved);
  };

  const handleStepScreenScale = (delta: -1 | 1 | 0) => {
    let nextScale = activeScreenPref.scale;
    if (delta === 0) {
      nextScale = 100;
    } else {
      const idx = ALLOWED_SCREEN_SCALES.indexOf(activeScreenPref.scale);
      const nextIdx = Math.max(0, Math.min(ALLOWED_SCREEN_SCALES.length - 1, idx + delta));
      nextScale = ALLOWED_SCREEN_SCALES[nextIdx];
    }
    const saved = saveWorkspacePreferences({
      ...workspacePrefs,
      screens: {
        ...workspacePrefs.screens,
        [activeScreenKey]: {
          ...activeScreenPref,
          scale: nextScale,
        },
      },
    });
    setWorkspacePrefs(saved);
  };

  const handleToggleDesktopView = () => {
    setIsDesktopView((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('patholab_desktop_view_mode', String(next));
      } catch {
        // ignore
      }
      showToast(
        next
          ? isMr
            ? '🖥️ डेस्कटॉप व्ह्यू (Desktop View) सक्रिय केला!'
            : '🖥️ Desktop View activated!'
          : isMr
            ? '📱 मोबाईल / रिस्पॉन्सिव्ह व्ह्यू सक्रिय केला!'
            : '📱 Responsive View activated!'
      );
      return next;
    });
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return;
    const isNarrow = typeof window !== 'undefined' && window.screen && window.screen.width < 1024;
    if (isDesktopView && isNarrow) {
      meta.setAttribute('content', 'width=1280, initial-scale=0.35, user-scalable=yes');
    } else {
      meta.setAttribute('content', 'width=device-width, initial-scale=1.0');
    }
  }, [isDesktopView]);

  const [activeSessionId, setActiveSessionId] = useState<string>('session-1');
  const [workspaceTabs, setWorkspaceTabs] = useState<WorkspaceScreenTab[]>(() => {
    const initialReports = getStoredReports();
    const initialPid = getNextSequentialPatientId(initialReports);
    return [
      {
        id: 'session-1',
        title: `नवीन रुग्ण (Patient #${initialPid})`,
        type: 'patient-session',
        patientId: initialPid,
        patientName: '',
        isDirty: false,
      },
    ];
  });
  const [patientSessions, setPatientSessions] = useState<Record<string, PatientSessionData>>({});

  const handleToggleTheme = (
    newTheme: 'light' | 'dark' | 'colorful',
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => {
    const actor = settings.currentUser || 'Admin';
    if (!(isAdminRole(settings.currentRole) || settings.allowUserThemeOverride !== false) && !options?.saveAsAdminDefault) {
      showToast(isMr ? '⚠️ Admin ने थीम बदल लॉक केले आहेत.' : '⚠️ Theme override is locked by Admin.');
      return;
    }
    setTheme(newTheme);
    saveUserTheme(actor, newTheme);
    if (options?.saveAsAdminDefault || isAdminRole(settings.currentRole)) {
      const updated: LabSettings = {
        ...settings,
        theme: options?.saveAsAdminDefault ? newTheme : settings.theme || newTheme,
        allowUserThemeOverride:
          options?.allowUserOverride === undefined
            ? settings.allowUserThemeOverride ?? true
            : options.allowUserOverride,
      };
      setSettings(updated);
      saveSettings(updated);
    }
  };

  const handleChangeUiFontSize = (size: UiFontSizeMode, saveAsDefault = false) => {
    const actor = settings.currentUser || 'Admin';
    setUiFontSize(size);
    saveUserUiFontSize(actor, size);
    if (saveAsDefault || isAdminRole(settings.currentRole)) {
      const updated: LabSettings = { ...settings, uiFontSize: size };
      setSettings(updated);
      saveSettings(updated);
    }
  };

  const handleApplyLayouts = (
    nextLayouts: ScreenLayoutPreferences,
    options?: { saveAsAdminDefault?: boolean; allowUserOverride?: boolean }
  ) => {
    const prevSnapshot = { ...effectiveLayouts };
    const nowIso = new Date().toISOString();
    const actor = settings.currentUser || 'Admin';
    if (options?.saveAsAdminDefault) {
      const updated: LabSettings = {
        ...settings,
        screenLayouts: nextLayouts,
        previousScreenLayouts: prevSnapshot,
        allowUserLayoutOverride:
          options.allowUserOverride === undefined
            ? settings.allowUserLayoutOverride ?? true
            : options.allowUserOverride,
        layoutUpdatedBy: actor,
        layoutUpdatedAt: nowIso,
      };
      setSettings(updated);
      saveSettings(updated);
      saveUserScreenLayouts(actor, nextLayouts);
      setLayoutTick((t) => t + 1);
      showToast(
        isMr
          ? '✅ Admin डीफॉल्ट स्क्रीन रचना लागू केली (सक्रिय रुग्णाची सर्व माहिती सुरक्षित आहे)!'
          : '✅ Admin default screen layout applied (Active patient & billing data preserved)!'
      );
    } else {
      const updated: LabSettings = {
        ...settings,
        previousScreenLayouts: prevSnapshot,
        layoutUpdatedBy: actor,
        layoutUpdatedAt: nowIso,
      };
      setSettings(updated);
      saveSettings(updated);
      saveUserScreenLayouts(actor, nextLayouts);
      setLayoutTick((t) => t + 1);
      showToast(
        isMr
          ? '✅ निवडलेली स्क्रीन रचना लागू केली (सक्रिय फॉर्म डेटा १००% सुरक्षित आहे)!'
          : '✅ Selected screen layout applied (Active form data 100% preserved)!'
      );
    }
  };

  const handleRevertPreviousLayout = () => {
    const prevSnapshot = settings.previousScreenLayouts;
    if (!prevSnapshot) {
      showToast(isMr ? 'परत आणण्यासाठी आधीची रचना उपलब्ध नाही.' : 'No previous layout snapshot available.');
      return;
    }
    const currentSnapshot = { ...effectiveLayouts };
    const actor = settings.currentUser || 'Admin';
    const updated: LabSettings = {
      ...settings,
      screenLayouts: settings.screenLayouts ? { ...prevSnapshot } : { ...DEFAULT_SCREEN_LAYOUTS, ...prevSnapshot },
      previousScreenLayouts: currentSnapshot,
      layoutUpdatedBy: actor,
      layoutUpdatedAt: new Date().toISOString(),
    };
    setSettings(updated);
    saveSettings(updated);
    saveUserScreenLayouts(actor, prevSnapshot);
    setLayoutTick((t) => t + 1);
    showToast(
      isMr
        ? '↩️ आधीची स्क्रीन रचना यशस्वीरीत्या परत आणली (कोणताही डेटा गहाळ नाही)!'
        : '↩️ Previous screen layout restored cleanly (Zero data loss)!'
    );
  };

  const pendingReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'Draft' || !r.status).length,
    [reports]
  );

  const completedReportsCount = useMemo(
    () => reports.filter((r) => r.status === 'Completed' || r.status === 'Delivered').length,
    [reports]
  );

  const outOfStockCount = useMemo(
    () => inventory.filter((item) => isInventoryItemLowOrOut(item)).length,
    [inventory]
  );

  const generateNewId = () => {
    const todayIso = getTodayLocalIsoDate();
    const curYear = todayIso.slice(0, 4);
    const sameYearTabIds = workspaceTabs
      .filter((t) => {
        const dt = patientSessions[t.id]?.patient?.reportDate || '';
        return !dt || dt.slice(0, 4) === curYear;
      })
      .map((t) => t.patientId || '');
    const reservedIds = [
      !patient?.reportDate || patient.reportDate.slice(0, 4) === curYear ? patient?.patientId || '' : '',
      ...sameYearTabIds,
      ...Object.values(patientSessions)
        .filter((s) => !s.patient?.reportDate || s.patient.reportDate.slice(0, 4) === curYear)
        .map((s) => s.patient?.patientId || ''),
    ].filter(Boolean);
    return getNextSequentialPatientId(getStoredReports(), reservedIds, todayIso);
  };

  const [activeReportId, setActiveReportId] = useState<string>(`rep-${Date.now()}`);
  const [patient, setPatient] = useState<PatientInfo>(() => {
    const todayIso = getTodayLocalIsoDate();
    return {
    id: `pid-${Date.now()}`,
    patientId: getNextSequentialPatientId(reports, undefined, todayIso),
    uhid: getNextSequentialUhid(reports),
    isSelfPatient: true,
    skipDoctorCommission: false,
    fullName: '',
    age: '',
    ageUnit: 'years',
    gender: 'Male',
    contact: '',
    referringDoctor: 'Self',
    sampleCollectionDate: todayIso,
    reportDate: todayIso,
    registrationTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    sampleType: 'Whole Blood (EDTA)',
    sampleSource: 'Lab Collection',
    collectionCharge: 0,
    clinicalHistory: '',
    };
  });

  const [results, setResults] = useState<TestResultValue[]>([]);
  const [billing, setBilling] = useState<BillingDetails>({
    grossAmount: 0,
    expenseName: settings.defaultExpenseName || 'Lab Processing Expense',
    expensePercentage: settings.defaultExpensePercentage ?? 0,
    expenseAmount: 0,
    expenseType: 'fixed',
    discountPercentage: 0,
    discountAmount: 0,
    discountType: 'fixed',
    otherCharges: 0,
    netPatientPayable: 0,
    netLabIncome: 0,
    paidAmount: 0,
    balanceAmount: 0,
    paymentMode: 'Cash',
    paymentStatus: 'Unpaid',
    billingInstructions: '',
    groupCbcInBilling: true,
  });

  const [overallInterpretation, setOverallInterpretation] = useState('');
  const [pageShifts, setPageShifts] = useState<Record<string, number>>({});
  const [showNotesSection, setShowNotesSection] = useState(false);
  const [reportStatus, setReportStatus] = useState<PatientLabReport['status']>('Completed');
  const [detailedReportStatus, setDetailedReportStatus] = useState<PatientLabReport['reportStatus']>('Approved');
  const [criticalContactLogs, setCriticalContactLogs] = useState<NonNullable<PatientLabReport['criticalContactLogs']>>([]);
  const [resultEditHistory, setResultEditHistory] = useState<NonNullable<PatientLabReport['resultEditHistory']>>([]);
  const [incompleteSaveWarning, setIncompleteSaveWarning] = useState<number | null>(null);
  const [confirmResetTests, setConfirmResetTests] = useState(false);
  const [confirmResetProfiles, setConfirmResetProfiles] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (msg: string, durationMs = 2400) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, durationMs);
  };

  const handleSetLanguage = (lang: 'mr' | 'en') => {
    setLanguage(lang);
    saveStoredLanguage(lang);
  };

  const handleSaveSettings = (updated: LabSettings) => {
    setSettings(updated);
    saveSettings(updated);
    setBilling((prev) => ({
      ...prev,
      expenseName: updated.defaultExpenseName,
    }));
  };

  const handleSaveTests = (updated: TestParameter[]) => {
    setTestMasters(updated);
    saveTests(updated);
  };

  const handleSaveParameterOptions = (
    testId: string,
    testName: string,
    nextOptions: string[]
  ) => {
    const cleanName = testName.trim().toLowerCase();
    const updatedMasters = testMasters.map((m) =>
      m.id === testId || m.name.trim().toLowerCase() === cleanName
        ? { ...m, dropdownOptions: nextOptions, dropdownOptionsCustomized: true }
        : m
    );
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);
    setResults((prev) =>
      prev.map((r) =>
        r.testId === testId || r.testName.trim().toLowerCase() === cleanName
          ? { ...r, dropdownOptions: nextOptions }
          : r
      )
    );
  };

  const handleSaveParameterDefaultResult = (
    testId: string,
    testName: string,
    nextDefault: string
  ) => {
    const cleanDefault = nextDefault.trim();
    const cleanName = testName.trim().toLowerCase();
    const updatedMasters = testMasters.map((m) =>
      m.id === testId || m.name.trim().toLowerCase() === cleanName
        ? {
            ...m,
            defaultResult: cleanDefault || undefined,
            ...(cleanDefault ? {} : { defaultAutofillValue: undefined }),
          }
        : m
    );
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);
    // For the active blank row only: show the newly saved default immediately without overwriting any filled result
    if (cleanDefault) {
      const targetMaster = updatedMasters.find(
        (m) => m.id === testId || m.name.trim().toLowerCase() === cleanName
      );
      const ageYrs = parsePatientAgeYears(patient.age, patient.ageUnit);
      setResults((prev) =>
        prev.map((r) => {
          if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) return r;
          if (String(r.result || '').trim() !== '') return r;
          const numClean = cleanDefault.replace(/,/g, '');
          const parsedNum = /^-?\d+(\.\d+)?$/.test(numClean) ? parseFloat(numClean) : null;
          return {
            ...r,
            result: cleanDefault,
            numericResult: parsedNum !== null && Number.isFinite(parsedNum) ? parsedNum : null,
            status: evaluateResultStatus(cleanDefault, targetMaster, patient.gender, ageYrs),
          };
        })
      );
    }
  };

  const handleSyncParameterRange = (
    testId: string,
    testName: string,
    rawNewRange: string,
    isBlank: boolean
  ) => {
    const cleanRange = isBlank ? '' : rawNewRange.trim();
    const cleanName = testName.trim().toLowerCase();
    const parsedBounds = isBlank ? {} : parseRangeBounds(cleanRange);

    const buildUpdatedMaster = (m: TestParameter): TestParameter => {
      if (isBlank) {
        return {
          ...m,
          normalRange: '',
          normalRangeBlank: true,
          minNormal: undefined,
          maxNormal: undefined,
          genderSpecific: m.genderSpecific
            ? {
                ...m.genderSpecific,
                male: { ...m.genderSpecific.male, range: '', min: undefined, max: undefined },
                female: { ...m.genderSpecific.female, range: '', min: undefined, max: undefined },
                ...(m.genderSpecific.children
                  ? {
                      children: {
                        ...m.genderSpecific.children,
                        range: '',
                        min: undefined,
                        max: undefined,
                      },
                    }
                  : {}),
              }
            : undefined,
        };
      }
      const nextGenderSpecific = m.genderSpecific
        ? {
            ...m.genderSpecific,
            male: {
              ...m.genderSpecific.male,
              range: cleanRange,
              min: parsedBounds.min,
              max: parsedBounds.max,
            },
            female: {
              ...m.genderSpecific.female,
              range: cleanRange,
              min: parsedBounds.min,
              max: parsedBounds.max,
            },
            ...(m.genderSpecific.children
              ? {
                  children: {
                    ...m.genderSpecific.children,
                    range: cleanRange,
                    min: parsedBounds.min,
                    max: parsedBounds.max,
                  },
                }
              : {}),
          }
        : undefined;
      return {
        ...m,
        normalRange: cleanRange,
        normalRangeBlank: false,
        minNormal: parsedBounds.min,
        maxNormal: parsedBounds.max,
        genderSpecific: nextGenderSpecific,
      };
    };

    const masterLookup = new Map<string, TestParameter>();
    const updatedMasters = testMasters.map((m) => {
      const isMatch = m.id === testId || m.name.trim().toLowerCase() === cleanName;
      const nextM = isMatch ? buildUpdatedMaster(m) : m;
      masterLookup.set(nextM.id, nextM);
      return nextM;
    });
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);

    const activeAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
    setResults((prev) =>
      prev.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) {
          return r;
        }
        const m = masterLookup.get(r.testId);
        const nextStatus = isBlank
          ? r.result?.trim()
            ? 'normal'
            : 'pending'
          : evaluateResultStatus(r.result, m, patient.gender, activeAgeYears);
        return {
          ...r,
          normalRange: cleanRange,
          normalRangeBlank: isBlank,
          status: nextStatus,
        };
      })
    );

    let syncedReportCount = 0;
    const updatedReports = reports.map((rep) => {
      let repChanged = false;
      const repAgeYears = parsePatientAgeYears(rep.patient.age, rep.patient.ageUnit);
      const nextResults = rep.results.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) {
          return r;
        }
        repChanged = true;
        const m = masterLookup.get(r.testId);
        const nextStatus = isBlank
          ? r.result?.trim()
            ? 'normal'
            : 'pending'
          : evaluateResultStatus(r.result, m, rep.patient.gender, repAgeYears);
        return {
          ...r,
          normalRange: cleanRange,
          normalRangeBlank: isBlank,
          status: nextStatus,
        };
      });
      if (!repChanged) return rep;
      syncedReportCount += 1;
      return {
        ...rep,
        results: nextResults,
        updatedAt: new Date().toISOString(),
      };
    });

    if (syncedReportCount > 0) {
      setReports(updatedReports);
      saveReports(updatedReports);
    }

    showToast(
      isMr
        ? isBlank
          ? `✅ "${testName}" रेफरन्स रेंज रिकामी ठेवली (${syncedReportCount} रिपोर्ट्स अपडेट)`
          : `✅ "${testName}" रेफरन्स रेंज "${cleanRange}" सर्व रिपोर्ट्समध्ये अपडेट केली (${syncedReportCount})`
        : isBlank
        ? `✅ "${testName}" reference range cleared across ${syncedReportCount} report(s)`
        : `✅ "${testName}" reference range updated to "${cleanRange}" across ${syncedReportCount} report(s)`
    );
  };

  const handleSyncParameterRangeMulti = (
    testId: string,
    testName: string,
    payload: RangeSyncPayload
  ) => {
    const cleanName = testName.trim().toLowerCase();
    const isBlank = payload.isBlank;
    const gStr = isBlank ? '' : payload.generalRange.trim();
    const mStr = isBlank ? '' : payload.maleRange.trim();
    const fStr = isBlank ? '' : payload.femaleRange.trim();
    const cStr = isBlank ? '' : payload.childrenRange.trim();
    const fallbackGeneral = gStr || mStr || fStr || cStr;
    const gBounds = parseRangeBounds(fallbackGeneral);
    const mBounds = parseRangeBounds(mStr);
    const fBounds = parseRangeBounds(fStr);
    const cBounds = parseRangeBounds(cStr);

    const buildMaster = (m: TestParameter): TestParameter => {
      const hasGenderData = Boolean(mStr || fStr || cStr || m.genderSpecific);
      const nextGenderSpecific = hasGenderData
        ? {
            male: { range: mStr, min: mBounds.min, max: mBounds.max },
            female: { range: fStr, min: fBounds.min, max: fBounds.max },
            ...(cStr || m.genderSpecific?.children
              ? { children: { range: cStr, min: cBounds.min, max: cBounds.max } }
              : {}),
          }
        : undefined;
      const nextAgeSpecific = payload.ageSpecific
        ? payload.ageSpecific.map((a) => {
            const ab = parseRangeBounds(a.range);
            return { ...a, min: ab.min, max: ab.max };
          })
        : m.ageSpecific;

      return {
        ...m,
        normalRange: fallbackGeneral,
        normalRangeBlank: isBlank,
        minNormal: isBlank ? undefined : gBounds.min,
        maxNormal: isBlank ? undefined : gBounds.max,
        genderSpecific: isBlank
          ? m.genderSpecific
            ? {
                male: { range: '', min: undefined, max: undefined },
                female: { range: '', min: undefined, max: undefined },
                ...(m.genderSpecific.children
                  ? { children: { range: '', min: undefined, max: undefined } }
                  : {}),
              }
            : undefined
          : nextGenderSpecific,
        ageSpecific: nextAgeSpecific,
      };
    };

    const masterLookup = new Map<string, TestParameter>();
    const updatedMasters = testMasters.map((m) => {
      const isMatch = m.id === testId || m.name.trim().toLowerCase() === cleanName;
      const nextM = isMatch ? buildMaster(m) : m;
      masterLookup.set(nextM.id, nextM);
      return nextM;
    });
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);

    const pickRangeForPatient = (
      master: TestParameter | undefined,
      gender: 'Male' | 'Female' | 'Other',
      ageYears?: number
    ): string => {
      if (isBlank) return '';
      if (ageYears !== undefined && master?.ageSpecific && master.ageSpecific.length > 0) {
        const hit = master.ageSpecific.find(
          (b) => ageYears >= b.minAgeYears && ageYears <= b.maxAgeYears && b.range.trim() !== ''
        );
        if (hit) return hit.range.trim();
      }
      if (ageYears !== undefined && ageYears < 18 && cStr) return cStr;
      if (gender === 'Female' && fStr) return fStr;
      if (gender === 'Male' && mStr) return mStr;
      return fallbackGeneral;
    };

    const activeAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
    setResults((prev) =>
      prev.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) return r;
        const m = masterLookup.get(r.testId);
        const effRange = pickRangeForPatient(m, patient.gender, activeAgeYears);
        const nextStatus = isBlank
          ? r.result?.trim()
            ? 'normal'
            : 'pending'
          : evaluateResultStatus(r.result, m, patient.gender, activeAgeYears);
        return {
          ...r,
          normalRange: effRange,
          normalRangeBlank: isBlank,
          status: nextStatus,
        };
      })
    );

    let syncedReportCount = 0;
    const updatedReports = reports.map((rep) => {
      let repChanged = false;
      const repAgeYears = parsePatientAgeYears(rep.patient.age, rep.patient.ageUnit);
      const nextResults = rep.results.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) return r;
        repChanged = true;
        const m = masterLookup.get(r.testId);
        const effRange = pickRangeForPatient(m, rep.patient.gender, repAgeYears);
        const nextStatus = isBlank
          ? r.result?.trim()
            ? 'normal'
            : 'pending'
          : evaluateResultStatus(r.result, m, rep.patient.gender, repAgeYears);
        return {
          ...r,
          normalRange: effRange,
          normalRangeBlank: isBlank,
          status: nextStatus,
        };
      });
      if (!repChanged) return rep;
      syncedReportCount += 1;
      return { ...rep, results: nextResults, updatedAt: new Date().toISOString() };
    });

    if (syncedReportCount > 0) {
      setReports(updatedReports);
      saveReports(updatedReports);
    }

    showToast(
      isMr
        ? isBlank
          ? `✅ "${testName}" सर्व रेंज रिकाम्या ठेवल्या (${syncedReportCount} रिपोर्ट्स अपडेट)`
          : `✅ "${testName}" Male/Female/Child रेंज सर्वत्र अपडेट केल्या (${syncedReportCount} रिपोर्ट्स)`
        : isBlank
        ? `✅ "${testName}" ranges cleared across ${syncedReportCount} report(s)`
        : `✅ "${testName}" ranges synced across Test Master & ${syncedReportCount} report(s)`
    );
  };

  const handleSyncParameterUnit = (testId: string, testName: string, newUnit: string) => {
    const cleanName = testName.trim().toLowerCase();
    const updatedMasters = testMasters.map((m) =>
      m.id === testId || m.name.trim().toLowerCase() === cleanName
        ? { ...m, unit: newUnit }
        : m
    );
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);

    setResults((prev) =>
      prev.map((r) =>
        r.testId === testId || r.testName.trim().toLowerCase() === cleanName
          ? { ...r, unit: newUnit }
          : r
      )
    );

    let syncedReportCount = 0;
    const updatedReports = reports.map((rep) => {
      let repChanged = false;
      const nextResults = rep.results.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanName) return r;
        repChanged = true;
        return { ...r, unit: newUnit };
      });
      if (!repChanged) return rep;
      syncedReportCount += 1;
      return { ...rep, results: nextResults, updatedAt: new Date().toISOString() };
    });
    if (syncedReportCount > 0) {
      setReports(updatedReports);
      saveReports(updatedReports);
    }

    showToast(
      isMr
        ? `✅ "${testName}" युनिट "${newUnit || 'रिकामे'}" सर्व रिपोर्ट्समध्ये अपडेट झाले (${syncedReportCount})`
        : `✅ "${testName}" unit updated to "${newUnit || '(blank)'}" across ${syncedReportCount} report(s)`
    );
  };

  const handleSyncParameterTestName = (
    testId: string,
    oldTestName: string,
    newName: string,
    newMarathiName: string
  ) => {
    const cleanOld = oldTestName.trim().toLowerCase();
    saveCustomDisplayTestName(testId, newName);

    const updatedMasters = testMasters.map((m) =>
      m.id === testId || m.name.trim().toLowerCase() === cleanOld
        ? { ...m, name: newName, shortName: newName, marathiName: newMarathiName }
        : m
    );
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);

    setResults((prev) =>
      prev.map((r) =>
        r.testId === testId || r.testName.trim().toLowerCase() === cleanOld
          ? { ...r, testName: newName, marathiName: newMarathiName }
          : r
      )
    );

    let syncedReportCount = 0;
    const updatedReports = reports.map((rep) => {
      let repChanged = false;
      const nextResults = rep.results.map((r) => {
        if (r.testId !== testId && r.testName.trim().toLowerCase() !== cleanOld) return r;
        repChanged = true;
        return { ...r, testName: newName, marathiName: newMarathiName };
      });
      if (!repChanged) return rep;
      syncedReportCount += 1;
      return { ...rep, results: nextResults, updatedAt: new Date().toISOString() };
    });
    if (syncedReportCount > 0) {
      setReports(updatedReports);
      saveReports(updatedReports);
    }

    showToast(
      isMr
        ? `✅ टेस्ट नाव "${newName}" सर्व रिपोर्ट्समध्ये अपडेट झाले (${syncedReportCount})`
        : `✅ Test name updated to "${newName}" across ${syncedReportCount} report(s)`
    );
  };

  const handleResetDefaults = () => {
    setConfirmResetTests(true);
  };

  const confirmAndResetDefaults = () => {
    const def = resetTestsToDefault();
    setTestMasters(def);
    setProfiles(getStoredProfiles());
    setConfirmResetTests(false);
    showToast(isMr ? 'डीफॉल्ट चाचण्या रिस्टोअर केल्या!' : 'Defaults restored!');
  };

  const reportTotals = useMemo(
    () => calculateReportTotals(results, billing.cbcPackageFee, billing.groupCbcInBilling),
    [results, billing.cbcPackageFee, billing.groupCbcInBilling]
  );

  const grossCalculated = reportTotals.gross;
  const totalTestCostCalculated = reportTotals.totalCost;
  const outsourceCostCalculated = reportTotals.outsourceCost;

  const matchedDoctorProfile = useMemo(() => {
    if (
      patient.isSelfPatient ||
      patient.skipDoctorCommission ||
      isDoctorNameSelf(patient.referringDoctor)
    ) {
      return undefined;
    }
    return doctorProfiles.find((d) => doesDoctorNameMatch(d.name, patient.referringDoctor));
  }, [patient.referringDoctor, patient.isSelfPatient, patient.skipDoctorCommission, doctorProfiles]);

  const activeDoctorNames = useMemo(() => {
    const activeFromProfiles = doctorProfiles
      .filter((d) => d.active !== false && (d.name || '').trim() !== '')
      .map((d) => d.name.trim());
    if (activeFromProfiles.length > 0) return activeFromProfiles;
    return getStoredDoctors();
  }, [doctorProfiles]);

  const activeGstRate = settings.enableGst && settings.gstRate ? settings.gstRate : 0;

  useEffect(() => {
    setBilling((prev) =>
      computeBilling(prev, reportTotals.gross, reportTotals.totalCost, reportTotals.outsourceCost, activeGstRate)
    );
  }, [reportTotals.gross, reportTotals.totalCost, reportTotals.outsourceCost, activeGstRate]);

  const refreshAllAppStores = () => {
    const freshSettings = getStoredSettings();
    setSettings(freshSettings);
    setTheme(getEffectiveTheme(freshSettings));
    setUiFontSize(getEffectiveUiFontSize(freshSettings));
    setTestMasters(getStoredTests());
    setReports(getStoredReports());
    setProfiles(getStoredProfiles());
    setDoctorProfiles(getStoredDoctorProfiles());
    setExpenses(getStoredExpenses());
    setInventory(getStoredInventory());
    setLayoutTick((t) => t + 1);
  };

  // Restore unsaved draft IMMEDIATELY for snappy UX, and defer heavy vault/backup/PDF checks until after first paint
  useEffect(() => {
    let active = true;
    const refreshFromStorage = () => {
      refreshAllAppStores();
    };

    const draft = loadDraftSession<DraftSessionPayload>();
    if (draft && (draft.patient?.fullName?.trim() || (draft.results && draft.results.length > 0))) {
      const storedReps = getStoredReports();
      const draftReportId = draft.reportId || `rep-${Date.now()}`;
      const isExistingSaved = storedReps.some((r) => r.id === draftReportId);
      let safeDraftPatient = draft.patient;
      if (!isExistingSaved) {
        const pidTaken = isPidUsedInSameYear(
          storedReps,
          draft.patient?.patientId,
          draft.patient?.reportDate,
          draftReportId
        );
        const draftUhidNorm = formatNumericUhid(draft.patient?.uhid);
        const uhidTaken =
          Boolean(draftUhidNorm) &&
          isUhidUsedSinceReset(
            storedReps,
            draftUhidNorm,
            draft.patient || {},
            isSamePersonPatient,
            draftReportId
          );
        if (pidTaken || uhidTaken || !draftUhidNorm) {
          safeDraftPatient = {
            ...draft.patient,
            patientId: pidTaken
              ? getNextSequentialPatientId(storedReps, undefined, draft.patient?.reportDate)
              : draft.patient.patientId,
            uhid:
              uhidTaken || !draftUhidNorm
                ? getNextSequentialUhid(storedReps)
                : draftUhidNorm,
          };
        }
      }
      setActiveReportId(draftReportId);
      setPatient(safeDraftPatient);
      setResults(draft.results || []);
      if (draft.billing) setBilling(draft.billing);
      if (draft.overallInterpretation !== undefined) setOverallInterpretation(draft.overallInterpretation);
      if (draft.pageShifts) setPageShifts(draft.pageShifts);
      if (draft.stage) setWorkflowStage(draft.stage);
      const savedTime = draft.savedAt
        ? new Date(draft.savedAt).toLocaleTimeString('en-IN', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        : null;
      setLastAutoSaveTime(savedTime);
    }

    const runDeferredStartup = () => {
      if (!active) return;
      try {
        setQuarantinedCount(getQuarantinedKeys().length);
      } catch {
        // ignore
      }

      recoverInterruptedRestoreIfNeeded()
        .then((rec) => {
          if (!active) return;
          if (rec.recovered) {
            refreshFromStorage();
            showToast(
              isMr
                ? '🛡️ अपूर्ण रिस्टोअर मधून सर्व डेटा स्वयंचलितपणे सुरक्षित परत आणला!'
                : '🛡️ Interrupted restore rolled back safely and data recovered!'
            );
          }
          return hydrateFromShadowVault();
        })
        .then((res) => {
          if (!active || !res || res.restoredKeys.length === 0) return;
          refreshFromStorage();
        })
        .catch(() => {});

      const preV4Res = ensurePreV400UpgradeSnapshot();
      if (preV4Res.snapshot && !preV4Res.alreadyCaptured) {
        showToast(
          isMr
            ? `🛡️ डेटा Snapshot सुरक्षित केला (${preV4Res.snapshot.reportsCount} रिपोर्ट्स, ${preV4Res.snapshot.invoicesCount} बिले)!`
            : `🛡️ Data snapshot protected (${preV4Res.snapshot.reportsCount} reports, ${preV4Res.snapshot.invoicesCount} bills)!`
        );
      }

      const preV41Res = ensurePreV410UpgradeSnapshot();
      if (preV41Res.snapshot && !preV41Res.alreadyCaptured) {
        showToast(
          isMr
            ? `🛡️ PathoLab Pro v${APP_VERSION} डेटा Snapshot सुरक्षित (${preV41Res.snapshot.reportsCount} रिपोर्ट्स, ${preV41Res.snapshot.invoicesCount} बिले)!`
            : `🛡️ PathoLab Pro v${APP_VERSION} snapshot protected (${preV41Res.snapshot.reportsCount} reports, ${preV41Res.snapshot.invoicesCount} bills)!`
        );
      }

      const autoRes = checkAndRunDailyAutoBackup();
      if (autoRes.ran) {
        showToast(
          isMr
            ? '📅 आजचा दैनिक ऑटो-बॅकअप सुरक्षितरीत्या सेव्ह झाला आहे!'
            : '📅 Daily auto-backup safely created for today!'
        );
      }

      window.setTimeout(() => {
        if (!active) return;
        void checkAndRunDailyAutoPdfSave({
          reports: getStoredReports(),
          settings: getStoredSettings(),
          testMasters: getStoredTests(),
        }).then((pdfAutoRes) => {
          if (!active || !pdfAutoRes.ran) return;
          showToast(
            isMr
              ? `📄 आजच्या ${pdfAutoRes.reportCount || 1} रिपोर्ट्सची PDF ऑटो-सेव्ह झाली!`
              : `📄 Daily PDF auto-saved (${pdfAutoRes.reportCount || 1} report(s))!`
          );
        });
      }, 2200);
    };

    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
      .requestIdleCallback;
    const cancelRic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;
    if (typeof ric === 'function') {
      idleHandle = ric(runDeferredStartup, { timeout: 1800 });
    } else {
      timeoutHandle = window.setTimeout(runDeferredStartup, 1200);
    }

    return () => {
      active = false;
      if (idleHandle !== null && typeof cancelRic === 'function') cancelRic(idleHandle);
      if (timeoutHandle !== null) window.clearTimeout(timeoutHandle);
    };
  }, []);

  // Auto-lock screen after configured idle minutes when enableLoginLock is active
  useEffect(() => {
    if (!settings.enableLoginLock || isScreenLocked) return;
    const mins = Number(settings.autoLockMinutes || 0);
    if (!Number.isFinite(mins) || mins <= 0) return;
    const timeoutMs = mins * 60_000;
    let timerId = window.setTimeout(() => setIsScreenLocked(true), timeoutMs);
    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => setIsScreenLocked(true), timeoutMs);
    };
    const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'mousedown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [settings.enableLoginLock, settings.autoLockMinutes, isScreenLocked]);

  // Ref-backed silent report auto-saver so users never need to press Save at any stage
  const silentSaveSnapshotRef = useRef<{
    activeReportId: string;
    workflowStage: 1 | 2 | 3;
    patient: PatientInfo;
    results: TestResultValue[];
    billing: BillingDetails;
    overallInterpretation: string;
    pageShifts: Record<string, number>;
    reportStatus: PatientLabReport['status'];
    detailedReportStatus: PatientLabReport['reportStatus'];
    criticalContactLogs: NonNullable<PatientLabReport['criticalContactLogs']>;
    resultEditHistory: NonNullable<PatientLabReport['resultEditHistory']>;
    technicianName?: string;
    pathologistName?: string;
  }>({
    activeReportId,
    workflowStage,
    patient,
    results,
    billing,
    overallInterpretation,
    pageShifts,
    reportStatus,
    detailedReportStatus,
    criticalContactLogs,
    resultEditHistory,
    technicianName: settings.technicianName,
    pathologistName: settings.pathologistName,
  });

  silentSaveSnapshotRef.current = {
    activeReportId,
    workflowStage,
    patient,
    results,
    billing,
    overallInterpretation,
    pageShifts,
    reportStatus,
    detailedReportStatus,
    criticalContactLogs,
    resultEditHistory,
    technicianName: settings.technicianName,
    pathologistName: settings.pathologistName,
  };

  const flushSilentReportAutoSave = (opts?: { skipReactReportsUpdate?: boolean }) => {
    const snap = silentSaveSnapshotRef.current;
    const hasDraft =
      snap.patient.fullName.trim() ||
      snap.patient.contact.trim() ||
      String(snap.patient.age ?? '').trim() ||
      snap.results.length > 0 ||
      snap.overallInterpretation.trim();
    if (!hasDraft) return;

    const nowIso = new Date().toISOString();
    saveDraftSession({
      reportId: snap.activeReportId,
      stage: snap.workflowStage,
      patient: snap.patient,
      results: snap.results,
      billing: snap.billing,
      overallInterpretation: snap.overallInterpretation,
      pageShifts: snap.pageShifts,
      savedAt: nowIso,
    });

    if (snap.patient.fullName.trim() && snap.results.length > 0) {
      try {
        const existingList = getStoredReports();
        const existing = existingList.find((r) => r.id === snap.activeReportId);
        const reportToPersist: PatientLabReport = {
          id: snap.activeReportId,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
          patient: snap.patient,
          results: snap.results,
          billing: snap.billing,
          overallInterpretation: snap.overallInterpretation,
          pageShifts: Object.keys(snap.pageShifts).length > 0 ? snap.pageShifts : undefined,
          technicianName: snap.technicianName || '',
          pathologistName: snap.pathologistName || '',
          status: snap.reportStatus,
          reportStatus: snap.detailedReportStatus,
          criticalContactLogs: snap.criticalContactLogs,
          resultEditHistory: snap.resultEditHistory,
        };
        const updated = saveSingleReport(reportToPersist);
        try {
          syncInvoiceFromReport(reportToPersist);
        } catch (invErr) {
          console.warn('Auto-save invoice sync warning:', invErr);
        }
        if (!opts?.skipReactReportsUpdate) {
          setReports(updated);
        }
      } catch {
        // Respect closed-month locks silently during background auto-save
      }
    }

    const timeLabel = new Date(nowIso).toLocaleTimeString('en-IN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setLastAutoSaveTime((prev) => (prev === timeLabel ? prev : timeLabel));
  };

  // Debounced silent auto-save draft + full report at ANY stage
  useEffect(() => {
    const hasContent =
      patient.fullName.trim() ||
      patient.contact.trim() ||
      String(patient.age ?? '').trim() ||
      results.length > 0 ||
      overallInterpretation.trim();
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      flushSilentReportAutoSave({ skipReactReportsUpdate: true });
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [
    activeReportId,
    workflowStage,
    patient,
    results,
    billing,
    overallInterpretation,
    pageShifts,
    reportStatus,
    detailedReportStatus,
  ]);

  // Flush silently when closing tab or switching away so zero edits are ever lost
  useEffect(() => {
    const onLeave = () => flushSilentReportAutoSave({ skipReactReportsUpdate: true });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onLeave();
    };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleAddTests = (testIds: string[]) => {
    const rawRequestedSet = new Set(testIds);
    const expandedTestIds = expandBilirubinTestIds(testIds);
    const isBiliPanelPunch =
      expandedTestIds.includes('lft-tbili') && expandedTestIds.includes('lft-dbili');

    const masterMap = new Map<string, TestParameter>();
    testMasters.forEach((t) => masterMap.set(t.id, t));

    const existingMap = new Map<string, TestResultValue>();
    results.forEach((r) => existingMap.set(r.testId, r));

    const updatedResults: TestResultValue[] = [];
    const isCbcId = (id: string) => {
      if (id === 'cbc-esr') return false;
      const m = masterMap.get(id);
      return id.startsWith('cbc-') || (m ? m.category === 'Complete Blood Count (CBC)' : false);
    };
    const cbcCount = expandedTestIds.filter(isCbcId).length;
    const isCbcPanelPunch = cbcCount > 1;
    let cbcHeadAssigned = false;

    expandedTestIds.forEach((id) => {
      if (existingMap.has(id)) {
        updatedResults.push(existingMap.get(id)!);
      } else {
        const master = masterMap.get(id);
        if (master) {
          const isThisCbc = isCbcId(id);
          let assignedFee = master.defaultFee;
          let assignedCost = master.defaultCost || 0;

          if (isCbcPanelPunch && isThisCbc) {
            if (!cbcHeadAssigned) {
              assignedFee = 350;
              assignedCost = 50;
              cbcHeadAssigned = true;
            } else {
              assignedFee = 0;
              assignedCost = 0;
            }
          } else if (
            isBiliPanelPunch &&
            (id === 'lft-dbili' || id === 'lft-ibili') &&
            !rawRequestedSet.has(id)
          ) {
            // Auto-bundled sub-tests of a single Bilirubin click stay free so Total Bilirubin = ₹120 stays clean (editable anytime)
            assignedFee = 0;
            assignedCost = 0;
          }

          const fType = master.fieldType || getParameterFieldType(master, master.name, master.category);
          const dropOpts = master.dropdownOptionsCustomized
            ? Array.isArray(master.dropdownOptions)
              ? master.dropdownOptions
              : []
            : master.dropdownOptions || getParameterDropdownOptions(master, master.name);

          const defaultVal = String(master.defaultResult ?? master.defaultAutofillValue ?? '').trim();
          const defaultNumClean = defaultVal.replace(/,/g, '');
          const defaultNum =
            defaultVal && /^-?\d+(\.\d+)?$/.test(defaultNumClean)
              ? parseFloat(defaultNumClean)
              : null;
          const defaultStatus = defaultVal
            ? evaluateResultStatus(
                defaultVal,
                master,
                patient.gender,
                parsePatientAgeYears(patient.age, patient.ageUnit)
              )
            : 'pending';

          updatedResults.push({
            testId: master.id,
            testName: master.name,
            marathiName: master.marathiName,
            category: master.category,
            result: defaultVal,
            numericResult: defaultNum !== null && Number.isFinite(defaultNum) ? defaultNum : null,
            unit: master.unit,
            normalRange: master.normalRangeBlank ? '' : master.normalRange,
            normalRangeBlank: master.normalRangeBlank,
            status: defaultStatus,
            fee: assignedFee,
            cost: assignedCost,
            indicationsNotes: isMr ? master.indicationsHighMarathi : master.indicationsHigh,
            fieldType: fType,
            dropdownOptions: dropOpts,
            decimalPlaces: master.decimalPlaces,
            formula: master.formula,
            isCalculated: fType === 'Calculated',
          });
        }
      }
    });

    const cbcIndices: number[] = [];
    const cbcItems: TestResultValue[] = [];
    updatedResults.forEach((item, idx) => {
      if (!item.sourcePackageId && isCbcId(item.testId)) {
        cbcIndices.push(idx);
        cbcItems.push(item);
      }
    });
    if (cbcItems.length > 1) {
      cbcItems.sort((a, b) => getCbcCanonicalRank(a.testId) - getCbcCanonicalRank(b.testId));
      cbcIndices.forEach((slotIdx, i) => {
        updatedResults[slotIdx] = cbcItems[i];
      });
    }

    const finalResults = ensureBilirubinSerialOrder(updatedResults);
    setResults(finalResults);
    setBilling((prevBilling) => {
      const totals = calculateReportTotals(finalResults, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
      return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
    });
  };

  /**
   * Adds or removes a Profile/Package while keeping its pricing & cost 100% ISOLATED
   * from standalone individual test fees/costs (TestParameter.defaultFee/defaultCost).
   */
  const handleApplyProfile = (profile: ProfilePackage, mode: 'add' | 'remove') => {
    const rawIds = mode === 'add' ? expandBilirubinTestIds(profile.testIds) : profile.testIds;
    const validIds = rawIds.filter((id) => testMasters.some((m) => m.id === id));
    if (validIds.length === 0) return;

    if (mode === 'remove') {
      const hasOwnedRows = results.some((r) => r.sourcePackageId === profile.id);
      const next = hasOwnedRows
        ? results.filter((r) => r.sourcePackageId !== profile.id)
        : results.filter((r) => !validIds.includes(r.testId));
      setResults(next);
      setBilling((prevBilling) => {
        const totals = calculateReportTotals(next, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
        return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
      });
      return;
    }

    const priceWeights: Record<string, number> = {};
    const costWeights: Record<string, number> = {};
    validIds.forEach((id) => {
      const m = testMasters.find((t) => t.id === id);
      priceWeights[id] = m?.defaultFee ?? 0;
      costWeights[id] = m?.defaultCost ?? 0;
    });

    const hasExplicitPriceOverrides =
      profile.testPriceOverrides && Object.keys(profile.testPriceOverrides).length > 0;
    const allocatedFees = distributePackageAmount(validIds, profile.packageRate, priceWeights);
    const feeMap: Record<string, number> = {};
    validIds.forEach((id) => {
      feeMap[id] =
        hasExplicitPriceOverrides && profile.testPriceOverrides?.[id] !== undefined
          ? Math.max(0, Number(profile.testPriceOverrides[id]) || 0)
          : allocatedFees[id] ?? 0;
    });

    const hasExplicitCostOverrides =
      profile.testCostOverrides && Object.keys(profile.testCostOverrides).length > 0;
    const defaultCostSum = validIds.reduce((sum, id) => sum + (costWeights[id] || 0), 0);
    const targetPkgCost = profile.packageCost !== undefined ? profile.packageCost : defaultCostSum;
    const allocatedCosts = distributePackageAmount(validIds, targetPkgCost, costWeights);
    const costMap: Record<string, number> = {};
    validIds.forEach((id) => {
      costMap[id] =
        hasExplicitCostOverrides && profile.testCostOverrides?.[id] !== undefined
          ? Math.max(0, Number(profile.testCostOverrides[id]) || 0)
          : allocatedCosts[id] ?? 0;
    });

    const isCbcId = (id: string) => {
      if (id === 'cbc-esr') return false;
      const m = testMasters.find((t) => t.id === id);
      return id.startsWith('cbc-') || (m ? m.category === 'Complete Blood Count (CBC)' : false);
    };

    const existingMap = new Map(results.map((r) => [r.testId, r]));
    const updatedResults: TestResultValue[] = [...results];

    validIds.forEach((id) => {
      const master = testMasters.find((m) => m.id === id);
      if (!master) return;
      const pkgFee = feeMap[id] ?? 0;
      const pkgCost = costMap[id] ?? 0;
      const existing = existingMap.get(id);
      if (existing) {
        const idx = updatedResults.findIndex((r) => r.testId === id);
        if (idx >= 0) {
          updatedResults[idx] = {
            ...updatedResults[idx],
            fee: pkgFee,
            cost: pkgCost,
            sourcePackageId: profile.id,
            sourcePackageName: profile.name,
          };
        }
      } else {
        const fType = master.fieldType || getParameterFieldType(master, master.name, master.category);
        const dropOpts = master.dropdownOptionsCustomized
          ? Array.isArray(master.dropdownOptions)
            ? master.dropdownOptions
            : []
          : master.dropdownOptions || getParameterDropdownOptions(master, master.name);
        const defaultVal = String(master.defaultResult ?? master.defaultAutofillValue ?? '').trim();
        const defaultNumClean = defaultVal.replace(/,/g, '');
        const defaultNum =
          defaultVal && /^-?\d+(\.\d+)?$/.test(defaultNumClean)
            ? parseFloat(defaultNumClean)
            : null;
        const defaultStatus = defaultVal
          ? evaluateResultStatus(
              defaultVal,
              master,
              patient.gender,
              parsePatientAgeYears(patient.age, patient.ageUnit)
            )
          : 'pending';

        updatedResults.push({
          testId: master.id,
          testName: master.name,
          marathiName: master.marathiName,
          category: master.category,
          result: defaultVal,
          numericResult: defaultNum !== null && Number.isFinite(defaultNum) ? defaultNum : null,
          unit: master.unit,
          normalRange: master.normalRangeBlank ? '' : master.normalRange,
          normalRangeBlank: master.normalRangeBlank,
          status: defaultStatus,
          fee: pkgFee,
          cost: pkgCost,
          sourcePackageId: profile.id,
          sourcePackageName: profile.name,
          indicationsNotes: isMr ? master.indicationsHighMarathi : master.indicationsHigh,
          fieldType: fType,
          dropdownOptions: dropOpts,
          decimalPlaces: master.decimalPlaces,
          formula: master.formula,
          isCalculated: fType === 'Calculated',
        });
      }
    });

    const cbcIndices: number[] = [];
    const cbcItems: TestResultValue[] = [];
    updatedResults.forEach((item, idx) => {
      if (!item.sourcePackageId && isCbcId(item.testId)) {
        cbcIndices.push(idx);
        cbcItems.push(item);
      }
    });
    if (cbcItems.length > 1) {
      cbcItems.sort((a, b) => getCbcCanonicalRank(a.testId) - getCbcCanonicalRank(b.testId));
      cbcIndices.forEach((slotIdx, i) => {
        updatedResults[slotIdx] = cbcItems[i];
      });
    }

    const finalProfileResults = ensureBilirubinSerialOrder(updatedResults);
    setResults(finalProfileResults);
    setBilling((prevBilling) => {
      const totals = calculateReportTotals(finalProfileResults, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
      return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
    });
  };

  const handleSaveCustomProfile = (name: string, testIds: string[]) => {
    const trimmed = name.trim();
    if (!trimmed || testIds.length === 0) return;

    const testMap = new Map<string, TestParameter>();
    testMasters.forEach((t) => testMap.set(t.id, t));

    const validIds = testIds.filter((id) => testMap.has(id));
    if (validIds.length === 0) return;

    const isCbcId = (id: string) => {
      if (id === 'cbc-esr') return false;
      const m = testMap.get(id);
      return id.startsWith('cbc-') || (m ? m.category === 'Complete Blood Count (CBC)' : false);
    };
    const cbcIds = validIds.filter(isCbcId);
    let packageFee = 0;
    let individualSum = 0;
    let cbcCounted = false;
    validIds.forEach((id) => {
      const m = testMap.get(id);
      if (!m) return;
      individualSum += m.defaultFee;
      if (cbcIds.length > 1 && isCbcId(id)) {
        if (!cbcCounted) {
          packageFee += 350;
          cbcCounted = true;
        }
      } else {
        packageFee += m.defaultFee;
      }
    });

    const newProfile: ProfilePackage = {
      id: `prof-custom-${Date.now()}`,
      name: trimmed,
      marathiName: trimmed,
      code: trimmed.slice(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CUST',
      department: 'Custom',
      testIds: validIds,
      packageRate: packageFee,
      individualRate: individualSum,
      discount: Math.max(0, individualSum - packageFee),
      sampleType: 'Whole Blood (EDTA)',
      description: isMr ? 'रुग्ण स्क्रीनवरून तयार केलेले स्वतःचे प्रोफाईल' : 'Custom profile created from patient entry',
      active: true,
      pageLayout: 'keep-together',
      reportTemplate: 'general',
    };

    const existingIdx = profiles.findIndex((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase());
    const updatedProfiles =
      existingIdx >= 0
        ? profiles.map((p, idx) => (idx === existingIdx ? { ...p, testIds: validIds, packageRate: packageFee, individualRate: individualSum } : p))
        : [...profiles, newProfile];

    setProfiles(updatedProfiles);
    saveStoredProfiles(updatedProfiles);
    showToast(
      isMr
        ? `✅ प्रोफाईल "${trimmed}" सेव्ह केले व यादीत जोडले!`
        : `✅ Profile "${trimmed}" saved and added to quick list!`
    );
  };

  const handleDeleteProfile = (profileId: string) => {
    const target = profiles.find((p) => p.id === profileId);
    const updated = profiles.filter((p) => p.id !== profileId);
    setProfiles(updated);
    saveStoredProfiles(updated);
    showToast(
      isMr
        ? `🗑️ प्रोफाईल "${target?.name || ''}" डिलीट केले.`
        : `🗑️ Profile "${target?.name || ''}" deleted.`
    );
  };

  const handleDeleteTest = (testId: string) => {
    const target = testMasters.find((t) => t.id === testId);
    const updatedMasters = testMasters.filter((t) => t.id !== testId);
    setTestMasters(updatedMasters);
    saveTests(updatedMasters);
    markDefaultTestDeleted(testId);
    setResults((prev) => prev.filter((r) => r.testId !== testId));
    showToast(
      isMr
        ? `🗑️ टेस्ट "${target?.name || ''}" डिलीट केली.`
        : `🗑️ Test "${target?.name || ''}" deleted.`
    );
  };

  const handleUpdateResult = (index: number, updated: Partial<TestResultValue>) => {
    setResults((prev) => {
      let next = [...prev];
      next[index] = { ...next[index], ...updated };

      if (updated.result !== undefined || updated.numericResult !== undefined) {
        const patientAgeYears = parsePatientAgeYears(patient.age, patient.ageUnit);
        next = autoCalculateCbcEosinophils(next, index, testMasters, patient.gender, patientAgeYears);
        const { updatedResults } = autoComputeMedicalRatios(next, patient.gender, patientAgeYears);
        next = updatedResults;
      }

      if (
        updated.fee !== undefined ||
        updated.cost !== undefined ||
        updated.isOutsourced !== undefined ||
        updated.externalLabCharge !== undefined
      ) {
        setBilling((prevBilling) => {
          const totals = calculateReportTotals(next, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
          return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
        });
      }
      return next;
    });
  };

  const handleRemoveResult = (index: number) => {
    setResults((prev) => {
      const updated = prev.filter((_, i) => i !== index);
      setBilling((prevBilling) => {
        const totals = calculateReportTotals(updated, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
        return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
      });
      return updated;
    });
    showToast(isMr ? 'चाचणी हटवली व रक्कम एकूण बिलातून तात्काळ वजा झाली!' : 'Test removed and amount automatically deducted from bill!');
  };

  useEffect(() => {
    setWorkspaceTabs((prev) =>
      prev.map((tab) => {
        if (tab.id === activeSessionId) {
          const pName = patient.fullName ? patient.fullName.trim() : '';
          const pId = patient.patientId || '1';
          const isDirty = Boolean(pName || results.length > 0);
          const title = pName ? `${pName} (#${pId})` : `${isMr ? 'नवीन रुग्ण' : 'New Patient'} (#${pId})`;
          return {
            ...tab,
            title,
            patientName: pName,
            patientId: pId,
            isDirty,
          };
        }
        return tab;
      })
    );
  }, [patient.fullName, patient.patientId, results.length, activeSessionId, isMr]);

  const handleSelectWorkspaceTab = (tabId: string) => {
    if (tabId === activeSessionId) {
      setActiveTab('new-report');
      setPrintView(null);
      return;
    }

    setPatientSessions((prev) => ({
      ...prev,
      [activeSessionId]: {
        id: activeSessionId,
        reportId: activeReportId,
        stage: workflowStage,
        patient,
        results,
        billing,
        overallInterpretation,
        pageShifts,
        reportStatus,
        detailedReportStatus,
        criticalContactLogs,
        resultEditHistory,
      },
    }));

    const target = patientSessions[tabId];
    if (target) {
      setActiveSessionId(tabId);
      setActiveReportId(target.reportId);
      setWorkflowStage(target.stage || 1);
      setPatient(target.patient);
      setResults(target.results);
      setBilling(target.billing);
      setOverallInterpretation(target.overallInterpretation);
      setPageShifts(target.pageShifts || {});
      setReportStatus(target.reportStatus);
      setDetailedReportStatus(target.detailedReportStatus);
      setCriticalContactLogs(target.criticalContactLogs || []);
      setResultEditHistory(target.resultEditHistory || []);
    } else {
      setActiveSessionId(tabId);
    }
    setIncompleteSaveWarning(null);
    setActiveTab('new-report');
    setPrintView(null);
  };

  const handleCloseWorkspaceTab = (tabId: string) => {
    if (workspaceTabs.length <= 1) {
      showToast(isMr ? 'किमान एक स्क्रीन खुली असणे आवश्यक आहे!' : 'At least one screen must remain open!');
      return;
    }
    const remaining = workspaceTabs.filter((t) => t.id !== tabId);
    const updatedSessions = { ...patientSessions };
    delete updatedSessions[tabId];
    setWorkspaceTabs(remaining);
    setPatientSessions(updatedSessions);
    if (activeSessionId === tabId) {
      const fallback = remaining[remaining.length - 1];
      const target = updatedSessions[fallback.id];
      if (target) {
        setActiveSessionId(fallback.id);
        setActiveReportId(target.reportId);
        setWorkflowStage(target.stage || 1);
        setPatient(target.patient);
        setResults(target.results);
        setBilling(target.billing);
        setOverallInterpretation(target.overallInterpretation);
        setPageShifts(target.pageShifts || {});
        setReportStatus(target.reportStatus);
        setDetailedReportStatus(target.detailedReportStatus);
        setCriticalContactLogs(target.criticalContactLogs || []);
        setResultEditHistory(target.resultEditHistory || []);
      } else {
        setActiveSessionId(fallback.id);
      }
      setIncompleteSaveWarning(null);
      setActiveTab('new-report');
      setPrintView(null);
    }
    showToast(isMr ? 'स्क्रीन टॅब बंद केली!' : 'Screen tab closed!');
  };

  const handleStartNewPatientScreen = () => {
    setPatientSessions((prev) => ({
      ...prev,
      [activeSessionId]: {
        id: activeSessionId,
        reportId: activeReportId,
        stage: workflowStage,
        patient,
        results,
        billing,
        overallInterpretation,
        pageShifts,
        reportStatus,
        detailedReportStatus,
        criticalContactLogs,
        resultEditHistory,
      },
    }));

    const todayIso = getTodayLocalIsoDate();
    const curYear = todayIso.slice(0, 4);
    const reservedIds = [
      !patient.reportDate || patient.reportDate.slice(0, 4) === curYear ? patient.patientId : '',
      ...Object.values(patientSessions)
        .filter((s) => !s.patient?.reportDate || s.patient.reportDate.slice(0, 4) === curYear)
        .map((s) => s.patient?.patientId || ''),
    ].filter(Boolean);
    const reservedUhids = [
      patient.uhid || '',
      ...Object.values(patientSessions).map((s) => s.patient?.uhid || ''),
    ].filter(Boolean);
    const nextSeq = getNextSequentialPatientId(getStoredReports(), reservedIds, todayIso);
    const nextUhid = getNextSequentialUhid(getStoredReports(), reservedUhids);
    const newSessionId = `session-${Date.now()}`;
    const newPatient: PatientInfo = {
      id: `pid-${Date.now()}`,
      patientId: nextSeq,
      uhid: nextUhid,
      isSelfPatient: true,
      skipDoctorCommission: false,
      fullName: '',
      age: '',
      ageUnit: 'years',
      gender: 'Male',
      contact: '',
      referringDoctor: 'Self',
      sampleCollectionDate: todayIso,
      reportDate: todayIso,
      registrationTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sampleType: 'Whole Blood (EDTA)',
      sampleSource: 'Lab Collection',
      collectionCharge: 0,
      clinicalHistory: '',
    };

    const newBilling: BillingDetails = computeBilling(
      {
        grossAmount: 0,
        expenseName: settings.defaultExpenseName || 'Lab Processing Expense',
        expensePercentage: settings.defaultExpensePercentage ?? 0,
        expenseAmount: 0,
        expenseType: 'fixed',
        discountPercentage: 0,
        discountAmount: 0,
        discountType: 'fixed',
        otherCharges: 0,
        netPatientPayable: 0,
        netLabIncome: 0,
        paidAmount: 0,
        balanceAmount: 0,
        paymentMode: 'Cash',
        paymentStatus: 'Unpaid',
        billingInstructions: '',
        groupCbcInBilling: true,
      },
      0,
      0
    );

    const newSessionData: PatientSessionData = {
      id: newSessionId,
      reportId: `rep-${Date.now()}`,
      stage: 1,
      patient: newPatient,
      results: [],
      billing: newBilling,
      overallInterpretation: '',
      pageShifts: {},
      reportStatus: 'Completed',
      detailedReportStatus: undefined,
      criticalContactLogs: [],
      resultEditHistory: [],
    };

    setPatientSessions((prev) => ({
      ...prev,
      [newSessionId]: newSessionData,
    }));

    setWorkspaceTabs((prev) => [
      ...prev,
      {
        id: newSessionId,
        title: `${isMr ? 'नवीन रुग्ण' : 'New Patient'} (#${nextSeq})`,
        type: 'patient-session',
        patientId: nextSeq,
        patientName: '',
        isDirty: false,
      },
    ]);

    setActiveSessionId(newSessionId);
    setActiveReportId(newSessionData.reportId);
    setWorkflowStage(1);
    setPatient(newPatient);
    setResults([]);
    setBilling(newBilling);
    setOverallInterpretation('');
    setPageShifts({});
    setReportStatus('Completed');
    setDetailedReportStatus(undefined);
    setCriticalContactLogs([]);
    setResultEditHistory([]);
    setIncompleteSaveWarning(null);
    clearDraftSession();
    setLastAutoSaveTime(null);
    setActiveTab('new-report');
    setPrintView(null);
    showToast(isMr ? `नवीन स्क्रीन उघडली (रुग्ण #${nextSeq})!` : `New screen tab opened (Pt #${nextSeq})!`);
  };

  const handleSelectNavModule = (modId: string) => {
    setCurrentNavModule(modId as NavModuleId);
    setPrintView(null);

    switch (modId) {
      case 'dashboard':
        setActiveTab('dashboard');
        break;
      case 'new-report': {
        const currentAlreadySaved = reports.some((r) => r.id === activeReportId);
        const currentHasData = Boolean(patient.fullName.trim() || results.length > 0);
        if (currentAlreadySaved || (activeTab === 'new-report' && currentHasData)) {
          handleStartNewPatientScreen();
        } else {
          setWorkflowStage(1);
          setCurrentStep(1);
          setActiveTab('new-report');
        }
        break;
      }
      case 'pending-reports':
        setHistoryStatusFilter('Draft');
        setActiveTab('patient-history');
        break;
      case 'completed-reports':
        setHistoryStatusFilter('Completed');
        setActiveTab('patient-history');
        break;
      case 'payments':
        setHistoryStatusFilter('Unpaid');
        setActiveTab('patient-history');
        break;
      case 'patient-history':
      case 'report-search':
        setHistoryStatusFilter('All');
        setActiveTab('patient-history');
        break;
      case 'test-master':
        setActiveTab('test-master');
        break;
      case 'profile-builder':
        setActiveTab('profile-builder');
        break;
      case 'result-entry':
        setWorkflowStage(3);
        setCurrentStep(5);
        setActiveTab('new-report');
        break;
      case 'billing':
        setWorkflowStage(2);
        setCurrentStep(3);
        setActiveTab('new-report');
        break;
      case 'doctor-master':
      case 'doctor-commission':
        setShowDoctorStatementModal(true);
        break;
      case 'inventory':
        setActiveTab('inventory');
        break;
      case 'outsource-tests':
        setActiveTab('outsource-tests');
        break;
      case 'accounts':
        setActiveTab('accounts');
        break;
      case 'backup':
        setGovernanceInitialTab('backup');
        setShowGovernanceModal(true);
        break;
      case 'governance':
        setGovernanceInitialTab('verification');
        setShowGovernanceModal(true);
        break;
      case 'ai-assistant':
        setShowAiAssistantModal(true);
        break;
      case 'settings':
        setActiveTab('settings');
        break;
    }
  };

  const handleOpenGovernance = (tab: GovernanceTabId = 'backup') => {
    setGovernanceInitialTab(tab);
    setShowGovernanceModal(true);
  };

  const showStorageWriteError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    showToast(isMr ? `⚠️ डेटा जतन त्रुटी: ${msg || 'Unknown error'}` : `⚠️ Save failed: ${msg || 'Unknown error'}`);
  };

  const handleAuthorizeUnpaidRelease = (
    targetReportId: string,
    override: NonNullable<PatientLabReport['unpaidReleaseOverride']>
  ) => {
    try {
      const updated = reports.map((r) => (r.id === targetReportId ? { ...r, unpaidReleaseOverride: override } : r));
      saveReports(updated);
      setReports(updated);
      setReportToPrint((prev) => (prev && prev.id === targetReportId ? { ...prev, unpaidReleaseOverride: override } : prev));
      showToast(
        isMr ? '✅ थकबाकी असलेला अहवाल Admin मंजुरीने रीलीझ केला!' : '✅ Unpaid report released with Admin authorization audit!'
      );
    } catch (err) {
      showStorageWriteError(err);
    }
  };

  const handleLogCriticalContact = (entry: NonNullable<PatientLabReport['criticalContactLogs']>[number]) => {
    setCriticalContactLogs((prev) => [entry, ...prev]);
    logAuditEdit({
      entityType: 'PatientReport',
      entityId: patient.patientId || activeReportId,
      field: `Critical Contact (${entry.testName})`,
      oldValue: 'Unnotified',
      newValue: `${entry.contactedPerson} via ${entry.contactMethod} at ${entry.contactedAt}`,
      editedBy: entry.loggedBy || settings.currentUser || 'Staff',
      reason: entry.remarks || 'Critical alert notified',
    });
    showToast(
      isMr ? `🚨 क्रिटिकल मूल्य संपर्क नोंदवला: ${entry.contactedPerson}` : `🚨 Critical contact logged: ${entry.contactedPerson}`
    );
  };

  const currentReportObject: PatientLabReport = useMemo(
    () => ({
      id: activeReportId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      patient,
      results,
      billing,
      overallInterpretation,
      pageShifts: Object.keys(pageShifts).length > 0 ? pageShifts : undefined,
      technicianName: settings.technicianName,
      pathologistName: settings.pathologistName,
      status: reportStatus,
      reportStatus: detailedReportStatus,
      criticalContactLogs,
      resultEditHistory,
    }),
    [
      activeReportId,
      patient,
      results,
      billing,
      overallInterpretation,
      pageShifts,
      settings,
      reportStatus,
      detailedReportStatus,
      criticalContactLogs,
      resultEditHistory,
    ]
  );

  const handleUpdateReportStatusForId = (
    targetReportId: string,
    newStatus: PatientLabReport['reportStatus'],
    reason?: string
  ) => {
    const nowIso = new Date().toISOString();
    const actor = settings.currentUser || settings.pathologistName || 'Owner';
    const existing =
      reports.find((r) => r.id === targetReportId) || (targetReportId === activeReportId ? currentReportObject : null);
    if (!existing) return;

    const updatedReport: PatientLabReport = {
      ...existing,
      reportStatus: newStatus,
      updatedAt: nowIso,
      ...(newStatus === 'Cancelled'
        ? {
            cancellationReason: reason || 'Cancelled by authorized user',
            cancelledBy: actor,
            cancelledAt: nowIso,
          }
        : {}),
    };

    try {
      const updatedReports = saveSingleReport(updatedReport);
      setReports(updatedReports);
      setReportToPrint((prev) => (prev && prev.id === targetReportId ? updatedReport : prev));
      if (targetReportId === activeReportId) {
        setDetailedReportStatus(newStatus);
      }
      logAuditEdit({
        entityType: 'PatientReport',
        entityId: updatedReport.patient.patientId,
        field: 'Report Status (11.11)',
        oldValue: existing.reportStatus || existing.status,
        newValue: newStatus || 'Updated',
        editedBy: actor,
        reason: reason || 'Report lifecycle status updated',
      });
      showToast(isMr ? `✅ अहवाल स्थिती अद्ययावत: ${newStatus}` : `✅ Report status updated: ${newStatus}`);
    } catch (err) {
      showStorageWriteError(err);
    }
  };

  const handleUpdateOutsourceStatus = (
    reportId: string,
    testId: string,
    newStatus: 'Sent / Expected' | 'Received',
    note?: string
  ) => {
    const target = reports.find((r) => r.id === reportId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const updatedRep: PatientLabReport = {
      ...target,
      updatedAt: nowIso,
      results: target.results.map((t) =>
        t.testId === testId
          ? {
              ...t,
              outsourceStatus: newStatus,
              outsourceSentDate: t.outsourceSentDate || nowIso.slice(0, 10),
              outsourceAttachmentNote: note ?? t.outsourceAttachmentNote,
            }
          : t
      ),
    };
    try {
      const nextReports = saveSingleReport(updatedRep);
      setReports(nextReports);
      if (reportId === activeReportId) {
        setResults(updatedRep.results);
      }
      showToast(isMr ? `✅ आउटसोर्स स्थिती अद्ययावत: ${newStatus}` : `✅ Outsource status updated: ${newStatus}`);
    } catch (err) {
      showStorageWriteError(err);
    }
  };

  const handleUpdatePageShiftsForReport = (targetReportId: string, nextShifts: Record<string, number>) => {
    const existing = reports.find((r) => r.id === targetReportId);
    if (existing) {
      try {
        const updated = saveSingleReport({
          ...existing,
          pageShifts: Object.keys(nextShifts).length > 0 ? nextShifts : undefined,
          updatedAt: new Date().toISOString(),
        });
        setReports(updated);
      } catch (err) {
        showStorageWriteError(err);
        return;
      }
    }
    if (targetReportId === activeReportId) {
      setPageShifts(nextShifts);
    }
    setReportToPrint((prev) => (prev && prev.id === targetReportId ? { ...prev, pageShifts: nextShifts } : prev));
  };

  const handleGoToEntryBillingFromPrint = () => {
    const previewTarget = reportToPrint
      ? getStoredReports().find((r) => r.id === reportToPrint.id) ||
        reports.find((r) => r.id === reportToPrint.id) ||
        reportToPrint
      : null;
    if (previewTarget && previewTarget.id !== activeReportId) {
      // Load the exact previewed report into the editor so Patient ID, UHID & Bill No. never change on edit/reprint
      handleEditReportFromHistory(previewTarget);
    } else {
      setAutoPrintPending(false);
      setPrintView(null);
      setActiveTab('new-report');
    }
    setWorkflowStage(1);
    setCurrentStep(1);
  };

  const handleReorderReportResults = (targetReportId: string, nextResults: TestResultValue[]) => {
    const existing = reports.find((r) => r.id === targetReportId);
    if (existing) {
      try {
        const updated = saveSingleReport({
          ...existing,
          results: nextResults,
          updatedAt: new Date().toISOString(),
        });
        setReports(updated);
      } catch (err) {
        showStorageWriteError(err);
        return;
      }
    }
    if (targetReportId === activeReportId) {
      setResults(nextResults);
    }
    setReportToPrint((prev) => (prev && prev.id === targetReportId ? { ...prev, results: nextResults } : prev));
  };

  const handleUpdateReportProfileInterpretation = (
    targetReportId: string,
    nextOverrides: Record<string, { enabled: boolean; text: string; updatedAt?: string }>
  ) => {
    const cleaned = Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined;
    const existing = reports.find((r) => r.id === targetReportId);
    if (existing) {
      try {
        const updated = saveSingleReport({
          ...existing,
          profileInterpretationOverrides: cleaned,
          updatedAt: new Date().toISOString(),
        });
        setReports(updated);
      } catch (err) {
        showStorageWriteError(err);
        return;
      }
    }
    setReportToPrint((prev) =>
      prev && prev.id === targetReportId ? { ...prev, profileInterpretationOverrides: cleaned } : prev
    );
  };

  const handleSaveReport = (forceComplete = false, overrideStatus?: PatientLabReport['status']): boolean => {
    if (!patient.fullName || patient.fullName.trim() === '') {
      showToast(isMr ? '⚠️ कृपया आधी रुग्णाचे नाव प्रविष्ट करा.' : '⚠️ Please enter patient name first.');
      return false;
    }
    if (results.length === 0) {
      showToast(isMr ? '⚠️ कृपया किमान एक रक्त चाचणी जोडा (उदा. CBC, शुगर, लिपिड).' : '⚠️ Please add at least one blood test.');
      return false;
    }

    const dlcCheck = validateCbcDifferentialCount(results);
    if (dlcCheck.shouldBlockFinalization) {
      showToast(
        isMr
          ? `⛔ ${dlcCheck.warning || `डिफरेंशियल काउंट बेरीज ${dlcCheck.totalPercentage}% आहे — १००% होईपर्यंत सेव्ह/प्रिंट लॉक आहे.`}`
          : `⛔ CBC Differential Count is ${dlcCheck.totalPercentage}% (must be exactly 100% with no negative values). Save & Print are locked.`
      );
      return false;
    }

    const effectiveStatus = overrideStatus || reportStatus;
    const blankCount = results.filter((t) => !t.isCalculated && (!t.result || t.result.trim() === '')).length;
    if (effectiveStatus === 'Completed' && blankCount > 0 && !forceComplete) {
      setIncompleteSaveWarning(blankCount);
      return false;
    }

    const existing = reports.find((r) => r.id === activeReportId);
    const nowIso = new Date().toISOString();
    const editor = settings.currentUser || settings.technicianName || 'Lab Staff';
    let nextEditHistory = [...resultEditHistory];

    if (existing) {
      const prevMap = new Map(existing.results.map((r) => [r.testId, r]));
      results.forEach((cur) => {
        const prev = prevMap.get(cur.testId);
        if (prev && prev.result && prev.result !== cur.result) {
          nextEditHistory.unshift({
            id: `redit-${Date.now()}-${cur.testId}`,
            testId: cur.testId,
            testName: cur.testName,
            oldValue: prev.result,
            newValue: cur.result,
            editedBy: editor,
            editedAt: nowIso,
            reason: 'Result edited post-entry',
          });
          logAuditEdit({
            entityType: 'PatientReport',
            entityId: patient.patientId,
            field: `Result: ${cur.testName}`,
            oldValue: prev.result,
            newValue: cur.result,
            editedBy: editor,
            reason: 'Result edited post-entry (PART 5.7)',
          });
        }
      });
      if (nextEditHistory.length !== resultEditHistory.length) {
        setResultEditHistory(nextEditHistory);
      }

      const oldDates = `${existing.patient.sampleCollectionDate}|${existing.patient.sampleReceivedDate || ''}|${existing.patient.reportDate}`;
      const newDates = `${patient.sampleCollectionDate}|${patient.sampleReceivedDate || ''}|${patient.reportDate}`;
      if (oldDates !== newDates) {
        logAuditEdit({
          entityType: 'PatientReport',
          entityId: patient.patientId,
          field: 'Date Correction (8.7)',
          oldValue: oldDates,
          newValue: newDates,
          editedBy: editor,
          reason: 'Sample/Report date modified',
        });
      }
    }

    if (overrideStatus) {
      setReportStatus(overrideStatus);
    }

    const freshTotals = calculateReportTotals(
      results,
      billing.cbcPackageFee,
      billing.groupCbcInBilling ?? true
    );
    const freshBilling = computeBilling(
      billing,
      freshTotals.gross,
      freshTotals.totalCost,
      freshTotals.outsourceCost,
      effectiveSettings.enableGst && effectiveSettings.gstRate ? effectiveSettings.gstRate : 0
    );

    const freshStoredList = getStoredReports();
    const isBrandNewReport = !freshStoredList.some((r) => r.id === activeReportId);
    let finalPid = currentReportObject.patient.patientId;
    let finalUhid = currentReportObject.patient.uhid;
    let bumpedIdNotice = false;
    if (isBrandNewReport) {
      const reservedIds = [
        ...workspaceTabs.map((t) => t.patientId || ''),
        ...Object.values(patientSessions)
          .filter((s) => s.reportId !== activeReportId)
          .map((s) => s.patient?.patientId || ''),
      ].filter(Boolean);
      const reservedUhids = Object.values(patientSessions)
        .filter((s) => s.reportId !== activeReportId)
        .map((s) => s.patient?.uhid || '')
        .filter(Boolean);
      const pidCollision = isPidUsedInSameYear(
        freshStoredList,
        finalPid,
        currentReportObject.patient?.reportDate,
        activeReportId
      );
      if (pidCollision) {
        finalPid = getNextSequentialPatientId(
          freshStoredList,
          reservedIds,
          currentReportObject.patient?.reportDate
        );
        bumpedIdNotice = true;
      }
      const normFinalUhid = formatNumericUhid(finalUhid);
      const uhidCollision = isUhidUsedSinceReset(
        freshStoredList,
        normFinalUhid,
        currentReportObject.patient || {},
        isSamePersonPatient,
        activeReportId
      );
      if (uhidCollision) {
        finalUhid = getNextSequentialUhid(freshStoredList, reservedUhids);
        bumpedIdNotice = true;
      } else {
        finalUhid = normFinalUhid;
      }
    } else if (finalUhid) {
      finalUhid = formatNumericUhid(finalUhid);
    }

    const normalizedPatientOnSave: PatientInfo = {
      ...currentReportObject.patient,
      patientId: finalPid,
      uhid: finalUhid,
      isSelfPatient: isDoctorNameSelf(currentReportObject.patient.referringDoctor),
      skipDoctorCommission: Boolean(currentReportObject.patient.skipDoctorCommission),
    };
    const reportToSave: PatientLabReport = {
      ...currentReportObject,
      patient: normalizedPatientOnSave,
      billing: freshBilling,
      status: effectiveStatus,
      resultEditHistory: nextEditHistory,
      createdAt: existing?.createdAt || currentReportObject.createdAt,
      updatedAt: nowIso,
    };

    try {
      const updatedReports = saveSingleReport(reportToSave);
      setReports(updatedReports);
      // Sync linked invoice immediately so adding/removing tests or editing never leaves stale/double bills
      try {
        syncInvoiceFromReport(reportToSave);
      } catch (invSyncErr) {
        console.warn('Invoice sync warning after save:', invSyncErr);
      }
      if (bumpedIdNotice) {
        setPatient((prev) => ({ ...prev, patientId: finalPid, uhid: finalUhid }));
      }
      setIncompleteSaveWarning(null);
      executeDailyBackup(false);
      clearDraftSession();
      void autoArchivePatientDocuments({
        report: reportToSave,
        settings: effectiveSettings,
        testMasters,
        allowBrowserPdfDownload: false,
      }).then((arcRes) => {
        if (arcRes.pdfSavedCount > 0 && arcRes.modes.includes('browser-download')) {
          showToast(
            isMr
              ? '📄 रिपोर्ट जतन केले व PDF कॉम्प्युटरवर ऑटो-सेव्ह झाली!'
              : '📄 Report saved & PDF auto-downloaded to your PC!'
          );
        }
      });
      showToast(
        bumpedIdNotice
          ? isMr
            ? `✅ नवीन ID (#${finalPid} · ${finalUhid}) देऊन रिपोर्ट जतन केले!`
            : `✅ Saved with fresh ID (#${finalPid} · ${finalUhid})!`
          : isMr
            ? '✅ रुग्ण रिपोर्ट व बिल यशस्वीरीत्या जतन केले!'
            : '✅ Report & Bill successfully saved!'
      );
      return true;
    } catch (err) {
      showStorageWriteError(err);
      return false;
    }
  };

  const handleOpenPrintReport = () => {
    if (!patient.fullName || patient.fullName.trim() === '') {
      showToast(isMr ? '⚠️ कृपया आधी रुग्णाचे नाव प्रविष्ट करा.' : '⚠️ Please enter patient name first.');
      return;
    }
    if (results.length === 0) {
      showToast(isMr ? '⚠️ कृपया किमान एक चाचणी जोडा मग रिपोर्ट प्रिंट करा.' : '⚠️ Please add at least one test to print report.');
      return;
    }
    const saved = handleSaveReport(true);
    if (!saved) return;
    setReportToPrint(currentReportObject);
    // Always open Print Preview FIRST so operator can verify report & page numbers before printing
    setAutoPrintPending(false);
    setPrintView('report');
  };

  const handleOpenPrintInvoice = () => {
    if (!patient.fullName || patient.fullName.trim() === '') {
      showToast(isMr ? '⚠️ कृपया आधी रुग्णाचे नाव प्रविष्ट करा.' : '⚠️ Please enter patient name first.');
      return;
    }
    const saved = handleSaveReport(true);
    if (!saved) return;
    setReportToPrint(currentReportObject);
    // Always open Bill Preview FIRST before triggering OS print dialog
    setAutoPrintPending(false);
    setPrintView('invoice');
  };

  const handleSelectReportFromHistory = (rep: PatientLabReport, mode: 'report' | 'invoice') => {
    setAutoPrintPending(false);
    setReportToPrint(rep);
    setPrintView(mode);
  };

  const handleEditReportFromHistory = (rep: PatientLabReport) => {
    const docLower = (rep.patient.referringDoctor || '').toLowerCase();
    const isSelf =
      rep.patient.isSelfPatient === undefined
        ? !docLower.trim() || docLower.includes('self') || docLower.includes('स्वतः')
        : rep.patient.isSelfPatient;

    setActiveReportId(rep.id);
    setPatient({ ...rep.patient, isSelfPatient: isSelf });
    setResults([...rep.results]);
    setBilling({ ...rep.billing });
    setOverallInterpretation(rep.overallInterpretation || '');
    setPageShifts(rep.pageShifts || {});
    setReportStatus(rep.status);
    setDetailedReportStatus(rep.reportStatus);
    setCriticalContactLogs(rep.criticalContactLogs || []);
    setResultEditHistory(rep.resultEditHistory || []);
    setIncompleteSaveWarning(null);
    setPrintView(null);
    setActiveTab('new-report');
    showToast(isMr ? 'रेकॉर्ड एडिट करण्यासाठी उघडले!' : 'Report loaded for editing!');
  };

  const handleDuplicateReportFromHistory = (rep: PatientLabReport) => {
    const docLower = (rep.patient.referringDoctor || '').toLowerCase();
    const isSelf =
      rep.patient.isSelfPatient === undefined
        ? !docLower.trim() || docLower.includes('self') || docLower.includes('स्वतः')
        : rep.patient.isSelfPatient;

    const dupReservedUhids = [
      patient.uhid || '',
      ...Object.values(patientSessions).map((s) => s.patient?.uhid || ''),
    ].filter(Boolean);
    setActiveReportId(`rep-${Date.now()}`);
    setPatient({
      ...rep.patient,
      isSelfPatient: isSelf,
      skipDoctorCommission: false,
      id: `pid-${Date.now()}`,
      patientId: generateNewId(),
      uhid: formatNumericUhid(rep.patient.uhid) || getNextSequentialUhid(getStoredReports(), dupReservedUhids),
      sampleCollectionDate: new Date().toISOString().split('T')[0],
      reportDate: new Date().toISOString().split('T')[0],
      registrationTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    setResults(
      rep.results.map((r) => ({
        ...r,
        result: '',
        numericResult: null,
        status: 'pending',
      }))
    );
    setBilling({
      ...rep.billing,
      paidAmount: 0,
      balanceAmount: rep.billing.netPatientPayable,
      paymentStatus: 'Unpaid',
    });
    setOverallInterpretation('');
    setPageShifts({});
    setCriticalContactLogs([]);
    setResultEditHistory([]);
    setIncompleteSaveWarning(null);
    setPrintView(null);
    setActiveTab('new-report');
    showToast(isMr ? 'नवीन व्हिजिटसाठी प्रत तयार केली!' : 'Duplicated for new visit!');
  };

  const handleSyncReportsAfterInvoiceMutation = () => {
    const latest = getStoredReports();
    setReports(latest);
    setReportToPrint((prev) => {
      if (!prev) return prev;
      return latest.find((r) => r.id === prev.id) || prev;
    });
    const activeUpdated = latest.find((r) => r.id === activeReportId);
    if (activeUpdated) {
      setBilling({ ...activeUpdated.billing });
      setReportStatus(activeUpdated.status);
      setDetailedReportStatus(activeUpdated.reportStatus);
      setPatient({ ...activeUpdated.patient });
    }
  };

  const handleDeleteReportFromHistory = (id: string) => {
    try {
      const updated = deleteReport(id);
      setReports(updated);
      if (reportToPrint?.id === id) {
        setReportToPrint(null);
        setPrintView(null);
      }
      setPatientSessions((prev) => {
        const next: Record<string, PatientSessionData> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (v.reportId !== id) {
            next[k] = v;
          }
        });
        return next;
      });
      if (activeReportId === id) {
        const todayIso = getTodayLocalIsoDate();
        const curYear = todayIso.slice(0, 4);
        const reservedIds = Object.values(patientSessions)
          .filter((s) => s.reportId !== id && (!s.patient?.reportDate || s.patient.reportDate.slice(0, 4) === curYear))
          .map((s) => s.patient?.patientId || '')
          .filter(Boolean);
        const reservedUhids = Object.values(patientSessions)
          .filter((s) => s.reportId !== id)
          .map((s) => s.patient?.uhid || '')
          .filter(Boolean);
        const nextPid = getNextSequentialPatientId(updated, reservedIds, todayIso);
        const nextUhid = getNextSequentialUhid(updated, reservedUhids);
        const freshReportId = `rep-${Date.now()}`;
        setActiveReportId(freshReportId);
        setWorkflowStage(1);
        setPatient({
          id: `pid-${Date.now()}`,
          patientId: nextPid,
          uhid: nextUhid,
          isSelfPatient: true,
          skipDoctorCommission: false,
          fullName: '',
          age: '',
          ageUnit: 'years',
          gender: 'Male',
          contact: '',
          referringDoctor: 'Self',
          sampleCollectionDate: new Date().toISOString().split('T')[0],
          reportDate: new Date().toISOString().split('T')[0],
          registrationTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          sampleType: 'Whole Blood (EDTA)',
          sampleSource: 'Lab Collection',
          collectionCharge: 0,
          clinicalHistory: '',
        });
        setResults([]);
        setBilling(
          computeBilling(
            {
              grossAmount: 0,
              expenseName: settings.defaultExpenseName || 'Lab Processing Expense',
              expensePercentage: settings.defaultExpensePercentage ?? 0,
              expenseAmount: 0,
              expenseType: 'fixed',
              discountPercentage: 0,
              discountAmount: 0,
              discountType: 'fixed',
              otherCharges: 0,
              netPatientPayable: 0,
              netLabIncome: 0,
              paidAmount: 0,
              balanceAmount: 0,
              paymentMode: 'Cash',
              paymentStatus: 'Unpaid',
              billingInstructions: '',
              groupCbcInBilling: true,
            },
            0,
            0
          )
        );
        setOverallInterpretation('');
        setPageShifts({});
        setReportStatus('Completed');
        setDetailedReportStatus('Approved');
        setCriticalContactLogs([]);
        setResultEditHistory([]);
        setIncompleteSaveWarning(null);
        clearDraftSession();
      }
      showToast(isMr ? 'रेकॉर्ड हटवले!' : 'Record deleted!');
    } catch (err) {
      showStorageWriteError(err);
    }
  };

  const handleQuickAddCustomTest = (customTest: TestResultValue) => {
    setResults((prev) => {
      let next: TestResultValue[];
      if (customTest.addedInsideProfile) {
        let lastCategoryIdx = -1;
        prev.forEach((item, idx) => {
          if (item.category === customTest.category) lastCategoryIdx = idx;
        });
        next =
          lastCategoryIdx >= 0
            ? [...prev.slice(0, lastCategoryIdx + 1), customTest, ...prev.slice(lastCategoryIdx + 1)]
            : [...prev, customTest];
      } else {
        next = [...prev, customTest];
      }
      setBilling((prevBilling) => {
        const totals = calculateReportTotals(next, prevBilling.cbcPackageFee, prevBilling.groupCbcInBilling);
        return computeBilling(prevBilling, totals.gross, totals.totalCost, totals.outsourceCost, activeGstRate);
      });
      return next;
    });
    showToast(
      isMr ? `✅ चाचणी "${customTest.testName}" जोडली व बिलात समाविष्ट केली!` : `✅ Test "${customTest.testName}" added and billed!`
    );
  };

  const globalShortcutHandlersRef = useRef({
    save: () => handleSaveReport(),
    printReport: () => handleOpenPrintReport(),
    printInvoice: () => handleOpenPrintInvoice(),
    newPatient: () => handleStartNewPatientScreen(),
    toggleSplit: () => setIsSplitView((prev) => !prev),
    toggleBillSearch: () => setShowGlobalBillSearch((prev) => !prev),
    closeTopOverlay: () => {
      if (showBarcodeStudio) setShowBarcodeStudio(false);
      else if (showGlobalBillSearch) setShowGlobalBillSearch(false);
      else if (printView) setPrintView(null);
      else if (activeSubWindow) setActiveSubWindow(null);
      else if (showDoctorStatementModal) setShowDoctorStatementModal(false);
      else if (showAiAssistantModal) setShowAiAssistantModal(false);
      else if (showGovernanceModal) setShowGovernanceModal(false);
    },
    inPrintView: Boolean(printView),
  });
  globalShortcutHandlersRef.current = {
    save: () => handleSaveReport(),
    printReport: () => handleOpenPrintReport(),
    printInvoice: () => handleOpenPrintInvoice(),
    newPatient: () => handleStartNewPatientScreen(),
    toggleSplit: () => setIsSplitView((prev) => !prev),
    toggleBillSearch: () => setShowGlobalBillSearch((prev) => !prev),
    closeTopOverlay: () => {
      if (showBarcodeStudio) setShowBarcodeStudio(false);
      else if (showGlobalBillSearch) setShowGlobalBillSearch(false);
      else if (printView) setPrintView(null);
      else if (activeSubWindow) setActiveSubWindow(null);
      else if (showDoctorStatementModal) setShowDoctorStatementModal(false);
      else if (showAiAssistantModal) setShowAiAssistantModal(false);
      else if (showGovernanceModal) setShowGovernanceModal(false);
    },
    inPrintView: Boolean(printView),
  };

  useBarcodeScanner((parsed) => {
    const rawUpper = parsed.raw.trim().toUpperCase();
    const cfg = getStoredBarcodeConfig();
    const match = reports.find((rep) => {
      const customUpper = String(rep.customBarcode || '').trim().toUpperCase();
      if (customUpper && customUpper === rawUpper) return true;
      const formatted = formatPatientBarcode({
        patientId: rep.patient.patientId,
        dateStr: rep.patient.reportDate || rep.patient.sampleCollectionDate,
        labName: settings.labName,
        customBarcode: rep.customBarcode,
        config: cfg,
      }).value.toUpperCase();
      if (formatted === rawUpper || formatted === parsed.normalized.toUpperCase()) return true;
      if (
        parsed.pidCandidate &&
        String(rep.patient.patientId || '').replace(/^#/, '').replace(/^0+/, '') ===
          parsed.pidCandidate.replace(/^0+/, '')
      ) {
        return true;
      }
      return false;
    });
    setScannerToast({ raw: parsed.raw, report: match });
  }, !showBarcodeStudio);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const h = globalShortcutHandlersRef.current;
      const key = (e.key || '').toLowerCase();
      const hasCtrlOrMeta = e.ctrlKey || e.metaKey;

      if (e.key === 'F2' || (hasCtrlOrMeta && key === 's')) {
        e.preventDefault();
        e.stopPropagation();
        h.save();
      } else if (e.key === 'F9' || (hasCtrlOrMeta && key === 'p')) {
        // When already inside PrintableReport preview, let the preview's own print shortcut run cleanly
        if (h.inPrintView) return;
        e.preventDefault();
        e.stopPropagation();
        h.printReport();
      } else if (e.key === 'F10') {
        e.preventDefault();
        e.stopPropagation();
        h.printInvoice();
      } else if (e.key === 'F3' || (hasCtrlOrMeta && key === 'n')) {
        e.preventDefault();
        e.stopPropagation();
        h.newPatient();
      } else if (e.key === 'F4') {
        e.preventDefault();
        e.stopPropagation();
        h.toggleSplit();
      } else if (e.key === 'F6' || (hasCtrlOrMeta && key === 'f')) {
        e.preventDefault();
        const searchInput =
          document.getElementById('quick-test-search-input') || document.getElementById('patient-name-input');
        searchInput?.focus();
      } else if (e.altKey && (e.key === '1' || e.key === '2' || e.key === '3')) {
        e.preventDefault();
        const stg = Number(e.key) as 1 | 2 | 3;
        setActiveTab('new-report');
        setWorkflowStage(stg);
        setCurrentStep(stg === 1 ? 1 : stg === 2 ? 3 : 5);
      } else if (e.altKey && key === 'b') {
        e.preventDefault();
        h.toggleBillSearch();
      } else if (e.key === 'Escape') {
        h.closeTopOverlay();
      }
    };

    // Capture phase guarantees shortcuts work reliably even when inner inputs/dropdowns/modals stop bubbling
    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
  }, []);

  const handleAdvanceStage = () => {
    if (workflowStage === 1) {
      if (!patient.fullName || patient.fullName.trim() === '') {
        showToast(isMr ? '⚠️ कृपया आधी रुग्णाचे नाव प्रविष्ट करा.' : '⚠️ Please enter patient name first.');
        document.getElementById('patient-name-input')?.focus();
        return;
      }
      const nowIso = new Date().toISOString();
      saveDraftSession({
        reportId: activeReportId,
        stage: 2,
        patient,
        results,
        billing,
        overallInterpretation,
        savedAt: nowIso,
      });
      setLastAutoSaveTime(
        new Date(nowIso).toLocaleTimeString('en-IN', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setWorkflowStage(2);
      setCurrentStep(2);
      showToast(isMr ? '✅ टप्पा १ जतन झाला • आता चाचण्या व बिलिंग पूर्ण करा' : '✅ Stage 1 saved • Select tests & complete billing');
    } else if (workflowStage === 2) {
      if (results.length === 0) {
        showToast(isMr ? '⚠️ कृपया किमान एक चाचणी किंवा प्रोफाईल जोडा.' : '⚠️ Please select at least one blood test or profile.');
        document.getElementById('quick-test-search-input')?.focus();
        return;
      }
      const dueKey = `${activeReportId || patient.patientId || 'new'}:${billing.netPatientPayable}`;
      if (
        billing.netPatientPayable > 0 &&
        billing.paidAmount <= 0 &&
        billing.paymentMode !== 'Due / Pending' &&
        confirmedDueReportKey !== dueKey
      ) {
        setPaymentConfirmOpen(true);
        return;
      }
      const nowIso = new Date().toISOString();
      saveDraftSession({
        reportId: activeReportId,
        stage: 3,
        patient,
        results,
        billing,
        overallInterpretation,
        savedAt: nowIso,
      });
      setLastAutoSaveTime(
        new Date(nowIso).toLocaleTimeString('en-IN', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
      setWorkflowStage(3);
      setCurrentStep(5);
      showToast(isMr ? '✅ आपोआप सेव्ह झाले • आता निकाल नोंदवा' : '✅ Auto-saved • Enter test results');
    } else {
      if (handleSaveReport()) {
        setCurrentStep(6);
      }
    }
  };

  const renderPatientEntryContent = () => {
    const filledResultsCount = results.filter(
      (r) => r.result !== undefined && r.result !== null && r.result.trim() !== ''
    ).length;
    const isStage1Done = Boolean(patient.fullName.trim());
    const isStage2Done = results.length > 0;
    const isStage3Done = results.length > 0 && filledResultsCount === results.length;
    const formatLayoutBadge = (m: string) => (m === 'compact' ? 'Layout A' : m === 'dual' ? 'Layout B' : 'Layout C');
    const isProPilotUnified = experienceMode === 'pro-pilot' && !isSplitView;
    const todayDateIso = new Date().toISOString().split('T')[0];
    const recentTodayReports = reports
      .filter((r) => (r.patient.reportDate || r.createdAt.slice(0, 10)) === todayDateIso)
      .slice(0, 4);

    if (isProPilotUnified) {
      const isResultsView = workflowStage === 3;
      const autoSaveDraftOnNavigate = (nextStage: number) => {
        if (!patient.fullName?.trim() && results.length === 0) return;
        const nowIso = new Date().toISOString();
        saveDraftSession({
          reportId: activeReportId,
          stage: nextStage,
          patient,
          results,
          billing,
          overallInterpretation,
          savedAt: nowIso,
        });
        setLastAutoSaveTime(
          new Date(nowIso).toLocaleTimeString('en-IN', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      };

      const handleProAdvanceToResults = () => {
        if (!patient.fullName || patient.fullName.trim() === '') {
          showToast(isMr ? '⚠️ कृपया आधी रुग्णाचे नाव प्रविष्ट करा.' : '⚠️ Please enter patient name first.');
          document.getElementById('patient-name-input')?.focus();
          return;
        }
        if (results.length === 0) {
          showToast(isMr ? '⚠️ कृपया किमान एक चाचणी किंवा प्रोफाईल जोडा.' : '⚠️ Please select at least one test or profile.');
          document.getElementById('quick-test-search-input')?.focus();
          return;
        }
        const dueKey = `${activeReportId || patient.patientId || 'new'}:${billing.netPatientPayable}`;
        if (
          billing.netPatientPayable > 0 &&
          billing.paidAmount <= 0 &&
          billing.paymentMode !== 'Due / Pending' &&
          confirmedDueReportKey !== dueKey
        ) {
          setPaymentConfirmOpen(true);
          return;
        }
        autoSaveDraftOnNavigate(3);
        setWorkflowStage(3);
        setCurrentStep(5);
      };

      return (
        <div className="pl-pro-dense space-y-2">
          {/* Single Slim Unified Pro Action & 2-Step Stage Bar */}
          <div className="no-print bg-white rounded-xl border border-[#CBD5E1] p-1.5 sm:px-2 sm:py-1.5 flex flex-col md:flex-row md:items-center justify-between gap-1.5 shadow-2xs">
            <div className="grid grid-cols-2 md:flex md:items-center gap-1.5 w-full md:w-auto md:flex-1 min-w-0">
              <button
                type="button"
                id="pro-stage-entry-billing"
                onClick={() => {
                  autoSaveDraftOnNavigate(1);
                  setWorkflowStage(1);
                  setCurrentStep(1);
                }}
                title={
                  isMr
                    ? 'रुग्णाची माहिती, चाचण्या निवडणे आणि बिलिंग विभाग उघडा'
                    : 'Open patient entry, test selection, and billing screen'
                }
                className={`min-h-[36px] md:min-h-[32px] md:flex-1 flex items-center justify-between gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold transition cursor-pointer min-w-0 ${
                  !isResultsView
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : isStage1Done && isStage2Done
                      ? 'bg-emerald-50 text-[#166534] border border-emerald-300 hover:bg-emerald-100'
                      : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1] hover:bg-slate-200'
                }`}
              >
                <span className="flex items-center gap-1 min-w-0 truncate">
                  <User className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {isMr ? '१. नोंदणी व बिलिंग' : '1. Entry & Billing'}
                  </span>
                </span>
                <span className="hidden sm:inline text-[11px] font-mono tabular-nums shrink-0 opacity-90">
                  {results.length > 0
                    ? `${results.length}t · ₹${billing.netPatientPayable}`
                    : `#${patient.patientId}`}
                </span>
              </button>

              <button
                type="button"
                id="pro-stage-results"
                onClick={() => {
                  autoSaveDraftOnNavigate(3);
                  setWorkflowStage(3);
                  setCurrentStep(5);
                }}
                title={
                  isMr
                    ? 'चाचण्यांचे निकाल भरण्यासाठी आणि रिपोर्ट पाहण्यासाठी क्लिक करा'
                    : 'Open test results entry and report preview'
                }
                className={`min-h-[36px] md:min-h-[32px] md:flex-1 flex items-center justify-between gap-1 px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-extrabold transition cursor-pointer min-w-0 ${
                  isResultsView
                    ? 'bg-[#0F766E] text-white shadow-xs'
                    : isStage3Done
                      ? 'bg-emerald-50 text-[#166534] border border-emerald-300 hover:bg-emerald-100'
                      : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1] hover:bg-slate-200'
                }`}
              >
                <span className="flex items-center gap-1 min-w-0 truncate">
                  <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{isMr ? '२. निकाल व रिपोर्ट' : '2. Results & Report'}</span>
                </span>
                <span className="hidden sm:inline text-[11px] font-mono tabular-nums shrink-0 opacity-90">
                  {results.length > 0 ? `${filledResultsCount}/${results.length}` : 'Alt+3'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-4 md:flex md:items-center gap-2 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={handleStartNewPatientScreen}
                className="pl-btn-tactile min-h-[36px] md:min-h-[34px] flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1 bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B] rounded-lg text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
                title={
                  isMr
                    ? 'नवीन रुग्णाची नोंदणी सुरू करा (F3)'
                    : 'Start a new patient registration (F3)'
                }
              >
                <UserPlus className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                <span className="truncate">{isMr ? 'नवीन' : 'New'}</span>
                <span className="hidden lg:inline opacity-75">F3</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveReport()}
                className="pl-btn-tactile min-h-[36px] md:min-h-[34px] flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49] rounded-lg text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
                title={
                  isMr
                    ? 'सध्याची रुग्णाची माहिती व निकाल सेव्ह करा (F2)'
                    : 'Save current patient details and test results (F2)'
                }
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isMr ? 'सेव्ह' : 'Save'}</span>
                <span className="hidden lg:inline opacity-80">F2</span>
              </button>
              <button
                type="button"
                onClick={handleOpenPrintInvoice}
                className="pl-btn-tactile min-h-[36px] md:min-h-[34px] flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border border-[#1E3A8A] rounded-lg text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
                title={
                  isMr
                    ? 'बिल / पावती प्रिव्ह्यू व प्रिंट स्क्रीन उघडा (F10)'
                    : 'Open bill and receipt preview screen (F10)'
                }
              >
                <Receipt className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isMr ? 'पावती' : 'Bill'}</span>
                <span className="hidden lg:inline opacity-80">F10</span>
              </button>
              <button
                type="button"
                onClick={handleToggleLayoutEditMode}
                className={`pl-btn-tactile min-h-[36px] md:min-h-[34px] flex items-center justify-center gap-1 px-2 py-1 border rounded-lg text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap ${
                  layoutEditMode
                    ? 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]'
                    : 'bg-white hover:bg-[#F1F5F9] text-[#475569] border-[#94A3B8]'
                }`}
                title={
                  isMr
                    ? 'फक्त आतल्या चौकटींचा आकार व जागा बदला (डेटा सुरक्षित राहील)'
                    : 'Resize or adjust inner workspace cards (no data deleted)'
                }
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {layoutEditMode
                    ? isMr
                      ? 'पूर्ण झाले'
                      : 'Done'
                    : isMr
                      ? 'लेआउट एडिट'
                      : 'Edit Cards'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleOpenPrintReport}
                className="pl-btn-tactile min-h-[36px] md:min-h-[34px] flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1 bg-[#334155] hover:bg-[#1E293B] text-white border border-[#0F172A] rounded-lg text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
                title={
                  isMr
                    ? 'अंतिम रिपोर्ट प्रिव्ह्यू आणि प्रिंट स्क्रीन उघडा (F9)'
                    : 'Open final report preview and print screen (F9)'
                }
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isMr ? 'प्रिंट' : 'Print'}</span>
                <span className="hidden lg:inline opacity-80">F9</span>
              </button>
            </div>
          </div>

          {!isResultsView ? (
            <div
              ref={splitContainerRef}
              className={`w-full flex flex-col lg:flex-row lg:items-start gap-2.5 lg:gap-0 animate-in fade-in ${
                isSplitDragging ? 'select-none cursor-col-resize' : ''
              }`}
            >
              {/* Left Column: Patient Details + Today's Quick Recall (Resizable width on desktop, full width on small screens) */}
              <div
                style={isLgScreen ? { width: `${splitLeftPct}%` } : undefined}
                className="w-full lg:shrink-0 space-y-2 min-w-0 lg:min-w-[200px] lg:pr-1"
              >
                <PatientForm
                  patient={patient}
                  setPatient={setPatient}
                  availableTests={testMasters}
                  selectedTestIds={results.map((r) => r.testId)}
                  onAddTests={handleAddTests}
                  onApplyProfile={handleApplyProfile}
                  onSaveCustomProfile={handleSaveCustomProfile}
                  onDeleteProfile={handleDeleteProfile}
                  onDeleteTest={handleDeleteTest}
                  language={language}
                  savedReports={reports}
                  profiles={profiles}
                  doctorNames={activeDoctorNames}
                  onDoctorsChange={() => setDoctorProfiles(getStoredDoctorProfiles())}
                  onSelectReportFromHistory={handleSelectReportFromHistory}
                  renderMode="patient-only"
                  registrationLayout="compact"
                  testSelectionLayout={effectiveLayouts.testSelection}
                  useShortTestNames={settings.useShortTestNames !== false}
                  compactProMode={true}
                  onNewPatientClick={handleStartNewPatientScreen}
                  onAdvanceStage={() => document.getElementById('quick-test-search-input')?.focus()}
                  layoutEditMode={layoutEditMode}
                  cardsLayout={cardsLayout}
                  onAdjustCard={handleAdjustCard}
                  onToggleCardEditMode={handleToggleLayoutEditMode}
                />

                {/* Today's Recent Patients Quick Recall */}
                {recentTodayReports.length > 0 && (
                  <div className="bg-white rounded-xl border border-[#D4DEE6] p-2 space-y-1 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 border-b border-[#E9EEF2] pb-1">
                      <span className="text-xs font-extrabold text-[#17324D]">
                        {isMr ? 'आजचे अलीकडील रुग्ण' : "Today's Recent Patients"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('patient-history')}
                        className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        {isMr ? 'सर्व इतिहास →' : 'All History →'}
                      </button>
                    </div>
                    <div className="divide-y divide-[#E9EEF2]">
                      {recentTodayReports.slice(0, 3).map((rep) => (
                        <div key={rep.id} className="py-1 flex flex-wrap items-center justify-between gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => handleEditReportFromHistory(rep)}
                            className="text-left min-w-0 flex-1 hover:text-[#0F766E] cursor-pointer"
                            title={isMr ? 'संपादित करण्यासाठी क्लिक करा' : 'Click to open/edit'}
                          >
                            <div className="font-bold text-[#263746] truncate">
                              #{rep.patient.patientId} · {rep.patient.fullName}
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] text-[#4B5563]">
                              {rep.results.length}t ·{' '}
                              {rep.billing.paymentStatus === 'Paid' ? (isMr ? 'जमा' : 'Paid') : isMr ? 'बाकी' : 'Due'}
                            </span>
                            <span className="font-mono font-bold text-[#17324D] tabular-nums">
                              ₹{rep.billing.netPatientPayable}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleEditReportFromHistory(rep)}
                              title={isMr ? 'एडिट करा' : 'Edit'}
                              className="px-1.5 py-0.5 rounded bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-[#F59E0B]/60 font-extrabold text-[11px] flex items-center gap-0.5 cursor-pointer"
                            >
                              <Edit className="w-2.5 h-2.5" />
                              <span>{isMr ? 'एडिट' : 'Edit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setQuickPayReport(rep)}
                              title={isMr ? 'झटपट पैसे जमा करा' : 'Quick Pay'}
                              className="px-1.5 py-0.5 rounded bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] border border-[#0F766E]/40 font-extrabold text-[11px] flex items-center gap-0.5 cursor-pointer"
                            >
                              <IndianRupee className="w-2.5 h-2.5" />
                              <span>{isMr ? 'जमा' : 'Pay'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectReportFromHistory(rep, 'report')}
                              className="px-1.5 py-0.5 rounded bg-[#F1F5F9] hover:bg-slate-200 text-[#17324D] font-bold text-[11px] cursor-pointer"
                            >
                              {isMr ? 'प्रिंट' : 'Print'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {cardsLayout.billingPayment?.column === 'left' && (
                  <BillingCalculator
                    billing={billing}
                    setBilling={setBilling}
                    grossCalculated={grossCalculated}
                    totalTestCostCalculated={totalTestCostCalculated}
                    outsourceCostCalculated={outsourceCostCalculated}
                    results={results}
                    onUpdateResult={handleUpdateResult}
                    patient={patient}
                    doctorProfile={matchedDoctorProfile}
                    language={language}
                    useShortTestNames={settings.useShortTestNames !== false}
                    compactLayout={true}
                    gstRate={activeGstRate}
                    layoutEditMode={layoutEditMode}
                    cardsLayout={cardsLayout}
                    onAdjustCard={handleAdjustCard}
                    onMoveCardOrder={handleMoveCardOrder}
                    onToggleCardEditMode={handleToggleLayoutEditMode}
                  />
                )}
              </div>

              {/* Draggable Vertical Resize Handle (Desktop only; double-click resets width to 34%) */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={isMr ? 'पॅनेल रुंदी बदला' : 'Resize panels'}
                onMouseDown={handleStartSplitResize}
                onTouchStart={handleStartSplitResize}
                onDoubleClick={handleResetSplitResize}
                title={
                  isMr
                    ? 'माऊसने डावीकडे/उजवीकडे सरकवून रुंदी कमी-जास्त करा (डबल-क्लिक: मूळ आकार)'
                    : 'Drag left/right to resize panels (double-click to reset)'
                }
                className={`hidden lg:flex items-center justify-center w-3 shrink-0 self-stretch cursor-col-resize group transition-colors rounded ${
                  isSplitDragging ? 'bg-[#0F766E]/20' : 'hover:bg-[#0F766E]/15'
                }`}
              >
                <div
                  className={`w-1 h-16 rounded-full transition-colors ${
                    isSplitDragging
                      ? 'bg-[#0F766E]'
                      : 'bg-[#CBD5E1] group-hover:bg-[#0F766E]'
                  }`}
                />
              </div>

              {/* Right Column: Top Easy Test & Package Selection + Bottom Billing & Payment (Automatically fills remaining screen width) */}
              <div className="w-full lg:flex-1 flex flex-col gap-2 min-w-0 lg:pl-1">
                <div style={{ order: Math.min(cardsLayout.profiles.order, cardsLayout.singleTests.order) }}>
                  <PatientForm
                    patient={patient}
                    setPatient={setPatient}
                    availableTests={testMasters}
                    selectedTestIds={results.map((r) => r.testId)}
                    selectedResults={results}
                    onAddTests={handleAddTests}
                    onApplyProfile={handleApplyProfile}
                    onSaveCustomProfile={handleSaveCustomProfile}
                    onDeleteProfile={handleDeleteProfile}
                    onDeleteTest={handleDeleteTest}
                    language={language}
                    savedReports={reports}
                    profiles={profiles}
                    doctorNames={activeDoctorNames}
                    onDoctorsChange={() => setDoctorProfiles(getStoredDoctorProfiles())}
                    onSelectReportFromHistory={handleSelectReportFromHistory}
                    renderMode="tests-only"
                    registrationLayout={effectiveLayouts.registration}
                    testSelectionLayout="dual"
                    useShortTestNames={settings.useShortTestNames !== false}
                    compactProMode={true}
                    onAdvanceStage={handleProAdvanceToResults}
                    layoutEditMode={layoutEditMode}
                    cardsLayout={cardsLayout}
                    onAdjustCard={handleAdjustCard}
                    onMoveCardOrder={handleMoveCardOrder}
                    onToggleCardEditMode={handleToggleLayoutEditMode}
                  />
                </div>

                {cardsLayout.billingPayment?.column !== 'left' && (
                  <BillingCalculator
                    billing={billing}
                    setBilling={setBilling}
                    grossCalculated={grossCalculated}
                    totalTestCostCalculated={totalTestCostCalculated}
                    outsourceCostCalculated={outsourceCostCalculated}
                    results={results}
                    onUpdateResult={handleUpdateResult}
                    patient={patient}
                    doctorProfile={matchedDoctorProfile}
                    language={language}
                    useShortTestNames={settings.useShortTestNames !== false}
                    compactLayout={true}
                    gstRate={activeGstRate}
                    layoutEditMode={layoutEditMode}
                    cardsLayout={cardsLayout}
                    onAdjustCard={handleAdjustCard}
                    onMoveCardOrder={handleMoveCardOrder}
                    onToggleCardEditMode={handleToggleLayoutEditMode}
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 animate-in fade-in">
              <ResultEntryTable
                results={results}
                testMasters={testMasters}
                patientGender={patient.gender}
                patientAge={patient.age}
                patientAgeUnit={patient.ageUnit}
                patientIdOrName={patient.patientId || patient.fullName}
                savedReports={reports}
                currentReportId={activeReportId}
                onUpdateResult={handleUpdateResult}
                onRemoveResult={handleRemoveResult}
                onQuickAddCustomTest={handleQuickAddCustomTest}
                onBatchUpdateResults={setResults}
                criticalContactLogs={criticalContactLogs}
                onLogCriticalContact={handleLogCriticalContact}
                resultEditHistory={resultEditHistory}
                language={language}
                screenLayout={effectiveLayouts.resultEntry}
                useShortTestNames={settings.useShortTestNames !== false}
                onSaveParameterOptions={handleSaveParameterOptions}
                onSaveParameterDefaultResult={handleSaveParameterDefaultResult}
                onSyncParameterRange={handleSyncParameterRange}
                onSyncParameterRangeMulti={handleSyncParameterRangeMulti}
                onSyncParameterUnit={handleSyncParameterUnit}
                onSyncParameterTestName={handleSyncParameterTestName}
              />

              {incompleteSaveWarning !== null && (
                <div className="bg-amber-50 border-2 border-[#92400E] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-base text-[#263746] shadow-sm">
                  <div>
                    <div className="font-black text-[#92400E]">
                      {isMr
                        ? `⚠️ सावधान: ${incompleteSaveWarning} चाचण्यांचे रिझल्ट अद्याप रिकामे आहेत (Incomplete Results • 5.3)`
                        : `⚠️ Warning: ${incompleteSaveWarning} test parameter(s) are still blank (5.3)`}
                    </div>
                    <div className="text-sm font-medium text-[#4B5563] mt-0.5">
                      {isMr
                        ? 'हा रिपोर्ट "Draft / Pending" म्हणून जतन करायचा का पूर्ण ("Completed") म्हणून?'
                        : 'Save as Draft until results arrive, or confirm saving as Completed anyway?'}
                    </div>
                  </div>
                  <div className="flex items-center flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveReport(true, 'Draft')}
                      className="min-h-[42px] px-4 py-2 bg-[#92400E] hover:bg-amber-800 text-white rounded-xl font-bold cursor-pointer"
                    >
                      {isMr ? 'Draft म्हणून जतन करा' : 'Save as Draft'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveReport(true, 'Completed')}
                      className="min-h-[42px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl font-bold cursor-pointer"
                    >
                      {isMr ? 'Completed जतन करा' : 'Confirm Completed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncompleteSaveWarning(null)}
                      className="min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-[#263746] rounded-xl font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {results.length > 0 && (
                <div className="py-1">
                  {!showNotesSection && !overallInterpretation ? (
                    <button
                      type="button"
                      onClick={() => setShowNotesSection(true)}
                      className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-1.5 text-sm font-bold text-[#263746] hover:text-[#0F766E] bg-white hover:bg-teal-50 rounded-xl border border-[#CBD5E1] transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-[#0F766E]" />
                      <span>{isMr ? 'क्लिनिकल नोट्स व अंतिम शेरा जोडा (ऐच्छिक)' : 'Add Clinical Notes & Remarks (Optional)'}</span>
                    </button>
                  ) : (
                    <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 space-y-2.5 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[#263746]">
                        <div className="flex items-center gap-2">
                          <Stethoscope className="w-5 h-5 text-[#0F766E]" />
                          <h3 className="font-bold text-lg text-[#263746]">
                            {isMr ? 'क्लिनिकल नोट्स व अंतिम शेरा (Clinical Notes & Remarks):' : 'Clinical Notes & Remarks:'}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowFullNotesModal(true)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#F3F6F8] hover:bg-slate-200 text-[#1D4ED8] border border-slate-300 rounded-lg text-sm font-bold cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                            <span>{isMr ? 'पूर्ण मजकूर पहा' : 'View Full Text'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowNotesSection(false);
                              setOverallInterpretation('');
                            }}
                            className="min-h-[38px] px-3 py-1 text-sm font-bold text-[#B91C1C] hover:bg-rose-50 rounded-lg border border-rose-200 cursor-pointer"
                          >
                            {isMr ? 'नोट्स काढा' : 'Clear Notes'}
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={overallInterpretation}
                        onChange={(e) => setOverallInterpretation(normalizeLiveInput(e.target.value))}
                        onBlur={() => setOverallInterpretation((prev) => normalizeLiveInput(prev))}
                        placeholder={
                          isMr
                            ? "उदा. 'हिमोग्लोबिन कमी असल्याने लोहयुक्त आहाराची गरज व डॉक्टरांचा सल्ला घ्यावा'..."
                            : 'e.g. Clinical correlation advised...'
                        }
                        className="w-full min-h-[96px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-[#263746] focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/25"
                      />
                      <SpellingAssistBar
                        value={overallInterpretation}
                        onApply={(fixed) => setOverallInterpretation(fixed)}
                        language={language}
                      />
                    </div>
                  )}
                </div>
              )}

              {showFullNotesModal && (
                <div
                  onClick={() => setShowFullNotesModal(false)}
                  className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
                >
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="bg-white rounded-2xl max-w-2xl w-full border border-slate-300 shadow-2xl overflow-hidden"
                  >
                    <div className="bg-[#17324D] text-white px-5 py-3.5 flex items-center justify-between">
                      <h4 className="font-bold text-lg">
                        {isMr ? 'संपूर्ण क्लिनिकल नोट्स व अंतिम शेरा' : 'Full Clinical Notes & Interpretation'}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowFullNotesModal(false)}
                        className="min-h-[40px] px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold cursor-pointer"
                      >
                        ✕ {isMr ? 'बंद करा' : 'Close'}
                      </button>
                    </div>
                    <div className="p-5 space-y-3">
                      <textarea
                        rows={7}
                        value={overallInterpretation}
                        onChange={(e) => setOverallInterpretation(normalizeLiveInput(e.target.value))}
                        onBlur={() => setOverallInterpretation((prev) => normalizeLiveInput(prev))}
                        placeholder={isMr ? 'सविस्तर क्लिनिकल नोट्स येथे लिहा...' : 'Write detailed clinical notes here...'}
                        className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-base text-[#263746] focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/25"
                      />
                      <SpellingAssistBar
                        value={overallInterpretation}
                        onApply={(fixed) => setOverallInterpretation(fixed)}
                        language={language}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Sticky Bottom Action Bar (Pro Pilot Compact) */}
          <div className="sticky bottom-1 z-30 bg-white/95 backdrop-blur-md py-1.5 px-3 rounded-xl shadow-md border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isResultsView) {
                    autoSaveDraftOnNavigate(1);
                    setWorkflowStage(1);
                    setCurrentStep(1);
                  } else {
                    autoSaveDraftOnNavigate(1);
                    setActiveTab('dashboard');
                  }
                }}
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] border border-[#CBD5E1] rounded-lg text-xs font-bold transition cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isResultsView ? (isMr ? 'नोंदणी व बिल' : 'Entry & Billing') : isMr ? 'डॅशबोर्ड' : 'Dashboard'}</span>
              </button>
              <div className="text-xs font-extrabold text-[#263746] truncate">
                {patient.fullName || (isMr ? 'नवीन रुग्ण' : 'New Patient')}
                {results.length > 0 && (
                  <>
                    {' • '}
                    <span className="text-[#1D4ED8]">
                      {results.length} {isMr ? 'चाचण्या' : 'tests'}
                    </span>
                    {' • '}
                    <span className="text-[#166534] font-mono font-black tabular-nums">₹{billing.netPatientPayable}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 shrink-0">
              {!isResultsView ? (
                <button
                  type="button"
                  id="primary-save-next-btn"
                  onClick={handleProAdvanceToResults}
                  className="min-h-[34px] flex items-center gap-1.5 px-4 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-black rounded-lg shadow-xs transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-[#1D4ED8]"
                  title={isMr ? 'सर्व नोंदी आपोआप सेव्ह होतात' : 'All changes auto-save automatically'}
                >
                  <ArrowRight className="w-3.5 h-3.5 text-white" />
                  <span>{isMr ? 'पुढे (Next) →' : 'Next →'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (handleSaveReport()) {
                      handleOpenPrintReport();
                    }
                  }}
                  className="min-h-[34px] flex items-center gap-1.5 px-4 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-black rounded-lg shadow-xs transition cursor-pointer"
                  title={isMr ? 'सर्व नोंदी आपोआप सेव्ह होतात (शॉर्टकट: F2)' : 'Auto-save active (Shortcut: F2)'}
                >
                  <ArrowRight className="w-3.5 h-3.5 text-white" />
                  <span>{isMr ? 'पुढे: रिपोर्ट प्रिव्ह्यू →' : 'Next: Preview Report →'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsSplitView((prev) => !prev)}
                className="min-h-[34px] flex items-center gap-1 px-2.5 py-1 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] border border-slate-300 text-xs font-bold rounded-lg transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{isMr ? 'प्रिव्ह्यू' : 'Preview'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPrintInvoice}
                className="min-h-[34px] flex items-center gap-1 px-2.5 py-1 bg-[#1D4ED8] hover:bg-blue-800 text-white text-xs font-bold rounded-lg shadow-2xs transition cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5 text-white" />
                <span>{isMr ? 'पावती' : 'Receipt'}</span>
              </button>

              {isResultsView && (
                <button
                  type="button"
                  onClick={handleOpenPrintReport}
                  className="min-h-[34px] flex items-center gap-1 px-3 py-1 bg-[#17324D] hover:bg-slate-800 text-white text-xs font-black rounded-lg shadow-xs transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-white" />
                  <span>{isMr ? 'रिपोर्ट प्रिंट' : 'Print'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        <FastActionToolbar
          onSave={handleSaveReport}
          onPrintReport={handleOpenPrintReport}
          onPrintInvoice={handleOpenPrintInvoice}
          onNewPatient={handleStartNewPatientScreen}
          isSplitView={isSplitView}
          onToggleSplitView={() => setIsSplitView((prev) => !prev)}
          patientName={patient.fullName}
          netPayable={billing.netPatientPayable}
          resultsCount={results.length}
          language={language}
          hiddenUiModules={settings.hiddenUiModules || []}
        />

        <GuidedWorkflowStepper
          currentStep={currentStep}
          onStepClick={(step) => {
            setCurrentStep(step);
            if (step === 1) setWorkflowStage(1);
            else if (step === 2 || step === 3 || step === 4) setWorkflowStage(2);
            else if (step === 5) setWorkflowStage(3);
            else if (step === 6) setIsSplitView(true);
            else if (step === 7) handleOpenPrintReport();
          }}
          patient={patient}
          results={results}
          billing={billing}
          language={language}
        />

        {/* 3-Stage Clean Clinical Contrast Tabs */}
        <div className="bg-white rounded-xl border border-[#E9EEF2] shadow-xs p-2 flex flex-wrap items-center justify-between gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1 min-w-0">
            <button
              type="button"
              id="workflow-stage-tab-1"
              onClick={() => {
                setWorkflowStage(1);
                setCurrentStep(1);
              }}
              className={`min-h-[46px] flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-sm sm:text-base font-extrabold transition cursor-pointer ${
                workflowStage === 1
                  ? 'bg-[#0F766E] text-white shadow-sm ring-2 ring-[#0F766E]/30'
                  : isStage1Done
                    ? 'bg-emerald-50 text-[#166534] border border-emerald-300 hover:bg-emerald-100'
                    : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1] hover:bg-slate-200'
              }`}
              title="Alt+1"
            >
              <span className="flex items-center gap-2 truncate">
                <User className="w-4 h-4 shrink-0" />
                <span className="truncate">{isMr ? '१. रुग्ण नोंदणी' : '1. Patient Info'}</span>
              </span>
              <span
                className={`text-xs font-mono px-2 py-0.5 rounded shrink-0 ${
                  workflowStage === 1 ? 'bg-[#17324D] text-white' : 'bg-white text-[#263746] border border-slate-300'
                }`}
              >
                {formatLayoutBadge(effectiveLayouts.registration)}
              </span>
            </button>

            <button
              type="button"
              id="workflow-stage-tab-2"
              onClick={() => {
                setWorkflowStage(2);
                setCurrentStep(2);
              }}
              className={`min-h-[46px] flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-sm sm:text-base font-extrabold transition cursor-pointer ${
                workflowStage === 2
                  ? 'bg-[#0F766E] text-white shadow-sm ring-2 ring-[#0F766E]/30'
                  : isStage2Done
                    ? 'bg-emerald-50 text-[#166534] border border-emerald-300 hover:bg-emerald-100'
                    : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1] hover:bg-slate-200'
              }`}
              title="Alt+2"
            >
              <span className="flex items-center gap-2 truncate">
                <FlaskConical className="w-4 h-4 shrink-0" />
                <span className="truncate">{isMr ? '२. चाचण्या, प्रोफाईल्स व बिलिंग' : '2. Tests & Billing'}</span>
              </span>
              <span
                className={`text-xs font-mono px-2 py-0.5 rounded shrink-0 ${
                  workflowStage === 2 ? 'bg-[#17324D] text-white' : 'bg-white text-[#263746] border border-slate-300'
                }`}
              >
                {results.length > 0 ? `${results.length} • ` : ''}
                {formatLayoutBadge(effectiveLayouts.testSelection)}
              </span>
            </button>

            <button
              type="button"
              id="workflow-stage-tab-3"
              onClick={() => {
                setWorkflowStage(3);
                setCurrentStep(5);
              }}
              className={`min-h-[46px] flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl text-sm sm:text-base font-extrabold transition cursor-pointer ${
                workflowStage === 3
                  ? 'bg-[#0F766E] text-white shadow-sm ring-2 ring-[#0F766E]/30'
                  : isStage3Done
                    ? 'bg-emerald-50 text-[#166534] border border-emerald-300 hover:bg-emerald-100'
                    : 'bg-[#F3F6F8] text-[#263746] border border-[#CBD5E1] hover:bg-slate-200'
              }`}
              title="Alt+3"
            >
              <span className="flex items-center gap-2 truncate">
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span className="truncate">{isMr ? '३. निकाल व रिपोर्ट' : '3. Results & Report'}</span>
              </span>
              <span
                className={`text-xs font-mono px-2 py-0.5 rounded shrink-0 ${
                  workflowStage === 3 ? 'bg-[#17324D] text-white' : 'bg-white text-[#263746] border border-slate-300'
                }`}
              >
                {results.length > 0 ? `${filledResultsCount}/${results.length} • ` : ''}
                {formatLayoutBadge(effectiveLayouts.resultEntry)}
              </span>
            </button>
          </div>
        </div>

        {/* Stage 1: Patient Info */}
        {workflowStage === 1 && (
          <div className="space-y-3 animate-in fade-in">
            <PatientForm
              patient={patient}
              setPatient={setPatient}
              availableTests={testMasters}
              selectedTestIds={results.map((r) => r.testId)}
              onAddTests={handleAddTests}
              onApplyProfile={handleApplyProfile}
              onSaveCustomProfile={handleSaveCustomProfile}
              onDeleteProfile={handleDeleteProfile}
              onDeleteTest={handleDeleteTest}
              language={language}
              savedReports={reports}
              profiles={profiles}
              doctorNames={activeDoctorNames}
              onDoctorsChange={() => setDoctorProfiles(getStoredDoctorProfiles())}
              onSelectReportFromHistory={handleSelectReportFromHistory}
              renderMode="patient-only"
              registrationLayout={effectiveLayouts.registration}
              testSelectionLayout={effectiveLayouts.testSelection}
              useShortTestNames={settings.useShortTestNames !== false}
              onNewPatientClick={handleStartNewPatientScreen}
              onAdvanceStage={() => {
                setWorkflowStage(2);
                setCurrentStep(2);
              }}
            />
          </div>
        )}

        {/* Stage 2: Tests & Billing */}
        {workflowStage === 2 && (
          <div className="space-y-3 animate-in fade-in">
            <PatientForm
              patient={patient}
              setPatient={setPatient}
              availableTests={testMasters}
              selectedTestIds={results.map((r) => r.testId)}
              selectedResults={results}
              onAddTests={handleAddTests}
              onApplyProfile={handleApplyProfile}
              onSaveCustomProfile={handleSaveCustomProfile}
              onDeleteProfile={handleDeleteProfile}
              onDeleteTest={handleDeleteTest}
              language={language}
              savedReports={reports}
              profiles={profiles}
              doctorNames={activeDoctorNames}
              onDoctorsChange={() => setDoctorProfiles(getStoredDoctorProfiles())}
              onSelectReportFromHistory={handleSelectReportFromHistory}
              renderMode="tests-only"
              registrationLayout={effectiveLayouts.registration}
              testSelectionLayout={effectiveLayouts.testSelection}
              useShortTestNames={settings.useShortTestNames !== false}
              onAdvanceStage={() => {
                setWorkflowStage(3);
                setCurrentStep(5);
              }}
            />
            <BillingCalculator
              billing={billing}
              setBilling={setBilling}
              grossCalculated={grossCalculated}
              totalTestCostCalculated={totalTestCostCalculated}
              outsourceCostCalculated={outsourceCostCalculated}
              results={results}
              onUpdateResult={handleUpdateResult}
              patient={patient}
              doctorProfile={matchedDoctorProfile}
              language={language}
              useShortTestNames={settings.useShortTestNames !== false}
              gstRate={activeGstRate}
            />
          </div>
        )}

        {/* Stage 3: Results & Final Report */}
        {workflowStage === 3 && (
          <div className="space-y-3 animate-in fade-in">
            <ResultEntryTable
              results={results}
              testMasters={testMasters}
              patientGender={patient.gender}
              patientAge={patient.age}
              patientAgeUnit={patient.ageUnit}
              patientIdOrName={patient.patientId || patient.fullName}
              savedReports={reports}
              currentReportId={activeReportId}
              onUpdateResult={handleUpdateResult}
              onRemoveResult={handleRemoveResult}
              onQuickAddCustomTest={handleQuickAddCustomTest}
              onBatchUpdateResults={setResults}
              criticalContactLogs={criticalContactLogs}
              onLogCriticalContact={handleLogCriticalContact}
              resultEditHistory={resultEditHistory}
              language={language}
              screenLayout={effectiveLayouts.resultEntry}
              useShortTestNames={settings.useShortTestNames !== false}
              onSaveParameterOptions={handleSaveParameterOptions}
              onSaveParameterDefaultResult={handleSaveParameterDefaultResult}
              onSyncParameterRange={handleSyncParameterRange}
              onSyncParameterRangeMulti={handleSyncParameterRangeMulti}
              onSyncParameterUnit={handleSyncParameterUnit}
              onSyncParameterTestName={handleSyncParameterTestName}
            />

            {incompleteSaveWarning !== null && (
              <div className="bg-amber-50 border-2 border-[#92400E] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-base text-[#263746] shadow-sm">
                <div>
                  <div className="font-black text-[#92400E]">
                    {isMr
                      ? `⚠️ सावधान: ${incompleteSaveWarning} चाचण्यांचे रिझल्ट अद्याप रिकामे आहेत (Incomplete Results • 5.3)`
                      : `⚠️ Warning: ${incompleteSaveWarning} test parameter(s) are still blank (5.3)`}
                  </div>
                  <div className="text-sm font-medium text-[#4B5563] mt-0.5">
                    {isMr
                      ? 'हा रिपोर्ट "Draft / Pending" म्हणून जतन करायचा का पूर्ण ("Completed") म्हणून?'
                      : 'Save as Draft until results arrive, or confirm saving as Completed anyway?'}
                  </div>
                </div>
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSaveReport(true, 'Draft')}
                    className="min-h-[42px] px-4 py-2 bg-[#92400E] hover:bg-amber-800 text-white rounded-xl font-bold cursor-pointer"
                  >
                    {isMr ? 'Draft म्हणून जतन करा' : 'Save as Draft'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveReport(true, 'Completed')}
                    className="min-h-[42px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl font-bold cursor-pointer"
                  >
                    {isMr ? 'Completed जतन करा' : 'Confirm Completed'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncompleteSaveWarning(null)}
                    className="min-h-[42px] px-3 py-2 bg-white border border-slate-300 text-[#263746] rounded-xl font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            {results.length > 0 && (
              <div className="py-1">
                {!showNotesSection && !overallInterpretation ? (
                  <button
                    type="button"
                    onClick={() => setShowNotesSection(true)}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-base font-bold text-[#263746] hover:text-[#0F766E] bg-white hover:bg-teal-50 rounded-xl border border-[#CBD5E1] transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#0F766E]" />
                    <span>{isMr ? 'क्लिनिकल नोट्स व अंतिम शेरा जोडा (ऐच्छिक)' : 'Add Clinical Notes & Remarks (Optional)'}</span>
                  </button>
                ) : (
                  <div className="bg-white rounded-xl border border-[#CBD5E1] p-4 space-y-2.5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#263746]">
                      <div className="flex items-center gap-2">
                        <Stethoscope className="w-5 h-5 text-[#0F766E]" />
                        <h3 className="font-bold text-lg text-[#263746]">
                          {isMr ? 'क्लिनिकल नोट्स व अंतिम शेरा (Clinical Notes & Remarks):' : 'Clinical Notes & Remarks:'}
                        </h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowFullNotesModal(true)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 bg-[#F3F6F8] hover:bg-slate-200 text-[#1D4ED8] border border-slate-300 rounded-lg text-sm font-bold cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                          <span>{isMr ? 'पूर्ण मजकूर पहा' : 'View Full Text'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNotesSection(false);
                            setOverallInterpretation('');
                          }}
                          className="min-h-[38px] px-3 py-1 text-sm font-bold text-[#B91C1C] hover:bg-rose-50 rounded-lg border border-rose-200 cursor-pointer"
                        >
                          {isMr ? 'नोट्स काढा' : 'Clear Notes'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={overallInterpretation}
                      onChange={(e) => setOverallInterpretation(normalizeLiveInput(e.target.value))}
                      onBlur={() => setOverallInterpretation((prev) => normalizeLiveInput(prev))}
                      placeholder={
                        isMr
                          ? "उदा. 'हिमोग्लोबिन कमी असल्याने लोहयुक्त आहाराची गरज व डॉक्टरांचा सल्ला घ्यावा'..."
                          : 'e.g. Clinical correlation advised...'
                      }
                      className="w-full min-h-[96px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base text-[#263746] focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/25"
                    />
                    <SpellingAssistBar
                      value={overallInterpretation}
                      onApply={(fixed) => setOverallInterpretation(fixed)}
                      language={language}
                    />
                  </div>
                )}
              </div>
            )}

            {showFullNotesModal && (
              <div
                onClick={() => setShowFullNotesModal(false)}
                className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white rounded-2xl max-w-2xl w-full border border-slate-300 shadow-2xl overflow-hidden"
                >
                  <div className="bg-[#17324D] text-white px-5 py-3.5 flex items-center justify-between">
                    <h4 className="font-bold text-lg">
                      {isMr ? 'संपूर्ण क्लिनिकल नोट्स व अंतिम शेरा' : 'Full Clinical Notes & Interpretation'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowFullNotesModal(false)}
                      className="min-h-[40px] px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-bold cursor-pointer"
                    >
                      ✕ {isMr ? 'बंद करा' : 'Close'}
                    </button>
                  </div>
                  <div className="p-5 space-y-3">
                    <textarea
                      rows={7}
                      value={overallInterpretation}
                      onChange={(e) => setOverallInterpretation(normalizeLiveInput(e.target.value))}
                      onBlur={() => setOverallInterpretation((prev) => normalizeLiveInput(prev))}
                      placeholder={isMr ? 'सविस्तर क्लिनिकल नोट्स येथे लिहा...' : 'Write detailed clinical notes here...'}
                      className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-base text-[#263746] focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/25"
                    />
                    <SpellingAssistBar
                      value={overallInterpretation}
                      onApply={(fixed) => setOverallInterpretation(fixed)}
                      language={language}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sticky Bottom Stage Control Bar */}
        <div className="sticky bottom-1.5 z-30 bg-white/95 backdrop-blur-md p-2.5 px-4 rounded-xl shadow-md border border-[#CBD5E1] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              id="bottom-back-button"
              onClick={() => {
                if (workflowStage > 1) {
                  const prevStg = (workflowStage - 1) as 1 | 2 | 3;
                  setWorkflowStage(prevStg);
                  setCurrentStep(prevStg === 1 ? 1 : 3);
                } else {
                  setActiveTab('dashboard');
                }
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] border border-[#CBD5E1] rounded-xl text-base font-bold transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isMr ? 'मागे' : 'Back'}</span>
            </button>
            <div className="text-base font-extrabold text-[#263746] truncate">
              {patient.fullName || (isMr ? 'नवीन रुग्ण' : 'New Patient')}
              {results.length > 0 && (
                <>
                  {' • '}
                  <span className="text-[#1D4ED8]">
                    {results.length} {isMr ? 'चाचण्या' : 'tests'}
                  </span>
                  {' • '}
                  <span className="text-[#166534] font-mono font-black">₹{billing.netPatientPayable}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2 shrink-0">
            <button
              type="button"
              id="bottom-next-button"
              onClick={handleAdvanceStage}
              className="min-h-[48px] flex items-center gap-2 px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-base font-black rounded-xl shadow-sm transition cursor-pointer"
              title={isMr ? 'सर्व नोंदी आपोआप सेव्ह होतात' : 'All changes auto-save automatically'}
            >
              <span>{workflowStage < 3 ? (isMr ? 'पुढे (Next) →' : 'Next →') : isMr ? 'पुढे: प्रिव्ह्यू →' : 'Next: Preview →'}</span>
              <ArrowRight className="w-4 h-4 text-white" />
            </button>

            <button
              type="button"
              id="bottom-preview-button"
              onClick={() => setIsSplitView((prev) => !prev)}
              className={`min-h-[44px] flex items-center gap-1.5 px-4 py-2 text-base font-bold rounded-xl border transition cursor-pointer ${
                isSplitView
                  ? 'bg-amber-400 text-[#263746] border-amber-500'
                  : 'bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] border-slate-300'
              }`}
            >
              <Eye className="w-4 h-4" />
              <span>{isMr ? 'प्रिव्ह्यू पहा' : 'Print Preview'}</span>
            </button>

            <button
              type="button"
              id="bottom-receipt-button"
              onClick={handleOpenPrintInvoice}
              className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 bg-[#1D4ED8] hover:bg-blue-800 text-white text-base font-bold rounded-xl shadow-2xs transition cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-white" />
              <span>{isMr ? 'पावती' : 'Receipt'}</span>
            </button>

            {workflowStage !== 1 && (
              <button
                type="button"
                id="bottom-print-button"
                onClick={handleOpenPrintReport}
                className="min-h-[48px] flex items-center gap-2 px-5 py-2.5 bg-[#17324D] hover:bg-slate-800 text-white text-base font-black rounded-xl shadow-sm transition cursor-pointer"
              >
                <Printer className="w-4 h-4 text-white" />
                <span>{isMr ? 'रिपोर्ट प्रिंट' : 'Print'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      style={
        {
          '--pl-ui-font-px': `${settings.uiFontSizePx ?? 15}px`,
          '--pl-ui-line-height': `${settings.uiLineHeight ?? 1.38}`,
        } as React.CSSProperties
      }
      className={`patholab-ui font-scale-${uiFontSize} flex flex-col transition-colors ${
        isDesktopView ? 'min-h-screen xl:h-screen xl:overflow-hidden w-full overflow-x-auto' : 'min-h-screen w-full'
      } ${
        theme === 'dark'
          ? 'theme-dark bg-[#0B1622] text-slate-100'
          : theme === 'colorful'
            ? 'theme-colorful text-[#263746]'
            : 'bg-[#F3F6F8] text-[#263746]'
      }`}
    >
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 bg-slate-950 text-white px-5 py-2.5 rounded-xl shadow-2xl text-xs sm:text-sm font-extrabold border border-sky-400 animate-in fade-in slide-in-from-top-4">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <OfflineIndicator language={language} />

      <div
        className="patholab-workspace-zoom flex-1 flex flex-col min-h-0"
        style={{ '--pl-ui-zoom': (settings.uiZoomPct ?? 100) / 100 } as React.CSSProperties}
      >
        <Header
          activeTab={activeTab}
          setActiveTab={(tab) => {
            flushSilentReportAutoSave();
            setActiveTab(tab);
            setPrintView(null);
          }}
          language={language}
          setLanguage={handleSetLanguage}
          settings={effectiveSettings}
          onUpdateSettings={(updated) => {
            setSettings(updated);
            saveSettings(updated);
          }}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={handleToggleSidebar}
          isDesktopView={isDesktopView}
          onToggleDesktopView={handleToggleDesktopView}
          onLockScreen={() => setIsScreenLocked(true)}
          onOpenBillSearch={() => setShowGlobalBillSearch(true)}
          onOpenBarcodeStudio={() => {
            setBarcodeStudioTab('stickers');
            setShowBarcodeStudio(true);
          }}
        />

        <div className={`flex-1 flex w-full ${isDesktopView ? 'overflow-hidden min-h-0' : 'overflow-hidden'}`}>
          {!printView && (
            <LeftNavPanel
              activeModule={currentNavModule}
              onSelectModule={handleSelectNavModule}
              isCollapsed={isSidebarCollapsed}
              onToggleCollapse={handleToggleSidebar}
              pendingReportsCount={pendingReportsCount}
              completedReportsCount={completedReportsCount}
              outOfStockCount={outOfStockCount}
              language={language}
              hiddenUiModules={settings.hiddenUiModules || []}
            />
          )}

          <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
            {!printView && (
              <MultiScreenTabs
                tabs={workspaceTabs}
                activeTabId={activeSessionId}
                onSelectTab={handleSelectWorkspaceTab}
                onCloseTab={handleCloseWorkspaceTab}
                onNewPatientTab={handleStartNewPatientScreen}
                isSplitView={isSplitView}
                onToggleSplitView={() => setIsSplitView((prev) => !prev)}
                experienceMode={experienceMode}
                onToggleExperienceMode={handleToggleExperienceMode}
                screenWidth={activeScreenPref.width}
                onChangeScreenWidth={handleChangeScreenWidth}
                screenScale={activeScreenPref.scale}
                onStepScreenScale={handleStepScreenScale}
                language={language}
              />
            )}

            {!printView &&
              !quarantineBannerDismissed &&
              (Boolean(settings.corruptStorageQuarantineNotice) || quarantinedCount > 0) && (
                <div className="mx-3 mt-2 bg-amber-50 border-2 border-amber-500 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 shadow-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {settings.corruptStorageQuarantineNotice ||
                        (isMr
                          ? `⚠️ ${quarantinedCount} सदोष स्टोरेज की (Quarantined Storage Key) वेगळ्या ठेवल्या आहेत. तपासणीसाठी Security & Audit उघडा.`
                          : `⚠️ ${quarantinedCount} corrupt storage key(s) quarantined safely. Open Security & Audit to inspect.`)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenGovernance('security')}
                      className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs cursor-pointer"
                    >
                      {isMr ? 'तपशील पहा' : 'Inspect'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuarantineBannerDismissed(true)}
                      className="px-2 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold text-xs cursor-pointer"
                    >
                      {isMr ? 'बंद करा' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              )}

            <main
              style={
                !printView && !isSplitView && activeScreenPref.scale !== 100
                  ? ({ zoom: activeScreenPref.scale / 100 } as React.CSSProperties)
                  : undefined
              }
              className={`flex-1 w-full mx-auto ${
                printView
                  ? 'max-w-none p-2'
                  : isDesktopView
                    ? `${getScreenWidthContainerClass(activeScreenPref.width, activeScreenKey, isSplitView)} py-2 pb-4`
                    : isSplitView
                      ? 'max-w-[99vw] p-2 sm:p-3 pb-10'
                      : `${getScreenWidthContainerClass(activeScreenPref.width, activeScreenKey, false)} p-2 sm:p-3 pb-10`
              }`}
            >
              {printView === 'report' && reportToPrint && (
                <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'प्रिंट प्रिव्ह्यू लोड होत आहे...' : 'Loading print preview...'}</div>}>
                  <PrintableReport
                    report={reportToPrint}
                    settings={effectiveSettings}
                    testMasters={testMasters}
                    onBack={() => {
                      setAutoPrintPending(false);
                      setPrintView(null);
                    }}
                    onGoToEntryBilling={handleGoToEntryBillingFromPrint}
                    onNewPatient={handleStartNewPatientScreen}
                    language={language}
                    onAuthorizeUnpaidRelease={handleAuthorizeUnpaidRelease}
                    onUpdateReportStatus={(newStatus, reason) =>
                      handleUpdateReportStatusForId(reportToPrint.id, newStatus, reason)
                    }
                    onUpdatePageShifts={(shifts) => handleUpdatePageShiftsForReport(reportToPrint.id, shifts)}
                    onReorderReportResults={(next) => handleReorderReportResults(reportToPrint.id, next)}
                    onUpdateSettings={handleSaveSettings}
                    onUpdateReportProfileInterpretation={(overrides) =>
                      handleUpdateReportProfileInterpretation(reportToPrint.id, overrides)
                    }
                    autoTriggerPrint={autoPrintPending}
                    onAutoTriggerPrintConsumed={() => setAutoPrintPending(false)}
                  />
                </Suspense>
              )}

              {printView === 'invoice' && reportToPrint && (
                <SafeLazyBoundary
                  language={language}
                  label={isMr ? 'बिल प्रिंट पेज' : 'Bill print page'}
                  onBack={() => {
                    setAutoPrintPending(false);
                    setPrintView(null);
                  }}
                >
                  <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'बिल प्रिव्ह्यू लोड होत आहे...' : 'Loading bill preview...'}</div>}>
                    <PrintableInvoice
                      report={reportToPrint}
                      settings={effectiveSettings}
                      onBack={() => {
                        setAutoPrintPending(false);
                        setPrintView(null);
                      }}
                      onGoToEntryBilling={handleGoToEntryBillingFromPrint}
                      onInvoiceUpdated={handleSyncReportsAfterInvoiceMutation}
                      onSelectBillReport={(rep, target) =>
                        handleSelectReportFromHistory(rep, target || 'invoice')
                      }
                      language={language}
                      autoTriggerPrint={autoPrintPending}
                      onAutoTriggerPrintConsumed={() => setAutoPrintPending(false)}
                    />
                  </Suspense>
                </SafeLazyBoundary>
              )}

              {!printView && (
                <>
                  {activeTab !== 'new-report' && (
                    <div className="mb-3 bg-[#17324D] text-white p-2.5 px-4 rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-base sm:text-lg font-bold text-white">
                          {activeTab === 'dashboard' && (isMr ? '📊 मुख्य डॅशबोर्ड व थेट विश्लेषण' : '📊 Lab Dashboard')}
                          {activeTab === 'patient-history' && (isMr ? '📂 रुग्ण इतिहास व पावत्या' : '📂 Patient History')}
                          {activeTab === 'accounts' && (isMr ? '💰 दैनिक हिशोब व डे-बुक (Accounts)' : '💰 Accounts & Day Book')}
                          {activeTab === 'inventory' && (isMr ? '📦 रिएजंट किट्स व स्टॉक (Inventory)' : '📦 Reagent Stock')}
                          {activeTab === 'outsource-tests' && (isMr ? '🚚 आउटसोर्स चाचण्या (External Lab)' : '🚚 Outsourced Tests Tracker')}
                          {activeTab === 'test-master' && (isMr ? '🧪 चाचण्यांची यादी व नॉर्मल रेंज' : '🧪 Test Master & Ranges')}
                          {activeTab === 'profile-builder' && (isMr ? '📑 प्रोफाईल पॅकेज बिल्डर व कॅटलॉग' : '📑 Profile Builder & Catalogue')}
                          {activeTab === 'settings' && (isMr ? '⚙️ लॅब सेटिंग्ज व बॅकअप' : '⚙️ Lab Settings & Backup')}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowDoctorStatementModal(true)}
                          className="flex items-center gap-1 px-2.5 py-1 bg-indigo-700 hover:bg-indigo-600 text-white font-bold text-xs rounded-lg shadow-xs transition cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5 text-indigo-200" />
                          <span>{isMr ? '🩺 डॉक्टर लेजर' : 'Doctor Ledger'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('new-report')}
                          className="flex items-center gap-1.5 px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-lg shadow-xs transition cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>{isMr ? '← मुख्य नोंदणी फॉर्म' : '← Back to Entry Form'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {activeTab === 'dashboard' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'डॅशबोर्ड लोड होत आहे...' : 'Loading dashboard...'}</div>}>
                      <Dashboard
                        reports={reports}
                        testMasters={testMasters}
                        profiles={profiles}
                        expenses={expenses}
                        inventory={inventory}
                        doctorProfiles={doctorProfiles}
                        settings={settings}
                        language={language}
                        onNavigateTab={(tab, options) => {
                          if (options?.stage) {
                            setWorkflowStage(options.stage);
                            setCurrentStep(options.stage === 1 ? 1 : options.stage === 2 ? 2 : 5);
                          }
                          if (options?.historyFilter) {
                            setHistoryStatusFilter(options.historyFilter);
                          } else if (tab === 'patient-history') {
                            setHistoryStatusFilter('All');
                          }
                          setActiveTab(tab);
                        }}
                        onSelectReportToPrint={handleSelectReportFromHistory}
                        onNewPatientClick={handleStartNewPatientScreen}
                        onOpenDoctorLedger={() => setShowDoctorStatementModal(true)}
                        onUpdateSettings={handleSaveSettings}
                        onOpenGovernance={handleOpenGovernance}
                        onOpenAiAssistant={() => setShowAiAssistantModal(true)}
                      />
                    </Suspense>
                  )}

                  {activeTab === 'new-report' &&
                    (isSplitView && !isPreviewMinimized ? (
                      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 pb-20 items-start">
                        <div
                          className={`${
                            splitRatio === '60-40'
                              ? 'xl:col-span-7'
                              : splitRatio === '40-60'
                                ? 'xl:col-span-5'
                                : 'xl:col-span-6'
                          } space-y-2 sm:space-y-2.5 min-w-0`}
                        >
                          {renderPatientEntryContent()}
                        </div>

                        <div
                          className={`${
                            splitRatio === '60-40'
                              ? 'xl:col-span-5'
                              : splitRatio === '40-60'
                                ? 'xl:col-span-7'
                                : 'xl:col-span-6'
                          } xl:sticky xl:top-[68px] space-y-1.5 xl:max-h-[calc(100vh-84px)] flex flex-col min-w-0`}
                        >
                          <div className="pl-chrome-bar border-2 p-1.5 rounded-xl shadow-xs flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Eye className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                              <span className="text-xs font-extrabold text-[#152230] whitespace-nowrap">
                                {isMr ? 'थेट प्रिव्ह्यू' : 'Live Preview'}
                              </span>
                              <div className="hidden sm:flex items-center gap-0.5 ml-0.5 bg-[#E7ECF2] border border-[#7C8B9E] p-0.5 rounded-lg">
                                {(
                                  [
                                    { id: '60-40', label: '40%' },
                                    { id: '50-50', label: '50%' },
                                    { id: '40-60', label: '60%' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setSplitRatio(opt.id)}
                                    className={`pl-btn-tactile px-1.5 py-0.5 rounded text-[10px] font-extrabold cursor-pointer border ${
                                      splitRatio === opt.id
                                        ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                                        : 'bg-white text-[#152230] border-[#94A3B8] hover:bg-[#F1F5F9]'
                                    }`}
                                    title={isMr ? `प्रिव्ह्यू रुंदी ${opt.label}` : `Preview Width ${opt.label}`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center flex-wrap gap-1">
                              {splitRightMode === 'report' && (
                                <div className="flex items-center gap-0.5 bg-[#E7ECF2] border border-[#7C8B9E] p-0.5 rounded-lg">
                                  {(
                                    [
                                      { z: 'fit', label: 'Fit' },
                                      { z: 0.65, label: '65%' },
                                      { z: 0.8, label: '80%' },
                                      { z: 1, label: '100%' },
                                    ] as const
                                  ).map((item) => (
                                    <button
                                      key={String(item.z)}
                                      type="button"
                                      onClick={() => setPreviewZoom(item.z)}
                                      className={`pl-btn-tactile px-1.5 py-0.5 rounded text-[10px] font-extrabold cursor-pointer border ${
                                        previewZoom === item.z
                                          ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                                          : 'bg-white text-[#152230] border-[#94A3B8] hover:bg-[#F1F5F9]'
                                      }`}
                                    >
                                      {item.label}
                                    </button>
                                  ))}
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => setSplitRightMode('report')}
                                className={`pl-btn-tactile px-2 py-0.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer border whitespace-nowrap ${
                                  splitRightMode === 'report'
                                    ? 'bg-[#1D4ED8] text-white border-[#1E3A8A] shadow-xs'
                                    : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
                                }`}
                              >
                                {isMr ? 'A4 रिपोर्ट' : 'A4 Report'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSplitRightMode('invoice')}
                                className={`pl-btn-tactile px-2 py-0.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer border whitespace-nowrap ${
                                  splitRightMode === 'invoice'
                                    ? 'bg-[#0F766E] text-white border-[#0A4F49] shadow-xs'
                                    : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
                                }`}
                              >
                                {isMr ? 'पावती' : 'Bill'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReportToPrint(currentReportObject);
                                  setPrintView(splitRightMode);
                                }}
                                title={isMr ? 'पूर्ण स्क्रीनमध्ये पहा (Full Screen)' : 'Expand Full Screen'}
                                className="pl-btn-tactile px-2 py-0.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] border border-[#93C5FD] rounded-lg transition cursor-pointer text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap"
                              >
                                <Maximize2 className="w-3 h-3" />
                                <span>{isMr ? 'पूर्ण स्क्रीन' : 'Full'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsPreviewMinimized(true)}
                                title={isMr ? 'प्रिव्ह्यू छोटे करा (Minimize)' : 'Minimize Preview'}
                                className="pl-btn-tactile px-2 py-0.5 bg-white hover:bg-[#F1F5F9] text-[#152230] border border-[#64748B] rounded-lg transition cursor-pointer text-[11px] font-extrabold"
                              >
                                _
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsSplitView(false);
                                  setIsPreviewMinimized(false);
                                }}
                                title={isMr ? 'स्प्लिट स्क्रीन बंद करा' : 'Close Split View'}
                                className="pl-btn-tactile px-2 py-0.5 bg-white hover:bg-red-50 text-[#991B1B] border border-[#DC2626]/60 rounded-lg transition cursor-pointer text-[11px] font-extrabold"
                              >
                                ✕
                              </button>
                            </div>
                          </div>

                          <div className="flex-1 overflow-y-auto overflow-x-auto rounded-xl border border-slate-300 bg-slate-200/70 p-1.5 shadow-inner min-h-[380px]">
                            <SafeLazyBoundary
                              language={language}
                              label={splitRightMode === 'invoice' ? (isMr ? 'बिल प्रिव्ह्यू' : 'Bill preview') : (isMr ? 'रिपोर्ट प्रिव्ह्यू' : 'Report preview')}
                              onBack={() => setIsSplitView(false)}
                            >
                              <Suspense fallback={<div className="p-6 text-center text-xs font-bold text-slate-600">{isMr ? 'प्रिव्ह्यू लोड होत आहे...' : 'Loading preview...'}</div>}>
                                {splitRightMode === 'report' ? (
                                  <PrintableReport
                                    report={currentReportObject}
                                    settings={effectiveSettings}
                                    testMasters={testMasters}
                                    onBack={() => setIsSplitView(false)}
                                    language={language}
                                    onAuthorizeUnpaidRelease={handleAuthorizeUnpaidRelease}
                                    onUpdateReportStatus={(newStatus, reason) =>
                                      handleUpdateReportStatusForId(currentReportObject.id, newStatus, reason)
                                    }
                                    onUpdatePageShifts={(shifts) =>
                                      handleUpdatePageShiftsForReport(currentReportObject.id, shifts)
                                    }
                                    onReorderReportResults={(next) =>
                                      handleReorderReportResults(currentReportObject.id, next)
                                    }
                                    onUpdateSettings={handleSaveSettings}
                                    onUpdateReportProfileInterpretation={(overrides) =>
                                      handleUpdateReportProfileInterpretation(currentReportObject.id, overrides)
                                    }
                                    previewZoom={previewZoom}
                                    isCompactSplitPreview={true}
                                  />
                                ) : (
                                  <PrintableInvoice
                                    report={currentReportObject}
                                    settings={effectiveSettings}
                                    onBack={() => setIsSplitView(false)}
                                    onInvoiceUpdated={handleSyncReportsAfterInvoiceMutation}
                                    onSelectBillReport={(rep, target) =>
                                      handleSelectReportFromHistory(rep, target || 'invoice')
                                    }
                                    language={language}
                                  />
                                )}
                              </Suspense>
                            </SafeLazyBoundary>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="pb-6 space-y-2">
                        {isSplitView && isPreviewMinimized && (
                          <div className="pl-chrome-bar border-2 px-3.5 py-2 rounded-xl flex items-center justify-between gap-2 shadow-xs">
                            <span className="text-xs font-extrabold text-[#152230]">
                              {isMr ? 'थेट A4 प्रिव्ह्यू पॅनेल लपवले आहे' : 'Live A4 Preview is minimized'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setIsPreviewMinimized(false)}
                                className="pl-btn-tactile px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49] text-xs font-extrabold rounded-lg cursor-pointer"
                              >
                                {isMr ? 'प्रिव्ह्यू पुन्हा दाखवा (Restore)' : 'Restore Preview'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsSplitView(false);
                                  setIsPreviewMinimized(false);
                                }}
                                className="px-2 py-1 text-slate-300 hover:text-white text-xs font-bold cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        )}
                        {renderPatientEntryContent()}
                      </div>
                    ))}

                  {activeTab === 'patient-history' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                      <PatientHistory
                        reports={reports}
                        onSelectReportToPrint={handleSelectReportFromHistory}
                        onEditReport={handleEditReportFromHistory}
                        onDuplicateReport={handleDuplicateReportFromHistory}
                        onDeleteReport={handleDeleteReportFromHistory}
                        language={language}
                        controlledStatusFilter={historyStatusFilter}
                        onStatusFilterChange={setHistoryStatusFilter}
                        settings={effectiveSettings}
                        onPaymentUpdated={handleSyncReportsAfterInvoiceMutation}
                      />
                    </Suspense>
                  )}

                  {activeTab === 'accounts' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                      <AccountsDayBook
                        reports={reports}
                        expenses={expenses}
                        onExpensesChange={(updated) => {
                          setExpenses(updated);
                          saveStoredExpenses(updated);
                          setReports(getStoredReports());
                        }}
                        settings={settings}
                        language={language}
                      />
                    </Suspense>
                  )}

                  {activeTab === 'inventory' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                      <InventoryManager
                        inventory={inventory}
                        onInventoryChange={(updated) => {
                          setInventory(updated);
                          saveStoredInventory(updated);
                        }}
                        settings={settings}
                        language={language}
                      />
                    </Suspense>
                  )}

                  {activeTab === 'outsource-tests' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                      <OutsourceTracker
                        reports={reports}
                        language={language}
                        onUpdateOutsourceStatus={handleUpdateOutsourceStatus}
                        onOpenReport={(rep) => handleEditReportFromHistory(rep)}
                      />
                    </Suspense>
                  )}

                  {activeTab === 'test-master' && (
                    <div className="space-y-2">
                      {confirmResetTests && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
                          <span className="font-bold">
                            {isMr
                              ? 'सर्व चाचण्यांची मूळ नॉर्मल रेंज व डीफॉल्ट यादी रिसेट करायची का?'
                              : 'Confirm resetting all tests to default ranges & rates?'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={confirmAndResetDefaults}
                              className="px-3 py-1 bg-rose-600 text-white rounded font-bold cursor-pointer"
                            >
                              {isMr ? 'होय, रिसेट करा' : 'Confirm Reset'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmResetTests(false)}
                              className="px-2.5 py-1 bg-white border border-amber-300 text-slate-700 rounded font-bold cursor-pointer"
                            >
                              {isMr ? 'रद्द' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      )}
                      <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                        <TestMasterManager
                          testMasters={testMasters}
                          onSaveTests={handleSaveTests}
                          onResetDefaults={handleResetDefaults}
                          onProfilesSynced={(updatedProfiles) => setProfiles(updatedProfiles)}
                          language={language}
                        />
                      </Suspense>
                    </div>
                  )}

                  {activeTab === 'profile-builder' && (
                    <div className="space-y-2">
                      {confirmResetProfiles && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
                          <span className="font-bold">
                            {isMr ? 'सर्व डीफॉल्ट प्रोफाईल्स रिसेट करायचे आहेत का?' : 'Confirm resetting all profiles to defaults?'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const def = resetProfilesToDefault();
                                setProfiles(def);
                                setConfirmResetProfiles(false);
                                showToast(isMr ? 'डीफॉल्ट प्रोफाईल्स रिस्टोअर केले!' : 'Default profiles restored!');
                              }}
                              className="px-3 py-1 bg-rose-600 text-white rounded font-bold cursor-pointer"
                            >
                              {isMr ? 'होय, रिसेट करा' : 'Confirm Reset'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmResetProfiles(false)}
                              className="px-2.5 py-1 bg-white border border-amber-300 text-slate-700 rounded font-bold cursor-pointer"
                            >
                              {isMr ? 'रद्द' : 'Cancel'}
                            </button>
                          </div>
                        </div>
                      )}
                      <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                        <ProfileBuilder
                          profiles={profiles}
                          testMasters={testMasters}
                          onSaveProfiles={(updated) => {
                            setProfiles(updated);
                            saveStoredProfiles(updated);
                            showToast(isMr ? '✅ प्रोफाईल मास्टर यशस्वीरीत्या सेव्ह केले!' : '✅ Profiles master successfully saved!');
                          }}
                          onResetDefaults={() => setConfirmResetProfiles(true)}
                          language={language}
                        />
                      </Suspense>
                    </div>
                  )}

                  {activeTab === 'settings' && (
                    <Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-600">{isMr ? 'लोड होत आहे...' : 'Loading...'}</div>}>
                      <SettingsModal
                        settings={settings}
                        onSaveSettings={handleSaveSettings}
                        language={language}
                        onOpenGovernance={handleOpenGovernance}
                        onOpenAiAssistant={() => setShowAiAssistantModal(true)}
                        onOpenBarcodeStudio={(tab) => {
                          setBarcodeStudioTab(tab || 'stickers');
                          setShowBarcodeStudio(true);
                        }}
                        effectiveLayouts={effectiveLayouts}
                        currentTheme={theme}
                        onToggleTheme={handleToggleTheme}
                        uiFontSize={uiFontSize}
                        onChangeUiFontSize={handleChangeUiFontSize}
                        onApplyLayouts={handleApplyLayouts}
                        onRevertPreviousLayout={handleRevertPreviousLayout}
                        onNumberingReset={(target, nextVal) => {
                          if (!patient.fullName.trim() && results.length === 0) {
                            const patch: Partial<PatientInfo> = {};
                            if (target === 'patient' || target === 'both' || target === 'all') {
                              patch.patientId = getNextSequentialPatientId(reports, undefined, patient.reportDate);
                            }
                            if (target === 'uhid' || target === 'all') {
                              patch.uhid = getNextSequentialUhid(reports);
                            }
                            if (Object.keys(patch).length > 0) {
                              setPatient((prev) => ({ ...prev, ...patch }));
                            }
                          }
                          showToast(
                            target === 'bill'
                              ? isMr
                                ? `✅ पुढील Bill No ${new Date().getFullYear()}/${nextVal} पासून सुरू होईल!`
                                : `✅ Next Bill No set to start from ${new Date().getFullYear()}/${nextVal}!`
                              : target === 'uhid'
                              ? isMr
                                ? `✅ पुढील UHID ${nextVal} पासून सुरू होईल!`
                                : `✅ Next UHID set to start from ${nextVal}!`
                              : isMr
                                ? `✅ पुढील Patient ID #${nextVal} पासून सुरू होईल!`
                                : `✅ Next Patient ID set to start from #${nextVal}!`
                          );
                        }}
                      />
                    </Suspense>
                  )}

                  {activeTab !== 'new-report' && (
                    <div className="pt-6 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setActiveTab('new-report')}
                        className="pl-btn-tactile flex items-center gap-2 px-6 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49] font-extrabold text-sm rounded-xl shadow-xs cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4 text-teal-100" />
                        <span>{isMr ? '← मुख्य फॉर्मकडे परत जा (नवीन रुग्ण व बिल तयार करा)' : '← Back to Main Patient Form'}</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </main>

            {activeTab !== 'new-report' && (
              <footer className="no-print mt-auto py-2 pl-chrome-bar-deep text-center text-xs border-t-2 font-bold">
                <div className="w-full px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
                  <p className="text-[#152230]">
                    PathoLab Pro Master Desktop · {settings.labName} ·{' '}
                    {isMr ? 'विंडोज कॉम्प्युटर व ब्राउझरवर १००% ऑफलाइन कार्यक्षम' : '100% Offline Ready on Windows PC'}
                  </p>
                  <p className="font-mono text-xs px-2 py-0.5 rounded bg-white text-[#0F524C] border border-[#0F766E] font-extrabold">
                    v{APP_VERSION}
                  </p>
                </div>
              </footer>
            )}
          </div>
        </div>

        {!printView && (
          <BottomStatusBar
            pendingReportsCount={pendingReportsCount}
            lastBackupDate={settings.lastDailyBackupDate}
            lastAutoSaveTime={lastAutoSaveTime || undefined}
            language={language}
            onOpenSubWindow={(win) => setActiveSubWindow(win)}
            activeSubWindow={activeSubWindow}
            onOpenAiAssistant={() => setShowAiAssistantModal(true)}
            onOpenGovernance={() => handleOpenGovernance('backup')}
          />
        )}
      </div>

      {showDoctorStatementModal && (
        <Suspense fallback={null}>
          <DoctorStatementModal
            doctors={doctorProfiles}
            reports={reports}
            settings={settings}
            language={language}
            isOpen={showDoctorStatementModal}
            onClose={() => setShowDoctorStatementModal(false)}
            onAddDoctor={(newDoc) => {
              const updated = addDoctorProfileRecord(newDoc);
              setDoctorProfiles(updated);
              showToast(isMr ? 'नवीन डॉक्टर यशस्वीरीत्या जोडले!' : 'Doctor profile added!');
            }}
            onUpdateDoctor={(doctorId, patch) => {
              const updated = updateDoctorProfileRecord(doctorId, patch);
              setDoctorProfiles(updated);
              showToast(isMr ? 'डॉक्टर कमिशन / माहिती अद्ययावत केली!' : 'Doctor profile updated!');
            }}
            onDeleteDoctor={(doctorId) => {
              const target = doctorProfiles.find((d) => d.id === doctorId);
              const updated = deleteDoctorProfileRecord(doctorId);
              setDoctorProfiles(updated);
              if (target && doesDoctorNameMatch(target.name, patient.referringDoctor)) {
                setPatient((prev) => ({ ...prev, isSelfPatient: true, referringDoctor: 'Self' }));
              }
              showToast(
                isMr
                  ? 'डॉक्टर नाव दोन्ही यादीतून यशस्वीरीत्या हटवले!'
                  : 'Doctor deleted and synced across all lists!'
              );
            }}
          />
        </Suspense>
      )}

      {showAiAssistantModal && (
        <Suspense fallback={null}>
          <AiAssistantModal
            isOpen={showAiAssistantModal}
            onClose={() => setShowAiAssistantModal(false)}
            language={language}
            settings={settings}
            onUpdateSettings={handleSaveSettings}
            reports={reports}
            inventory={inventory}
            onOpenGovernanceTab={(tab) => handleOpenGovernance(tab)}
            onSettingsRestored={(restored) => {
              setSettings(restored);
              setTheme(restored.theme || 'light');
              showToast(
                isMr
                  ? '✅ आधीची Settings यशस्वीरीत्या परत आणली (रुग्णांचे रिपोर्ट्स सुरक्षित आहेत)!'
                  : '✅ Pre-Change Settings restored cleanly (Patient records safe)!'
              );
            }}
          />
        </Suspense>
      )}

      {showGovernanceModal && (
        <Suspense fallback={null}>
          <SystemGovernanceModal
            isOpen={showGovernanceModal}
            onClose={() => setShowGovernanceModal(false)}
            initialTab={governanceInitialTab}
            settings={settings}
            onUpdateSettings={handleSaveSettings}
            reports={reports}
            onReportsRestored={(restoredReports) => {
              setReports(restoredReports);
              showToast(isMr ? '✅ डेटा यशस्वीरीत्या रिस्टोअर / अद्ययावत झाला!' : '✅ Reports database restored/synced!');
            }}
            onFullDatabaseRefresh={refreshAllAppStores}
            inventory={inventory}
            language={language}
          />
        </Suspense>
      )}

      {paymentConfirmOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border-2 border-[#0F766E] p-5 space-y-4 text-[#17324D]">
            <div className="space-y-1">
              <h3 className="text-lg font-black text-[#17324D]">
                {isMr ? 'पेमेंट स्थिती तपासा' : 'Confirm Payment Status'}
              </h3>
              <p className="text-sm text-[#475569]">
                {isMr
                  ? `एकूण देय रक्कम ₹${billing.netPatientPayable} आहे, पण जमा रक्कम ₹0 दिसत आहे. पुढे जाण्यापूर्वी कृपया निवड करा:`
                  : `Total payable is ₹${billing.netPatientPayable}, but Paid amount is ₹0. Please confirm before continuing:`}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  const paidAmt = billing.netPatientPayable;
                  const updatedBilling = {
                    ...billing,
                    paidAmount: paidAmt,
                    balanceAmount: 0,
                    paymentStatus: 'Paid' as const,
                    paymentMode: billing.paymentMode === 'Due / Pending' ? 'Cash' : billing.paymentMode,
                  };
                  setBilling(updatedBilling);
                  setPaymentConfirmOpen(false);
                  setWorkflowStage(3);
                  setCurrentStep(5);
                  showToast(isMr ? `✅ ₹${paidAmt} पूर्ण जमा नोंदवले व आपोआप सेव्ह झाले!` : `✅ Marked Paid ₹${paidAmt} & auto-saved!`);
                }}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-black text-sm cursor-pointer"
              >
                {isMr ? `✓ पूर्ण जमा (Full Paid ₹${billing.netPatientPayable})` : `✓ Full Paid (₹${billing.netPatientPayable})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  const dueKey = `${activeReportId || patient.patientId || 'new'}:${billing.netPatientPayable}`;
                  setConfirmedDueReportKey(dueKey);
                  setBilling((prev) => ({
                    ...prev,
                    paidAmount: 0,
                    balanceAmount: prev.netPatientPayable,
                    paymentStatus: 'Unpaid',
                    paymentMode: 'Due / Pending',
                  }));
                  setPaymentConfirmOpen(false);
                  setWorkflowStage(3);
                  setCurrentStep(5);
                  showToast(isMr ? `⚠️ उधारी / बाकी ₹${billing.netPatientPayable} नोंदवले व पुढे गेलो` : `⚠️ Marked Due ₹${billing.netPatientPayable} & continued`);
                }}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-400 text-amber-900 font-bold text-sm cursor-pointer"
              >
                {isMr ? `थकीत / उधारी (Due ₹${billing.netPatientPayable})` : `Mark Due / Credit (₹${billing.netPatientPayable})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentConfirmOpen(false);
                  setTimeout(() => {
                    const el = document.getElementById('billing-paid-amount-input') as HTMLInputElement | null;
                    el?.focus();
                    el?.select();
                  }, 60);
                }}
                className="w-full min-h-[40px] px-4 py-2 rounded-xl bg-[#F3F6F8] hover:bg-slate-200 border border-[#CBD5E1] text-[#17324D] font-bold text-sm cursor-pointer"
              >
                {isMr ? 'जमा रक्कम भरा (Enter Amount)' : 'Enter Partial Amount'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeSubWindow && (
        <Suspense fallback={null}>
          <WindowManager
            activeWindow={activeSubWindow}
            onClose={() => setActiveSubWindow(null)}
            savedReports={reports}
            testMasters={testMasters}
            doctorProfiles={doctorProfiles}
            language={language}
            onSelectPatient={(selectedRep) => {
              handleSelectReportFromHistory(selectedRep, 'report');
              setActiveSubWindow(null);
            }}
            onEditPatient={(selectedRep) => {
              handleEditReportFromHistory(selectedRep);
              setActiveSubWindow(null);
            }}
          />
        </Suspense>
      )}

      {showGlobalBillSearch && (
        <Suspense fallback={null}>
          <BillSearchModal
            isOpen={showGlobalBillSearch}
            onClose={() => setShowGlobalBillSearch(false)}
            onSelectRecord={(rep, target) => {
              setShowGlobalBillSearch(false);
              handleSelectReportFromHistory(rep, target);
            }}
            onEditRecord={(rep) => {
              setShowGlobalBillSearch(false);
              handleEditReportFromHistory(rep);
            }}
            onPaymentUpdated={handleSyncReportsAfterInvoiceMutation}
            language={language}
            variant="modal"
            currentReportId={reportToPrint?.id || activeReportId}
          />
        </Suspense>
      )}

      {quickPayReport && (
        <QuickPayModal
          report={quickPayReport}
          language={language}
          onClose={() => setQuickPayReport(null)}
          onPaymentSaved={handleSyncReportsAfterInvoiceMutation}
        />
      )}

      {showLayoutSavePrompt && (
        <div
          onClick={() => setShowLayoutSavePrompt(false)}
          className="no-print fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-md w-full border-2 border-amber-500 shadow-2xl p-5 space-y-4 text-[#152230]"
          >
            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-extrabold">
                {isMr ? 'चौकटींचे बदल सेव्ह करायचे का?' : 'Save Card Layout Changes?'}
              </h3>
              <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                {isMr
                  ? 'तुम्ही फक्त आतल्या चौकटींचा आकार किंवा जागा बदलली आहे. कोणताही रुग्ण डेटा, बिल किंवा इतर सेटिंग डिलीट होणार नाही.'
                  : 'Only inner card sizes/positions changed. No patient data, bills, or settings will be affected.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleResetCardLayout}
                className="min-h-[38px] px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-[#92400E] border border-amber-400 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                {isMr ? '↩ मूळ डिफॉल्ट (1-Click)' : '↩ Default Reset'}
              </button>
              <button
                type="button"
                onClick={handleCancelCardLayout}
                className="min-h-[38px] px-3.5 py-1.5 bg-white hover:bg-slate-100 text-[#152230] border border-[#94A3B8] rounded-xl text-xs font-bold cursor-pointer"
              >
                {isMr ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveCardLayout}
                className="min-h-[38px] px-4 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-xs font-extrabold cursor-pointer shadow-xs"
              >
                {isMr ? '✓ सेव्ह करा' : '✓ Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBarcodeStudio && (
        <Suspense fallback={null}>
          <BarcodeStudioModal
            isOpen={showBarcodeStudio}
            onClose={() => setShowBarcodeStudio(false)}
            language={language}
            settings={effectiveSettings}
            reports={reports}
            initialReport={reportToPrint || reports.find((r) => r.id === activeReportId) || null}
            initialTab={barcodeStudioTab}
            onOpenReport={(rep) => {
              setShowBarcodeStudio(false);
              handleSelectReportFromHistory(rep, 'report');
            }}
            onReportsUpdated={() => {
              setReports(getStoredReports());
            }}
          />
        </Suspense>
      )}

      {scannerToast && (
        <div className="no-print fixed bottom-16 right-4 z-[9999] max-w-sm bg-[#17324D] text-white border-2 border-teal-400 rounded-2xl shadow-2xl p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-teal-300">
                {isMr ? 'बारकोड स्कॅन झाला' : 'Barcode Scanned'}
              </div>
              <div className="font-mono text-sm font-extrabold">{scannerToast.raw}</div>
              {scannerToast.report ? (
                <div className="text-xs text-slate-200 mt-0.5">
                  {scannerToast.report.patient.fullName} · PID #{scannerToast.report.patient.patientId}
                </div>
              ) : (
                <div className="text-xs text-amber-300 mt-0.5">
                  {isMr ? 'हा बारकोड कोणत्याही रुग्णाशी जुळला नाही.' : 'No matching patient found.'}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setScannerToast(null)}
              className="text-slate-300 hover:text-white text-xs font-bold px-1.5 py-0.5 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center gap-2">
            {scannerToast.report && (
              <button
                type="button"
                onClick={() => {
                  const rep = scannerToast.report!;
                  setScannerToast(null);
                  handleSelectReportFromHistory(rep, 'report');
                }}
                className="flex-1 min-h-[34px] px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                {isMr ? 'रिपोर्ट उघडा' : 'Open Report'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setScannerToast(null);
                setBarcodeStudioTab('scanner');
                setShowBarcodeStudio(true);
              }}
              className="min-h-[34px] px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-lg cursor-pointer"
            >
              {isMr ? 'स्कॅनर पॅनेल' : 'Scanner'}
            </button>
          </div>
        </div>
      )}

      {Boolean(settings.enableLoginLock && isScreenLocked) && (
        <Suspense fallback={null}>
          <LoginGateModal
            isOpen={Boolean(settings.enableLoginLock && isScreenLocked)}
            settings={settings}
            language={language}
            onAuthenticated={(_user, updatedSettings) => {
              setSettings(updatedSettings);
              saveSettings(updatedSettings);
              setIsScreenLocked(false);
            }}
          />
        </Suspense>
      )}
      <StorageHealthBanner language={language} />
    </div>
  );
}
