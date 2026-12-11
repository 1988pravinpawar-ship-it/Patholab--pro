import React, { useState, useMemo } from 'react';
import { PatientInfo, TestParameter, PatientLabReport, ProfilePackage, ScreenLayoutMode } from '../types/pathology';
import {
  User,
  Phone,
  Stethoscope,
  Calendar,
  Search,
  Plus,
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
} from 'lucide-react';
import { getStoredDoctors, addStoredDoctor, deleteStoredDoctor, getStoredProfiles, isDoctorNameSelf } from '../utils/storage';
import { formatINR, calculateAgeFromDob } from '../utils/calculator';
import { normalizeLiveInput, capitalizeProperly } from '../utils/textFormatting';
import { getDisplayTestName, matchesTestSearch } from '../utils/testDisplay';
import { SpellingAssistBar } from './SpellingAssistBar';

interface PatientFormProps {
  patient: PatientInfo;
  setPatient: React.Dispatch<React.SetStateAction<PatientInfo>>;
  availableTests: TestParameter[];
  selectedTestIds: string[];
  onAddTests: (testIds: string[]) => void;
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
}

export const PatientForm: React.FC<PatientFormProps> = ({
  patient,
  setPatient,
  availableTests,
  selectedTestIds,
  onAddTests,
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
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [showCustomProfileModal, setShowCustomProfileModal] = useState(false);
  const [customProfileName, setCustomProfileName] = useState('');
  const [customProfileSearch, setCustomProfileSearch] = useState('');
  const [customProfileSelectedTests, setCustomProfileSelectedTests] = useState<string[]>([]);

  // High-Speed Ergonomics: Keep secondary inputs collapsed by default
  const [showSecondaryPatientInfo, setShowSecondaryPatientInfo] = useState(false);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const patientDropdownWrapRef = React.useRef<HTMLDivElement>(null);
  const doctorDropdownWrapRef = React.useRef<HTMLDivElement>(null);
  const testSearchWrapRef = React.useRef<HTMLDivElement>(null);

  const [activePatientMatchIdx, setActivePatientMatchIdx] = useState(-1);
  const [activeDoctorMatchIdx, setActiveDoctorMatchIdx] = useState(-1);
  const [showTestQuickDropdown, setShowTestQuickDropdown] = useState(false);
  const [activeTestMatchIdx, setActiveTestMatchIdx] = useState(0);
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

  // Duplicate patient alert check (mobile, full name, or normalized UHID)
  const duplicateMatch = useMemo(() => {
    const mob = (patient.contact || '').trim();
    const name = (patient.fullName || '').trim().toLowerCase();
    const uhid = (patient.uhid || '').trim().toLowerCase();
    if (!mob && !uhid && (!name || name.length < 3)) return null;

    return savedReports.find((r) => {
      if (r.patient.patientId === patient.patientId) return false;
      const rMob = (r.patient.contact || '').trim();
      const rName = (r.patient.fullName || '').trim().toLowerCase();
      const rUhid = (r.patient.uhid || '').trim().toLowerCase();
      if (uhid && rUhid && uhid === rUhid) return true;
      if (mob && rMob && mob.length >= 10 && mob === rMob) return true;
      if (name && rName && name === rName && name.length >= 3) return true;
      return false;
    });
  }, [patient.contact, patient.fullName, patient.uhid, patient.patientId, savedReports]);

  const dateChronologyWarning = useMemo(() => {
    const colDate = (patient.sampleCollectionDate || '').trim();
    const recDate = (patient.sampleReceivedDate || '').trim();
    const repDate = (patient.reportDate || '').trim();
    if (colDate && repDate && colDate > repDate) {
      return isMr
        ? `⚠️ सॅम्पल संकलन तारीख (${colDate}) ही रिपोर्ट तारखेपेक्षा (${repDate}) पुढची असू शकत नाही.`
        : `⚠️ Sample Collection Date (${colDate}) cannot be after Report Date (${repDate}).`;
    }
    if (colDate && recDate && colDate > recDate) {
      return isMr
        ? `⚠️ सॅम्पल संकलन तारीख (${colDate}) ही प्राप्त तारखेपेक्षा (${recDate}) पुढची असू शकत नाही.`
        : `⚠️ Sample Collection Date (${colDate}) cannot be after Sample Received Date (${recDate}).`;
    }
    if (recDate && repDate && recDate > repDate) {
      return isMr
        ? `⚠️ सॅम्पल प्राप्त तारीख (${recDate}) ही रिपोर्ट तारखेपेक्षा (${repDate}) पुढची असू शकत नाही.`
        : `⚠️ Sample Received Date (${recDate}) cannot be after Report Date (${repDate}).`;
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

  const handleAutoFillFromDuplicate = (prevRep: PatientLabReport) => {
    setPatient((curr) => {
      const nextDoc = prevRep.patient.referringDoctor || curr.referringDoctor;
      return {
        ...curr,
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

  // Doctor suggestions
  const filteredDoctors = useMemo(() => {
    const q = patient.referringDoctor.trim().toLowerCase();
    if (!q || q.includes('self') || q.includes('स्वतः')) return doctorsList;
    return doctorsList.filter((d) => d.toLowerCase().includes(q));
  }, [patient.referringDoctor, doctorsList]);

  const handleSelectSuggestedPatient = (prevPatient: PatientInfo) => {
    setPatient((prev) => {
      const nextDoc = prevPatient.referringDoctor || prev.referringDoctor;
      return {
        ...prev,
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

  const categories = ['All', ...Array.from(new Set(availableTests.map((t) => t.category)))];

  const filteredTests = availableTests.filter((test) => {
    const matchesSearch = matchesTestSearch(test, searchTerm);
    const matchesCategory = categoryFilter === 'All' || test.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const handleApplyCustomProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (customProfileSelectedTests.length === 0) return;
    const combined = Array.from(new Set([...selectedTestIds, ...customProfileSelectedTests]));
    onAddTests(combined);
    setShowCustomProfileModal(false);
    setCustomProfileName('');
    setCustomProfileSelectedTests([]);
  };

  const showPatientSection = renderMode === 'full' || renderMode === 'patient-only';
  const showTestsSection = renderMode === 'full' || renderMode === 'tests-only';
  const activeProfiles = profiles && profiles.length > 0 ? profiles : getStoredProfiles();

  const quickSearchMatches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    const profileHits = activeProfiles
      .filter(
        (prof) =>
          prof.name.toLowerCase().includes(q) ||
          (prof.marathiName || '').toLowerCase().includes(q) ||
          (prof.code || '').toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((prof) => ({
        kind: 'profile' as const,
        id: prof.id,
        label: (isMr && prof.marathiName) || prof.name,
        sub: `${prof.testIds.length} tests`,
        fee: prof.packageRate,
        testIds: prof.testIds,
      }));

    const testHits = availableTests
      .filter((t) => matchesTestSearch(t, q))
      .slice(0, 7)
      .map((t) => ({
        kind: 'test' as const,
        id: t.id,
        label: useShortTestNames ? getDisplayTestName(t.id, t.name, true) : isMr ? t.marathiName : t.name,
        sub: t.category,
        fee: t.defaultFee,
        testIds: [t.id],
      }));

    return [...profileHits, ...testHits];
  }, [searchTerm, activeProfiles, availableTests, isMr, useShortTestNames]);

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
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (nextId === 'ADVANCE_STAGE') {
        onAdvanceStage?.();
      } else {
        focusFieldById(nextId);
      }
    } else if (e.key === 'ArrowUp' && prevId) {
      e.preventDefault();
      focusFieldById(prevId);
    }
  };

  const isRegDual = registrationLayout === 'dual';
  const isRegGuided = registrationLayout === 'guided';
  const isTestDual = testSelectionLayout === 'dual';
  const isTestGuided = testSelectionLayout === 'guided';

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#D4DEE6] p-4 sm:p-5 space-y-4 text-base text-[#263746]">
      {/* Section 1: Patient Information */}
      {showPatientSection && (
        <div className="bg-[#F8FAFC] p-3.5 sm:p-4 rounded-xl border border-[#CBD5E1]">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-[#D4DEE6]">
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-[#E6F4F1] text-[#0F766E] rounded-xl border border-[#0F766E]/25">
                <User className="w-5 h-5" />
              </div>
              <h2 className="font-extrabold text-[#17324D] text-lg sm:text-xl leading-tight">
                {isMr ? 'रुग्ण नोंदणी आणि तपशील (Patient Details)' : 'Patient Details'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Self Patient Quick Toggle */}
              <button
                type="button"
                tabIndex={-1}
                onClick={() => {
                  const nextSelf = !patient.isSelfPatient;
                  setPatient((prev) => ({
                    ...prev,
                    isSelfPatient: nextSelf,
                    referringDoctor: nextSelf
                      ? 'Self'
                      : prev.referringDoctor === 'Self' || prev.referringDoctor === 'Self / स्वतः'
                      ? ''
                      : prev.referringDoctor,
                  }));
                }}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-sm sm:text-base font-bold border transition cursor-pointer flex items-center gap-2 ${
                  patient.isSelfPatient
                    ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-xs'
                    : 'bg-white text-[#263746] border-[#CBD5E1] hover:bg-[#F3F6F8]'
                }`}
                title={isMr ? 'स्वतः आलेला रुग्ण: कमिशन ०%, थेट लॅबचे उत्पन्न' : 'Self Patient: 0% doctor commission, direct to lab income'}
              >
                <span>{patient.isSelfPatient ? (isMr ? '✓ स्वतः (Self)' : '✓ Self Patient') : (isMr ? '+ स्वतः (Self)' : '+ Self Patient')}</span>
                <span
                  className={`text-sm px-1.5 py-0.5 rounded font-mono ${
                    patient.isSelfPatient ? 'bg-[#17324D] text-white' : 'bg-[#F3F6F8] text-[#4B5563]'
                  }`}
                >
                  0%
                </span>
              </button>

              {/* UHID */}
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-bold text-[#4B5563]">UHID:</span>
                <input
                  type="text"
                  value={patient.uhid || ''}
                  onChange={(e) => setPatient((prev) => ({ ...prev, uhid: e.target.value }))}
                  placeholder="UHID-XXXX"
                  className="w-28 min-h-[42px] px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm font-mono font-semibold text-[#263746] focus:border-[#1D4ED8]"
                  title={isMr ? 'युनिक हेल्थ आयडी किंवा मागील तपासणी लिंक' : 'Unique Health ID / Previous visit link'}
                />
              </div>

              {/* Sequential Patient ID */}
              <span className="min-h-[42px] inline-flex items-center text-base font-mono font-extrabold px-3.5 py-1.5 rounded-xl bg-white text-[#17324D] border border-[#CBD5E1] shadow-2xs">
                PID: #{patient.patientId}
              </span>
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
                {duplicateMatch && (
                  <div className="mb-3 p-3.5 bg-[#FEF3C7] border-2 border-[#92400E]/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-base text-[#92400E] animate-in fade-in">
                    <div className="flex items-center gap-2 font-bold">
                      <AlertTriangle className="w-5 h-5 text-[#92400E] shrink-0" />
                      <span>
                        {isMr ? 'सूचना — मागील रुग्ण नोंद आढळली:' : 'Warning — Existing patient match found:'}{' '}
                        <strong className="text-[#263746]">{duplicateMatch.patient.fullName}</strong> (PID: #{duplicateMatch.patient.patientId} •{' '}
                        {duplicateMatch.patient.contact || '-'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAutoFillFromDuplicate(duplicateMatch)}
                      className="min-h-[42px] px-4 py-2 bg-[#92400E] hover:bg-amber-900 text-white font-bold rounded-xl text-sm sm:text-base shadow-xs transition cursor-pointer"
                    >
                      {isMr ? 'मागील माहिती भरा (Auto-fill)' : 'Auto-fill Details'}
                    </button>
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
          <div className={isRegDual ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 text-base' : 'grid grid-cols-1 sm:grid-cols-12 gap-3.5 text-base'}>
            <div
              className={
                isRegDual
                  ? 'lg:col-span-6 space-y-3 max-h-[460px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-12 gap-3 content-start'
                  : 'contents'
              }
            >
              {/* Field 1: Patient Name */}
              {(!isRegGuided || regGuidedStep === 1) && (
                <div ref={patientDropdownWrapRef} className={`${isRegDual ? 'sm:col-span-12' : 'sm:col-span-5'} relative space-y-1.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-[#263746] text-[15px] sm:text-base truncate">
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

                  <div className="relative flex items-center">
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
                        setActivePatientMatchIdx(-1);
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
                          if (e.key === 'Enter' && activePatientMatchIdx >= 0 && suggestedPatients[activePatientMatchIdx]) {
                            e.preventDefault();
                            handleSelectSuggestedPatient(suggestedPatients[activePatientMatchIdx].patient);
                            setActivePatientMatchIdx(-1);
                            focusFieldById('patient-doctor-input');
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
                          focusFieldById(isRegGuided ? 'patient-age-input' : 'patient-doctor-input');
                        }
                      }}
                      placeholder={isMr ? 'उदा. गणेश तुकाराम शिंदे (टाईप करून शोधा)' : 'e.g. Ramesh Patil'}
                      className={`w-full min-h-[44px] px-3.5 py-2 bg-white border rounded-xl text-base sm:text-[17px] font-bold text-[#263746] transition focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none ${
                        matchedPatientReports.length > 0 ? 'border-[#1D4ED8] bg-[#EFF6FF]/40 pr-24' : 'border-[#CBD5E1]'
                      }`}
                    />
                    {matchedPatientReports.length > 0 && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPatientHistoryModal(true)}
                        className="absolute right-1.5 min-h-[34px] px-2.5 py-1 bg-[#1D4ED8] hover:bg-blue-800 text-white rounded-lg text-sm font-bold cursor-pointer"
                      >
                        {isMr ? 'हिस्टरी' : 'History'}
                      </button>
                    )}
                  </div>

                  {showPatientDropdown && suggestedPatients.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border-2 border-[#CBD5E1] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] animate-in fade-in max-h-64 overflow-y-auto">
                      <div className="px-3.5 py-2 bg-[#F1F5F9] text-sm font-bold text-[#263746] flex items-center justify-between">
                        <span>{isMr ? 'पूर्वी नोंदवलेले रुग्ण (↑↓ व Enter ने निवडा):' : 'Saved patients (↑↓ & Enter):'}</span>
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
                <div className={`${isRegDual ? 'sm:col-span-7' : 'sm:col-span-4'} space-y-1.5`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-[#263746] text-[15px] sm:text-base block">
                      {isMr ? '३. वय (Age) / जन्मतारीख' : '3. Age / DOB'}
                    </label>
                    {patient.dob && <span className="text-sm text-[#0F766E] font-mono font-bold">DOB: {patient.dob}</span>}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      id="patient-age-input"
                      type="number"
                      min="0"
                      max="125"
                      value={patient.age}
                      onChange={(e) => setPatient((prev) => ({ ...prev, age: e.target.value }))}
                      onKeyDown={(e) => handleFieldKeyNav(e, 'patient-date-input', 'patient-doctor-input')}
                      placeholder="45"
                      className="w-20 min-h-[44px] px-2 py-1.5 text-center bg-white border border-[#CBD5E1] rounded-xl text-base sm:text-[17px] font-bold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                    <select
                      value={patient.ageUnit}
                      onChange={(e) => setPatient((prev) => ({ ...prev, ageUnit: e.target.value as any }))}
                      className="w-24 min-h-[44px] px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] cursor-pointer"
                    >
                      <option value="years">{isMr ? 'वर्षे' : 'Yrs'}</option>
                      <option value="months">{isMr ? 'महिने' : 'Mths'}</option>
                      <option value="days">{isMr ? 'दिवस' : 'Days'}</option>
                    </select>
                    <input
                      type="date"
                      value={patient.dob || ''}
                      onChange={(e) => handleDobChange(e.target.value)}
                      title={isMr ? 'जन्मतारीख टाकल्यास वय आपोआप मोजले जाईल' : 'DOB (Auto-calculates age)'}
                      className="flex-1 min-h-[44px] px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-sm sm:text-base text-[#263746] font-mono"
                    />
                  </div>
                </div>
              )}

              {/* Field 6: Gender */}
              {(!isRegGuided || regGuidedStep === 1) && (
                <div className={`${isRegDual ? 'sm:col-span-5' : 'sm:col-span-3'} space-y-1.5`}>
                  <label className="font-bold text-[#263746] text-[15px] sm:text-base block">
                    {isMr ? '६. लिंग (Gender)' : 'Gender'}
                  </label>
                  <div
                    className="grid grid-cols-3 gap-1 bg-[#E2E8F0] p-1 rounded-xl border border-[#CBD5E1]"
                    onKeyDown={(e) => {
                      const opts: Array<'Male' | 'Female' | 'Other'> = ['Male', 'Female', 'Other'];
                      const currIdx = opts.indexOf(patient.gender);
                      if (e.key === 'ArrowRight') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: opts[(currIdx + 1) % opts.length] }));
                      } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: opts[(currIdx - 1 + opts.length) % opts.length] }));
                      } else if (e.key === 'm' || e.key === 'M') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Male' }));
                      } else if (e.key === 'f' || e.key === 'F') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Female' }));
                      } else if (e.key === 'o' || e.key === 'O') {
                        e.preventDefault();
                        setPatient((prev) => ({ ...prev, gender: 'Other' }));
                      } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                        e.preventDefault();
                        focusFieldById('patient-date-input');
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
                          id={g === 'Male' ? 'patient-gender-male' : undefined}
                          type="button"
                          tabIndex={isSelected ? 0 : -1}
                          onClick={() => setPatient((prev) => ({ ...prev, gender: g }))}
                          title={fullName}
                          className={`min-h-[38px] py-1.5 px-2 text-sm sm:text-base font-bold rounded-lg transition cursor-pointer text-center ${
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
                <div ref={doctorDropdownWrapRef} className={`${isRegDual ? 'sm:col-span-12' : 'sm:col-span-6'} space-y-1.5 relative`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-[#263746] text-[15px] sm:text-base flex items-center gap-1.5">
                      <Stethoscope className="w-4 h-4 text-[#0F766E]" />
                      <span>{isMr ? '२. डॉक्टर नाव (Referring Doctor)' : 'Referring Doctor'}</span>
                    </label>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowDoctorManagerModal(true)}
                      className="inline-flex items-center gap-1.5 text-sm text-[#0F766E] hover:text-[#115E59] font-bold bg-white px-2.5 py-1 rounded-lg border border-[#0F766E]/40 transition cursor-pointer"
                      title={isMr ? 'डॉक्टरांचे नाव सेट करा व यादी व्यवस्थापित करा' : 'Manage doctor list'}
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>{isMr ? 'डॉक्टर यादी' : 'Manage'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
                    <div className="relative flex-1 min-w-[180px]">
                      <input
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
                          setShowDoctorDropdown(true);
                          setActiveDoctorMatchIdx(-1);
                        }}
                        onBlur={() => setPatient((prev) => ({ ...prev, referringDoctor: capitalizeProperly(prev.referringDoctor) }))}
                        onFocus={() => setShowDoctorDropdown(true)}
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
                            if (e.key === 'Enter' && activeDoctorMatchIdx >= 0 && filteredDoctors[activeDoctorMatchIdx]) {
                              e.preventDefault();
                              handleSelectDoctor(filteredDoctors[activeDoctorMatchIdx]);
                              setActiveDoctorMatchIdx(-1);
                              focusFieldById('patient-age-input');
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
                            focusFieldById('patient-age-input');
                          }
                        }}
                        placeholder={isMr ? 'उदा. डॉ. आनंद जोशी / Self' : 'e.g. Dr. Sharma / Self'}
                        className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                      />
                    </div>
                  </div>

                  {showDoctorDropdown && filteredDoctors.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border-2 border-[#CBD5E1] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] max-h-56 overflow-y-auto animate-in fade-in">
                      <div className="px-3.5 py-2 bg-[#F1F5F9] text-sm font-bold text-[#263746] flex items-center justify-between">
                        <span>{isMr ? 'नोंदवलेले डॉक्टर (↑↓ व Enter ने निवडा):' : 'Saved Doctors (↑↓ & Enter):'}</span>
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

              {/* Field 4: Date */}
              {(!isRegGuided || regGuidedStep === 2) && (
                <div className={`${isRegDual ? 'sm:col-span-6' : 'sm:col-span-3'} space-y-1.5`}>
                  <label className="font-bold text-[#263746] text-[15px] sm:text-base flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#4B5563]" />
                    <span>{isMr ? '४. तारीख (Date)' : 'Date'}</span>
                  </label>
                  <input
                    id="patient-date-input"
                    type="date"
                    value={patient.sampleCollectionDate}
                    onChange={(e) => setPatient((prev) => ({ ...prev, sampleCollectionDate: e.target.value, reportDate: e.target.value }))}
                    onKeyDown={(e) => handleFieldKeyNav(e, 'patient-mobile-input', 'patient-age-input')}
                    className="w-full min-h-[44px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                  />
                </div>
              )}

              {/* Field 5: Mobile */}
              {(!isRegGuided || regGuidedStep === 2) && (
                <div className={`${isRegDual ? 'sm:col-span-6' : 'sm:col-span-3'} space-y-1.5`}>
                  <div className="flex items-center justify-between gap-1">
                    <label className="font-bold text-[#263746] text-[15px] sm:text-base flex items-center gap-1.5">
                      <Phone className="w-4 h-4 text-[#4B5563]" />
                      <span>{isMr ? '५. मोबाईल (Mobile)' : 'Mobile'}</span>
                    </label>
                    <span className="text-sm text-[#4B5563] font-semibold">{isMr ? '(फक्त लॅब)' : '(Lab only)'}</span>
                  </div>
                  <input
                    id="patient-mobile-input"
                    type="tel"
                    value={patient.contact}
                    onChange={(e) => setPatient((prev) => ({ ...prev, contact: e.target.value }))}
                    onKeyDown={(e) => handleFieldKeyNav(e, 'ADVANCE_STAGE', 'patient-date-input')}
                    placeholder="98XXXXXXXX (Enter → पुढे)"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-semibold text-[#263746] focus:ring-2 focus:ring-[#1D4ED8]"
                    title={isMr ? 'मोबाईल नंबर भरा; Enter दाबल्यास पुढील टप्प्यावर जाता येते' : 'Mobile (Press Enter to continue)'}
                  />
                </div>
              )}

              {/* Secondary Toggle */}
              {!isRegGuided && (
                <div className="sm:col-span-12 pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#D4DEE6]">
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowSecondaryPatientInfo((prev) => !prev)}
                    className="min-h-[42px] inline-flex items-center gap-2 text-sm sm:text-base font-bold text-[#1D4ED8] hover:text-blue-900 bg-[#EFF6FF] hover:bg-blue-100 px-3.5 py-2 rounded-xl border border-[#1D4ED8]/30 transition cursor-pointer"
                  >
                    <span>
                      {showSecondaryPatientInfo
                        ? isMr
                          ? '▲ कमी माहिती दाखवा'
                          : '▲ Show Less'
                        : isMr
                        ? '▼ + सॅम्पल प्रकार, व्हिजिट फी, वर्गवारी व क्लिनिकल नोट्स (Clinical Notes)'
                        : '▼ + Sample, Visit Fee & Clinical Notes (Optional)'}
                    </span>
                  </button>
                  <span className="text-sm text-[#4B5563] font-medium hidden sm:inline">
                    {isMr ? '⌨️ Enter ने पुढील बॉक्सवर जा' : '⌨️ Press Enter to advance'}
                  </span>
                </div>
              )}

              {/* Secondary Details (Fields 7-12) */}
              {((!isRegGuided && showSecondaryPatientInfo) || (isRegGuided && regGuidedStep === 3)) && (
                <>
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
                      <input
                        type="date"
                        value={patient.sampleReceivedDate || patient.sampleCollectionDate}
                        onChange={(e) => setPatient((prev) => ({ ...prev, sampleReceivedDate: e.target.value }))}
                        title={isMr ? 'सॅम्पल लॅबमध्ये प्राप्त तारीख (Received Date)' : 'Sample Received Date'}
                        className="min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
                      />
                      <input
                        type="date"
                        value={patient.reportDate || patient.sampleCollectionDate}
                        onChange={(e) => setPatient((prev) => ({ ...prev, reportDate: e.target.value }))}
                        title={isMr ? 'रिपोर्ट तारीख (Report Date)' : 'Report Date'}
                        className="min-h-[42px] px-3 py-1.5 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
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
      {renderMode === 'tests-only' && (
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
            <span className="px-2.5 py-1 rounded-lg bg-[#E6F4F1] text-[#0F766E] border border-[#0F766E]/30">
              🩺 {patient.isSelfPatient ? (isMr ? 'स्वतः (Self • 0%)' : 'Self (0%)') : patient.referringDoctor}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#1D4ED8]/25 font-mono">
              {selectedTestIds.length} {isMr ? 'चाचण्या' : 'tests'}
            </span>
          </div>
        </div>
      )}

      {/* Section 2 & 3: Test Selection (Compact / Dual / Guided) */}
      {showTestsSection && (
        <div className={isTestDual ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'space-y-4'}>
          <div className={`${isTestDual ? 'lg:col-span-7 max-h-[520px] overflow-y-auto pr-1' : ''} space-y-3.5`}>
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
            {(!isTestGuided || testGuidedStep === 1) && (
              <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-[#92400E]" />
                    <span className="font-extrabold text-[#17324D] text-base sm:text-lg">
                      {isMr ? '१-क्लिक संपूर्ण प्रोफाईल्स जोडा:' : '1-Click Profiles:'}
                    </span>
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowCustomProfileModal(true)}
                    className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-1.5 bg-[#17324D] hover:bg-[#102438] text-white text-sm sm:text-base font-bold rounded-xl shadow-2xs transition cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-teal-300" />
                    <span>{isMr ? 'स्वतःचे प्रोफाईल' : 'Custom Profile'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeProfiles.map((prof) => {
                    const isFullySelected = prof.testIds.length > 0 && prof.testIds.every((id) => selectedTestIds.includes(id));
                    const isPartiallySelected = !isFullySelected && prof.testIds.some((id) => selectedTestIds.includes(id));

                    return (
                      <button
                        key={prof.id}
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          if (isFullySelected) {
                            onAddTests(selectedTestIds.filter((id) => !prof.testIds.includes(id)));
                          } else {
                            onAddTests(Array.from(new Set([...selectedTestIds, ...prof.testIds])));
                          }
                        }}
                        className={`min-h-[44px] py-2 px-3 rounded-xl border transition cursor-pointer text-left flex items-center gap-2 text-sm sm:text-base ${
                          isFullySelected
                            ? 'bg-[#0F766E] text-white border-[#0F766E] font-bold shadow-2xs'
                            : isPartiallySelected
                            ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#1D4ED8] font-bold'
                            : 'bg-white hover:bg-[#F1F5F9] border-[#CBD5E1] text-[#263746] font-semibold'
                        }`}
                        title={isMr ? `${prof.description || ''} (दर: ₹${prof.packageRate})` : `${prof.description || ''} (Rate: ₹${prof.packageRate})`}
                      >
                        <Layers className="w-4 h-4 shrink-0" />
                        <span>{isMr ? prof.marathiName || prof.name : prof.name}</span>
                        <span
                          className={`text-sm font-mono px-2 py-0.5 rounded-lg font-bold ${
                            isFullySelected ? 'bg-[#17324D] text-white' : 'bg-[#F1F5F9] text-[#17324D]'
                          }`}
                        >
                          ₹{prof.packageRate}
                        </span>
                        <span
                          className={`text-sm font-black px-1.5 py-0.5 rounded ${
                            isFullySelected ? 'bg-white text-[#0F766E]' : 'bg-[#E2E8F0] text-[#263746]'
                          }`}
                        >
                          {isFullySelected ? '✓' : '+'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Individual Test Selection + Search (F6) */}
            {(!isTestGuided || testGuidedStep === 2) && (
              <div className="p-3.5 bg-white rounded-xl border border-[#CBD5E1] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-[#17324D] text-base sm:text-lg">
                      {isMr ? 'चाचण्या निवडा (Select Tests):' : 'Select Tests:'}
                    </span>
                    <span className="text-sm sm:text-base font-bold text-[#0F766E] bg-[#E6F4F1] px-3 py-0.5 rounded-full border border-[#0F766E]/30">
                      {selectedTestIds.length} {isMr ? 'निवडल्या' : 'selected'}
                    </span>
                  </div>

                  {/* Category Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin max-w-full">
                    {categories.slice(0, 6).map((c) => {
                      const isCatActive = categoryFilter === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          tabIndex={-1}
                          onClick={() => setCategoryFilter(c)}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl text-sm font-bold whitespace-nowrap transition cursor-pointer border ${
                            isCatActive
                              ? 'bg-[#17324D] text-white border-[#17324D] shadow-2xs'
                              : 'bg-[#F8FAFC] text-[#263746] hover:bg-[#E2E8F0] border-[#CBD5E1]'
                          }`}
                        >
                          {c === 'All' ? (isMr ? 'सर्व (All)' : 'All') : c.split(' ')[0]}
                        </button>
                      );
                    })}
                  </div>

                  {/* F6 Search Bar with Quick Autocomplete Dropdown */}
                  <div ref={testSearchWrapRef} className="relative w-full sm:w-80 shrink-0">
                    <Search className="w-5 h-5 text-[#4B5563] absolute left-3 top-3" />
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
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const hit = quickSearchMatches[activeTestMatchIdx] || quickSearchMatches[0];
                            if (hit) {
                              const already = hit.testIds.every((id) => selectedTestIds.includes(id));
                              if (already) {
                                onAddTests(selectedTestIds.filter((id) => !hit.testIds.includes(id)));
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
                      placeholder={isMr ? 'चाचणी / प्रोफाईल शोधा (F6)...' : 'Search test/profile (F6)...'}
                      className="w-full min-h-[46px] pl-10 pr-12 py-2 bg-[#F8FAFC] border border-[#CBD5E1] rounded-xl text-base font-bold focus:bg-white focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8] text-[#263746]"
                    />
                    <kbd className="absolute right-2.5 top-2.5 bg-[#E2E8F0] text-[#263746] px-2 py-0.5 rounded-md text-sm font-mono font-bold">
                      F6
                    </kbd>

                    {showTestQuickDropdown && quickSearchMatches.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border-2 border-[#CBD5E1] rounded-xl shadow-2xl overflow-hidden divide-y divide-[#E9EEF2] max-h-64 overflow-y-auto">
                        <div className="px-3.5 py-2 bg-[#F1F5F9] text-sm font-bold text-[#263746] flex items-center justify-between">
                          <span>{isMr ? 'झटपट सूचना (↑↓ व Enter ने जोडा):' : 'Quick Match (↑↓ & Enter):'}</span>
                          <button
                            type="button"
                            onClick={() => setShowTestQuickDropdown(false)}
                            className="text-[#4B5563] hover:text-[#263746] font-bold px-2"
                          >
                            ✕
                          </button>
                        </div>
                        {quickSearchMatches.map((m, idx) => {
                          const allAdded = m.testIds.every((id) => selectedTestIds.includes(id));
                          return (
                            <button
                              key={`${m.kind}-${m.id}`}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                if (allAdded) {
                                  onAddTests(selectedTestIds.filter((id) => !m.testIds.includes(id)));
                                } else {
                                  onAddTests(Array.from(new Set([...selectedTestIds, ...m.testIds])));
                                }
                                setSearchTerm('');
                                setShowTestQuickDropdown(false);
                              }}
                              className={`w-full min-h-[46px] px-3.5 py-2 text-left flex items-center justify-between gap-2 text-base cursor-pointer ${
                                idx === activeTestMatchIdx ? 'bg-[#E6F4F1] text-[#0F766E]' : 'hover:bg-[#F8FAFC]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-[#263746] truncate flex items-center gap-1.5">
                                  <span>{m.kind === 'profile' ? '📑' : '🧪'}</span>
                                  <span>{m.label}</span>
                                </div>
                                <div className="text-sm text-[#4B5563]">{m.sub}</div>
                              </div>
                              <span
                                className={`px-2.5 py-1 rounded-lg font-mono text-sm font-bold shrink-0 ${
                                  allAdded ? 'bg-[#0F766E] text-white' : 'bg-[#F1F5F9] text-[#263746]'
                                }`}
                              >
                                {allAdded ? '✓ ' : '+ '}₹{m.fee}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Test Grid / Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto p-2 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1]">
                  {filteredTests.map((test) => {
                    const isSelected = selectedTestIds.includes(test.id);
                    return (
                      <button
                        key={test.id}
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          if (isSelected) {
                            onAddTests(selectedTestIds.filter((id) => id !== test.id));
                          } else {
                            onAddTests([...selectedTestIds, test.id]);
                          }
                        }}
                        className={`min-h-[44px] text-sm sm:text-base px-3 py-2 rounded-xl border font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-2xs font-bold'
                            : 'bg-white text-[#263746] border-[#CBD5E1] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isSelected ? (
                            <Check className="w-4 h-4 text-white shrink-0 stroke-[3]" />
                          ) : (
                            <Plus className="w-4 h-4 text-[#4B5563] shrink-0" />
                          )}
                          <span className="truncate">
                            {useShortTestNames ? getDisplayTestName(test.id, test.name, true) : isMr ? test.marathiName : test.name}
                          </span>
                        </div>
                        <span
                          className={`text-sm font-mono font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                            isSelected ? 'bg-[#115E59] text-white' : 'bg-[#F1F5F9] text-[#263746]'
                          }`}
                        >
                          ₹{test.defaultFee}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel (Dual or Guided Step 3): Selected Tests & Charges */}
          {(isTestDual || (isTestGuided && testGuidedStep === 3)) && (
            <div className={`${isTestDual ? 'lg:col-span-5 max-h-[520px] overflow-y-auto' : ''} p-3.5 bg-[#F8FAFC] rounded-xl border border-[#CBD5E1] space-y-2.5`}>
              <div className="flex items-center justify-between border-b border-[#D4DEE6] pb-2">
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-[#0F766E]" />
                  <span className="font-extrabold text-[#17324D] text-base sm:text-lg">
                    {isMr ? 'निवडलेल्या चाचण्या व चार्जेस यादी' : 'Selected Tests & Charges List'}
                  </span>
                </div>
                <span className="text-sm sm:text-base font-mono font-black text-[#166534] bg-[#DCFCE7] px-3 py-1 rounded-lg border border-[#166534]/30">
                  {selectedTestObjects.length} {isMr ? 'चाचण्या' : 'tests'}
                </span>
              </div>

              {selectedTestObjects.length === 0 ? (
                <div className="py-10 text-center text-base text-[#4B5563] font-medium">
                  {isMr ? 'डावीकडील यादीतून १-क्लिक प्रोफाईल किंवा चाचण्या निवडा.' : 'Select profiles or individual tests from the left catalog.'}
                </div>
              ) : (
                <div className="divide-y divide-[#E9EEF2] bg-white rounded-xl border border-[#CBD5E1] overflow-hidden">
                  {selectedTestObjects.map((t, idx) => (
                    <div key={t.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-base hover:bg-[#F8FAFC]">
                      <div className="min-w-0">
                        <div className="font-bold text-[#263746] truncate">
                          {idx + 1}. {useShortTestNames ? getDisplayTestName(t.id, t.name, true) : isMr ? t.marathiName : t.name}
                        </div>
                        <div className="text-sm text-[#4B5563] font-medium">{t.category}</div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono font-extrabold text-[#17324D]">₹{t.defaultFee}</span>
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={() => onAddTests(selectedTestIds.filter((id) => id !== t.id))}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center text-[#B91C1C] hover:bg-[#FEE2E2] rounded-lg transition cursor-pointer"
                          title={isMr ? 'काढा' : 'Remove'}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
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
    </div>
  );
};
