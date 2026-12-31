import React, { useState, useMemo } from 'react';
import { PatientInfo, TestParameter, TestResultValue, PatientLabReport, ProfilePackage, ScreenLayoutMode } from '../types/pathology';
import {
  User,
  Phone,
  Stethoscope,
  Calendar,
  Search,
  Plus,
  Minus,
  Check,
  Sparkles,
  History,
  FileText,
  Receipt,
  Trash2,
  ChevronRight,
  ChevronLeft,
  X,
  Settings,
  RotateCcw,
  Layers,
  AlertTriangle,
  Maximize2,
  ClipboardList,
  Pencil,
} from 'lucide-react';
import { getStoredDoctors, addStoredDoctor, deleteStoredDoctor, getStoredProfiles, isDoctorNameSelf } from '../utils/storage';
import { formatINR, calculateAgeFromDob } from '../utils/calculator';
import { normalizeLiveInput, capitalizeProperly } from '../utils/textFormatting';
import { getDisplayTestName, matchesTestSearch } from '../utils/testDisplay';
import { formatNumericUhid, findUhidMatchesForForm } from '../utils/uhidHelper';
import { SpellingAssistBar } from './SpellingAssistBar';
import { DateInputDMY, formatIsoToDMY } from './DateInputDMY';
import {
  SHORTCUT_CATEGORIES,
  ShortcutCategoryId,
  CustomShortcutMap,
  getCustomShortcutMap,
  saveCustomShortcutMap,
  getTestIdsForShortcut,
  matchProfileSearch,
} from '../utils/shortcutCategories';
import { ShortcutCategoryModal } from './ShortcutCategoryModal';
import { BILIRUBIN_PANEL_IDS } from '../utils/cbcOrder';
import { WorkspaceCardControls } from './WorkspaceCardControls';
import {
  getCardStyleFromLayout,
  type WorkspaceCardConfig,
  type WorkspaceCardId,
  type WorkspaceCardsLayoutMap,
} from '../utils/workspaceCardLayout';

const BILI_UNIFIED_IDS = new Set<string>([
  'lft-tbili',
  'lft-dbili',
  'lft-ibili',
  'lft-total-bili',
  'lft-direct-bili',
]);

function isBilirubinSubId(id: string): boolean {
  return BILI_UNIFIED_IDS.has(String(id || '').toLowerCase());
}

function matchesUnifiedBilirubinQuery(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return (
    'bilirubin'.includes(q) ||
    'bili'.includes(q) ||
    'total bilirubin'.includes(q) ||
    'direct bilirubin'.includes(q) ||
    'indirect bilirubin'.includes(q) ||
    't.bili'.includes(q) ||
    'd.bili'.includes(q) ||
    'i.bili'.includes(q) ||
    'jaundice'.includes(q) ||
    'कावीळ'.includes(q) ||
    'बिलीरुबिन'.includes(q)
  );
}

interface PatientFormProps {
  patient: PatientInfo;
  setPatient: React.Dispatch<React.SetStateAction<PatientInfo>>;
  availableTests: TestParameter[];
  selectedTestIds: string[];
  selectedResults?: TestResultValue[];
  onAddTests: (testIds: string[]) => void;
  onApplyProfile?: (profile: ProfilePackage, mode: 'add' | 'remove') => void;
  onSaveCustomProfile?: (name: string, testIds: string[]) => void;
  onDeleteProfile?: (profileId: string) => void;
  onDeleteTest?: (testId: string) => void;
  language: 'mr' | 'en';
  savedReports?: PatientLabReport[];
  profiles?: ProfilePackage[];
  doctorNames?: string[];
  onDoctorsChange?: () => void;
  onSelectReportFromHistory?: (rep: PatientLabReport, mode: 'report' | 'invoice') => void;
  renderMode?: 'full' | 'patient-only' | 'tests-only';
  registrationLayout?: ScreenLayoutMode;
  testSelectionLayout?: ScreenLayoutMode;
  onAdvanceStage?: () => void;
  useShortTestNames?: boolean;
  compactProMode?: boolean;
  onNewPatientClick?: () => void;
  layoutEditMode?: boolean;
  cardsLayout?: WorkspaceCardsLayoutMap;
  onAdjustCard?: (cardId: WorkspaceCardId, patch: Partial<WorkspaceCardConfig>) => void;
  onMoveCardOrder?: (cardId: WorkspaceCardId, direction: 'up' | 'down') => void;
  onToggleCardEditMode?: () => void;
}

