import React, { useState, useMemo } from 'react';
import { ProfilePackage, TestParameter } from '../types/pathology';
import { distributePackageAmount } from '../utils/calculator';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  RotateCcw,
  Check,
  X,
  Layers,
  ArrowUp,
  ArrowDown,
  Eye,
  FolderPlus,
  Download,
  AlertCircle,
} from 'lucide-react';

interface ProfileBuilderProps {
  profiles: ProfilePackage[];
  testMasters: TestParameter[];
  onSaveProfiles: (profiles: ProfilePackage[]) => void;
  onResetDefaults: () => void;
  language: 'mr' | 'en';
}

export const ProfileBuilder: React.FC<ProfileBuilderProps> = ({
  profiles,
  testMasters,
  onSaveProfiles,
  onResetDefaults,
  language,
}) => {
  const isMr = language === 'mr';

  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [editingProfile, setEditingProfile] = useState<ProfilePackage | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [previewProfile, setPreviewProfile] = useState<ProfilePackage | null>(null);
  const [testSearchInModal, setTestSearchInModal] = useState('');
  const [confirmDeleteProfId, setConfirmDeleteProfId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const testMap = useMemo(() => {
    const map = new Map<string, TestParameter>();
    testMasters.forEach((t) => map.set(t.id, t));
    return map;
  }, [testMasters]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    profiles.forEach((p) => {
      if (p.department) set.add(p.department);
    });
    return ['All', ...Array.from(set)];
  }, [profiles]);

  const filteredProfiles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return profiles.filter((p) => {
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.marathiName.toLowerCase().includes(q) ||
        (p.code && p.code.toLowerCase().includes(q)) ||
        (p.department && p.department.toLowerCase().includes(q));
      const matchDept = departmentFilter === 'All' || p.department === departmentFilter;
      return matchSearch && matchDept;
    });
  }, [profiles, searchTerm, departmentFilter]);

  const getValidTestIds = (testIds: string[]): string[] =>
    testIds.filter((tid) => testMap.has(tid));

  const calculateIndividualSum = (testIds: string[]): number => {
    return testIds.reduce((sum, tid) => {
      const t = testMap.get(tid);
      return sum + (t ? t.defaultFee : 0);
    }, 0);
  };

  const handleStartCreate = () => {
    const newId = `prof-custom-${Date.now()}`;
    const newProf: ProfilePackage = {
      id: newId,
      name: '',
      marathiName: '',
      code: '',
      department: 'General',
      testIds: [],
      packageRate: 0,
      packageCost: 0,
      individualRate: 0,
      testPriceOverrides: {},
      testCostOverrides: {},
      discount: 0,
      sampleType: 'Whole Blood (EDTA)',
      description: '',
      active: true,
      pageLayout: 'keep-together',
      reportTemplate: 'general',
    };
    setEditingProfile(newProf);
    setIsCreatingNew(true);
  };

  const handleStartEdit = (prof: ProfilePackage) => {
    const cleanIds = getValidTestIds(prof.testIds);
    const cleanSum = calculateIndividualSum(cleanIds);
    const defaultCostSum = cleanIds.reduce((sum, tid) => sum + (testMap.get(tid)?.defaultCost || 0), 0);
    setEditingProfile({
      ...prof,
      testIds: cleanIds,
      packageCost: prof.packageCost ?? defaultCostSum,
      testPriceOverrides: { ...(prof.testPriceOverrides || {}) },
      testCostOverrides: { ...(prof.testCostOverrides || {}) },
      individualRate: cleanSum,
      discount: Math.max(0, cleanSum - prof.packageRate),
    });
    setIsCreatingNew(false);
  };

  const handleDeleteProfile = (id: string) => {
    const updated = profiles.filter((p) => p.id !== id);
    onSaveProfiles(updated);
    setConfirmDeleteProfId(null);
  };

  const handleMoveProfile = (id: string, direction: 'up' | 'down') => {
    const currentIndex = profiles.findIndex((p) => p.id === id);
    if (currentIndex === -1) return;
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= profiles.length) return;

    const updated = [...profiles];
    const [removed] = updated.splice(currentIndex, 1);
    updated.splice(targetIndex, 0, removed);
    onSaveProfiles(updated);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;
    if (!editingProfile.name.trim()) {
      setFormError(isMr ? 'कृपया प्रोफाईलचे नाव प्रविष्ट करा.' : 'Please enter profile name.');
      return;
    }
    const cleanTestIds = getValidTestIds(editingProfile.testIds);
    if (cleanTestIds.length === 0) {
      setFormError(isMr ? 'कृपया या प्रोफाईलमध्ये किमान एक चाचणी निवडा.' : 'Please select at least one test for this profile.');
      return;
    }
    setFormError(null);

    const calculatedSum = calculateIndividualSum(cleanTestIds);
    const nowIso = new Date().toISOString();
    const prevProf = !isCreatingNew ? profiles.find((p) => p.id === editingProfile.id) : undefined;
    const changedRateOrTests =
      prevProf &&
      (prevProf.packageRate !== editingProfile.packageRate ||
        JSON.stringify(prevProf.testIds) !== JSON.stringify(cleanTestIds));
    const nextVersion = isCreatingNew
      ? 1
      : changedRateOrTests
        ? (prevProf?.version || 1) + 1
        : prevProf?.version || 1;
    const versionHistory = isCreatingNew
      ? [
          {
            version: 1,
            updatedAt: nowIso,
            updatedBy: 'Owner / Admin',
            packageRate: editingProfile.packageRate,
            testIds: cleanTestIds,
            note: 'Initial package version',
          },
        ]
      : changedRateOrTests
        ? [
            {
              version: nextVersion,
              updatedAt: nowIso,
              updatedBy: 'Owner / Admin',
              packageRate: editingProfile.packageRate,
              testIds: cleanTestIds,
              note: 'Updated rate/tests (past bills preserved at old snapshot)',
            },
            ...(prevProf?.versionHistory || []),
          ].slice(0, 20)
        : prevProf?.versionHistory || [];

    const cleanPriceOverrides: Record<string, number> = {};
    const cleanCostOverrides: Record<string, number> = {};
    cleanTestIds.forEach((tid) => {
      if (editingProfile.testPriceOverrides && editingProfile.testPriceOverrides[tid] !== undefined) {
        cleanPriceOverrides[tid] = Math.max(0, Number(editingProfile.testPriceOverrides[tid]) || 0);
      }
      if (editingProfile.testCostOverrides && editingProfile.testCostOverrides[tid] !== undefined) {
        cleanCostOverrides[tid] = Math.max(0, Number(editingProfile.testCostOverrides[tid]) || 0);
      }
    });

    const updatedProf: ProfilePackage = {
      ...editingProfile,
      testIds: cleanTestIds,
      packageCost: editingProfile.packageCost !== undefined ? Math.max(0, Number(editingProfile.packageCost) || 0) : undefined,
      testPriceOverrides: Object.keys(cleanPriceOverrides).length > 0 ? cleanPriceOverrides : undefined,
      testCostOverrides: Object.keys(cleanCostOverrides).length > 0 ? cleanCostOverrides : undefined,
      individualRate: calculatedSum,
      discount: Math.max(0, calculatedSum - editingProfile.packageRate),
      version: nextVersion,
      updatedAt: nowIso,
      versionHistory,
    };

    if (isCreatingNew) {
      onSaveProfiles([updatedProf, ...profiles]);
    } else {
      const updated = profiles.map((p) => (p.id === updatedProf.id ? updatedProf : p));
      onSaveProfiles(updated);
    }

    setEditingProfile(null);
    setIsCreatingNew(false);
  };

  const handleToggleTestInProfile = (testId: string) => {
    if (!editingProfile) return;
    const exists = editingProfile.testIds.includes(testId);
    const nextTestIds = exists
      ? editingProfile.testIds.filter((id) => id !== testId)
      : [...editingProfile.testIds, testId];

    const sum = calculateIndividualSum(nextTestIds);
    setEditingProfile({
      ...editingProfile,
      testIds: nextTestIds,
      individualRate: sum,
      packageRate: editingProfile.packageRate > 0 ? editingProfile.packageRate : Math.round(sum * 0.8),
    });
  };

  const handleReorderTestInProfile = (testId: string, direction: 'up' | 'down') => {
    if (!editingProfile) return;
    const currentIndex = editingProfile.testIds.indexOf(testId);
    if (currentIndex === -1) return;
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= editingProfile.testIds.length) return;

    const updated = [...editingProfile.testIds];
    const [removed] = updated.splice(currentIndex, 1);
    updated.splice(targetIndex, 0, removed);
    setEditingProfile({
      ...editingProfile,
      testIds: updated,
    });
  };

  const handleRemoveTestFromProfile = (testId: string) => {
    if (!editingProfile) return;
    const nextTestIds = editingProfile.testIds.filter((id) => id !== testId);
    const sum = calculateIndividualSum(nextTestIds);
    setEditingProfile({
      ...editingProfile,
      testIds: nextTestIds,
      individualRate: sum,
    });
  };

  const handleExportCSV = () => {
    const headers = [
      'ID',
      'Profile Name',
      'Marathi Name',
      'Code',
      'Department',
      'Package Rate',
      'Individual Rate',
      'Sample Type',
      'Tests Count',
      'Test IDs',
    ];
    const rows = profiles.map((p) => [
      `"${p.id}"`,
      `"${p.name.replace(/"/g, '""')}"`,
      `"${(p.marathiName || '').replace(/"/g, '""')}"`,
      `"${p.code || ''}"`,
      `"${p.department || ''}"`,
      p.packageRate,
      p.individualRate || calculateIndividualSum(p.testIds),
      `"${p.sampleType || ''}"`,
      p.testIds.length,
      `"${p.testIds.join(';')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `PathoLab_Profiles_Master_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const testsForModal = useMemo(() => {
    const q = testSearchInModal.trim().toLowerCase();
    return testMasters.filter((t) => {
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.marathiName.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [testMasters, testSearchInModal]);

  return (
    <div className="space-y-3.5">
      {/* Top Banner / Actions */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-xs border border-[#D4DEE6] flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#0F766E]" />
            <h2 className="font-extrabold text-[#263746] text-lg sm:text-xl">
              {isMr ? 'प्रोफाईल पॅकेज बिल्डर (Profile Builder Master)' : 'Profile Package Builder Master'}
            </h2>
          </div>
          <p className="text-sm text-[#4B5563] mt-0.5">
            {isMr
              ? 'येथे तुम्ही चाचण्या एकत्र करून स्वतःचे सानुकूल प्रोफाईल तयार करू शकता, पॅकेज दर ठरवू शकता आणि क्रमवारी बदलू शकता.'
              : 'Group multiple tests into profiles, set package rates vs individual sums, and customize reporting.'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] text-sm font-bold rounded-xl border border-[#86EFAC] transition cursor-pointer"
            title={isMr ? 'प्रोफाईल्स एक्सेल CSV फाईलमध्ये एक्सपोर्ट करा' : 'Export profiles to Excel CSV'}
          >
            <Download className="w-4 h-4 text-[#166534]" />
            <span>{isMr ? 'Excel CSV' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] text-sm font-bold rounded-xl border border-[#CBD5E1] transition cursor-pointer"
            title={isMr ? 'सर्व डीफॉल्ट प्रोफाईल्स रिसेट करा' : 'Reset all profiles to system defaults'}
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isMr ? 'डीफॉल्ट रिसेट' : 'Defaults'}</span>
          </button>

          <button
            type="button"
            onClick={handleStartCreate}
            className="min-h-[46px] flex items-center gap-1.5 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isMr ? '+ नवीन प्रोफाईल बनवा' : '+ Create Profile'}</span>
          </button>
        </div>
      </div>

      {/* Search & Department Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isMr ? 'प्रोफाईलचे नाव, कोड किंवा विभाग शोधा...' : 'Search profile by name, code or department...'
            }
            className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-medium text-[#263746] placeholder:text-[#4B5563] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
          />
        </div>

        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
        >
          {departments.map((d) => (
            <option key={d} value={d}>
              {d === 'All' ? (isMr ? 'सर्व विभाग (All Departments)' : 'All Departments') : d}
            </option>
          ))}
        </select>
      </div>

      {/* Profiles Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredProfiles.map((prof, index) => {
          const individualSum = calculateIndividualSum(prof.testIds);
          const packagePrice = prof.packageRate;
          const savings = Math.max(0, individualSum - packagePrice);

          return (
            <div
              key={prof.id}
              className="bg-white rounded-xl border border-[#D4DEE6] shadow-2xs hover:shadow-xs transition p-4 flex flex-col justify-between space-y-2.5 relative"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-mono font-bold px-2 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] uppercase">
                        {prof.code || 'PROFILE'}
                      </span>
                      <span className="text-sm font-mono font-bold px-2 py-0.5 rounded-lg bg-[#F3F6F8] text-[#263746] border border-[#D4DEE6]">
                        v{prof.version || 1}
                      </span>
                    </div>
                    <h3 className="font-extrabold text-[#263746] text-base mt-1.5 leading-snug">
                      {(isMr && prof.marathiName) || prof.name}
                    </h3>
                    {isMr && prof.marathiName && prof.name !== prof.marathiName && (
                      <div className="text-sm text-[#4B5563] font-semibold">{prof.name}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveProfile(prof.id, 'up')}
                      disabled={index === 0}
                      className="min-h-[36px] px-1.5 text-[#4B5563] hover:text-[#263746] disabled:opacity-25 cursor-pointer"
                      title={isMr ? 'वर हलवा' : 'Move up'}
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveProfile(prof.id, 'down')}
                      disabled={index === filteredProfiles.length - 1}
                      className="min-h-[36px] px-1.5 text-[#4B5563] hover:text-[#263746] disabled:opacity-25 cursor-pointer"
                      title={isMr ? 'खाली हलवा' : 'Move down'}
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 mt-2 text-sm">
                  {prof.department && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#F3F6F8] text-[#263746] font-semibold border border-[#D4DEE6]">
                      📂 {prof.department}
                    </span>
                  )}
                  {prof.sampleType && (
                    <span className="px-2 py-0.5 rounded-lg bg-[#FEF3C7] text-[#92400E] font-semibold border border-[#FCD34D]">
                      🩸 {prof.sampleType}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] font-bold border border-[#BFDBFE]">
                    🧪 {getValidTestIds(prof.testIds).length} {isMr ? 'चाचण्या' : 'tests'}
                  </span>
                </div>

                <div className="mt-2.5 text-sm text-[#4B5563] line-clamp-2 bg-[#F3F6F8] p-2.5 rounded-xl border border-[#E9EEF2]">
                  <span className="font-bold text-[#263746]">{isMr ? 'चाचण्या: ' : 'Tests: '}</span>
                  {getValidTestIds(prof.testIds)
                    .map((tid) => {
                      const t = testMap.get(tid);
                      return t ? (isMr && t.marathiName) || t.name : '';
                    })
                    .filter(Boolean)
                    .join(', ')}
                </div>
              </div>

              <div className="border-t border-[#E9EEF2] pt-2.5 flex items-center justify-between">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-black text-[#166534] font-mono">₹{packagePrice}</span>
                    {individualSum > packagePrice && (
                      <span className="text-sm text-[#4B5563] line-through font-mono">₹{individualSum}</span>
                    )}
                  </div>
                  {savings > 0 && (
                    <span className="text-sm text-[#166534] font-bold block">
                      {isMr ? `₹${savings} बचत (Discount)` : `Save ₹${savings}`}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewProfile(prof)}
                    className="min-h-[42px] px-2.5 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] rounded-xl border border-[#CBD5E1] transition cursor-pointer flex items-center"
                    title={isMr ? 'तपशील पहा' : 'Preview'}
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartEdit(prof)}
                    className="min-h-[42px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] rounded-xl border border-[#BFDBFE] transition cursor-pointer flex items-center"
                    title={isMr ? 'बदल करा (Edit)' : 'Edit'}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  {confirmDeleteProfId === prof.id ? (
                    <div className="flex items-center gap-1 bg-[#FEE2E2] border border-[#FCA5A5] px-2 py-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => handleDeleteProfile(prof.id)}
                        className="min-h-[36px] px-2 text-sm font-black text-[#B91C1C] cursor-pointer"
                      >
                        {isMr ? 'हटवा?' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProfId(null)}
                        className="min-h-[36px] px-2 text-sm font-bold text-[#263746] cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProfId(prof.id)}
                      className="min-h-[42px] px-2.5 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] rounded-xl border border-[#FCA5A5] transition cursor-pointer flex items-center"
                      title={isMr ? 'हटवा (Delete)' : 'Delete'}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* CREATE / EDIT PROFILE MODAL */}
      {editingProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-5 space-y-3.5 text-[#263746] border border-[#D4DEE6] shadow-2xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-3">
              <div className="flex items-center gap-2.5">
                <FolderPlus className="w-5 h-5 text-[#0F766E]" />
                <div>
                  <h3 className="font-extrabold text-lg text-[#263746]">
                    {isCreatingNew
                      ? isMr
                        ? 'नवीन प्रोफाईल पॅकेज तयार करा'
                        : 'Create New Profile Package'
                      : isMr
                        ? 'प्रोफाईल पॅकेज एडिट करा'
                        : 'Edit Profile Package'}
                  </h3>
                  <p className="text-sm text-[#4B5563]">
                    {isMr
                      ? 'चाचण्या निवडून प्रोफाईल बनवा, पॅकेज दर व मांडणी ठरवा.'
                      : 'Configure package name, included tests, package pricing and layout rules.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="min-h-[42px] px-3 text-[#4B5563] hover:text-[#263746] rounded-xl cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="flex-1 overflow-y-auto space-y-3.5 pr-1 text-base">
              {formError && (
                <div className="p-3 bg-[#FEE2E2] border border-[#FCA5A5] text-[#B91C1C] rounded-xl font-bold text-sm">
                  ⚠️ {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'प्रोफाईल नाव (English Name):' : 'Profile Name (English):'} *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingProfile.name}
                    onChange={(e) => setEditingProfile({ ...editingProfile, name: e.target.value })}
                    placeholder="e.g. Complete Blood Count (CBC with ESR)"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-semibold text-base text-[#263746]"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'मराठी नाव (Marathi Name):' : 'Marathi Name:'}
                  </label>
                  <input
                    type="text"
                    value={editingProfile.marathiName}
                    onChange={(e) => setEditingProfile({ ...editingProfile, marathiName: e.target.value })}
                    placeholder="उदा. पूर्ण रक्त गणना (CBC व ESR)"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-semibold text-base text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'शॉर्ट कोड (Code):' : 'Profile Code:'}
                  </label>
                  <input
                    type="text"
                    value={editingProfile.code || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. CBC-ESR"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-mono font-bold text-base text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'विभाग (Department):' : 'Department:'}
                  </label>
                  <select
                    value={editingProfile.department || 'General'}
                    onChange={(e) => setEditingProfile({ ...editingProfile, department: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-semibold text-base text-[#263746]"
                  >
                    <option value="Haematology">Haematology (रक्तशास्त्र)</option>
                    <option value="Biochemistry">Biochemistry (बायोकेमिस्ट्री)</option>
                    <option value="Clinical Pathology">Clinical Pathology (लघवी व विष्ठा)</option>
                    <option value="Serology">Serology (संसर्ग चाचण्या)</option>
                    <option value="Thyroid">Thyroid (थायरॉईड)</option>
                    <option value="Microbiology">Microbiology (सूक्ष्मजीवशास्त्र)</option>
                    <option value="Special Chemistry">Special Chemistry (विशेष)</option>
                    <option value="General">General (सर्वसाधारण)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'सॅम्पल प्रकार (Sample Type):' : 'Sample Type:'}
                  </label>
                  <select
                    value={editingProfile.sampleType || 'Whole Blood (EDTA)'}
                    onChange={(e) => setEditingProfile({ ...editingProfile, sampleType: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-semibold text-base text-[#263746]"
                  >
                    <option value="Whole Blood (EDTA)">Whole Blood (EDTA)</option>
                    <option value="Serum">Serum</option>
                    <option value="Fluoride Plasma">Fluoride Plasma</option>
                    <option value="Citrated Plasma">Citrated Plasma</option>
                    <option value="Clean Catch Midstream Urine">Urine</option>
                    <option value="EDTA Blood & Serum">EDTA Blood & Serum</option>
                    <option value="Stool Specimen">Stool Specimen</option>
                    <option value="Sputum Specimen">Sputum Specimen</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] block">
                    {isMr ? 'पेज मांडणी (Page Layout):' : 'Page Layout Rule:'}
                  </label>
                  <select
                    value={editingProfile.pageLayout || 'keep-together'}
                    onChange={(e) =>
                      setEditingProfile({
                        ...editingProfile,
                        pageLayout: e.target.value as ProfilePackage['pageLayout'],
                      })
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl font-semibold text-base text-[#263746]"
                  >
                    <option value="keep-together">{isMr ? 'संपूर्ण प्रोफाईल एकत्र ठेवा' : 'Keep Together'}</option>
                    <option value="allow-split">{isMr ? 'मोठा असल्यास स्प्लिट करा' : 'Allow Split'}</option>
                    <option value="start-new-page">{isMr ? 'प्रत्येक वेळी नवीन पेजवर' : 'Always Start New Page'}</option>
                  </select>
                </div>
              </div>

              {/* Pricing Summary (Completely isolated from standalone test prices) */}
              <div className="p-3.5 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6] space-y-2.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-4 flex-wrap">
                    <div>
                      <span className="text-xs text-[#4B5563] font-bold block">
                        {isMr ? 'सिंगल टेस्ट एकूण दर:' : 'Standalone Sum:'}
                      </span>
                      <span className="font-mono font-bold text-[#263746] text-base">
                        ₹{calculateIndividualSum(editingProfile.testIds)}
                      </span>
                    </div>

                    <div className="border-l border-[#CBD5E1] pl-4">
                      <span className="text-xs text-[#4B5563] font-bold block">
                        {isMr ? 'निवडलेल्या चाचण्या:' : 'Selected Tests:'}
                      </span>
                      <span className="font-mono font-black text-[#1D4ED8] text-base">
                        {editingProfile.testIds.length} {isMr ? 'चाचण्या' : 'tests'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-end gap-3 flex-wrap">
                    <div>
                      <label className="text-xs font-bold text-[#263746] block mb-1">
                        {isMr ? 'पॅकेज दर (Rate ₹):' : 'Package Rate (₹):'} *
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#4B5563]">₹</span>
                        <input
                          type="number"
                          min="0"
                          required
                          value={editingProfile.packageRate}
                          onChange={(e) => setEditingProfile({ ...editingProfile, packageRate: Number(e.target.value) })}
                          className="min-h-[40px] pl-6 pr-2.5 py-1 bg-white border border-[#CBD5E1] rounded-xl font-mono font-black text-base w-28 text-[#166534]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[#263746] block mb-1">
                        {isMr ? 'पॅकेज खर्च (Cost ₹):' : 'Package Cost (₹):'}
                      </label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm font-bold text-[#4B5563]">₹</span>
                        <input
                          type="number"
                          min="0"
                          value={editingProfile.packageCost ?? 0}
                          onChange={(e) => setEditingProfile({ ...editingProfile, packageCost: Math.max(0, Number(e.target.value) || 0) })}
                          className="min-h-[40px] pl-6 pr-2.5 py-1 bg-white border border-[#CBD5E1] rounded-xl font-mono font-bold text-base w-28 text-[#92400E]"
                        />
                      </div>
                    </div>

                    {calculateIndividualSum(editingProfile.testIds) > editingProfile.packageRate && (
                      <div className="text-right pb-1">
                        <span className="text-xs text-[#166534] font-bold block">
                          {isMr ? 'सूट / बचत:' : 'Savings:'}
                        </span>
                        <span className="font-mono font-bold text-[#166534] text-sm">
                          ₹{calculateIndividualSum(editingProfile.testIds) - editingProfile.packageRate}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] rounded-lg px-2.5 py-1">
                  {isMr
                    ? 'स्वतंत्र पॅकेज दर: येथे बदल केलेली पॅकेजची किंवा टेस्टची किंमत सिंगल टेस्टच्या मूळ दरावर कोणताही परिणाम करणार नाही.'
                    : 'Independent pricing: package rate, cost, and per-test split apply ONLY inside this package and never change standalone test fees.'}
                </p>
              </div>

              {/* Dual-Column Selector */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-1">
                <div className="border border-[#D4DEE6] rounded-xl p-3 flex flex-col h-80">
                  <div className="flex items-center justify-between pb-2 border-b border-[#E9EEF2]">
                    <span className="font-bold text-[#263746] text-[15px]">
                      {isMr ? '१. चाचण्या निवडा (उपलब्ध यादी):' : '1. Available Tests:'}
                    </span>
                    <span className="text-sm text-[#4B5563] font-mono font-bold">
                      {testsForModal.length} {isMr ? 'चाचण्या' : 'tests'}
                    </span>
                  </div>

                  <div className="relative my-2">
                    <Search className="w-4 h-4 text-[#4B5563] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={testSearchInModal}
                      onChange={(e) => setTestSearchInModal(e.target.value)}
                      placeholder={isMr ? 'चाचणी शोधा...' : 'Filter tests...'}
                      className="w-full min-h-[42px] pl-8 pr-3 py-1.5 bg-[#F3F6F8] border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                    />
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-[#E9EEF2] pr-1">
                    {testsForModal.map((test) => {
                      const isSelected = editingProfile.testIds.includes(test.id);
                      return (
                        <label
                          key={test.id}
                          className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition text-[15px] ${
                            isSelected ? 'bg-[#EFF6FF] text-[#17324D] font-bold' : 'hover:bg-[#F3F6F8] text-[#263746]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 truncate pr-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleTestInProfile(test.id)}
                              className="w-5 h-5 rounded text-[#0F766E] focus:ring-[#1D4ED8]"
                            />
                            <div className="truncate">
                              <span className="block truncate">{(isMr && test.marathiName) || test.name}</span>
                              <span className="text-sm text-[#4B5563] font-normal block truncate">
                                {test.category} • {test.unit || 'No unit'}
                              </span>
                            </div>
                          </div>
                          <span className="font-mono text-sm font-bold text-[#263746] shrink-0">
                            ₹{test.defaultFee}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="border border-[#BFDBFE] bg-[#EFF6FF]/40 rounded-xl p-3 flex flex-col h-80">
                  {(() => {
                    const priceWeights: Record<string, number> = {};
                    const costWeights: Record<string, number> = {};
                    editingProfile.testIds.forEach((tid) => {
                      const t = testMap.get(tid);
                      priceWeights[tid] = t?.defaultFee || 0;
                      costWeights[tid] = t?.defaultCost || 0;
                    });
                    const distributedFeeSum = editingProfile.testIds.reduce((sum, tid) => {
                      const ov = editingProfile.testPriceOverrides?.[tid];
                      return sum + (ov !== undefined ? Number(ov) : priceWeights[tid] || 0);
                    }, 0);
                    const distributedCostSum = editingProfile.testIds.reduce((sum, tid) => {
                      const ov = editingProfile.testCostOverrides?.[tid];
                      return sum + (ov !== undefined ? Number(ov) : costWeights[tid] || 0);
                    }, 0);
                    const hasOverrides = Object.keys(editingProfile.testPriceOverrides || {}).length > 0;
                    const mismatch = hasOverrides && Math.round(distributedFeeSum) !== Math.round(editingProfile.packageRate);

                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-[#BFDBFE]">
                          <span className="font-bold text-[#17324D] text-[14px]">
                            {isMr ? '२. समाविष्ट चाचण्या (स्वतंत्र दर वाटप):' : '2. Included Tests (Package Split):'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {editingProfile.testIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const feeMap = distributePackageAmount(
                                    editingProfile.testIds,
                                    editingProfile.packageRate,
                                    priceWeights
                                  );
                                  const costMap = distributePackageAmount(
                                    editingProfile.testIds,
                                    editingProfile.packageCost ?? 0,
                                    costWeights
                                  );
                                  setEditingProfile({
                                    ...editingProfile,
                                    testPriceOverrides: feeMap,
                                    testCostOverrides: costMap,
                                  });
                                }}
                                className="px-2 py-0.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                                title={isMr ? 'पॅकेज दर व खर्च सर्व चाचण्यांमध्ये प्रमाणात वाटा' : 'Proportionally distribute package rate & cost across tests'}
                              >
                                {isMr ? 'ऑटो वाटप' : 'Auto Split'}
                              </button>
                            )}
                            <span className="px-2 py-0.5 rounded-lg bg-[#17324D] text-white font-mono font-bold text-xs">
                              {editingProfile.testIds.length}
                            </span>
                          </div>
                        </div>

                        {editingProfile.testIds.length > 0 && (
                          <div className={`mt-1.5 px-2 py-1 rounded-lg text-[11px] font-bold flex flex-wrap items-center justify-between gap-1 ${
                            mismatch ? 'bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]' : 'bg-white text-[#334155] border border-[#CBD5E1]'
                          }`}>
                            <span>
                              {isMr
                                ? `वाटप एकूण: ₹${Math.round(distributedFeeSum)} | खर्च: ₹${Math.round(distributedCostSum)}`
                                : `Split Sum: ₹${Math.round(distributedFeeSum)} | Cost: ₹${Math.round(distributedCostSum)}`}
                            </span>
                            {mismatch && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingProfile({
                                    ...editingProfile,
                                    packageRate: Math.round(distributedFeeSum),
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-[#17324D] text-white text-[10px] font-bold cursor-pointer"
                              >
                                {isMr ? 'दर जुळवा' : 'Sync Rate'}
                              </button>
                            )}
                          </div>
                        )}

                        {editingProfile.testIds.length === 0 ? (
                          <div className="flex-1 flex flex-col items-center justify-center text-[#4B5563] text-center p-4">
                            <AlertCircle className="w-7 h-7 text-[#4B5563] mb-1.5" />
                            <p className="text-base font-medium">
                              {isMr ? 'डाव्या बाजूने चाचण्या निवडा.' : 'Select tests from the left column.'}
                            </p>
                          </div>
                        ) : (
                          <div className="flex-1 overflow-y-auto divide-y divide-[#BFDBFE] pr-1 mt-1.5">
                            {editingProfile.testIds.map((tid, idx) => {
                              const test = testMap.get(tid);
                              const testName = test ? (isMr && test.marathiName) || test.name : tid;
                              const pkgTestFee =
                                editingProfile.testPriceOverrides?.[tid] !== undefined
                                  ? editingProfile.testPriceOverrides[tid]
                                  : test?.defaultFee ?? 0;
                              const pkgTestCost =
                                editingProfile.testCostOverrides?.[tid] !== undefined
                                  ? editingProfile.testCostOverrides[tid]
                                  : test?.defaultCost ?? 0;

                              return (
                                <div
                                  key={tid}
                                  className="flex items-center justify-between gap-1.5 py-1.5 px-1.5 hover:bg-white rounded-lg transition text-sm"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <span className="w-5 text-center font-mono text-xs text-[#4B5563] font-bold shrink-0">
                                      {idx + 1}.
                                    </span>
                                    <span className="truncate font-semibold text-[#263746] text-xs sm:text-sm" title={testName}>
                                      {testName}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1 shrink-0">
                                    <label className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#166534]" title={isMr ? 'या पॅकेजमधील दर (₹)' : 'Package price for this test (₹)'}>
                                      <span>₹</span>
                                      <input
                                        type="number"
                                        min="0"
                                        value={pkgTestFee}
                                        onChange={(e) => {
                                          const v = Math.max(0, Number(e.target.value) || 0);
                                          setEditingProfile({
                                            ...editingProfile,
                                            testPriceOverrides: {
                                              ...(editingProfile.testPriceOverrides || {}),
                                              [tid]: v,
                                            },
                                          });
                                        }}
                                        className="w-14 h-7 px-1 text-right font-mono font-bold text-xs bg-white border border-[#94A3B8] rounded text-[#166534]"
                                      />
                                    </label>
                                    <label className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#92400E]" title={isMr ? 'या पॅकेजमधील खर्च (₹)' : 'Package cost for this test (₹)'}>
                                      <span>C</span>
                                      <input
                                        type="number"
                                        min="0"
                                        value={pkgTestCost}
                                        onChange={(e) => {
                                          const v = Math.max(0, Number(e.target.value) || 0);
                                          setEditingProfile({
                                            ...editingProfile,
                                            testCostOverrides: {
                                              ...(editingProfile.testCostOverrides || {}),
                                              [tid]: v,
                                            },
                                          });
                                        }}
                                        className="w-12 h-7 px-1 text-right font-mono font-bold text-xs bg-white border border-[#CBD5E1] rounded text-[#92400E]"
                                      />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => handleReorderTestInProfile(tid, 'up')}
                                      disabled={idx === 0}
                                      className="min-h-[28px] px-0.5 text-[#4B5563] hover:text-[#263746] disabled:opacity-25 cursor-pointer"
                                      title="Move up"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReorderTestInProfile(tid, 'down')}
                                      disabled={idx === editingProfile.testIds.length - 1}
                                      className="min-h-[28px] px-0.5 text-[#4B5563] hover:text-[#263746] disabled:opacity-25 cursor-pointer"
                                      title="Move down"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTestFromProfile(tid)}
                                      className="min-h-[28px] px-1 text-[#B91C1C] hover:bg-[#FEE2E2] rounded cursor-pointer"
                                      title="Remove test"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E9EEF2]">
                <button
                  type="button"
                  onClick={() => setEditingProfile(null)}
                  className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] hover:bg-slate-200 text-[#263746] font-bold text-sm rounded-xl cursor-pointer"
                >
                  {isMr ? 'रद्द' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{isMr ? 'प्रोफाईल जतन करा' : 'Save Profile'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PREVIEW PROFILE MODAL */}
      {previewProfile && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3.5 text-[#263746] border border-[#D4DEE6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
              <div>
                <span className="text-sm font-mono font-bold px-2 py-0.5 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]">
                  {previewProfile.code || 'PROFILE'}
                </span>
                <h3 className="font-extrabold text-lg text-[#263746] mt-1.5">
                  {(isMr && previewProfile.marathiName) || previewProfile.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProfile(null)}
                className="min-h-[38px] px-2.5 text-[#4B5563] hover:text-[#263746] font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2.5 text-base">
              <div className="grid grid-cols-2 gap-3 bg-[#F3F6F8] p-3 rounded-xl border border-[#D4DEE6]">
                <div>
                  <span className="text-sm text-[#4B5563] block">{isMr ? 'विभाग:' : 'Department:'}</span>
                  <span className="font-bold text-[#263746]">{previewProfile.department || '-'}</span>
                </div>
                <div>
                  <span className="text-sm text-[#4B5563] block">{isMr ? 'सॅम्पल:' : 'Sample:'}</span>
                  <span className="font-bold text-[#263746]">{previewProfile.sampleType || '-'}</span>
                </div>
                <div>
                  <span className="text-sm text-[#4B5563] block">{isMr ? 'पॅकेज दर:' : 'Package Rate:'}</span>
                  <span className="font-black text-[#166534] font-mono text-lg">₹{previewProfile.packageRate}</span>
                </div>
                <div>
                  <span className="text-sm text-[#4B5563] block">{isMr ? 'मूळ एकूण फी:' : 'Individual Sum:'}</span>
                  <span className="font-mono text-[#4B5563]">₹{calculateIndividualSum(previewProfile.testIds)}</span>
                </div>
              </div>

              <div>
                <span className="font-bold text-[#263746] text-[15px] block mb-1.5">
                  {isMr ? 'समाविष्ट चाचण्यांची यादी:' : 'Included Tests:'}
                </span>
                <div className="max-h-60 overflow-y-auto divide-y divide-[#E9EEF2] border border-[#D4DEE6] rounded-xl p-1.5">
                  {previewProfile.testIds.map((tid, idx) => {
                    const t = testMap.get(tid);
                    return (
                      <div key={tid} className="flex items-center justify-between py-1.5 px-2 text-sm">
                        <span className="text-[#263746] font-medium">
                          {idx + 1}. {t ? (isMr && t.marathiName) || t.name : tid}
                        </span>
                        <span className="font-mono text-[#4B5563] font-bold">₹{t ? t.defaultFee : 0}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setPreviewProfile(null)}
                className="min-h-[44px] px-5 py-2 bg-[#17324D] text-white font-bold text-sm rounded-xl cursor-pointer"
              >
                {isMr ? 'बंद करा' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