export const PatientForm: React.FC<PatientFormProps> = ({
  patient,
  setPatient,
  availableTests,
  selectedTestIds,
  selectedResults,
  onAddTests,
  onApplyProfile,
  onSaveCustomProfile,
  onDeleteProfile,
  onDeleteTest,
  language,
  savedReports = [],
  profiles = [],
  doctorNames,
  onDoctorsChange,
  onSelectReportFromHistory,
  renderMode = 'full',
  registrationLayout = 'compact',
  testSelectionLayout = 'dual',
  onAdvanceStage,
  useShortTestNames = true,
  compactProMode = false,
  onNewPatientClick,
  layoutEditMode = false,
  cardsLayout,
  onAdjustCard,
  onMoveCardOrder,
  onToggleCardEditMode,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ShortcutCategoryId>('all');
  const [hideSelectionGrids, setHideSelectionGrids] = useState<boolean>(() => {
    try {
      return localStorage.getItem('patholab_hide_test_grids_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleHideSelectionGrids = () => {
    setHideSelectionGrids((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('patholab_hide_test_grids_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [customShortcutMap, setCustomShortcutMap] = useState<CustomShortcutMap>(() => getCustomShortcutMap());
  const [showShortcutModal, setShowShortcutModal] = useState(false);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<
    | { kind: 'profile'; id: string; label: string }
    | { kind: 'test'; id: string; label: string }
    | null
  >(null);
  const [selectionCatalogFilter, setSelectionCatalogFilter] = useState<'all' | 'packages' | 'tests'>('all');
  const [showCustomProfileModal, setShowCustomProfileModal] = useState(false);
  const [customProfileName, setCustomProfileName] = useState('');
  const [customProfileSearch, setCustomProfileSearch] = useState('');
  const [customProfileSelectedTests, setCustomProfileSelectedTests] = useState<string[]>([]);

  // High-Speed Ergonomics: Keep secondary inputs collapsed by default
  const [showSecondaryPatientInfo, setShowSecondaryPatientInfo] = useState(false);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const doctorInputRef = React.useRef<HTMLInputElement>(null);
  const patientDropdownWrapRef = React.useRef<HTMLDivElement>(null);
  const doctorDropdownWrapRef = React.useRef<HTMLDivElement>(null);
  const testSearchWrapRef = React.useRef<HTMLDivElement>(null);

  const [activePatientMatchIdx, setActivePatientMatchIdx] = useState(-1);
  const [activeDoctorMatchIdx, setActiveDoctorMatchIdx] = useState(0);
  const [showTestQuickDropdown, setShowTestQuickDropdown] = useState(false);
  const [activeTestMatchIdx, setActiveTestMatchIdx] = useState(0);
  const [inlineDocFeedback, setInlineDocFeedback] = useState<string | null>(null);
  const [confirmInlineRemoveDoc, setConfirmInlineRemoveDoc] = useState(false);
  const [regGuidedStep, setRegGuidedStep] = useState<1 | 2 | 3>(1);
  const [testGuidedStep, setTestGuidedStep] = useState<1 | 2 | 3>(1);

  // Auto-focus on patient name on mount or when patient ID changes
  React.useEffect(() => {
    if (!patient.fullName && (renderMode === 'full' || renderMode === 'patient-only')) {
      nameInputRef.current?.focus();
    }
  }, [patient.id, renderMode]);

  // Patient History Lookup state
  const [showPatientHistoryModal, setShowPatientHistoryModal] = useState(false);
  const [showPatientDropdown, setShowPatientDropdown] = useState(false);
  const [showFullNotesModal, setShowFullNotesModal] = useState(false);

  // Referring Doctor State & Management
  const [doctorsList, setDoctorsList] = useState<string[]>(() =>
    doctorNames && doctorNames.length > 0 ? doctorNames : getStoredDoctors()
  );
  const [showDoctorDropdown, setShowDoctorDropdown] = useState(false);
  const [showDoctorManagerModal, setShowDoctorManagerModal] = useState(false);
  const [newDoctorInput, setNewDoctorInput] = useState('');
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<string | null>(null);

  React.useEffect(() => {
    setDoctorsList(doctorNames && doctorNames.length > 0 ? doctorNames : getStoredDoctors());
  }, [doctorNames]);

  React.useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (patientDropdownWrapRef.current && !patientDropdownWrapRef.current.contains(target)) {
        setShowPatientDropdown(false);
      }
      if (doctorDropdownWrapRef.current && !doctorDropdownWrapRef.current.contains(target)) {
        setShowDoctorDropdown(false);
      }
      if (testSearchWrapRef.current && !testSearchWrapRef.current.contains(target)) {
        setShowTestQuickDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const isDoctorSelf = (doc: string | undefined) => {
    const t = (doc || '').trim().toLowerCase();
    return !t || t.includes('self') || t.includes('स्वतः');
  };

  const isMr = language === 'mr';
  const trimmedName = patient.fullName.trim().toLowerCase();

  // Exact matching reports for this patient
  const matchedPatientReports = useMemo(() => {
    if (!trimmedName || savedReports.length === 0) return [];
    return savedReports
      .filter((r) => r.patient.fullName.trim().toLowerCase() === trimmedName)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [trimmedName, savedReports]);

  // Autocomplete patient suggestions when typing name or phone
  const suggestedPatients = useMemo(() => {
    if (!trimmedName || trimmedName.length < 1 || savedReports.length === 0) return [];
    const map = new Map<string, { patient: PatientInfo; reportCount: number; lastDate: string }>();
    savedReports.forEach((r) => {
      const p = r.patient;
      const key = p.fullName.trim().toLowerCase();
      if (key.includes(trimmedName) || (p.contact || '').includes(trimmedName)) {
        if (!map.has(key)) {
          map.set(key, { patient: p, reportCount: 1, lastDate: p.reportDate || r.createdAt.slice(0, 10) });
        } else {
          map.get(key)!.reportCount += 1;
        }
      }
    });
    return Array.from(map.values()).slice(0, 6);
  }, [trimmedName, savedReports]);

  // Family-safe repeat-patient & shared-mobile matching:
  // - Same Person = Name + Mobile OR Name + Age/Gender -> offer lifelong UHID reuse
  // - Shared Mobile (different name) = Family member -> list separately, NEVER auto-merge UHID
  const uhidMatches = useMemo(() => {
    return findUhidMatchesForForm(patient, savedReports);
  }, [
    patient.contact,
    patient.fullName,
    patient.age,
    patient.ageUnit,
    patient.gender,
    patient.patientId,
    savedReports,
  ]);
  const duplicateMatch = uhidMatches.samePersonReports[0] || null;
  const duplicatePrimaryUhid = uhidMatches.samePersonPrimaryUhid || (duplicateMatch ? formatNumericUhid(duplicateMatch.patient.uhid) : '');
  const isAlreadyLinkedToDuplicateUhid =
    Boolean(duplicatePrimaryUhid) && formatNumericUhid(patient.uhid) === duplicatePrimaryUhid;

  const dateChronologyWarning = useMemo(() => {
    const colDate = (patient.sampleCollectionDate || '').trim();
    const recDate = (patient.sampleReceivedDate || '').trim();
    const repDate = (patient.reportDate || '').trim();
    if (colDate && repDate && colDate > repDate) {
      return isMr
        ? `⚠️ सॅम्पल संकलन तारीख (${formatIsoToDMY(colDate)}) ही रिपोर्ट तारखेपेक्षा (${formatIsoToDMY(repDate)}) पुढची असू शकत नाही.`
        : `⚠️ Sample Collection Date (${formatIsoToDMY(colDate)}) cannot be after Report Date (${formatIsoToDMY(repDate)}).`;
    }
    if (colDate && recDate && colDate > recDate) {
      return isMr
        ? `⚠️ सॅम्पल संकलन तारीख (${formatIsoToDMY(colDate)}) ही प्राप्त तारखेपेक्षा (${formatIsoToDMY(recDate)}) पुढची असू शकत नाही.`
        : `⚠️ Sample Collection Date (${formatIsoToDMY(colDate)}) cannot be after Sample Received Date (${formatIsoToDMY(recDate)}).`;
    }
    if (recDate && repDate && recDate > repDate) {
      return isMr
        ? `⚠️ सॅम्पल प्राप्त तारीख (${formatIsoToDMY(recDate)}) ही रिपोर्ट तारखेपेक्षा (${formatIsoToDMY(repDate)}) पुढची असू शकत नाही.`
        : `⚠️ Sample Received Date (${formatIsoToDMY(recDate)}) cannot be after Report Date (${formatIsoToDMY(repDate)}).`;
    }
    return null;
  }, [patient.sampleCollectionDate, patient.sampleReceivedDate, patient.reportDate, isMr]);

  const handleDobChange = (dobStr: string) => {
    const calc = calculateAgeFromDob(dobStr);
    setPatient((prev) => ({
      ...prev,
      dob: dobStr,
      age: calc.age,
      ageUnit: calc.ageUnit,
    }));
  };

  const handleAutoFillFromDuplicate = (prevRep: PatientLabReport, preferredUhid?: string) => {
    setPatient((curr) => {
      const nextDoc = prevRep.patient.referringDoctor || curr.referringDoctor;
      const linkedUhid = formatNumericUhid(preferredUhid || prevRep.patient.uhid);
      return {
        ...curr,
        uhid: linkedUhid || curr.uhid,
        fullName: prevRep.patient.fullName || curr.fullName,
        age: prevRep.patient.age || curr.age,
        ageUnit: prevRep.patient.ageUnit || curr.ageUnit,
        dob: prevRep.patient.dob || curr.dob,
        gender: prevRep.patient.gender || curr.gender,
        contact: prevRep.patient.contact || curr.contact,
        address: prevRep.patient.address || curr.address,
        referringDoctor: nextDoc,
        isSelfPatient: isDoctorSelf(nextDoc),
        patientCategory: prevRep.patient.patientCategory || curr.patientCategory,
      };
    });
    setShowPatientDropdown(false);
  };

  // Doctor suggestions prioritized by initials/prefix (ignoring "Dr."/"डॉ." prefix)
  const filteredDoctors = useMemo(() => {
    const q = patient.referringDoctor.trim().toLowerCase();
    if (!q || q.includes('self') || q.includes('स्वतः')) return doctorsList;
    const normalizeDoc = (s: string) =>
      s
        .toLowerCase()
        .replace(/^(dr\.?|डॉ\.?)\s+/i, '')
        .trim();
    const nq = normalizeDoc(q);
    if (!nq) return doctorsList;

    const startsWithHits: string[] = [];
    const containsHits: string[] = [];
    doctorsList.forEach((d) => {
      const raw = d.toLowerCase();
      const stripped = normalizeDoc(d);
      const wordInitials = stripped
        .split(/\s+/)
        .map((w) => w[0] || '')
        .join('');
      if (stripped.startsWith(nq) || raw.startsWith(q) || wordInitials.startsWith(nq)) {
        startsWithHits.push(d);
      } else if (raw.includes(q) || stripped.includes(nq)) {
        containsHits.push(d);
      }
    });
    return [...startsWithHits, ...containsHits];
  }, [patient.referringDoctor, doctorsList]);

  const currentDoctorSaved = useMemo(() => {
    const q = (patient.referringDoctor || '').trim().toLowerCase();
    if (!q) return false;
    return doctorsList.some((d) => d.trim().toLowerCase() === q);
  }, [patient.referringDoctor, doctorsList]);

  const handleQuickSaveTypedDoctor = () => {
    const cleaned = capitalizeProperly(patient.referringDoctor.trim());
    if (!cleaned || isDoctorSelf(cleaned)) return;
    const updated = addStoredDoctor(cleaned);
    setDoctorsList(updated);
    onDoctorsChange?.();
    setPatient((prev) => ({
      ...prev,
      referringDoctor: cleaned,
      isSelfPatient: false,
    }));
    setShowDoctorDropdown(false);
    setInlineDocFeedback(isMr ? `✓ "${cleaned}" सेव्ह` : `✓ Saved "${cleaned}"`);
    window.setTimeout(() => setInlineDocFeedback(null), 2200);
  };

  const handleSelectSuggestedPatient = (prevPatient: PatientInfo) => {
    setPatient((prev) => {
      const nextDoc = prevPatient.referringDoctor || prev.referringDoctor;
      const linkedUhid = formatNumericUhid(prevPatient.uhid);
      return {
        ...prev,
        uhid: linkedUhid || prev.uhid,
        fullName: prevPatient.fullName,
        age: prevPatient.age || prev.age,
        ageUnit: prevPatient.ageUnit || prev.ageUnit,
        dob: prevPatient.dob || prev.dob,
        gender: prevPatient.gender || prev.gender,
        contact: prevPatient.contact || prev.contact,
        address: prevPatient.address || prev.address,
        referringDoctor: nextDoc,
        isSelfPatient: isDoctorSelf(nextDoc),
        patientCategory: prevPatient.patientCategory || prev.patientCategory,
      };
    });
    setShowPatientDropdown(false);
  };

  const handleSelectDoctor = (doc: string) => {
    setPatient((prev) => ({
      ...prev,
      referringDoctor: doc,
      isSelfPatient: isDoctorSelf(doc),
    }));
    setShowDoctorDropdown(false);
  };

  const handleAddDoctor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoctorInput.trim()) return;
    const trimmed = newDoctorInput.trim();
    const updated = addStoredDoctor(trimmed);
    setDoctorsList(updated);
    onDoctorsChange?.();
    setPatient((prev) => ({
      ...prev,
      referringDoctor: trimmed,
      isSelfPatient: isDoctorSelf(trimmed),
    }));
    setNewDoctorInput('');
  };

  const handleDeleteDoctor = (doc: string) => {
    if (isDoctorNameSelf(doc)) return;
    const updated = deleteStoredDoctor(doc);
    setDoctorsList(updated);
    setConfirmDeleteDoc(null);
    onDoctorsChange?.();
    if ((patient.referringDoctor || '').trim().toLowerCase() === doc.trim().toLowerCase()) {
      setPatient((prev) => ({
        ...prev,
        referringDoctor: 'Self',
        isSelfPatient: true,
      }));
    }
  };

  const activeProfiles = profiles && profiles.length > 0 ? profiles : getStoredProfiles();

  const numberedProfiles = useMemo(
    () =>
      activeProfiles
        .filter((prof) => prof.active !== false)
        .map((prof, idx) => ({ ...prof, displayNumber: idx + 1 })),
    [activeProfiles]
  );

  const allowedShortcutIds = useMemo(() => {
    if (categoryFilter === 'all' || categoryFilter === 'profiles') return null;
    return new Set(getTestIdsForShortcut(availableTests, categoryFilter, customShortcutMap));
  }, [availableTests, categoryFilter, customShortcutMap]);

  const filteredProfiles = useMemo(() => {
    if (!searchTerm.trim()) return numberedProfiles;
    return numberedProfiles.filter((prof) => matchProfileSearch(prof, prof.displayNumber, searchTerm));
  }, [numberedProfiles, searchTerm]);

  const validTestIdSet = useMemo(
    () => new Set(availableTests.map((t) => t.id)),
    [availableTests]
  );

  // Track exact testIds currently owned by each explicitly selected package (unique prof.id)
  const selectedPkgTestIdsByPkgId = useMemo(() => {
    const map = new Map<string, Set<string>>();
    (selectedResults || []).forEach((r) => {
      if (r.sourcePackageId && r.testId) {
        let set = map.get(r.sourcePackageId);
        if (!set) {
          set = new Set<string>();
          map.set(r.sourcePackageId, set);
        }
        set.add(r.testId);
      }
    });
    return map;
  }, [selectedResults]);

  const hasAnySourcePkg = selectedPkgTestIdsByPkgId.size > 0;

  // Legacy fallback (ONLY when no sourcePackageId exists anywhere on the report):
  // Find at most ONE exact 1-to-1 matching profile so duplicate-test profiles (e.g. CBC & CBC-PBS)
  // never both highlight together.
  const legacySingleExactMatchId = useMemo(() => {
    if (hasAnySourcePkg) return null;
    const uniqueSelectedIds = Array.from(new Set(selectedTestIds || [])).filter(Boolean);
    if (uniqueSelectedIds.length === 0) return null;
    const selectedSet = new Set(uniqueSelectedIds);
    for (const p of numberedProfiles) {
      const validProfIds = Array.from(new Set(p.testIds || [])).filter(
        (id) => Boolean(id) && validTestIdSet.has(id)
      );
      if (
        validProfIds.length > 0 &&
        validProfIds.length === uniqueSelectedIds.length &&
        validProfIds.every((id) => selectedSet.has(id))
      ) {
        return p.id;
      }
    }
    return null;
  }, [hasAnySourcePkg, numberedProfiles, selectedTestIds, validTestIdSet]);

  const isExactProfileSelected = (prof: { id: string; testIds: string[] }): boolean => {
    const validProfIds = Array.from(new Set(prof.testIds || [])).filter(
      (id) => Boolean(id) && validTestIdSet.has(id)
    );
    if (validProfIds.length === 0) return false;

    // 1. Primary rule: exact unique profile ID ownership via sourcePackageId.
    //    - Selecting CBC NEVER highlights "CBC with PBS", "CBC + ESR", or "CBC + Blood Group".
    //    - Selecting CBC + Sugar (or CBC + individual test ESR) keeps ALL actually clicked
    //      packages and tests highlighted simultaneously.
    //    - Removing even 1 test from a selected package immediately un-highlights that package.
    const ownedIds = selectedPkgTestIdsByPkgId.get(prof.id);
    if (ownedIds && ownedIds.size > 0) {
      return validProfIds.every((id) => ownedIds.has(id));
    }

    // 2. If packages are tracked on this report, never falsely highlight another package.
    if (hasAnySourcePkg) {
      return false;
    }

    // 3. Fallback for legacy reports without sourcePackageId: at most one strict exact match.
    return legacySingleExactMatchId === prof.id;
  };

  const bilirubinHeadTest = useMemo(
    () =>
      availableTests.find((t) => t.id === 'lft-tbili') ||
      availableTests.find((t) => t.id === 'lft-total-bili') ||
      null,
    [availableTests]
  );

  const filteredTests = useMemo(() => {
    const hasSearchQuery = searchTerm.trim().length > 0;
    // When actively searching, ALWAYS search across all tests regardless of shortcut group or 'profiles' tab
    if (!hasSearchQuery && categoryFilter === 'profiles') return [];
    const seenUnifiedBili = new Set<string>();
    const out: TestParameter[] = [];
    for (const test of availableTests) {
      const isBili = isBilirubinSubId(test.id);
      const matchesShortcut =
        hasSearchQuery ||
        !allowedShortcutIds ||
        allowedShortcutIds.has(test.id) ||
        (isBili && BILIRUBIN_PANEL_IDS.some((bid) => allowedShortcutIds.has(bid)));
      if (!matchesShortcut) continue;
      if (isBili) {
        const matches = matchesTestSearch(test, searchTerm) || matchesUnifiedBilirubinQuery(searchTerm);
        if (!matches) continue;
        if (!seenUnifiedBili.has('unified-bili')) {
          seenUnifiedBili.add('unified-bili');
          const head = bilirubinHeadTest || test;
          out.push(head);
        }
        continue;
      }
      if (matchesTestSearch(test, searchTerm)) {
        out.push(test);
      }
    }
    return out;
  }, [availableTests, searchTerm, categoryFilter, allowedShortcutIds, bilirubinHeadTest]);

  const handleApplyCustomProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = customProfileName.trim();
    if (!trimmedName || customProfileSelectedTests.length === 0) return;
    onSaveCustomProfile?.(trimmedName, customProfileSelectedTests);
    const combined = Array.from(new Set([...selectedTestIds, ...customProfileSelectedTests]));
    onAddTests(combined);
    setShowCustomProfileModal(false);
    setCustomProfileName('');
    setCustomProfileSelectedTests([]);
  };

  const showPatientSection = renderMode === 'full' || renderMode === 'patient-only';
  const showTestsSection = renderMode === 'full' || renderMode === 'tests-only';

  const quickSearchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    // Active search always includes ALL packages and ALL tests (never hides filtered/excluded items)
    const profileHits = numberedProfiles
            .filter((prof) => matchProfileSearch(prof, prof.displayNumber, q))
            .sort((a, b) => {
              const numQ = q.replace(/^#/, '');
              const aExactNum = String(a.displayNumber) === numQ ? 0 : 1;
              const bExactNum = String(b.displayNumber) === numQ ? 0 : 1;
              if (aExactNum !== bExactNum) return aExactNum - bExactNum;
              const aPrefix =
                a.name.toLowerCase().startsWith(q) || (a.code || '').toLowerCase().startsWith(q) ? 0 : 1;
              const bPrefix =
                b.name.toLowerCase().startsWith(q) || (b.code || '').toLowerCase().startsWith(q) ? 0 : 1;
              return aPrefix - bPrefix;
            })
            .slice(0, 6)
            .map((prof) => ({
              kind: 'profile' as const,
              id: prof.id,
              number: prof.displayNumber,
              label: `${prof.displayNumber}. ${(isMr && prof.marathiName) || prof.name}`,
              sub: `${prof.testIds.length} tests`,
              fee: prof.packageRate,
              testIds: prof.testIds,
            }));

    const testHits = (() => {
      let addedUnifiedBili = false;
      const list: Array<{
        kind: 'test';
        id: string;
        number: undefined;
        label: string;
        sub: string;
        fee: number;
        testIds: string[];
      }> = [];
      const sorted = availableTests
        .filter(
          (t) =>
            matchesTestSearch(t, q) ||
            (isBilirubinSubId(t.id) && matchesUnifiedBilirubinQuery(q))
        )
        .sort((a, b) => {
          const aDisp = getDisplayTestName(a.id, a.name, true).toLowerCase();
          const bDisp = getDisplayTestName(b.id, b.name, true).toLowerCase();
          const aPrefix = aDisp.startsWith(q) || a.name.toLowerCase().startsWith(q) ? 0 : 1;
          const bPrefix = bDisp.startsWith(q) || b.name.toLowerCase().startsWith(q) ? 0 : 1;
          return aPrefix - bPrefix;
        });

      for (const t of sorted) {
        if (isBilirubinSubId(t.id)) {
          if (addedUnifiedBili) continue;
          addedUnifiedBili = true;
          const head = bilirubinHeadTest || t;
          list.push({
            kind: 'test' as const,
            id: head.id,
            number: undefined,
            label: isMr
              ? 'बिलीरुबिन (Total / Direct / Indirect)'
              : 'Bilirubin (Total / Direct / Indirect)',
            sub: `${head.category} • 3 sub-tests (only Total charged)`,
            fee: head.defaultFee,
            testIds: [head.id],
          });
        } else {
          list.push({
            kind: 'test' as const,
            id: t.id,
            number: undefined,
            label: useShortTestNames ? getDisplayTestName(t.id, t.name, true) : isMr ? t.marathiName : t.name,
            sub: t.category,
            fee: t.defaultFee,
            testIds: [t.id],
          });
        }
        if (list.length >= 8) break;
      }
      return list;
    })();

    return [...profileHits, ...testHits];
  }, [searchTerm, numberedProfiles, availableTests, isMr, useShortTestNames, selectionCatalogFilter, bilirubinHeadTest]);

  const selectedTestObjects = useMemo(() => {
    const byId = new Map(availableTests.map((t) => [t.id, t]));
    return selectedTestIds.map((id) => byId.get(id)).filter((t): t is TestParameter => Boolean(t));
  }, [availableTests, selectedTestIds]);

  const focusFieldById = (id: string) => {
    const el = document.getElementById(id) as HTMLElement | null;
    if (el) {
      el.focus();
      if ('select' in el && typeof (el as HTMLInputElement).select === 'function') {
        (el as HTMLInputElement).select();
      }
    }
  };

  const handleFieldKeyNav = (e: React.KeyboardEvent, nextId: string, prevId?: string) => {
    if ((e.key === 'Enter' && e.shiftKey) || e.key === 'ArrowUp') {
      if (prevId) {
        e.preventDefault();
        focusFieldById(prevId);
      }
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (nextId === 'ADVANCE_STAGE') {
        onAdvanceStage?.();
      } else {
        focusFieldById(nextId);
      }
    }
  };

  const isRegDual = registrationLayout === 'dual';
  const isRegGuided = registrationLayout === 'guided';
  const isTestDual = testSelectionLayout === 'dual';
  const isTestGuided = testSelectionLayout === 'guided';
  const isNarrowProCol = compactProMode && renderMode === 'patient-only';

  return (
    <div
      className={`bg-white rounded-2xl shadow-sm border border-[#D4DEE6] text-base text-[#263746] ${
        compactProMode ? 'p-2 space-y-2' : 'p-4 sm:p-5 space-y-4'
      }`}
    >
      {/* Section 1: Patient Information */}
      {showPatientSection && (
        <div
          style={getCardStyleFromLayout(cardsLayout?.patientDetails)}
          className={`bg-[#F8FAFC] rounded-xl border ${layoutEditMode ? 'border-amber-500 border-dashed ring-2 ring-amber-200/70' : 'border-[#CBD5E1]'} ${compactProMode ? 'p-2' : 'p-3.5 sm:p-4'}`}
        >
          <div className={`flex flex-wrap items-center justify-between border-b border-[#D4DEE6] ${compactProMode ? 'gap-1.5 pb-1.5 mb-2' : 'gap-3 pb-3 mb-3'}`}>
            <div className="flex items-center gap-2 min-w-0">
              <div className={`${compactProMode ? 'p-1.5' : 'p-2'} bg-[#E6F4F1] text-[#0F766E] rounded-lg border border-[#0F766E]/25 shrink-0`}>
                <User className={compactProMode ? 'w-4 h-4' : 'w-5 h-5'} />
              </div>
              <h2 className={`font-extrabold text-[#17324D] leading-tight truncate ${compactProMode ? 'text-sm sm:text-base' : 'text-lg sm:text-xl'}`}>
                {compactProMode
                  ? isMr
                    ? 'रुग्ण तपशील'
                    : 'Patient Details'
                  : isMr
                    ? 'रुग्ण नोंदणी आणि तपशील (Patient Details)'
                    : 'Patient Details'}
              </h2>
            </div>

            <div className={`flex flex-wrap items-center ${compactProMode ? 'gap-1.5' : 'gap-2.5'}`}>
              <WorkspaceCardControls
                cardId="patientDetails"
                config={cardsLayout?.patientDetails}
                editMode={layoutEditMode}
                language={language}
                allowMoveColumn={false}
                allowReorder={true}
                onAdjust={onAdjustCard}
                onMoveOrder={onMoveCardOrder}
                onToggleEditMode={onToggleCardEditMode}
              />
              {/* Self / 0% No-Commission Toggle (blinks like an indicator light while ON; resets OFF automatically on New Patient) */}
              {(() => {
                const hasRealDoc = !isDoctorSelf(patient.referringDoctor);
                const isOverrideOn = Boolean(patient.skipDoctorCommission);
                const isZeroCommActive = Boolean(patient.skipDoctorCommission || patient.isSelfPatient);
                return (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => {
                      setPatient((prev) => {
                        const prevHasDoc = !isDoctorSelf(prev.referringDoctor);
                        const nextActive = !Boolean(prev.skipDoctorCommission);
                        if (prevHasDoc) {
                          // Keep doctor's name printed on report, ONLY toggle commission ON/OFF
                          return {
                            ...prev,
                            isSelfPatient: false,
                            skipDoctorCommission: nextActive,
                          };
                        }
                        return {
                          ...prev,
                          isSelfPatient: true,
                          skipDoctorCommission: nextActive,
                          referringDoctor: nextActive
                            ? 'Self'
                            : prev.referringDoctor === 'Self' || prev.referringDoctor === 'Self / स्वतः'
                            ? 'Self'
                            : prev.referringDoctor,
                        };
                      });
                    }}
                    className={`${compactProMode ? 'min-h-[28px] px-2 py-0.5 text-xs gap-1.5 rounded-lg' : 'min-h-[42px] px-3.5 py-2 text-sm sm:text-base gap-2 rounded-xl'} font-bold border transition cursor-pointer flex items-center ${
                      isOverrideOn
                        ? 'self-comm-light-active border-2'
                        : 'bg-white text-[#263746] border-[#CBD5E1] hover:bg-[#F3F6F8]'
                    }`}
                    title={
                      isOverrideOn
                        ? isMr
                          ? 'सावधान: 0% कमिशन बंद मोड चालू आहे! डॉक्टरचे नाव रिपोर्टवर राहील पण खात्यात ₹0 नोंद होईल. बंद करण्यासाठी पुन्हा दाबा (किंवा नवीन पेशंटला ऑटो बंद होईल).'
                          : 'Active: 0% No-Commission override is ON! Click again to turn OFF (auto-resets OFF for new patients).'
                        : isMr
                          ? 'डॉक्टरचे नाव रिपोर्टवर तसेच ठेवून त्यांच्या खात्यात 0% कमिशन ठेवण्यासाठी हे बटन चालू करा.'
                          : 'Click to keep doctor name on report while crediting 0% and hiding from Doctor Ledger.'
                    }
                  >
                    <span
                      className={`inline-block shrink-0 rounded-full ${
                        compactProMode ? 'w-2 h-2' : 'w-2.5 h-2.5'
                      } ${isOverrideOn ? 'self-comm-dot-blink' : 'bg-slate-300'}`}
                      aria-hidden="true"
                    />
                    <span>
                      {isOverrideOn
                        ? hasRealDoc
                          ? isMr
                            ? 'कमिशन बंद'
                            : 'No Comm. ON'
                          : compactProMode
                            ? isMr
                              ? 'स्वतः चालू'
                              : 'Self ON'
                            : isMr
                              ? 'स्वतः चालू'
                              : 'Self ON'
                        : isZeroCommActive
                          ? compactProMode
                            ? isMr
                              ? 'स्वतः'
                              : 'Self'
                            : isMr
                              ? 'स्वतः'
                              : 'Self Patient'
                          : compactProMode
                            ? isMr
                              ? '+ स्वतः'
                              : '+ Self'
                            : isMr
                              ? '+ स्वतः'
                              : '+ Self Patient'}
                    </span>
                    <span
                      className={`${compactProMode ? 'text-[11px] px-1' : 'text-sm px-1.5 py-0.5'} rounded font-mono ${
                        isOverrideOn ? 'bg-black/30 text-white font-extrabold' : 'bg-[#F3F6F8] text-[#4B5563]'
                      }`}
                    >
                      0%
                    </span>
                  </button>
                );
              })()}

              {/* UHID */}
              <div className="flex items-center gap-1">
                {!compactProMode && <span className="text-sm font-bold text-[#4B5563]">UHID:</span>}
                <input
                  type="text"
                  value={patient.uhid || ''}
                  onChange={(e) => setPatient((prev) => ({ ...prev, uhid: e.target.value }))}
                  placeholder="UHID"
                  className={`${compactProMode ? 'w-20 min-h-[28px] px-1.5 py-0.5 text-xs rounded-lg' : 'w-28 min-h-[42px] px-2.5 py-1.5 text-sm rounded-xl'} bg-white border border-[#CBD5E1] font-mono font-semibold text-[#263746] focus:border-[#1D4ED8]`}
                  title={isMr ? 'युनिक हेल्थ आयडी किंवा मागील तपासणी लिंक' : 'Unique Health ID / Previous visit link'}
                />
              </div>

              {/* Sequential Patient ID */}
              <span className={`${compactProMode ? 'min-h-[30px] px-2.5 py-0.5 text-xs rounded-lg' : 'min-h-[42px] px-3.5 py-1.5 text-base rounded-xl'} inline-flex items-center font-mono font-extrabold bg-white text-[#152230] border-2 border-[#64748B] shadow-2xs`}>
                PID #{patient.patientId}
              </span>

              {onNewPatientClick && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={onNewPatientClick}
                  className={`pl-btn-tactile ${compactProMode ? 'min-h-[30px] px-2.5 py-0.5 text-xs rounded-lg' : 'min-h-[42px] px-3.5 py-1.5 text-sm rounded-xl'} inline-flex items-center gap-1 font-extrabold bg-[#0F766E] hover:bg-[#115E59] text-white border border-[#0A4F49] cursor-pointer whitespace-nowrap`}
                  title={isMr ? 'नवीन रुग्ण ID व फॉर्म उघडा (F3)' : 'Start New Patient with fresh PID & UHID (F3)'}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{isMr ? 'नवीन रुग्ण' : 'New Pt'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Duplicate Patient Alert & Old Outstanding Balance Banner */}
          {(() => {
            const pendingReports = matchedPatientReports.filter(
              (r) => r.patient.patientId !== patient.patientId && (r.billing?.balanceAmount || 0) > 0
            );
            const previousPendingDue = pendingReports.reduce((s, r) => s + (r.billing?.balanceAmount || 0), 0);
            return (
              <>
                {duplicateMatch && !isAlreadyLinkedToDuplicateUhid && (
                  <div className="mb-3 p-3.5 bg-[#FEF3C7] border-2 border-[#92400E]/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-base text-[#92400E] animate-in fade-in">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-5 h-5 text-[#92400E] shrink-0" />
                      <span>
                        {isMr ? 'जुना पेशंट आढळला:' : 'Same patient found:'}{' '}
                        <strong className="text-[#263746]">{duplicateMatch.patient.fullName}</strong>{' '}
                        ({duplicatePrimaryUhid ? `UHID: ${duplicatePrimaryUhid} • ` : ''}
                        {uhidMatches.samePersonReports.length}{' '}
                        {isMr ? 'जुने रिपोर्ट' : 'past visits'} • {duplicateMatch.patient.contact || '-'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAutoFillFromDuplicate(duplicateMatch, duplicatePrimaryUhid)}
                      className="min-h-[42px] px-4 py-2 bg-[#92400E] hover:bg-amber-900 text-white font-bold rounded-xl text-sm sm:text-base shadow-xs transition cursor-pointer"
                    >
                      {isMr
                        ? `जुना UHID${duplicatePrimaryUhid ? ` (${duplicatePrimaryUhid})` : ''} वापरा`
                        : `Use Existing UHID${duplicatePrimaryUhid ? ` (${duplicatePrimaryUhid})` : ''}`}
                    </button>
                  </div>
                )}
                {duplicateMatch && isAlreadyLinkedToDuplicateUhid && (
                  <div className="mb-3 px-3.5 py-2.5 bg-[#DCFCE7] border border-[#86EFAC] rounded-xl flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-[#166534]">
                    <span>
                      {isMr
                        ? `✓ जुना पेशंट जोडला गेला — UHID: ${duplicatePrimaryUhid} (${uhidMatches.samePersonReports.length} मागील रिपोर्ट एकाच UHID खाली)`
                        : `✓ Linked to existing patient — UHID: ${duplicatePrimaryUhid} (${uhidMatches.samePersonReports.length} prior visits under same UHID)`}
                    </span>
                  </div>
                )}
                {uhidMatches.familySameMobileMembers.length > 0 && (
                  <div className="mb-3 p-3 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl text-sm text-[#1E3A8A] space-y-1.5">
                    <div className="font-bold">
                      {isMr
                        ? 'याच मोबाईल नंबरवर कुटुंबातील इतर सदस्य नोंदलेले आहेत (वेगवेगळा UHID — आपोआप जोडले जाणार नाही):'
                        : 'Other family members registered on this mobile number (separate UHIDs — not auto-merged):'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {uhidMatches.familySameMobileMembers.map((fm) => (
                        <button
                          key={`${fm.uhidDisplay}-${fm.patient.patientId}`}
                          type="button"
                          onClick={() => handleAutoFillFromDuplicate(fm.latestReport, fm.uhidDisplay)}
                          className="px-2.5 py-1.5 bg-white hover:bg-blue-50 border border-[#93C5FD] rounded-lg text-xs font-bold text-[#1E3A8A] cursor-pointer transition"
                          title={isMr ? 'हा सदस्य असेल तर क्लिक करा' : 'Click if this visit is for this family member'}
                        >
                          {fm.patient.fullName}
                          {fm.uhidDisplay ? ` · UHID: ${fm.uhidDisplay}` : ''}
                          {` · ${fm.reportCount} ${isMr ? 'रिपोर्ट' : 'visits'}`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {previousPendingDue > 0 && (
                  <div className="mb-3 p-3.5 bg-[#FEE2E2] border-2 border-[#B91C1C]/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-base text-[#B91C1C] animate-in fade-in">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0" />
                      <span>
                        {isMr
                          ? `थकीत बाकी सूचना: रुग्णाची जुनी बाकी ₹${previousPendingDue} (${pendingReports.length} जुनी बिले प्रलंबित)`
                          : `Alert — Previous Outstanding Balance: ₹${previousPendingDue} (${pendingReports.length} pending bills)`}
                      </span>
                    </div>
                    {onSelectReportFromHistory && pendingReports[0] && (
                      <button
                        type="button"
                        onClick={() => onSelectReportFromHistory(pendingReports[0], 'invoice')}
                        className="min-h-[42px] px-4 py-2 bg-[#B91C1C] hover:bg-red-800 text-white font-bold rounded-xl text-sm sm:text-base shadow-xs transition cursor-pointer"
                      >
                        {isMr ? 'जुने बिल / वसुली उघडा' : 'Open Old Bill / Recover'}
                      </button>
                    )}
                  </div>
                )}
              </>
            );
          })()}

          {/* Guided Stepper Header */}
          {isRegGuided && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-xl border border-[#CBD5E1]">
              <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold">
                {(
                  [
                    { s: 1 as const, label: isMr ? '१. ओळख व वय' : '1. Identity & Age' },
                    { s: 2 as const, label: isMr ? '२. डॉक्टर व संपर्क' : '2. Doctor & Contact' },
                    { s: 3 as const, label: isMr ? '३. सॅम्पल व क्लिनिकल नोट्स' : '3. Sample & Notes' },
                  ]
                ).map((stepObj) => (
                  <button
                    key={stepObj.s}
                    type="button"
                    onClick={() => setRegGuidedStep(stepObj.s)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl transition cursor-pointer ${
                      regGuidedStep === stepObj.s
                        ? 'bg-[#0F766E] text-white shadow-xs'
                        : 'bg-[#F8FAFC] text-[#263746] border border-[#CBD5E1] hover:bg-[#E2E8F0]'
                    }`}
                  >
                    {stepObj.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                {regGuidedStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setRegGuidedStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : prev))}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-white text-sm sm:text-base font-bold text-[#263746] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" /> {isMr ? 'मागे' : 'Back'}
                  </button>
                )}
                {regGuidedStep < 3 && (
                  <button
                    type="button"
                    onClick={() => setRegGuidedStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev))}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm sm:text-base font-bold cursor-pointer"
                  >
                    {isMr ? 'पुढे' : 'Next'} <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Main Grid (Compact / Dual / Guided) */}
          <div className={isRegDual ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 text-base' : `grid grid-cols-1 sm:grid-cols-12 ${isNarrowProCol ? 'gap-2 text-sm' : 'gap-3.5 text-base'}`}>
            <div
              className={
                isRegDual
                  ? 'lg:col-span-6 space-y-3 max-h-[460px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-12 gap-3 content-start'
                  : 'contents'
              }
            >
              {/* Field 1: Patient Name */}
              {(!isRegGuided || regGuidedStep === 1) && (
                <div
                  ref={patientDropdownWrapRef}
                  className={`${isRegDual || isNarrowProCol ? 'sm:col-span-12' : 'sm:col-span-5'} relative ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className={`font-bold text-[#263746] truncate ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                      {isMr ? '१. रुग्णाचे नाव (Full Name) *' : '1. Full Name *'}
                    </label>
                    {matchedPatientReports.length > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPatientHistoryModal(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D4ED8] hover:bg-blue-800 text-white font-bold text-sm shadow-2xs transition cursor-pointer"
                        title={isMr ? 'या रुग्णाचे मागील अहवाल पहा' : 'View history'}
                      >
                        <History className="w-4 h-4 text-amber-200" />
                        <span>
                          {matchedPatientReports.length} {isMr ? 'मागील अहवाल' : 'Reports'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="relative flex items-center gap-1.5">
                    <div className="relative flex-1 flex items-center">
                      <input
                        ref={nameInputRef}
                        id="patient-name-input"
                        type="text"
                        autoComplete="off"
                        value={patient.fullName}
                        onChange={(e) => {
                          const val = normalizeLiveInput(e.target.value);
                          setPatient((prev) => ({ ...prev, fullName: val }));
                          setShowPatientDropdown(true);
                          setActivePatientMatchIdx(val.trim().length >= 2 ? 0 : -1);
                        }}
                        onBlur={() => setPatient((prev) => ({ ...prev, fullName: capitalizeProperly(prev.fullName) }))}
                        onFocus={() => setShowPatientDropdown(true)}
                        onKeyDown={(e) => {
                          if (showPatientDropdown && suggestedPatients.length > 0) {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setActivePatientMatchIdx((prev) => (prev + 1) % suggestedPatients.length);
                              return;
                            }
                            if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setActivePatientMatchIdx((prev) => (prev <= 0 ? suggestedPatients.length - 1 : prev - 1));
                              return;
                            }
                            if (
                              e.key === 'Enter' &&
                              activePatientMatchIdx >= 0 &&
                              suggestedPatients[activePatientMatchIdx] &&
                              patient.fullName.trim().length >= 2
                            ) {
                              e.preventDefault();
                              handleSelectSuggestedPatient(suggestedPatients[activePatientMatchIdx].patient);
                              setActivePatientMatchIdx(-1);
                              focusFieldById('patient-age-input');
                              return;
                            }
                            if (e.key === 'Tab') {
                              // Tab always shifts directly to next field without trapping in dropdown
                              setShowPatientDropdown(false);
                              return;
                            }
                            if (e.key === 'Escape') {
                              setShowPatientDropdown(false);
                              return;
                            }
                          }
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setShowPatientDropdown(false);
                            focusFieldById('patient-age-input');
                          }
                        }}
                        placeholder={isMr ? 'उदा. रुग्णाचे नाव...' : 'e.g. Patient name...'}
                        className={`w-full ${isNarrowProCol ? 'min-h-[34px] px-2.5 py-1 text-sm rounded-lg' : 'min-h-[44px] px-3.5 py-2 text-base sm:text-[17px] rounded-xl'} bg-white border font-bold text-[#263746] transition focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none ${
                          matchedPatientReports.length > 0 ? 'border-[#1D4ED8] bg-[#EFF6FF]/40 pr-20' : 'border-[#CBD5E1]'
                        }`}
                      />
                      {matchedPatientReports.length > 0 && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => setShowPatientHistoryModal(true)}
                          className={`absolute right-1 ${isNarrowProCol ? 'min-h-[26px] px-2 py-0.5 text-xs' : 'min-h-[34px] px-2.5 py-1 text-sm'} bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-md font-bold cursor-pointer`}
                        >
                          {isMr ? 'हिस्टरी' : 'History'}
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        if (patient.fullName.trim()) {
                          setPatient((prev) => ({ ...prev, fullName: '' }));
                        }
                        setShowPatientDropdown(true);
                        nameInputRef.current?.focus();
                      }}
                      className={`${isNarrowProCol ? 'min-h-[34px] min-w-[34px] px-2 rounded-lg' : 'min-h-[44px] min-w-[40px] px-2.5 rounded-xl'} flex items-center justify-center bg-white hover:bg-[#F1F5F9] text-[#17324D] border border-[#CBD5E1] transition cursor-pointer shrink-0`}
                      title={
                        isMr
                          ? 'नाव संपादित करा किंवा रिकामे करून नवीन टाइप करा'
                          : 'Edit or clear patient name'
                      }
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#0F766E]" />
                    </button>
                  </div>

                  {showPatientDropdown && suggestedPatients.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border-2 border-[#CBD5E1] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] animate-in fade-in max-h-64 overflow-y-auto">
                      <div className="px-3.5 py-2 bg-[#F1F5F9] text-sm font-bold text-[#263746] flex items-center justify-between">
                        <span>{isMr ? 'पूर्वी नोंदवलेले रुग्ण (↑↓ व Tab/Enter ने निवडा):' : 'Saved patients (↑↓ & Tab/Enter):'}</span>
                        <button
                          type="button"
                          onClick={() => setShowPatientDropdown(false)}
                          className="text-[#4B5563] hover:text-[#263746] font-bold px-2 py-0.5"
                        >
                          ✕
                        </button>
                      </div>
                      {suggestedPatients.map(({ patient: p, reportCount }, idx) => (
                        <button
                          key={p.patientId + p.fullName}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectSuggestedPatient(p);
                          }}
                          className={`w-full min-h-[46px] px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition cursor-pointer text-base ${
                            idx === activePatientMatchIdx ? 'bg-[#E6F4F1] text-[#0F766E]' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div>
                            <div className="font-bold text-[#263746] flex items-center gap-2">
                              <span>{p.fullName}</span>
                              <span className="text-sm text-[#4B5563] font-medium">
                                ({p.age} {p.ageUnit === 'years' ? (isMr ? 'वर्षे' : 'Yrs') : p.ageUnit},{' '}
                                {p.gender === 'Male' ? (isMr ? 'पुरुष' : 'Male') : p.gender === 'Female' ? (isMr ? 'स्त्री' : 'Female') : isMr ? 'इतर' : 'Other'})
                              </span>
                              {formatNumericUhid(p.uhid) && (
                                <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-[#E0F2FE] text-[#0369A1] border border-[#7DD3FC]">
                                  UHID: {formatNumericUhid(p.uhid)}
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-[#4B5563]">
                              {p.contact && `📞 ${p.contact} • `}
                              {p.referringDoctor && `🩺 ${p.referringDoctor}`}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] text-sm font-bold border border-[#1D4ED8]/25">
                              {reportCount} {isMr ? 'अहवाल' : 'Reports'}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Field 3: Age & DOB */}
              {(!isRegGuided || regGuidedStep === 1) && (
                <div className={`${isRegDual ? 'sm:col-span-12' : isNarrowProCol ? 'sm:col-span-5' : 'sm:col-span-4'} ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className={`font-bold text-[#263746] block ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                      {isNarrowProCol ? (isMr ? '२. वय (Age)' : '2. Age') : isMr ? '२. वय / जन्मतारीख' : '2. Age / DOB'}
                    </label>
                    {patient.dob && !isNarrowProCol && (
                      <span className="text-sm text-[#0F766E] font-mono font-bold">
                        DOB: {formatIsoToDMY(patient.dob)}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <input
                      id="patient-age-input"
                      type="number"
                      min="0"
                      max="125"
                      value={patient.age}
                      onChange={(e) => setPatient((prev) => ({ ...prev, age: e.target.value }))}
                      onKeyDown={(e) => handleFieldKeyNav(e, 'patient-gender-male', 'patient-name-input')}
                      placeholder=".."
                      className={`${isNarrowProCol ? 'w-14 min-h-[34px] px-1.5 py-1 text-sm rounded-lg' : 'w-20 min-h-[44px] px-2 py-1.5 text-base sm:text-[17px] rounded-xl'} text-center bg-white border border-[#CBD5E1] font-bold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
                    />
                    <select
                      value={patient.ageUnit}
                      onChange={(e) => setPatient((prev) => ({ ...prev, ageUnit: e.target.value as any }))}
                      className={`${isNarrowProCol ? 'flex-1 min-h-[34px] px-1.5 py-1 text-xs rounded-lg' : 'w-24 min-h-[44px] px-2 py-1.5 text-base rounded-xl'} bg-white border border-[#CBD5E1] font-semibold text-[#263746] cursor-pointer focus:ring-2 focus:ring-[#1D4ED8]`}
                    >
                      <option value="years">{isMr ? 'वर्षे' : 'Yrs'}</option>
                      <option value="months">{isMr ? 'महिने' : 'Mths'}</option>
                      <option value="days">{isMr ? 'दिवस' : 'Days'}</option>
                    </select>
                    {!isNarrowProCol && (
                      <DateInputDMY
                        value={patient.dob || ''}
                        onChange={handleDobChange}
                        language={language}
                        allowClear={true}
                        title={isMr ? 'जन्मतारीख (DD-MM-YYYY)' : 'DOB (DD-MM-YYYY)'}
                        className="flex-1 min-w-[140px]"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Field 3: Gender — ALL 3 buttons directly Tab/Arrow/Enter-reachable (Male -> Female -> Other -> Doctor) */}
              {(!isRegGuided || regGuidedStep === 1) && (
                <div className={`${isRegDual ? 'sm:col-span-6' : isNarrowProCol ? 'sm:col-span-12' : 'sm:col-span-3'} ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'} min-w-0`}>
                  <label className={`font-bold text-[#263746] block ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                    {isMr ? '३. लिंग (Gender)' : '3. Gender'}
                  </label>
                  <div
                    role="radiogroup"
                    aria-label={isMr ? 'लिंग' : 'Gender'}
                    className={`grid grid-cols-3 gap-1 bg-[#E2E8F0] border border-[#CBD5E1] ${isNarrowProCol ? 'p-0.5 rounded-lg' : 'p-1 rounded-xl'}`}
                    onKeyDown={(e) => {
                      const opts: Array<'Male' | 'Female' | 'Other'> = ['Male', 'Female', 'Other'];
                      const idMap: Record<'Male' | 'Female' | 'Other', string> = {
                        Male: 'patient-gender-male',
                        Female: 'patient-gender-female',
                        Other: 'patient-gender-other',
                      };
                      const activeId = (document.activeElement as HTMLElement | null)?.id;
                      const focusedOpt: 'Male' | 'Female' | 'Other' | null =
                        activeId === 'patient-gender-male'
                          ? 'Male'
                          : activeId === 'patient-gender-female'
                          ? 'Female'
                          : activeId === 'patient-gender-other'
                          ? 'Other'
                          : null;
                      const currIdx = focusedOpt ? opts.indexOf(focusedOpt) : opts.indexOf(patient.gender);

                      if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        const next = opts[(currIdx + 1) % opts.length];
                        setPatient((prev) => ({ ...prev, gender: next }));
                        focusFieldById(idMap[next]);
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        const prev = opts[(currIdx - 1 + opts.length) % opts.length];
                        setPatient((p) => ({ ...p, gender: prev }));
                        focusFieldById(idMap[prev]);
                      } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
                        e.preventDefault();
                        focusFieldById('patient-age-input');
                      } else if (e.key === 'm' || e.key === 'M') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Male' }));
                        focusFieldById(idMap.Male);
                      } else if (e.key === 'f' || e.key === 'F') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Female' }));
                        focusFieldById(idMap.Female);
                      } else if (e.key === 'o' || e.key === 'O') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Other' }));
                        focusFieldById(idMap.Other);
                      } else if (e.key === ' ') {
                        if (focusedOpt) {
                          e.preventDefault();
                          setPatient((prev) => ({ ...prev, gender: focusedOpt }));
                        }
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        if (focusedOpt && patient.gender !== focusedOpt) {
                          // First Enter selects the focused button cleanly instead of skipping!
                          setPatient((prev) => ({ ...prev, gender: focusedOpt }));
                        } else {
                          focusFieldById('patient-doctor-input');
                        }
                      }
                    }}
                  >
                    {(['Male', 'Female', 'Other'] as const).map((g) => {
                      const label = g === 'Male' ? (isMr ? 'पुरुष' : 'Male') : g === 'Female' ? (isMr ? 'स्त्री' : 'Female') : isMr ? 'इतर' : 'Other';
                      const fullName = g === 'Male' ? (isMr ? 'पुरुष (Male)' : 'Male') : g === 'Female' ? (isMr ? 'स्त्री (Female)' : 'Female') : isMr ? 'इतर (Other)' : 'Other';
                      const isSelected = patient.gender === g;
                      return (
                        <button
                          key={g}
                          id={g === 'Male' ? 'patient-gender-male' : g === 'Female' ? 'patient-gender-female' : 'patient-gender-other'}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          tabIndex={0}
                          onClick={() => setPatient((prev) => ({ ...prev, gender: g }))}
                          title={fullName}
                          className={`${isNarrowProCol ? 'min-h-[30px] py-0.5 px-1 text-[11px] sm:text-xs rounded-md' : 'min-h-[38px] py-1.5 px-1.5 text-xs sm:text-sm rounded-lg'} font-bold transition cursor-pointer text-center whitespace-nowrap min-w-0 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:ring-offset-1 ${
                            isSelected ? 'bg-[#17324D] text-white shadow-xs' : 'text-[#263746] hover:bg-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column (or inline contents): Doctor, Date, Mobile & Secondary */}
            <div
              className={
                isRegDual
                  ? 'lg:col-span-6 space-y-3 max-h-[460px] overflow-y-auto pl-1 border-t lg:border-t-0 lg:border-l border-[#CBD5E1] pt-3 lg:pt-0 lg:pl-4 grid grid-cols-1 sm:grid-cols-12 gap-3 content-start'
                  : 'contents'
              }
            >
              {/* Field 2: Referring Doctor */}
              {(!isRegGuided || regGuidedStep === 2) && (
                <div ref={doctorDropdownWrapRef} className={`${isRegDual || isNarrowProCol ? 'sm:col-span-12' : 'sm:col-span-6'} ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'} relative`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className={`font-bold text-[#263746] flex items-center gap-1.5 ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                      <Stethoscope className="w-3.5 h-3.5 text-[#0F766E]" />
                      <span>{isMr ? '२. डॉक्टर नाव (Referring Doctor)' : '2. Referring Doctor'}</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      {inlineDocFeedback && (
                        <span className="text-[11px] font-bold text-[#166534] bg-[#DCFCE7] px-1.5 py-0.5 rounded">
                          {inlineDocFeedback}
                        </span>
                      )}
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowDoctorManagerModal(true)}
                        className={`inline-flex items-center gap-1 text-[#0F766E] hover:text-[#115E59] font-bold bg-white border border-[#0F766E]/40 transition cursor-pointer ${isNarrowProCol ? 'text-[11px] px-2 py-0.5 rounded-md' : 'text-sm px-2.5 py-1 rounded-lg'}`}
                        title={isMr ? 'डॉक्टरांचे नाव सेट करा व यादी व्यवस्थापित करा' : 'Manage doctor list'}
                      >
                        <Settings className="w-3 h-3" />
                        <span>{isMr ? 'डॉक्टर यादी' : 'Manage'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <div className="relative flex-1 min-w-[140px]">
                      <input
                        ref={doctorInputRef}
                        id="patient-doctor-input"
                        type="text"
                        autoComplete="off"
                        value={patient.referringDoctor}
                        onChange={(e) => {
                          const val = normalizeLiveInput(e.target.value);
                          setPatient((prev) => ({
                            ...prev,
                            referringDoctor: val,
                            isSelfPatient: isDoctorSelf(val),
                          }));
                          setConfirmInlineRemoveDoc(false);
                          setShowDoctorDropdown(true);
                          setActiveDoctorMatchIdx(0);
                        }}
                        onBlur={() => setPatient((prev) => ({ ...prev, referringDoctor: capitalizeProperly(prev.referringDoctor) }))}
                        onFocus={() => {
                          setShowDoctorDropdown(true);
                          setActiveDoctorMatchIdx(0);
                        }}
                        onKeyDown={(e) => {
                          if (showDoctorDropdown && filteredDoctors.length > 0) {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setActiveDoctorMatchIdx((prev) => (prev + 1) % filteredDoctors.length);
                              return;
                            }
                            if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setActiveDoctorMatchIdx((prev) => (prev <= 0 ? filteredDoctors.length - 1 : prev - 1));
                              return;
                            }
                            if (
                              e.key === 'Enter' &&
                              activeDoctorMatchIdx >= 0 &&
                              filteredDoctors[activeDoctorMatchIdx]
                            ) {
                              e.preventDefault();
                              handleSelectDoctor(filteredDoctors[activeDoctorMatchIdx]);
                              setActiveDoctorMatchIdx(0);
                              focusFieldById('patient-date-input');
                              return;
                            }
                            if (e.key === 'Tab') {
                              // Direct shift to Date field
                              setShowDoctorDropdown(false);
                              return;
                            }
                            if (e.key === 'Escape') {
                              setShowDoctorDropdown(false);
                              return;
                            }
                          }
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setShowDoctorDropdown(false);
                            focusFieldById('patient-date-input');
                          }
                        }}
                        placeholder={isMr ? 'उदा. डॉक्टर नाव / Self...' : 'e.g. Doctor name / Self...'}
                        className={`w-full ${isNarrowProCol ? 'min-h-[34px] px-2.5 py-1 text-sm rounded-lg' : 'min-h-[44px] px-3.5 py-2 text-base rounded-xl'} bg-white border border-[#CBD5E1] font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
                      />
                    </div>

                    {/* Inline Edit / Clear Doctor */}
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        setConfirmInlineRemoveDoc(false);
                        setPatient((prev) => ({ ...prev, referringDoctor: '', isSelfPatient: false }));
                        setShowDoctorDropdown(true);
                        setActiveDoctorMatchIdx(0);
                        doctorInputRef.current?.focus();
                      }}
                      className={`${isNarrowProCol ? 'min-h-[34px] min-w-[32px] px-1.5 rounded-lg' : 'min-h-[44px] min-w-[40px] px-2 rounded-xl'} flex items-center justify-center bg-white hover:bg-[#F1F5F9] text-[#17324D] border border-[#CBD5E1] transition cursor-pointer shrink-0`}
                      title={isMr ? 'डॉक्टर नाव बदला / रिकामे करून शोधा' : 'Edit / clear doctor name'}
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#0F766E]" />
                    </button>

                    {/* Inline Quick Add (+) Doctor */}
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        if (!patient.referringDoctor.trim() || isDoctorSelf(patient.referringDoctor)) {
                          setShowDoctorManagerModal(true);
                          return;
                        }
                        handleQuickSaveTypedDoctor();
                      }}
                      className={`${isNarrowProCol ? 'min-h-[34px] min-w-[32px] px-1.5 rounded-lg' : 'min-h-[44px] min-w-[40px] px-2.5 rounded-xl'} flex items-center justify-center border font-bold transition cursor-pointer shrink-0 ${
                        patient.referringDoctor.trim() &&
                        !isDoctorSelf(patient.referringDoctor) &&
                        !currentDoctorSaved
                          ? 'bg-[#0F766E] hover:bg-[#115E59] text-white border-[#0F766E]'
                          : 'bg-[#E6F4F1] hover:bg-[#CCFBF1] text-[#0F766E] border-[#0F766E]/40'
                      }`}
                      title={
                        patient.referringDoctor.trim() && !isDoctorSelf(patient.referringDoctor) && !currentDoctorSaved
                          ? isMr
                            ? `"${patient.referringDoctor}" यादीत झटपट सेव्ह करा (+)`
                            : `Quick-save "${patient.referringDoctor}" (+)`
                          : isMr
                            ? 'नवीन डॉक्टर जोडा (+)'
                            : 'Add new doctor (+)'
                      }
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>

                    {/* Inline Quick Remove (-) Doctor */}
                    {patient.referringDoctor.trim() && !isDoctorSelf(patient.referringDoctor) && currentDoctorSaved && (
                      confirmInlineRemoveDoc ? (
                        <div className="flex items-center gap-1 bg-[#FEE2E2] border border-[#FCA5A5] px-1 py-0.5 rounded-lg shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              handleDeleteDoctor(patient.referringDoctor);
                              setConfirmInlineRemoveDoc(false);
                              setInlineDocFeedback(isMr ? '✓ हटवले' : '✓ Removed');
                              window.setTimeout(() => setInlineDocFeedback(null), 2000);
                            }}
                            className="min-h-[28px] px-1.5 text-[11px] font-black text-[#B91C1C] cursor-pointer"
                          >
                            {isMr ? 'हटवा?' : 'Del?'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmInlineRemoveDoc(false)}
                            className="min-h-[28px] px-1 text-[11px] font-bold text-[#263746] cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => setConfirmInlineRemoveDoc(true)}
                          className={`${isNarrowProCol ? 'min-h-[34px] min-w-[32px] px-1.5 rounded-lg' : 'min-h-[44px] min-w-[40px] px-2 rounded-xl'} flex items-center justify-center bg-[#FEE2E2]/60 hover:bg-[#FEE2E2] text-[#B91C1C] border border-[#FCA5A5] transition cursor-pointer shrink-0`}
                          title={isMr ? 'हा डॉक्टर यादीतून काढा (-)' : 'Remove active doctor from list (-)'}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>

                  {showDoctorDropdown && filteredDoctors.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border-2 border-[#CBD5E1] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] max-h-56 overflow-y-auto animate-in fade-in">
                      <div className="px-3.5 py-2 bg-[#F1F5F9] text-sm font-bold text-[#263746] flex items-center justify-between">
                        <span>{isMr ? 'नोंदवलेले डॉक्टर (↑↓ व Tab/Enter ने निवडा):' : 'Saved Doctors (↑↓ & Tab/Enter):'}</span>
                        <button
                          type="button"
                          onClick={() => setShowDoctorDropdown(false)}
                          className="text-[#4B5563] hover:text-[#263746] font-bold px-2"
                        >
                          ✕
                        </button>
                      </div>
                      {filteredDoctors.map((doc, idx) => (
                        <button
                          key={doc}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleSelectDoctor(doc);
                          }}
                          className={`w-full min-h-[42px] px-3.5 py-2 text-left text-base font-semibold text-[#263746] flex items-center justify-between transition cursor-pointer ${
                            idx === activeDoctorMatchIdx ? 'bg-[#E6F4F1] text-[#0F766E]' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <span>{doc}</span>
                          <ChevronRight className="w-4 h-4 text-[#4B5563]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Field 5: Date (Always DD-MM-YYYY, Tab shifts directly to Mobile) */}
              {(!isRegGuided || regGuidedStep === 2) && (
                <div className={`${isRegDual ? 'sm:col-span-6' : isNarrowProCol ? 'sm:col-span-5' : 'sm:col-span-3'} ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'}`}>
                  <label className={`font-bold text-[#263746] flex items-center gap-1 ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                    <Calendar className="w-3.5 h-3.5 text-[#4B5563]" />
                    <span>{isMr ? '५. तारीख (DD-MM-YYYY)' : '5. Date (DD-MM-YYYY)'}</span>
                  </label>
                  <DateInputDMY
                    id="patient-date-input"
                    value={patient.sampleCollectionDate}
                    onChange={(iso) => setPatient((prev) => ({ ...prev, sampleCollectionDate: iso, reportDate: iso }))}
                    onEnterOrAdvance={() => focusFieldById('patient-mobile-input')}
                    language={language}
                    compact={isNarrowProCol}
                    className="w-full"
                  />
                </div>
              )}

              {/* Field 6: Mobile */}
              {(!isRegGuided || regGuidedStep === 2) && (
                <div className={`${isRegDual ? 'sm:col-span-12' : isNarrowProCol ? 'sm:col-span-7' : 'sm:col-span-3'} ${isNarrowProCol ? 'space-y-1' : 'space-y-1.5'}`}>
                  <div className="flex items-center justify-between gap-1">
                    <label className={`font-bold text-[#263746] flex items-center gap-1 ${isNarrowProCol ? 'text-xs' : 'text-[15px] sm:text-base'}`}>
                      <Phone className="w-3.5 h-3.5 text-[#4B5563]" />
                      <span>{isMr ? '६. मोबाईल (Mobile)' : '6. Mobile'}</span>
                    </label>
                    <span className="text-[11px] text-[#4B5563] font-semibold">{isMr ? '(फक्त लॅब)' : '(Lab only)'}</span>
                  </div>
                  <input
                    id="patient-mobile-input"
                    type="tel"
                    value={patient.contact}
                    onChange={(e) => setPatient((prev) => ({ ...prev, contact: e.target.value }))}
                    onKeyDown={(e) => handleFieldKeyNav(e, 'ADVANCE_STAGE', 'patient-date-input')}
                    placeholder="98xxxxxxxx"
                    className={`w-full ${isNarrowProCol ? 'min-h-[34px] px-2.5 py-1 text-sm rounded-lg' : 'min-h-[44px] px-3.5 py-2 text-base rounded-xl'} bg-white border border-[#CBD5E1] font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]`}
                    title={isMr ? 'मोबाईल नंबर भरा; Enter दाबल्यास पुढील टप्प्यावर जाता येते' : 'Mobile (Press Enter to continue)'}
                  />
                </div>
              )}

              {/* Secondary Toggle */}
              {!isRegGuided && (
                <div className={`sm:col-span-12 flex flex-wrap items-center justify-between gap-2 border-t border-[#D4DEE6] ${isNarrowProCol ? 'pt-1.5' : 'pt-2'}`}>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowSecondaryPatientInfo((prev) => !prev)}
                    className={`${isNarrowProCol ? 'min-h-[28px] px-2.5 py-1 text-xs rounded-lg' : 'min-h-[42px] px-3.5 py-2 text-sm sm:text-base rounded-xl'} inline-flex items-center gap-1.5 font-bold text-[#1D4ED8] hover:text-blue-900 bg-[#EFF6FF] hover:bg-blue-100 border border-[#1D4ED8]/30 transition cursor-pointer`}
                  >
                    <span>
                      {showSecondaryPatientInfo
                        ? isMr
                          ? '▲ कमी माहिती दाखवा'
                          : '▲ Show Less'
                        : isMr
                        ? '▼ + सॅम्पल, जन्मतारीख, व्हिजिट फी व नोट्स'
                        : '▼ + DOB, Sample, Visit Fee & Notes'}
                    </span>
                  </button>
                  {!isNarrowProCol && (
                    <span className="text-sm text-[#4B5563] font-medium hidden sm:inline">
                      {isMr ? '⌨️ Enter ने पुढील बॉक्सवर जा' : '⌨️ Press Enter to advance'}
                    </span>
                  )}
                </div>
              )}

              {/* Secondary Details (Fields 7-12) */}
              {((!isRegGuided && showSecondaryPatientInfo) || (isRegGuided && regGuidedStep === 3)) && (
                <>
                  {isNarrowProCol && (
                    <div className="sm:col-span-6 space-y-1 animate-in fade-in">
                      <label className="font-bold text-[#263746] text-xs block truncate">
                        {isMr ? 'जन्मतारीख (DD-MM-YYYY)' : 'DOB (DD-MM-YYYY)'}
                      </label>
                      <DateInputDMY
                        value={patient.dob || ''}
                        onChange={handleDobChange}
                        language={language}
                        compact={true}
                        allowClear={true}
                        className="w-full"
                      />
                    </div>
                  )}
                  {/* Category */}
                  <div className="sm:col-span-3 space-y-1.5 animate-in fade-in">
                    <label className="font-bold text-[#263746] text-[15px] block truncate">
                      {isMr ? '७. वर्गवारी (Category)' : 'Category'}
                    </label>
                    <select
                      value={patient.patientCategory || 'General'}
                      onChange={(e) => setPatient((prev) => ({ ...prev, patientCategory: e.target.value as any }))}
                      className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer"
                    >
                      <option value="General">{isMr ? 'सामान्य (General)' : 'General'}</option>
                      <option value="Senior Citizen">{isMr ? 'ज्येष्ठ नागरिक (Sr.)' : 'Senior Citizen'}</option>
                      <option value="VIP">VIP</option>
                      <option value="Emergency">{isMr ? 'तातडीचे (Emergency)' : 'Emergency'}</option>
                      <option value="BPL">{isMr ? 'दारिद्र्यरेषेखालील (BPL)' : 'BPL'}</option>
                    </select>
                  </div>

                  {/* Sample Type */}
                  <div className="sm:col-span-3 space-y-1.5 animate-in fade-in">
                    <label className="font-bold text-[#263746] text-[15px] block truncate">
                      {isMr ? '८. सॅम्पल प्रकार' : 'Sample Type'}
                    </label>
                    <select
                      value={patient.sampleType}
                      onChange={(e) => setPatient((prev) => ({ ...prev, sampleType: e.target.value }))}
                      className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer"
                    >
                      <option value="Whole Blood (EDTA)">EDTA Blood</option>
                      <option value="Serum">Serum</option>
                      <option value="Fluoride Plasma">Fluoride</option>
                      <option value="Citrated Plasma">Citrate</option>
                      <option value="Urine Routine">Urine</option>
                      <option value="EDTA Blood + Serum">EDTA + Serum</option>
                    </select>
                  </div>

                  {/* Sample Source */}
                  <div className="sm:col-span-4 space-y-1.5 animate-in fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-[#263746] text-[15px] flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#0F766E] inline-block" />
                        <span>{isMr ? '९. सॅम्पल स्त्रोत (Source)' : 'Sample Source'}</span>
                      </label>
                      {patient.sampleSource === 'Home / Outside Collection' && (
                        <span className="text-sm text-[#92400E] font-bold bg-[#FEF3C7] px-2 py-0.5 rounded-md">
                          {isMr ? 'होम कलेक्शन' : 'Home Collection'}
                        </span>
                      )}
                    </div>
                    <select
                      value={patient.sampleSource || 'Lab Collection'}
                      onChange={(e) => setPatient((prev) => ({ ...prev, sampleSource: e.target.value as any }))}
                      className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer"
                    >
                      <option value="Lab Collection">{isMr ? '🏥 लॅबमध्ये जमा (Lab Collection)' : 'Lab Staff Collection'}</option>
                      <option value="Home / Outside Collection">{isMr ? '🏠 घरून / बाहेरून (Home / Outside)' : 'Home / Outside Collection'}</option>
                      <option value="Patient Brought Sample">{isMr ? '🚶 रुग्णाने आणलेले (Brought by Patient)' : 'Brought by Patient'}</option>
                    </select>
                  </div>

                  {/* Collection Fee */}
                  <div className="sm:col-span-2 space-y-1.5 animate-in fade-in">
                    <label className="font-bold text-[#263746] text-[15px] block truncate">
                      {isMr ? '१०. व्हिजिट शुल्क ₹' : 'Collection Fee ₹'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        value={patient.collectionCharge ?? ''}
                        onChange={(e) => setPatient((prev) => ({ ...prev, collectionCharge: Number(e.target.value) || 0 }))}
                        placeholder="0"
                        className="w-full min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setPatient((prev) => ({ ...prev, collectionCharge: 50 }))}
                        className="min-h-[42px] px-2.5 py-1.5 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#263746] border border-[#CBD5E1] rounded-xl text-sm font-bold cursor-pointer"
                        title="+₹50"
                      >
                        +50
                      </button>
                    </div>
                  </div>

                  {/* Sample Status & Recollection */}
                  <div className="sm:col-span-6 space-y-1.5 animate-in fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold text-[#263746] text-[15px] block truncate">
                        {isMr ? '११. सॅम्पल स्थिती (Sample Status)' : '11. Sample Status'}
                      </label>
                      {patient.recollectionRequested && (
                        <span className="text-sm font-bold bg-[#FEF3C7] text-[#92400E] px-2 py-0.5 rounded-lg border border-amber-300">
                          🔁 Recollection (₹0 • Same PID #{patient.patientId})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center flex-wrap gap-2">
                      <select
                        value={patient.sampleStatus || 'Collected'}
                        onChange={(e) => setPatient((prev) => ({ ...prev, sampleStatus: e.target.value as any }))}
                        className="flex-1 min-w-[160px] min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] cursor-pointer"
                      >
                        <option value="Pending">Pending (प्रतीक्षेत)</option>
                        <option value="Collected">Collected (गोळा केले)</option>
                        <option value="Processing">Processing (प्रक्रिया सुरू)</option>
                        <option value="Completed">Completed (पूर्ण)</option>
                        <option value="Rejected">Rejected (नाकारलेले)</option>
                      </select>
                      <DateInputDMY
                        value={patient.sampleReceivedDate || patient.sampleCollectionDate}
                        onChange={(iso) => setPatient((prev) => ({ ...prev, sampleReceivedDate: iso }))}
                        title={isMr ? 'सॅम्पल लॅबमध्ये प्राप्त तारीख (DD-MM-YYYY)' : 'Sample Received Date (DD-MM-YYYY)'}
                        language={language}
                        compact={true}
                        className="w-36"
                      />
                      <DateInputDMY
                        value={patient.reportDate || patient.sampleCollectionDate}
                        onChange={(iso) => setPatient((prev) => ({ ...prev, reportDate: iso }))}
                        title={isMr ? 'रिपोर्ट तारीख (DD-MM-YYYY)' : 'Report Date (DD-MM-YYYY)'}
                        language={language}
                        compact={true}
                        className="w-36"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setPatient((prev) => ({
                            ...prev,
                            sampleStatus: 'Pending',
                            recollectionRequested: true,
                            recollectionNote: prev.sampleRejectionReason || 'Repeat sample requested at ₹0 extra charge',
                          }))
                        }
                        className="min-h-[42px] px-3 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-amber-400 rounded-xl text-sm font-bold transition cursor-pointer"
                        title={isMr ? 'त्याच PID वर ₹० शुल्कात पुन्हा सॅम्पल मागवा' : 'Request Sample Recollection (Same PID, ₹0 fee)'}
                      >
                        {isMr ? 'पुनर्संकलन (₹0)' : 'Recollect (₹0)'}
                      </button>
                    </div>
                    {dateChronologyWarning && (
                      <div className="mt-1.5 p-2.5 bg-[#FEE2E2] border border-red-300 rounded-xl text-xs sm:text-sm font-bold text-[#B91C1C] flex flex-wrap items-center justify-between gap-2">
                        <span>{dateChronologyWarning}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPatient((prev) => ({
                              ...prev,
                              sampleReceivedDate: prev.sampleCollectionDate,
                              reportDate: prev.sampleCollectionDate,
                            }))
                          }
                          className="px-2.5 py-1 bg-white hover:bg-red-50 text-[#B91C1C] border border-red-300 rounded-lg text-xs font-extrabold cursor-pointer"
                        >
                          {isMr ? 'तारखा जुळवा' : 'Align Dates'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Rejection Reason */}
                  {(patient.sampleStatus === 'Rejected' || patient.recollectionRequested) && (
                    <div className="sm:col-span-6 space-y-1.5 animate-in fade-in">
                      <label className="font-bold text-[#B91C1C] text-[15px] block truncate">
                        {isMr ? 'नकार / पुनर्संकलन कारण (Rejection / Recollection Reason)' : 'Rejection / Recollection Reason'}
                      </label>
                      <input
                        type="text"
                        value={patient.sampleRejectionReason || patient.recollectionNote || ''}
                        onChange={(e) => {
                          const val = normalizeLiveInput(e.target.value);
                          setPatient((prev) => ({
                            ...prev,
                            sampleRejectionReason: val,
                            recollectionNote: val,
                          }));
                        }}
                        placeholder={isMr ? 'उदा. Hemolyzed sample / Quantity Not Sufficient...' : 'e.g. Hemolyzed sample / QNS...'}
                        className="w-full min-h-[42px] px-3 py-1.5 bg-[#FEE2E2]/50 border border-red-300 rounded-xl text-base font-medium text-[#B91C1C]"
                      />
                    </div>
                  )}

                  {/* Field 12: Clinical Notes / History */}
                  <div className="sm:col-span-12 space-y-1.5 animate-in fade-in">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-[#263746] text-[15px] flex items-center gap-1.5">
                        <ClipboardList className="w-4 h-4 text-[#0F766E]" />
                        <span>{isMr ? '१२. क्लिनिकल संदर्भ व सविस्तर नोट्स (Clinical Notes / History)' : 'Clinical Notes / History'}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowFullNotesModal(true)}
                        className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1D4ED8] hover:text-blue-900 bg-[#EFF6FF] px-3 py-1 rounded-lg border border-blue-200 cursor-pointer"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>{isMr ? 'मोठ्या विंडोत पहा / संपादित करा' : 'Full-Text Notes Editor'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={patient.clinicalHistory || ''}
                      onChange={(e) => setPatient((prev) => ({ ...prev, clinicalHistory: normalizeLiveInput(e.target.value) }))}
                      onBlur={() => setPatient((prev) => ({ ...prev, clinicalHistory: normalizeLiveInput(prev.clinicalHistory || '') }))}
                      placeholder={
                        isMr
                          ? 'उदा. ताप ३ दिवस, अशक्तपणा, डायबिटीस फॉलोअप, औषधोपचार किंवा रिपोर्टसाठी खास क्लिनिकल सूचना...'
                          : 'e.g. Fever 3 days, weakness, medication history, or clinical notes for report...'
                      }
                      className="w-full min-h-[96px] px-3.5 py-2.5 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base leading-relaxed font-medium text-[#263746] focus:ring-2 focus:ring-[#1D4ED8] resize-y"
                    />
                    <SpellingAssistBar
                      value={patient.clinicalHistory || ''}
                      onApply={(corrected) => setPatient((prev) => ({ ...prev, clinicalHistory: corrected }))}
                      language={language}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tests-only compact context bar */}
      {renderMode === 'tests-only' && !compactProMode && (
        <div className="bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-base">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-2.5 py-1 rounded-lg bg-[#17324D] text-white font-mono font-bold text-sm">
              PID #{patient.patientId}
            </span>
            <span className="font-extrabold text-[#17324D]">
              {patient.fullName.trim() ? patient.fullName : isMr ? '⚠️ रुग्ण नाव प्रविष्ट केलेले नाही' : '⚠️ Patient Name Not Entered'}
            </span>
            {patient.age && (
              <span className="text-sm font-semibold text-[#4B5563]">
                ({patient.age} {patient.ageUnit === 'years' ? (isMr ? 'वर्षे' : 'Yrs') : patient.ageUnit},{' '}
                {patient.gender === 'Male' ? (isMr ? 'पुरुष' : 'Male') : patient.gender === 'Female' ? (isMr ? 'स्त्री' : 'Female') : isMr ? 'इतर' : 'Other'})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <span
              className={`px-2.5 py-1 rounded-lg border ${
                patient.skipDoctorCommission
                  ? 'bg-amber-100 text-amber-900 border-amber-500'
                  : 'bg-[#E6F4F1] text-[#0F766E] border-[#0F766E]/30'
              }`}
            >
              🩺{' '}
              {patient.isSelfPatient
                ? isMr
                  ? 'स्वतः (Self • 0%)'
                  : 'Self (0%)'
                : patient.skipDoctorCommission
                  ? `${patient.referringDoctor} • ${isMr ? 'कमिशन बंद 0%' : 'No Comm. 0%'}`
                  : patient.referringDoctor}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#1D4ED8]/25 font-mono">
              {selectedTestIds.length} {isMr ? 'चाचण्या' : 'tests'}
            </span>
          </div>
        </div>
      )}

      {/* Section 2 & 3: Test Selection (Compact / Dual / Guided) */}
      {showTestsSection && (
        <div className={isTestDual ? `grid grid-cols-1 2xl:grid-cols-12 ${compactProMode ? 'gap-2.5' : 'gap-4'} items-start` : 'space-y-4'}>
          <div className={`${isTestDual ? `2xl:col-span-8 min-w-0 flex flex-col ${compactProMode ? 'gap-2' : 'gap-3.5'}` : 'flex flex-col gap-3.5 min-w-0'}`}>
            {isTestGuided && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] p-2.5 rounded-xl border border-[#CBD5E1]">
                <div className="flex flex-wrap items-center gap-2 text-sm sm:text-base font-bold">
                  {(
                    [
                      { s: 1 as const, label: isMr ? '१. १-क्लिक प्रोफाईल्स' : '1. 1-Click Profiles' },
                      { s: 2 as const, label: isMr ? '२. सुट्ट्या चाचण्या निवडा' : '2. Select Individual Tests' },
                      { s: 3 as const, label: isMr ? '३. निवड व दर तपासा' : '3. Review Selected & Charges' },
                    ]
                  ).map((stepObj) => (
                    <button
                      key={stepObj.s}
                      type="button"
                      onClick={() => setTestGuidedStep(stepObj.s)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl transition cursor-pointer ${
                        testGuidedStep === stepObj.s
                          ? 'bg-[#0F766E] text-white shadow-xs'
                          : 'bg-white text-[#263746] border border-[#CBD5E1] hover:bg-[#E2E8F0]'
                      }`}
                    >
                      {stepObj.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  {testGuidedStep > 1 && (
                    <button
                      type="button"
                      onClick={() => setTestGuidedStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3) : prev))}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-white text-sm sm:text-base font-bold text-[#263746] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> {isMr ? 'मागे' : 'Back'}
                    </button>
                  )}
                  {testGuidedStep < 3 && (
                    <button
                      type="button"
                      onClick={() => setTestGuidedStep((prev) => (prev < 3 ? ((prev + 1) as 1 | 2 | 3) : prev))}
                      className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm sm:text-base font-bold cursor-pointer"
                    >
                      {isMr ? 'पुढे' : 'Next'} <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 1-Click Profiles Ribbon */}
            {!hideSelectionGrids && (!isTestGuided || testGuidedStep === 1) && selectionCatalogFilter !== 'tests' && (
              <div
                style={{
                  ...getCardStyleFromLayout(cardsLayout?.profiles),
                  order: cardsLayout?.profiles?.order ?? 0,
                }}
                className={`bg-[#F8FAFC] rounded-xl border ${layoutEditMode ? 'border-amber-500 border-dashed ring-2 ring-amber-200/70' : 'border-[#CBD5E1]'} ${compactProMode ? 'p-1.5 space-y-1' : 'p-3.5 space-y-2.5'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#92400E]" />
                    <span className={`font-extrabold text-[#17324D] ${compactProMode ? 'text-xs' : 'text-base sm:text-lg'}`}>
                      {isMr ? '१-क्लिक प्रोफाईल्स:' : '1-Click Profiles:'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <WorkspaceCardControls
                      cardId="profiles"
                      config={cardsLayout?.profiles}
                      editMode={layoutEditMode}
                      language={language}
                      allowMoveColumn={false}
                      allowReorder={true}
                      onAdjust={onAdjustCard}
                      onMoveOrder={onMoveCardOrder}
                      onToggleEditMode={onToggleCardEditMode}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowCustomProfileModal(true)}
                      className={`${compactProMode ? 'min-h-[26px] px-2 py-0.5 text-[11px] rounded-lg' : 'min-h-[36px] px-3 py-1 text-xs sm:text-sm rounded-xl'} flex items-center gap-1 bg-[#17324D] hover:bg-[#102438] text-white font-bold shadow-2xs transition cursor-pointer`}
                    >
                      <Plus className="w-3 h-3 text-teal-300" />
                      <span>{isMr ? 'स्वतःचे प्रोफाईल' : 'Custom'}</span>
                    </button>
                  </div>
                </div>

                <div className={`flex flex-wrap items-center ${compactProMode ? 'gap-1.5 max-h-[144px] overflow-y-auto pr-0.5' : 'gap-2'}`}>
                  {filteredProfiles.map((prof) => {
                    const isFullySelected = isExactProfileSelected(prof);
                    const profLabel = isMr ? prof.marathiName || prof.name : prof.name;

                    return (
                      <div
                        key={prof.id}
                        className={`inline-flex items-center border transition rounded-lg overflow-hidden ${
                          isFullySelected
                            ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-2xs'
                            : 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#263746]'
                        }`}
                      >
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => {
                            if (onApplyProfile) {
                              onApplyProfile(prof, isFullySelected ? 'remove' : 'add');
                            } else if (isFullySelected) {
                              onAddTests(selectedTestIds.filter((id) => !prof.testIds.includes(id)));
                            } else {
                              onAddTests(Array.from(new Set([...selectedTestIds, ...prof.testIds])));
                            }
                          }}
                          className={`${compactProMode ? 'min-h-[34px] py-1 pl-2 pr-1.5 text-xs gap-1.5' : 'min-h-[42px] py-1.5 pl-3 pr-2 text-sm gap-2'} cursor-pointer text-left flex items-center whitespace-nowrap ${
                            isFullySelected ? 'font-bold' : 'font-semibold'
                          }`}
                          title={isMr ? `#${prof.displayNumber} ${prof.description || ''} (दर: ₹${prof.packageRate})` : `#${prof.displayNumber} ${prof.description || ''} (Rate: ₹${prof.packageRate})`}
                        >
                          <span
                            className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded ${
                              isFullySelected ? 'bg-white/20 text-white' : 'bg-[#17324D] text-white'
                            }`}
                          >
                            {prof.displayNumber}
                          </span>
                          <span className={compactProMode ? 'truncate max-w-[260px]' : ''}>
                            {profLabel}
                          </span>
                          <span
                            className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-bold tabular-nums ${
                              isFullySelected ? 'bg-[#17324D] text-white' : 'bg-[#F1F5F9] text-[#17324D]'
                            }`}
                          >
                            ₹{prof.packageRate}
                          </span>
                        </button>
                        {onDeleteProfile && (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteTarget({
                                kind: 'profile',
                                id: prof.id,
                                label: `${prof.displayNumber}. ${profLabel}`,
                              });
                            }}
                            className={`px-1 self-stretch flex items-center justify-center transition cursor-pointer ${
                              isFullySelected
                                ? 'hover:bg-red-600/80 text-white/80 hover:text-white'
                                : 'text-slate-400 hover:bg-rose-100 hover:text-[#B91C1C]'
                            }`}
                            title={isMr ? 'हे प्रोफाईल डिलीट करा' : 'Delete profile'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {filteredProfiles.length === 0 && (
                    <span className="text-xs text-[#64748B] italic px-1">
                      {isMr ? 'या शोधासाठी प्रोफाईल सापडले नाही.' : 'No matching profiles.'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Individual Test Selection + Search (F6) */}
            {(!isTestGuided || testGuidedStep === 2) && (
              <div
                style={{
                  ...getCardStyleFromLayout(cardsLayout?.singleTests),
                  order: cardsLayout?.singleTests?.order ?? 1,
                }}
                className={`bg-white rounded-xl border ${layoutEditMode ? 'border-amber-500 border-dashed ring-2 ring-amber-200/70' : 'border-[#CBD5E1]'} ${compactProMode ? 'p-1.5 space-y-1.5' : 'p-3.5 space-y-3'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`font-extrabold text-[#17324D] ${compactProMode ? 'text-xs' : 'text-base sm:text-lg'}`}>
                      {compactProMode ? (isMr ? 'चाचण्या:' : 'Tests:') : isMr ? 'चाचण्या व पॅकेज निवडा:' : 'Tests & Packages:'}
                    </span>
                    <WorkspaceCardControls
                      cardId="singleTests"
                      config={cardsLayout?.singleTests}
                      editMode={layoutEditMode}
                      language={language}
                      allowMoveColumn={false}
                      allowReorder={true}
                      onAdjust={onAdjustCard}
                      onMoveOrder={onMoveCardOrder}
                      onToggleEditMode={onToggleCardEditMode}
                    />

                    {/* All | Packages | Individual Tests Segmented Mode */}
                    <div className="flex items-center gap-0.5 p-0.5 bg-[#F1F5F9] rounded-lg border border-[#CBD5E1]">
                      {(
                        [
                          { id: 'all', label: isMr ? 'सर्व' : 'All' },
                          { id: 'packages', label: isMr ? 'पॅकेजेस' : 'Packages' },
                          { id: 'tests', label: isMr ? 'चाचण्या' : 'Tests' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          tabIndex={-1}
                          onClick={() => setSelectionCatalogFilter(tab.id)}
                          title={
                            tab.id === 'all'
                              ? isMr
                                ? 'सर्व पॅकेजेस आणि चाचण्या दाखवा'
                                : 'Show all packages and individual tests'
                              : tab.id === 'packages'
                              ? isMr
                                ? 'फक्त चाचणी पॅकेजेस दाखवा'
                                : 'Show test packages only'
                              : isMr
                              ? 'फक्त स्वतंत्र चाचण्या दाखवा'
                              : 'Show individual tests only'
                          }
                          className={`px-1.5 py-0.5 rounded text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                            selectionCatalogFilter === tab.id
                              ? 'bg-[#17324D] text-white shadow-2xs'
                              : 'text-[#4B5563] hover:text-[#17324D]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={toggleHideSelectionGrids}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold border cursor-pointer whitespace-nowrap shrink-0 transition ${
                        hideSelectionGrids
                          ? 'bg-[#0F766E] text-white border-[#0F766E]'
                          : 'bg-[#FFFBEB] text-[#92400E] border-[#F59E0B]/70 hover:bg-amber-100'
                      }`}
                      title={
                        isMr
                          ? 'पॅकेजेस व टेस्ट बटणे लपवून फक्त सर्च बार ठेवा — सर्च बारमध्ये सर्व पॅकेज व टेस्ट नेहमी शोधता येतील'
                          : 'Hide grids to keep only the search bar (always searches all tests & packages)'
                      }
                    >
                      {hideSelectionGrids
                        ? isMr
                          ? 'बटणे दाखवा'
                          : 'Show Buttons'
                        : isMr
                          ? 'बटणे लपवा'
                          : 'Hide Buttons'}
                    </button>
                  </div>

                  {/* F6 Search Bar with Quick 2-Letter Tab/Enter Autocomplete */}
                  <div
                    ref={testSearchWrapRef}
                    className={`relative flex-1 basis-full md:basis-auto min-w-[260px] sm:min-w-[380px] lg:min-w-[460px] ${
                      compactProMode ? 'max-w-none' : 'max-w-3xl'
                    }`}
                  >
                    <Search className={`w-3.5 h-3.5 text-[#4B5563] absolute left-2.5 ${compactProMode ? 'top-2.5' : 'top-3'}`} />
                    <input
                      id="quick-test-search-input"
                      type="text"
                      autoComplete="off"
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setShowTestQuickDropdown(true);
                        setActiveTestMatchIdx(0);
                      }}
                      onFocus={() => setShowTestQuickDropdown(true)}
                      title={
                        isMr
                          ? 'कोणत्याही चाचणीचे किंवा पॅकेजचे नाव शोधून पटकन जोडा (F6)'
                          : 'Search any test or package by name to add quickly (F6)'
                      }
                      onKeyDown={(e) => {
                        if (quickSearchMatches.length > 0 && showTestQuickDropdown) {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setActiveTestMatchIdx((prev) => (prev + 1) % quickSearchMatches.length);
                            return;
                          }
                          if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setActiveTestMatchIdx((prev) => (prev <= 0 ? quickSearchMatches.length - 1 : prev - 1));
                            return;
                          }
                          if (e.key === 'Tab') {
                            setShowTestQuickDropdown(false);
                            return;
                          }
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const hit = quickSearchMatches[activeTestMatchIdx] || quickSearchMatches[0];
                            if (hit) {
                              const isBiliHit = hit.kind === 'test' && hit.testIds.some((id) => isBilirubinSubId(id));
                              const already =
                                hit.kind === 'profile'
                                  ? isExactProfileSelected({ id: hit.id, testIds: hit.testIds })
                                  : isBiliHit
                                  ? BILIRUBIN_PANEL_IDS.every((id) => selectedTestIds.includes(id))
                                  : hit.testIds.every((id) => selectedTestIds.includes(id));
                              if (hit.kind === 'profile' && onApplyProfile) {
                                const profObj = profiles.find((p) => p.id === hit.id);
                                if (profObj) {
                                  onApplyProfile(profObj, already ? 'remove' : 'add');
                                }
                              } else if (already) {
                                onAddTests(
                                  selectedTestIds.filter((id) =>
                                    isBiliHit ? !isBilirubinSubId(id) : !hit.testIds.includes(id)
                                  )
                                );
                              } else {
                                onAddTests(Array.from(new Set([...selectedTestIds, ...hit.testIds])));
                              }
                              setSearchTerm('');
                              setShowTestQuickDropdown(false);
                            }
                            return;
                          }
                          if (e.key === 'Escape') {
                            setShowTestQuickDropdown(false);
                            return;
                          }
                        }
                      }}
                      placeholder={
                        isMr
                          ? 'नंबर (#1), इनिशियल (CB/LFT) किंवा नाव शोधा [F6]'
                          : 'Number (#1), initials (CB/LFT) or name [F6]'
                      }
                      className={`w-full ${compactProMode ? 'min-h-[32px] pl-8 pr-10 py-1 text-xs rounded-lg' : 'min-h-[42px] pl-9 pr-12 py-1.5 text-sm sm:text-base rounded-xl'} bg-[#F8FAFC] border border-[#CBD5E1] font-bold focus:bg-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8] text-[#263746]`}
                    />
                    {searchTerm ? (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          setSearchTerm('');
                          setShowTestQuickDropdown(false);
                        }}
                        className={`absolute right-2 ${compactProMode ? 'top-1.5' : 'top-2'} px-1.5 py-0.5 rounded bg-[#E2E8F0] hover:bg-slate-300 text-[#263746] text-[11px] font-bold cursor-pointer`}
                        title={isMr ? 'शोध साफ करा' : 'Clear search'}
                      >
                        ✕
                      </button>
                    ) : (
                      <kbd className={`absolute right-2 ${compactProMode ? 'top-1.5 text-[10px]' : 'top-2.5 text-xs'} bg-[#E2E8F0] text-[#263746] px-1.5 py-0.5 rounded font-mono font-bold`}>
                        F6
                      </kbd>
                    )}

                    {showTestQuickDropdown && quickSearchMatches.length > 0 && (
                      <div className="absolute left-0 top-full mt-1.5 z-40 bg-white border-2 border-[#1D4ED8]/40 rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] w-full sm:min-w-[520px] md:min-w-[640px] max-w-[94vw] max-h-80 overflow-y-auto">
                        <div className="px-3 py-1.5 bg-[#F1F5F9] text-xs font-bold text-[#263746] flex items-center justify-between">
                          <span>{isMr ? 'झटपट सेव्ह (↑↓ व Tab/Enter):' : 'Quick Match (↑↓ & Tab/Enter):'}</span>
                          <button
                            type="button"
                            onClick={() => setShowTestQuickDropdown(false)}
                            className="text-[#4B5563] hover:text-[#263746] font-bold px-2"
                          >
                            ✕
                          </button>
                        </div>
                        {quickSearchMatches.map((m, idx) => {
                          const isBiliHit = m.kind === 'test' && m.testIds.some((id) => isBilirubinSubId(id));
                          const allAdded =
                            m.kind === 'profile'
                              ? isExactProfileSelected({ id: m.id, testIds: m.testIds })
                              : isBiliHit
                              ? BILIRUBIN_PANEL_IDS.every((id) => selectedTestIds.includes(id))
                              : m.testIds.every((id) => selectedTestIds.includes(id));
                          return (
                            <button
                              key={`${m.kind}-${m.id}`}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                if (m.kind === 'profile' && onApplyProfile) {
                                  const profObj = profiles.find((p) => p.id === m.id);
                                  if (profObj) {
                                    onApplyProfile(profObj, allAdded ? 'remove' : 'add');
                                  }
                                } else if (allAdded) {
                                  onAddTests(
                                    selectedTestIds.filter((id) =>
                                      isBiliHit ? !isBilirubinSubId(id) : !m.testIds.includes(id)
                                    )
                                  );
                                } else {
                                  onAddTests(Array.from(new Set([...selectedTestIds, ...m.testIds])));
                                }
                                setSearchTerm('');
                                setShowTestQuickDropdown(false);
                              }}
                              className={`w-full min-h-[36px] px-2.5 py-1.5 text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                idx === activeTestMatchIdx ? 'bg-[#E6F4F1] text-[#0F766E]' : 'hover:bg-[#F8FAFC]'
                              }`}
                            >
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="font-bold text-[#263746] whitespace-normal break-words leading-snug flex items-start gap-1.5 text-[13px]">
                                  <span className="shrink-0">{m.kind === 'profile' ? '📑' : '🧪'}</span>
                                  <span>{m.label}</span>
                                </div>
                                <div className="text-[11px] text-[#4B5563] whitespace-normal break-words leading-snug mt-0.5">{m.sub}</div>
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-xs font-bold shrink-0 tabular-nums ${
                                  allAdded ? 'bg-[#0F766E] text-white' : 'bg-[#F1F5F9] text-[#263746]'
                                }`}
                              >
                                {allAdded ? '− ' : '+ '}₹{m.fee}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Streamlined 10 Shortcut Category Tabs + Customize Button (auto-wraps cleanly, zero horizontal scroll) */}
                {!hideSelectionGrids && selectionCatalogFilter !== 'packages' && (
                  <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                    {SHORTCUT_CATEGORIES.map((sc) => {
                      const isCatActive = categoryFilter === sc.id;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          tabIndex={-1}
                          onClick={() => {
                            setCategoryFilter(sc.id);
                            if (sc.id === 'profiles') {
                              setSelectionCatalogFilter('all');
                            }
                          }}
                          className={`${compactProMode ? 'min-h-[24px] px-2 py-0.5 text-[11px] rounded-md' : 'min-h-[32px] px-2.5 py-1 text-xs rounded-lg'} font-bold whitespace-nowrap transition cursor-pointer border shrink-0 ${
                            isCatActive
                              ? 'bg-[#17324D] text-white border-[#17324D] shadow-2xs'
                              : 'bg-[#F8FAFC] text-[#263746] hover:bg-[#E2E8F0] border-[#CBD5E1]'
                          }`}
                        >
                          {isMr ? sc.labelMr : sc.labelEn}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowShortcutModal(true)}
                      className={`${compactProMode ? 'min-h-[24px] px-1.5 py-0.5 text-[11px] rounded-md' : 'min-h-[32px] px-2 py-1 text-xs rounded-lg'} font-bold whitespace-nowrap transition cursor-pointer border shrink-0 bg-[#FFFBEB] hover:bg-[#FEF3C7] text-[#92400E] border-[#D97706]/50 flex items-center gap-1`}
                      title={isMr ? 'शॉर्टकट गटातील टेस्ट जोडा / काढा' : 'Add or remove tests inside shortcut groups'}
                    >
                      <Settings className="w-3 h-3" />
                      <span>{isMr ? 'बदला' : 'Edit'}</span>
                    </button>
                  </div>
                )}

                {/* Test Grid / Buttons (or Profiles list when Profiles shortcut selected) */}
                {!hideSelectionGrids && selectionCatalogFilter !== 'packages' && categoryFilter !== 'profiles' && (
                  <div
                    className={`grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))] ${
                      compactProMode ? 'gap-1.5 p-2 max-h-[280px]' : 'gap-2 p-2.5 max-h-[380px]'
                    } overflow-y-auto bg-[#F8FAFC] rounded-xl border border-[#CBD5E1]`}
                  >
                    {filteredTests.map((test) => {
                      const isBiliCard = isBilirubinSubId(test.id);
                      const isSelected = isBiliCard
                        ? BILIRUBIN_PANEL_IDS.some((bid) => selectedTestIds.includes(bid))
                        : selectedTestIds.includes(test.id);
                      const testLabel = isBiliCard
                        ? isMr
                          ? 'बिलीरुबिन (Total/Direct/Indirect)'
                          : 'Bilirubin (Total/Direct/Indirect)'
                        : useShortTestNames
                        ? getDisplayTestName(test.id, test.name, true)
                        : isMr
                        ? test.marathiName
                        : test.name;
                      return (
                        <div
                          key={test.id}
                          className={`${compactProMode ? 'min-h-[36px] text-xs rounded-lg' : 'min-h-[46px] text-sm rounded-xl'} border flex items-center justify-between gap-1 overflow-hidden transition ${
                            isSelected
                              ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-2xs font-bold'
                              : 'bg-white text-[#263746] border-[#CBD5E1] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/50 font-semibold'
                          }`}
                        >
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => {
                              if (isSelected) {
                                onAddTests(
                                  selectedTestIds.filter((id) =>
                                    isBiliCard ? !isBilirubinSubId(id) : id !== test.id
                                  )
                                );
                              } else {
                                onAddTests([...selectedTestIds, test.id]);
                              }
                            }}
                            title={
                              isBiliCard
                                ? isMr
                                  ? 'एकदा क्लिक केल्यास Total, Direct आणि Indirect तिन्ही येतात (शुल्क फक्त Total चे)'
                                  : 'Adds Total, Direct & Indirect Bilirubin together (only Total charged)'
                                : testLabel
                            }
                            className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 cursor-pointer ${compactProMode ? 'px-2.5 py-1.5' : 'px-3 py-2'}`}
                          >
                            <div className="flex items-center gap-1 min-w-0">
                              {isSelected ? (
                                <Minus className="w-3 h-3 text-white shrink-0 stroke-[3]" />
                              ) : (
                                <Plus className="w-3 h-3 text-[#0F766E] shrink-0" />
                              )}
                              <span className="truncate">{testLabel}</span>
                            </div>
                            <span
                              className={`text-[11px] font-mono font-bold px-1 py-0.5 rounded shrink-0 tabular-nums ${
                                isSelected ? 'bg-[#115E59] text-white' : 'bg-[#F1F5F9] text-[#263746]'
                              }`}
                            >
                              ₹{test.defaultFee}
                            </span>
                          </button>
                          {onDeleteTest && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteTarget({
                                  kind: 'test',
                                  id: test.id,
                                  label: testLabel,
                                });
                              }}
                              className={`px-1 self-stretch flex items-center justify-center transition cursor-pointer shrink-0 ${
                                isSelected
                                  ? 'hover:bg-red-600/80 text-white/80 hover:text-white'
                                  : 'text-slate-400 hover:bg-rose-100 hover:text-[#B91C1C]'
                              }`}
                              title={isMr ? 'ही टेस्ट डिलीट करा' : 'Delete test'}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {filteredTests.length === 0 && (
                      <div className="col-span-full py-3 text-center text-xs text-[#64748B] italic">
                        {isMr ? 'या गटात कोणतीही टेस्ट सापडली नाही.' : 'No tests found in this group.'}
                      </div>
                    )}
                  </div>
                )}

                {!hideSelectionGrids && selectionCatalogFilter !== 'packages' && categoryFilter === 'profiles' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 max-h-72 overflow-y-auto bg-[#F8FAFC] rounded-xl border border-[#CBD5E1]">
                    {filteredProfiles.map((prof) => {
                      const isFull = isExactProfileSelected(prof);
                      const profLabel = isMr ? prof.marathiName || prof.name : prof.name;
                      return (
                        <div
                          key={`grid-${prof.id}`}
                          className={`flex items-center justify-between gap-1 rounded-lg border overflow-hidden text-xs sm:text-sm min-h-[40px] ${
                            isFull
                              ? 'bg-[#0F766E] text-white border-[#0F766E] font-bold'
                              : 'bg-white text-[#263746] border-[#CBD5E1] hover:border-[#1D4ED8] font-semibold'
                          }`}
                        >
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => {
                              if (onApplyProfile) {
                                onApplyProfile(prof, isFull ? 'remove' : 'add');
                              } else if (isFull) {
                                onAddTests(selectedTestIds.filter((id) => !prof.testIds.includes(id)));
                              } else {
                                onAddTests(Array.from(new Set([...selectedTestIds, ...prof.testIds])));
                              }
                            }}
                            className="flex-1 min-w-0 px-2.5 py-2 flex items-center justify-between gap-1.5 cursor-pointer"
                          >
                            <span className="truncate">
                              <strong className="font-mono mr-1">{prof.displayNumber}.</strong>
                              {profLabel}
                            </span>
                            <span className="font-mono text-[11px] shrink-0">₹{prof.packageRate}</span>
                          </button>
                          {onDeleteProfile && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={() =>
                                setConfirmDeleteTarget({
                                  kind: 'profile',
                                  id: prof.id,
                                  label: `${prof.displayNumber}. ${profLabel}`,
                                })
                              }
                              className="px-1.5 self-stretch flex items-center text-slate-400 hover:bg-rose-100 hover:text-[#B91C1C] cursor-pointer"
                              title={isMr ? 'डिलीट करा' : 'Delete profile'}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Panel (Dual or Guided Step 3): Selected Tests & Charges */}
          {(isTestDual || (isTestGuided && testGuidedStep === 3)) && (
            <div
              style={getCardStyleFromLayout(cardsLayout?.selectedTests)}
              className={`${
                isTestDual ? `2xl:col-span-4 min-w-0 ${compactProMode ? 'max-h-[260px] 2xl:max-h-[460px]' : 'max-h-[560px]'} overflow-y-auto` : 'min-w-0'
              } ${compactProMode ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2'} bg-[#F8FAFC] rounded-xl border ${layoutEditMode ? 'border-amber-500 border-dashed ring-2 ring-amber-200/70' : 'border-[#CBD5E1]'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#D4DEE6] pb-1">
                <div className="flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span className={`font-extrabold text-[#17324D] ${compactProMode ? 'text-xs' : 'text-base sm:text-lg'}`}>
                    {isMr ? 'निवडलेल्या चाचण्या' : 'Selected Tests'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <WorkspaceCardControls
                    cardId="selectedTests"
                    config={cardsLayout?.selectedTests}
                    editMode={layoutEditMode}
                    language={language}
                    allowMoveColumn={false}
                    allowReorder={false}
                    onAdjust={onAdjustCard}
                    onMoveOrder={onMoveCardOrder}
                    onToggleEditMode={onToggleCardEditMode}
                  />
                  <span className="text-xs font-mono font-black text-[#166534] tabular-nums">
                    {selectedTestObjects.length} {isMr ? 'चाचण्या' : 'tests'}
                  </span>
                </div>
              </div>

              {selectedTestObjects.length === 0 ? (
                <div className={`${compactProMode ? 'py-4 text-xs' : 'py-10 text-sm'} text-center text-[#4B5563] font-medium`}>
                  {isMr ? 'प्रोफाईल किंवा चाचण्या निवडा (+).' : 'Select profiles or tests (+).'}
                </div>
              ) : (
                <div className="divide-y divide-[#E9EEF2] bg-white rounded-lg border border-[#CBD5E1] overflow-hidden">
                  {selectedTestObjects.map((t, idx) => {
                    const matchedRes = selectedResults?.find((r) => r.testId === t.id);
                    const billedFee = matchedRes !== undefined ? Number(matchedRes.fee) || 0 : t.defaultFee;
                    const isPkgAllocated = Boolean(matchedRes?.sourcePackageId);
                    return (
                      <div key={t.id} className={`${compactProMode ? 'px-2 py-1 text-xs' : 'px-3.5 py-2.5 text-base'} flex items-center justify-between gap-1.5 hover:bg-[#F8FAFC]`}>
                        <div className="min-w-0">
                          <div className="font-bold text-[#263746] truncate">
                            {idx + 1}. {useShortTestNames ? getDisplayTestName(t.id, t.name, true) : isMr ? t.marathiName : t.name}
                          </div>
                          {!compactProMode && (
                            <div className="text-xs text-[#4B5563] font-medium truncate">
                              {isPkgAllocated && matchedRes?.sourcePackageName
                                ? `${t.category} • ${matchedRes.sourcePackageName}`
                                : t.category}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className="font-mono font-extrabold text-[#17324D] tabular-nums"
                            title={
                              isPkgAllocated
                                ? `Package fee share (Standard rate: ₹${t.defaultFee})`
                                : undefined
                            }
                          >
                            ₹{billedFee}
                          </span>
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={() => onAddTests(selectedTestIds.filter((id) => id !== t.id))}
                            className={`${compactProMode ? 'min-h-[24px] min-w-[24px]' : 'min-h-[30px] min-w-[30px]'} flex items-center justify-center text-[#B91C1C] bg-[#FEE2E2]/50 hover:bg-[#FEE2E2] rounded transition cursor-pointer`}
                            title={isMr ? 'काढा (-)' : 'Remove (-)'}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Full Clinical Notes Modal */}
      {showFullNotesModal && (
        <div
          onClick={() => setShowFullNotesModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 sm:p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ClipboardList className="w-6 h-6 text-teal-300 shrink-0" />
                <div>
                  <h3 className="font-extrabold text-lg sm:text-xl">
                    {isMr ? 'संपूर्ण क्लिनिकल संदर्भ व नोट्स (Full Clinical Notes)' : 'Full Clinical Notes & History'}
                  </h3>
                  <p className="text-sm text-slate-200">{patient.fullName || (isMr ? 'रुग्ण तपशील' : 'Patient Record')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFullNotesModal(false)}
                className="min-h-[42px] px-3.5 py-2 bg-[#B91C1C] hover:bg-red-700 text-white font-bold text-sm rounded-xl cursor-pointer flex items-center gap-1.5"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <textarea
                rows={7}
                value={patient.clinicalHistory || ''}
                onChange={(e) => setPatient((prev) => ({ ...prev, clinicalHistory: normalizeLiveInput(e.target.value) }))}
                placeholder={
                  isMr
                    ? 'रुग्णाची सविस्तर लक्षणे, आजाराचा इतिहास किंवा रिपोर्टवर दाखवायची क्लिनिकल माहिती येथे लिहा...'
                    : 'Enter detailed clinical history and notes...'
                }
                className="w-full min-h-[200px] p-4 bg-[#F8FAFC] focus:bg-white border border-[#CBD5E1] rounded-xl text-base sm:text-lg leading-relaxed text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              />
              <SpellingAssistBar
                value={patient.clinicalHistory || ''}
                onApply={(corrected) => setPatient((prev) => ({ ...prev, clinicalHistory: corrected }))}
                language={language}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowFullNotesModal(false)}
                  className="min-h-[46px] px-5 py-2.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl cursor-pointer flex items-center gap-2"
                >
                  <Check className="w-4 h-4" />
                  <span>{isMr ? 'पूर्ण झाले (Save & Close)' : 'Done'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Patient Past History & Reports Modal */}
      {showPatientHistoryModal && (
        <div
          onClick={() => setShowPatientHistoryModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] shadow-2xl border border-[#D4DEE6] overflow-hidden flex flex-col text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl">
                  <History className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg sm:text-xl">
                    {isMr ? 'रुग्ण तपासणी इतिहास (Patient Medical History)' : 'Patient Medical History'}
                  </h3>
                  <p className="text-sm text-slate-200">
                    <strong>{patient.fullName}</strong> • {matchedPatientReports.length}{' '}
                    {isMr ? 'मागील अहवाल सापडले' : 'past reports found'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPatientHistoryModal(false)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-700 text-white text-sm sm:text-base font-bold rounded-xl transition cursor-pointer shadow-xs"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-3 text-base bg-[#F8FAFC]">
              {matchedPatientReports.length === 0 ? (
                <div className="text-center py-8 text-[#4B5563]">
                  <User className="w-10 h-10 mx-auto text-[#CBD5E1] mb-2" />
                  <p className="font-bold">
                    {isMr ? 'या रुग्णाचे मागील कोणतेही रिपोर्ट्स सापडले नाहीत.' : 'No past reports found for this patient.'}
                  </p>
                </div>
              ) : (
                matchedPatientReports.map((rep, idx) => (
                  <div
                    key={rep.id}
                    className="p-4 bg-white rounded-xl border border-[#CBD5E1] hover:border-[#1D4ED8] shadow-2xs space-y-3 transition"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E9EEF2] pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] font-bold text-sm border border-[#1D4ED8]/25">
                          #{idx + 1}
                        </span>
                        <span className="font-bold text-[#17324D] text-base">
                          📅 {rep.patient.reportDate || rep.createdAt.slice(0, 10)}
                        </span>
                        <span className="text-sm font-mono text-[#4B5563]">({rep.patient.patientId})</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[#4B5563] text-sm">
                          🩺 <strong>{rep.patient.referringDoctor || 'Self'}</strong>
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg text-sm font-bold ${
                            rep.billing.paymentStatus === 'Paid'
                              ? 'bg-[#DCFCE7] text-[#166534]'
                              : 'bg-[#FEF3C7] text-[#92400E]'
                          }`}
                        >
                          {formatINR(rep.billing.netPatientPayable)} ({rep.billing.paymentStatus})
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="text-sm font-bold text-[#4B5563] mb-1.5">
                        {isMr ? 'केलेल्या चाचण्या व निकाल:' : 'Tests conducted & results:'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {rep.results.map((r, rIdx) => (
                          <span
                            key={rIdx}
                            className={`px-2.5 py-1 rounded-lg text-sm font-medium border flex items-center gap-1.5 ${
                              r.status === 'high' || r.status === 'critical'
                                ? 'bg-[#FEE2E2] text-[#B91C1C] border-red-300 font-bold'
                                : r.status === 'low'
                                ? 'bg-[#EFF6FF] text-[#1D4ED8] border-blue-300 font-bold'
                                : 'bg-[#F8FAFC] text-[#263746] border-[#CBD5E1]'
                            }`}
                          >
                            <span>{useShortTestNames ? getDisplayTestName(r.testId, r.testName, true) : r.testName}:</span>
                            <strong className="font-mono">{r.result || '-'}</strong>
                            <span className="text-xs text-[#4B5563]">{r.unit}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E9EEF2]">
                      <button
                        type="button"
                        onClick={() => {
                          const pastIds = rep.results.map((r) => r.testId);
                          onAddTests(Array.from(new Set([...selectedTestIds, ...pastIds])));
                          setShowPatientHistoryModal(false);
                        }}
                        className="min-h-[40px] px-3 py-1.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-amber-300 rounded-xl text-sm font-bold flex items-center gap-1.5 transition cursor-pointer"
                        title={isMr ? 'या व्हिजिटच्या सर्व चाचण्या आजच्या फॉर्ममध्ये जोडा' : "Add these tests to today's visit"}
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>{isMr ? 'याच चाचण्या आज निवडा' : 'Repeat Tests'}</span>
                      </button>

                      {onSelectReportFromHistory && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectReportFromHistory(rep, 'report');
                              setShowPatientHistoryModal(false);
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                          >
                            <FileText className="w-4 h-4" />
                            <span>{isMr ? 'रिपोर्ट पहा' : 'View Report'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onSelectReportFromHistory(rep, 'invoice');
                              setShowPatientHistoryModal(false);
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                          >
                            <Receipt className="w-4 h-4" />
                            <span>{isMr ? 'बिल पावती' : 'Bill'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 bg-[#F1F5F9] border-t border-[#CBD5E1] flex justify-between items-center shrink-0">
              <span className="text-sm text-[#4B5563] font-mono font-bold">
                {isMr ? `एकूण ${matchedPatientReports.length} व्हिजिट्स उपलब्ध` : `Total ${matchedPatientReports.length} visits found`}
              </span>
              <button
                type="button"
                onClick={() => setShowPatientHistoryModal(false)}
                className="min-h-[42px] px-5 py-2 bg-[#17324D] hover:bg-[#102438] text-white font-bold text-sm sm:text-base rounded-xl transition cursor-pointer"
              >
                {isMr ? 'बंद करा' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Referring Doctors Manager Modal */}
      {showDoctorManagerModal && (
        <div
          onClick={() => setShowDoctorManagerModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[85vh] shadow-2xl border border-[#D4DEE6] overflow-hidden flex flex-col text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <Stethoscope className="w-5 h-5 text-teal-300" />
                <div>
                  <h3 className="font-extrabold text-lg sm:text-xl">
                    {isMr ? 'रेफरिंग डॉक्टर यादी व्यवस्थापन' : 'Referring Doctors Manager'}
                  </h3>
                  <p className="text-sm text-slate-200">
                    {isMr ? 'वारंवार येणारे डॉक्टर जोडा किंवा काढा' : 'Add or remove frequently referring doctors'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDoctorManagerModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center bg-white/10 hover:bg-[#B91C1C] text-white rounded-xl font-bold cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddDoctor} className="p-4 border-b border-[#D4DEE6] bg-[#F8FAFC] flex gap-2">
              <input
                type="text"
                value={newDoctorInput}
                onChange={(e) => setNewDoctorInput(normalizeLiveInput(e.target.value))}
                onBlur={() => setNewDoctorInput((prev) => capitalizeProperly(prev))}
                placeholder={isMr ? 'उदा. Dr. राजेश देशमुख (M.D. Med)' : 'e.g. Dr. Rajesh Deshmukh (M.D.)'}
                className="flex-1 min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-medium text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
              />
              <button
                type="submit"
                disabled={!newDoctorInput.trim()}
                className="min-h-[44px] px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-40 text-white text-base font-bold rounded-xl flex items-center gap-1.5 transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isMr ? 'जोडा' : 'Add'}</span>
              </button>
            </form>

            <div className="p-4 flex-1 overflow-y-auto space-y-2 divide-y divide-[#E9EEF2]">
              <div className="text-sm font-bold text-[#4B5563] uppercase tracking-wider mb-2">
                {isMr ? `सेव्ह केलेले डॉक्टर (${doctorsList.length}):` : `Saved Doctors (${doctorsList.length}):`}
              </div>
              {doctorsList.map((doc) => {
                const isSelfEntry = isDoctorNameSelf(doc);
                return (
                  <div key={doc} className="pt-2 flex items-center justify-between gap-2 hover:bg-[#F8FAFC] p-2 rounded-xl">
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectDoctor(doc);
                        setShowDoctorManagerModal(false);
                      }}
                      className="flex-1 text-left text-base font-bold text-[#263746] hover:text-[#0F766E] flex items-center gap-2 cursor-pointer"
                    >
                      <span>🩺 {doc}</span>
                      {patient.referringDoctor === doc && (
                        <span className="text-sm font-bold text-[#166534] bg-[#DCFCE7] px-2 py-0.5 rounded-lg border border-[#166534]/30">
                          {isMr ? 'सक्रिय' : 'Active'}
                        </span>
                      )}
                    </button>

                    {isSelfEntry ? (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                        {isMr ? '🔒 कायम' : '🔒 Core'}
                      </span>
                    ) : confirmDeleteDoc === doc ? (
                      <div className="flex items-center gap-1 bg-[#FEE2E2] border border-[#FCA5A5] px-2 py-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => handleDeleteDoctor(doc)}
                          className="min-h-[34px] px-2 text-xs font-black text-[#B91C1C] cursor-pointer"
                        >
                          {isMr ? 'हटवा?' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDoc(null)}
                          className="min-h-[34px] px-2 text-xs font-bold text-[#263746] cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDoc(doc)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-[#4B5563] hover:text-[#B91C1C] hover:bg-[#FEE2E2] rounded-xl transition cursor-pointer"
                        title={isMr ? 'यादीतून काढा' : 'Remove from list'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-4 bg-[#F1F5F9] border-t border-[#CBD5E1] flex justify-end">
              <button
                type="button"
                onClick={() => setShowDoctorManagerModal(false)}
                className="min-h-[42px] px-5 py-2 bg-[#17324D] hover:bg-[#102438] text-white font-bold text-sm sm:text-base rounded-xl transition cursor-pointer"
              >
                {isMr ? 'पूर्ण झाले (बंद करा)' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Custom Profile / Package Modal */}
      {showCustomProfileModal && (
        <div
          onClick={() => setShowCustomProfileModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-5 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] shadow-2xl border border-[#D4DEE6] overflow-hidden flex flex-col text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white/10 rounded-xl">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg sm:text-xl">
                    {isMr ? 'स्वतःचे नवीन प्रोफाईल किंवा हेल्थ पॅकेज तयार करा' : 'Create Custom Profile / Package'}
                  </h3>
                  <p className="text-sm text-slate-200">
                    {isMr ? 'चाचण्या निवडा आणि १-क्लिकमध्ये रुग्णासाठी सक्रिय करा' : 'Select tests to bundle into a 1-click package'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomProfileModal(false)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-700 text-white text-sm sm:text-base font-bold rounded-xl transition cursor-pointer shadow-xs"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            <form onSubmit={handleApplyCustomProfile} className="p-5 flex-1 overflow-y-auto space-y-4 text-base">
              <div className="space-y-1.5">
                <label className="font-bold text-[#263746] text-[15px]">
                  {isMr ? '१. प्रोफाईल / पॅकेजचे नाव:' : '1. Profile / Package Name:'}
                </label>
                <input
                  type="text"
                  required
                  value={customProfileName}
                  onChange={(e) => setCustomProfileName(e.target.value)}
                  placeholder={isMr ? 'उदा. संपूर्ण शरीर तपासणी (Full Body Checkup), महिला आरोग्य प्रोफाईल...' : 'e.g. Master Health Checkup, Cardiac Profile...'}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:bg-white focus:ring-2 focus:ring-[#1D4ED8] font-medium"
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? '२. या प्रोफाईलमध्ये कोणत्या चाचण्या समाविष्ट करायच्या आहेत?' : '2. Select Tests for this Profile:'}
                  </label>
                  <span className="text-sm font-bold text-[#0F766E] bg-[#E6F4F1] px-3 py-1 rounded-full border border-[#0F766E]/30">
                    {customProfileSelectedTests.length} {isMr ? 'चाचण्या निवडल्या' : 'tests selected'}
                  </span>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-3.5" />
                  <input
                    type="text"
                    value={customProfileSearch}
                    onChange={(e) => setCustomProfileSearch(e.target.value)}
                    placeholder={isMr ? 'यादीतून टेस्ट शोधा...' : 'Filter tests...'}
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base text-[#263746] focus:bg-white"
                  />
                </div>

                <div className="max-h-64 overflow-y-auto border border-[#CBD5E1] rounded-xl p-2.5 space-y-1.5 bg-[#F8FAFC]">
                  {availableTests
                    .filter((t) => matchesTestSearch(t, customProfileSearch))
                    .map((t) => {
                      const isChecked = customProfileSelectedTests.includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border transition cursor-pointer ${
                            isChecked
                              ? 'bg-[#E6F4F1] border-[#0F766E] text-[#0F766E] font-bold'
                              : 'bg-white border-[#CBD5E1] text-[#263746] hover:bg-[#F1F5F9]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {
                                if (isChecked) {
                                  setCustomProfileSelectedTests(customProfileSelectedTests.filter((id) => id !== t.id));
                                } else {
                                  setCustomProfileSelectedTests([...customProfileSelectedTests, t.id]);
                                }
                              }}
                              className="rounded cursor-pointer"
                            />
                            <span>
                              {useShortTestNames ? getDisplayTestName(t.id, t.name, true) : isMr ? t.marathiName : t.name}
                            </span>
                            <span className="text-sm text-[#4B5563] font-mono">({t.category})</span>
                          </div>
                          <span className="font-mono text-[#17324D] font-bold">₹{t.defaultFee}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#D4DEE6] flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCustomProfileModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] font-bold rounded-xl border border-[#B91C1C]/30 transition cursor-pointer"
                >
                  {isMr ? '← मागे जा / बंद करा' : '← Back / Close'}
                </button>
                <button
                  type="submit"
                  disabled={customProfileSelectedTests.length === 0}
                  className={`min-h-[46px] px-5 py-2.5 rounded-xl font-bold text-base transition cursor-pointer shadow-md ${
                    customProfileSelectedTests.length > 0
                      ? 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                      : 'bg-[#E2E8F0] text-[#4B5563] cursor-not-allowed'
                  }`}
                >
                  {isMr ? '✓ हे प्रोफाईल अहवालात जोडा' : '✓ Add Profile to Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Customizable Test Shortcut Category Editor Modal */}
      {showShortcutModal && (
        <ShortcutCategoryModal
          initialCategory={categoryFilter}
          tests={availableTests}
          customMap={customShortcutMap}
          language={language}
          useShortTestNames={useShortTestNames}
          onSaveMap={(nextMap) => {
            saveCustomShortcutMap(nextMap);
            setCustomShortcutMap(nextMap);
          }}
          onClose={() => setShowShortcutModal(false)}
        />
      )}

      {/* Yes/No Confirmation Modal for Deleting a Profile or Test */}
      {confirmDeleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          onClick={() => setConfirmDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-sm w-full border-2 border-[#B91C1C] shadow-2xl overflow-hidden text-[#263746]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#B91C1C] text-white px-4 py-3 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="font-extrabold text-sm sm:text-base">
                {confirmDeleteTarget.kind === 'profile'
                  ? isMr
                    ? 'प्रोफाईल डिलीट करायचे का?'
                    : 'Delete Profile?'
                  : isMr
                  ? 'टेस्ट डिलीट करायची का?'
                  : 'Delete Test?'}
              </h3>
            </div>
            <div className="p-4 space-y-3 text-sm">
              <p className="font-bold text-[#17324D] break-words">
                "{confirmDeleteTarget.label}"
              </p>
              <p className="text-xs text-[#4B5563]">
                {isMr
                  ? 'हा बदल खात्रीने करायचा आहे का? जुने सेव्ह केलेले रिपोर्ट सुरक्षित राहतील.'
                  : 'Are you sure? Existing saved patient reports will remain safe.'}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTarget(null)}
                  className="min-h-[36px] px-4 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[#263746] font-bold text-xs cursor-pointer"
                >
                  {isMr ? 'नाही' : 'No'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDeleteTarget.kind === 'profile') {
                      onDeleteProfile?.(confirmDeleteTarget.id);
                    } else {
                      onDeleteTest?.(confirmDeleteTarget.id);
                    }
                    setConfirmDeleteTarget(null);
                  }}
                  className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white font-black text-xs cursor-pointer"
                >
                  {isMr ? 'हो, डिलीट करा' : 'Yes, Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
