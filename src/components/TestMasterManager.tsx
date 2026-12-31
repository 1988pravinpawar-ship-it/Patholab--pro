import React, { useState } from 'react';
import { ProfilePackage, TestParameter } from '../types/pathology';
import { getParameterFieldType, getParameterDropdownOptions } from '../utils/fieldTypes';
import { logAuditEdit, getStoredSettings, isAdminRole } from '../utils/storage';
import {
  syncTestMasterEditToProfilesAndAudit,
  removeDeletedTestFromProfilesAndAudit,
} from '../utils/testMasterSync';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  RotateCcw,
  X,
  ArrowUp,
  ArrowDown,
  History,
  Lock,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';

interface TestMasterManagerProps {
  testMasters: TestParameter[];
  onSaveTests: (tests: TestParameter[]) => void;
  onResetDefaults: () => void;
  onProfilesSynced?: (profiles: ProfilePackage[]) => void;
  language: 'mr' | 'en';
}

export const TestMasterManager: React.FC<TestMasterManagerProps> = ({
  testMasters,
  onSaveTests,
  onResetDefaults,
  onProfilesSynced,
  language,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [editingTest, setEditingTest] = useState<TestParameter | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [historyModalTest, setHistoryModalTest] = useState<TestParameter | null>(null);
  const [rateEditReason, setRateEditReason] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [syncProfilesOnEdit, setSyncProfilesOnEdit] = useState(true);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const isMr = language === 'mr';
  const currentSettings = getStoredSettings();
  const isAdmin = isAdminRole(currentSettings.currentRole);

  const categories = ['All', ...Array.from(new Set(testMasters.map((t) => t.category)))];

  const filtered = testMasters.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.marathiName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = categoryFilter === 'All' || t.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTest) return;

    if (isCreatingNew) {
      const suggestedFieldType =
        editingTest.fieldType || getParameterFieldType(editingTest, editingTest.name, editingTest.category);
      const suggestedOpts =
        editingTest.dropdownOptions && editingTest.dropdownOptions.length > 0
          ? editingTest.dropdownOptions
          : getParameterDropdownOptions(editingTest, editingTest.name);
      const newTests = [{ ...editingTest, fieldType: suggestedFieldType, dropdownOptions: suggestedOpts }, ...testMasters];
      onSaveTests(newTests);
    } else {
      const prevTest = testMasters.find((t) => t.id === editingTest.id);
      const feeOrCostChanged = Boolean(
        prevTest &&
          (prevTest.defaultFee !== editingTest.defaultFee ||
            (prevTest.defaultCost || 0) !== (editingTest.defaultCost || 0))
      );

      if (feeOrCostChanged && !isAdmin) {
        setEditError(
          isMr
            ? '🔒 चाचणीचे शुल्क (Fee) किंवा खर्च (Cost) बदलण्यासाठी Admin / Owner अधिकार आवश्यक आहेत.'
            : '🔒 Admin / Owner role is required to modify test Fee or Cost.'
        );
        return;
      }

      if (feeOrCostChanged && !rateEditReason.trim()) {
        setEditError(
          isMr
            ? '⚠️ फी किंवा खर्चात बदल केल्यास त्याचे कारण नोंदवणे आवश्यक आहे.'
            : '⚠️ Please enter a reason for changing the test Fee or Cost.'
        );
        return;
      }

      let nextTest = { ...editingTest };
      if (prevTest && feeOrCostChanged) {
        const actor = currentSettings.currentUser || 'Owner / Admin';
        const finalReason = rateEditReason.trim() || 'Test Master rate update (old patient bills preserved)';
        const rateEntry = {
          changedAt: new Date().toISOString(),
          changedBy: actor,
          oldFee: prevTest.defaultFee,
          newFee: editingTest.defaultFee,
          oldCost: prevTest.defaultCost || 0,
          newCost: editingTest.defaultCost || 0,
          reason: finalReason,
        };
        nextTest = {
          ...editingTest,
          rateHistory: [rateEntry, ...(prevTest.rateHistory || [])].slice(0, 30),
        };
        logAuditEdit({
          entityType: 'Settings',
          entityId: editingTest.id,
          field: `Test Rate (${editingTest.name})`,
          oldValue: `Fee ₹${prevTest.defaultFee} / Cost ₹${prevTest.defaultCost || 0}`,
          newValue: `Fee ₹${editingTest.defaultFee} / Cost ₹${editingTest.defaultCost || 0}`,
          editedBy: actor,
          reason: finalReason,
        });
      }
      const updated = testMasters.map((t) => (t.id === nextTest.id ? nextTest : t));
      onSaveTests(updated);
      const actor = currentSettings.currentUser || 'Owner / Admin';
      const syncSummary = syncTestMasterEditToProfilesAndAudit({
        prevTest,
        nextTest,
        allTests: updated,
        actor,
        syncProfiles: syncProfilesOnEdit,
      });
      if (syncSummary.updatedProfiles) {
        onProfilesSynced?.(syncSummary.updatedProfiles);
      }
      setSyncToast(
        isMr
          ? `✅ "${nextTest.name}" अद्ययावत! ${syncSummary.syncedProfilesCount} प्रोफाइल्स सिंक झाले. (${syncSummary.preservedReportsCount} जुने रिपोर्ट्स व ${syncSummary.preservedInvoicesCount} बिले 100% अपरिवर्तित)`
          : `✅ Updated "${nextTest.name}" • Synced ${syncSummary.syncedProfilesCount} profile(s). (${syncSummary.preservedReportsCount} historical reports & ${syncSummary.preservedInvoicesCount} bills kept unchanged)`
      );
      setTimeout(() => setSyncToast(null), 7000);
    }

    setEditError(null);
    setRateEditReason('');
    setEditingTest(null);
    setIsCreatingNew(false);
  };

  const handleStartCreate = () => {
    const newId = `custom-${Date.now()}`;
    setEditingTest({
      id: newId,
      name: '',
      marathiName: '',
      category: 'Special Tests',
      marathiCategory: 'विशेष चाचण्या',
      unit: '',
      normalRange: '',
      indicationsHigh: '',
      indicationsHighMarathi: '',
      indicationsLow: '',
      indicationsLowMarathi: '',
      clinicalNotes: '',
      clinicalNotesMarathi: '',
      defaultFee: 200,
      defaultCost: 30,
    });
    setRateEditReason('');
    setEditError(null);
    setIsCreatingNew(true);
  };

  const handleDeleteTest = (id: string) => {
    const deletedTest = testMasters.find((t) => t.id === id);
    const updated = testMasters.filter((t) => t.id !== id);
    onSaveTests(updated);
    if (deletedTest) {
      const actor = currentSettings.currentUser || 'Owner / Admin';
      const pruneRes = removeDeletedTestFromProfilesAndAudit({
        deletedTest,
        remainingTests: updated,
        actor,
      });
      const updatedProfilesCount = pruneRes.updatedProfileNames.length;
      if (updatedProfilesCount > 0) {
        onProfilesSynced?.(pruneRes.profiles);
      }
      setSyncToast(
        isMr
          ? `🗑️ "${deletedTest.name}" चाचणी हटवली व ${updatedProfilesCount} प्रोफाइल्समधून स्वच्छ काढली. (जुने रुग्ण रिपोर्ट्स 100% सुरक्षित आहेत)`
          : `🗑️ Deleted "${deletedTest.name}" and cleaned ${updatedProfilesCount} profile(s). (Historical patient reports preserved)`
      );
      setTimeout(() => setSyncToast(null), 7000);
    }
    setConfirmDeleteId(null);
  };

  const handleMoveMasterTest = (testId: string, direction: 'up' | 'down') => {
    const currentIndex = testMasters.findIndex((t) => t.id === testId);
    if (currentIndex === -1) return;
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= testMasters.length) return;

    const updated = [...testMasters];
    const [removed] = updated.splice(currentIndex, 1);
    updated.splice(targetIndex, 0, removed);
    onSaveTests(updated);
  };

  return (
    <div className="space-y-3.5">
      {/* Top action bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-xs border border-[#D4DEE6] flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <div>
          <h2 className="font-extrabold text-[#263746] text-lg sm:text-xl">
            {isMr ? 'रक्त चाचणी मास्टर व नॉर्मल श्रेणी' : 'Test Master & Reference Ranges'}
          </h2>
          <p className="text-sm text-[#4B5563]">
            {isMr
              ? 'येथे तुम्ही कोणत्याही चाचणीची नॉर्मल रेंज आणि फी बदलू शकता किंवा नवीन चाचणी जोडू शकता.'
              : 'Customize reference ranges, units, fees or add new blood tests.'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              const headers = ['ID', 'Test Name', 'Marathi Name', 'Category', 'Unit', 'Normal Range', 'Fee', 'Cost', 'Field Type'];
              const rows = testMasters.map((t) => [
                `"${t.id}"`,
                `"${t.name.replace(/"/g, '""')}"`,
                `"${(t.marathiName || '').replace(/"/g, '""')}"`,
                `"${t.category}"`,
                `"${t.unit || ''}"`,
                `"${t.normalRange || ''}"`,
                t.defaultFee,
                t.defaultCost || 0,
                `"${t.fieldType || 'Numeric'}"`,
              ]);
              const csvContent =
                'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
              const link = document.createElement('a');
              link.setAttribute('href', encodeURI(csvContent));
              link.setAttribute('download', `PathoLab_Test_Master_${new Date().toISOString().slice(0, 10)}.csv`);
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#DCFCE7] hover:bg-emerald-200 text-[#166534] text-sm font-bold rounded-xl border border-[#86EFAC] transition cursor-pointer"
            title={isMr ? 'सर्व चाचण्या एक्सेल CSV फाईलमध्ये डाउनलोड करा' : 'Export tests to Excel CSV'}
          >
            <span>📊 {isMr ? 'Excel CSV' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#F3F6F8] hover:bg-slate-200 text-[#263746] text-sm font-bold rounded-xl border border-[#CBD5E1] transition cursor-pointer"
            title={isMr ? 'मूळ डीफॉल्ट चाचण्या रिस्टोअर करा' : 'Reset all tests to system defaults'}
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
            <span>{isMr ? '+ नवीन चाचणी' : '+ Add Test'}</span>
          </button>
        </div>
      </div>

      <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-emerald-950 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>
          {isMr
            ? 'डेटा संरक्षण नियम: येथे केलेले नॉर्मल रेंज, युनिट व दर बदल फक्त नवीन रिपोर्ट्स आणि सक्रिय प्रोफाइल्सना लागू होतात. पूर्वी सेव्ह केलेले रुग्णांचे रिपोर्ट्स व बिले 100% अपरिवर्तित राहतात.'
            : 'Historical Protection Rule: Changes to ranges, units, or fees apply only to future reports and active profiles. Previously saved patient reports & bills remain 100% immutable.'}
        </span>
      </div>

      {syncToast && (
        <div className="bg-indigo-50 border border-indigo-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-indigo-950">
          {syncToast}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={isMr ? 'चाचणीचे नाव किंवा वर्गवारी शोधा...' : 'Search tests by name or category...'}
            className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-medium text-[#263746] placeholder:text-[#4B5563] focus:ring-2 focus:ring-[#1D4ED8] focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] px-3.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === 'All' ? (isMr ? 'सर्व वर्ग (All)' : 'All Categories') : c}
            </option>
          ))}
        </select>
      </div>

      {/* Tests Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((test) => (
          <div
            key={test.id}
            className="bg-white rounded-xl p-3.5 border border-[#D4DEE6] shadow-2xs hover:shadow-xs transition space-y-2 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[#263746] text-base">{isMr ? test.marathiName : test.name}</h3>
                  <p className="text-sm text-[#4B5563] font-mono">
                    {test.name} • <span className="text-[#1D4ED8] font-bold">{test.category}</span>
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="text-sm font-extrabold text-[#166534] bg-[#DCFCE7] px-2.5 py-0.5 rounded-lg border border-[#86EFAC]">
                    ₹{test.defaultFee}
                  </span>
                  <span
                    className="text-sm font-bold text-[#92400E] bg-[#FEF3C7] px-2 py-0.5 rounded-lg border border-[#FCD34D]"
                    title={isMr ? 'या चाचणीचा रिएजंट खर्च' : 'Reagent Cost'}
                  >
                    खर्च: ₹{test.defaultCost || 0}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 text-[15px] flex items-center justify-between bg-[#F3F6F8] p-2.5 rounded-xl border border-[#E9EEF2]">
                <span className="text-[#4B5563] font-semibold">{isMr ? 'नॉर्मल श्रेणी:' : 'Normal Range:'}</span>
                <span className="font-bold text-[#263746]">
                  {test.normalRange} {test.unit}
                </span>
              </div>

              <div className="mt-2 space-y-1 text-sm">
                {test.indicationsHighMarathi && (
                  <p className="text-[#B91C1C] truncate" title={test.indicationsHighMarathi}>
                    <span className="font-bold">जास्त:</span> {test.indicationsHighMarathi}
                  </p>
                )}
                {test.indicationsLowMarathi && (
                  <p className="text-[#92400E] truncate" title={test.indicationsLowMarathi}>
                    <span className="font-bold">कमी:</span> {test.indicationsLowMarathi}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#E9EEF2] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[#F3F6F8] p-1 rounded-xl border border-[#D4DEE6]">
                <button
                  type="button"
                  onClick={() => handleMoveMasterTest(test.id, 'up')}
                  title={isMr ? 'वर घ्या (Move Up)' : 'Move Up'}
                  className="min-h-[38px] px-2 text-[#263746] hover:text-[#1D4ED8] hover:bg-white rounded-lg transition cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveMasterTest(test.id, 'down')}
                  title={isMr ? 'खाली घ्या (Move Down)' : 'Move Down'}
                  className="min-h-[38px] px-2 text-[#263746] hover:text-[#1D4ED8] hover:bg-white rounded-lg transition cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {(test.rateHistory?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistoryModalTest(test)}
                    className="min-h-[42px] flex items-center gap-1 px-2.5 text-sm font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-blue-100 rounded-xl border border-[#BFDBFE] transition cursor-pointer"
                    title={isMr ? 'दर बदल इतिहास (Rate History)' : 'View Rate History'}
                  >
                    <History className="w-4 h-4" />
                    <span>{test.rateHistory!.length}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setEditingTest({ ...test });
                    setRateEditReason('');
                    setEditError(null);
                    setIsCreatingNew(false);
                  }}
                  className="min-h-[42px] flex items-center gap-1.5 px-3 text-sm font-bold text-[#17324D] bg-[#EFF6FF] hover:bg-blue-100 rounded-xl border border-[#BFDBFE] transition cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" />
                  <span>{isMr ? 'एडिट करा' : 'Edit'}</span>
                </button>

                {confirmDeleteId === test.id ? (
                  <div className="flex items-center gap-1 bg-[#FEE2E2] border border-[#FCA5A5] px-2 py-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleDeleteTest(test.id)}
                      className="min-h-[36px] px-2 text-sm font-black text-[#B91C1C] cursor-pointer"
                    >
                      {isMr ? 'हटवा?' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[36px] px-2 text-sm font-bold text-[#263746] cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(test.id)}
                    className="min-h-[42px] px-2.5 text-[#B91C1C] bg-[#FEE2E2] hover:bg-red-200 rounded-xl border border-[#FCA5A5] transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Edit / Create Test Modal */}
      {editingTest && (
        <div
          onClick={() => setEditingTest(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#D4DEE6] my-8 overflow-hidden text-[#263746]"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between border-b border-[#102438]">
              <h3 className="font-extrabold text-base sm:text-lg">
                {isCreatingNew
                  ? isMr
                    ? 'नवीन रक्त चाचणी जोडा (Add New Blood Test)'
                    : 'Add New Blood Test'
                  : isMr
                    ? `चाचणी एडिट करा: ${editingTest.name}`
                    : `Edit Test: ${editingTest.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTest(null)}
                className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 bg-[#B91C1C] hover:bg-red-700 text-white font-bold text-sm rounded-xl shadow-xs transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? '← बंद करा' : '← Close'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 text-base max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'इंग्रजी नाव (English Name) *' : 'Test Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingTest.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (isCreatingNew) {
                        const autoType = getParameterFieldType(undefined, val, editingTest.category);
                        const autoOpts = getParameterDropdownOptions(undefined, val);
                        setEditingTest({
                          ...editingTest,
                          name: val,
                          fieldType: autoType,
                          dropdownOptions: autoOpts.length > 0 ? autoOpts : editingTest.dropdownOptions,
                        });
                      } else {
                        setEditingTest({ ...editingTest, name: val });
                      }
                    }}
                    placeholder="e.g. Serum Ferritin"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746]"
                  />
                  {isCreatingNew && editingTest.name.trim() && (
                    <div className="text-sm font-bold text-[#1D4ED8]">
                      ✨ Auto-suggested FieldType: <span className="font-mono">{editingTest.fieldType || 'Numeric'}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'मराठी नाव (Marathi Name) *' : 'Marathi Name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingTest.marathiName}
                    onChange={(e) => setEditingTest({ ...editingTest, marathiName: e.target.value })}
                    placeholder="उदा. सिरम फेरिटिन चाचणी"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">{isMr ? 'वर्ग (Category) *' : 'Category *'}</label>
                  <input
                    type="text"
                    required
                    value={editingTest.category}
                    onChange={(e) => setEditingTest({ ...editingTest, category: e.target.value })}
                    placeholder="e.g. Iron Studies / Complete Blood Count"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#17324D] text-[15px]">
                    {isMr ? 'फील्ड प्रकार (Field Type) *' : 'Field Type *'}
                  </label>
                  <select
                    value={editingTest.fieldType || 'Numeric'}
                    onChange={(e) =>
                      setEditingTest({ ...editingTest, fieldType: e.target.value as TestParameter['fieldType'] })
                    }
                    className="w-full min-h-[44px] px-3 py-2 bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl text-[#17324D] font-bold"
                  >
                    <option value="Numeric">Numeric (आकड्यांमध्ये निकाल - उदा. Hb, WBC, Glucose)</option>
                    <option value="Dropdown">Dropdown (ठराविक पर्याय - उदा. Urine Sugar, Albumin, Blood Group)</option>
                    <option value="Positive/Negative">Positive / Negative (स्क्रीनिंग किट्स - उदा. HIV, HBsAg, Dengue, Widal)</option>
                    <option value="Calculated">Calculated (फॉर्म्युला आधारित - उदा. Indirect Bili, MCV, Globulin, A/G)</option>
                    <option value="TextArea">TextArea (मायक्रोस्कोपी / मोठे वर्णन - उदा. Peripheral Smear, Urine Micro)</option>
                    <option value="Text">Text (लहान मजकूर - उदा. 1-2 /HPF, Casts, Organism)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">{isMr ? 'एकक (Unit)' : 'Unit'}</label>
                  <input
                    type="text"
                    value={editingTest.unit}
                    onChange={(e) => setEditingTest({ ...editingTest, unit: e.target.value })}
                    placeholder="e.g. ng/mL, mg/dL, /cumm"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746] font-mono"
                  />
                </div>

                {(editingTest.fieldType === 'Dropdown' || editingTest.fieldType === 'Positive/Negative') && (
                  <div className="col-span-1 sm:col-span-2 space-y-1 bg-[#EFF6FF] p-3.5 rounded-xl border border-[#BFDBFE]">
                    <label className="font-bold text-[#17324D] text-[15px] flex items-center justify-between">
                      <span>
                        {isMr
                          ? 'ड्रॉपडाऊन पर्याय (स्वल्पविरामाने वेगळे करा):'
                          : 'Parameter Dropdown Options (Comma separated):'}
                      </span>
                    </label>
                    <input
                      type="text"
                      value={(editingTest.dropdownOptions || []).join(', ')}
                      onChange={(e) => {
                        const opts = e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        setEditingTest({ ...editingTest, dropdownOptions: opts });
                      }}
                      placeholder={
                        editingTest.fieldType === 'Positive/Negative'
                          ? 'उदा. Non-Reactive, Reactive, Invalid किंवा Negative, Positive, Equivocal'
                          : 'उदा. Absent, Present +, Present ++, Present +++, Present ++++ किंवा A+, B+, AB+, O+'
                      }
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746] text-base font-medium"
                    />
                  </div>
                )}

                {editingTest.fieldType === 'Calculated' && (
                  <div className="col-span-1 sm:col-span-2 space-y-1 bg-[#EFF6FF] p-3.5 rounded-xl border border-[#BFDBFE]">
                    <label className="font-bold text-[#17324D] text-[15px]">
                      {isMr ? 'कॅल्क्युलेशन फॉर्म्युला (Formula Description):' : 'Calculation Formula Description:'}
                    </label>
                    <input
                      type="text"
                      value={editingTest.formula || ''}
                      onChange={(e) => setEditingTest({ ...editingTest, formula: e.target.value })}
                      placeholder="उदा. Total Bilirubin - Direct Bilirubin किंवा (PCV * 10) / RBC"
                      className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746] text-base font-mono"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'नॉर्मल श्रेणी (Normal Reference Range) *' : 'Reference Range *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingTest.normalRange}
                    onChange={(e) => setEditingTest({ ...editingTest, normalRange: e.target.value })}
                    placeholder="e.g. 30 - 300 (M) / 15 - 150 (F)"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px] flex items-center gap-1.5">
                    <span>{isMr ? 'डीफॉल्ट फी (Default Fee ₹) *' : 'Default Fee (₹) *'}</span>
                    {!isCreatingNew && !isAdmin && <Lock className="w-3.5 h-3.5 text-amber-700" />}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    disabled={!isCreatingNew && !isAdmin}
                    value={editingTest.defaultFee}
                    onChange={(e) => setEditingTest({ ...editingTest, defaultFee: parseFloat(e.target.value) || 0 })}
                    className="w-full min-h-[44px] px-3 py-2 bg-white disabled:bg-slate-100 border border-[#CBD5E1] rounded-xl text-[#263746] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#92400E] text-[15px] flex items-center gap-1.5">
                    <span>{isMr ? 'डीफॉल्ट चाचणी खर्च (Default Cost ₹)' : 'Default Cost (₹)'}</span>
                    {!isCreatingNew && !isAdmin && <Lock className="w-3.5 h-3.5 text-amber-700" />}
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={!isCreatingNew && !isAdmin}
                    value={editingTest.defaultCost ?? 0}
                    onChange={(e) => setEditingTest({ ...editingTest, defaultCost: parseFloat(e.target.value) || 0 })}
                    className="w-full min-h-[44px] px-3 py-2 bg-[#FEF3C7]/40 disabled:bg-slate-100 border border-[#FCD34D] rounded-xl text-[#92400E] font-mono font-bold"
                    title={isMr ? 'या चाचणीचा मूळ रिएजंट व साहित्य खर्च जो बिलातून आपोआप वजा होईल' : 'Material / Reagent cost'}
                  />
                </div>

                {!isCreatingNew && !isAdmin && (
                  <div className="col-span-1 sm:col-span-2 p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-sm font-bold text-amber-900 flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {isMr
                        ? 'दर (Fee/Cost) फक्त Admin किंवा Owner वापरकर्ता बदलू शकतो.'
                        : 'Only Admin / Owner role can edit Test Fee or Cost.'}
                    </span>
                  </div>
                )}

                {!isCreatingNew && isAdmin && (() => {
                  const orig = testMasters.find((t) => t.id === editingTest.id);
                  const changed = Boolean(
                    orig &&
                      (orig.defaultFee !== editingTest.defaultFee ||
                        (orig.defaultCost || 0) !== (editingTest.defaultCost || 0))
                  );
                  if (!changed) return null;
                  return (
                    <div className="col-span-1 sm:col-span-2 space-y-1 bg-amber-50 p-3 rounded-xl border border-amber-300">
                      <label className="font-bold text-amber-950 text-sm block">
                        {isMr
                          ? 'दर बदलाचे कारण (Rate Change Reason) *:'
                          : 'Rate Revision Reason (Audit Required) *:'}
                      </label>
                      <input
                        type="text"
                        required
                        value={rateEditReason}
                        onChange={(e) => {
                          setRateEditReason(e.target.value);
                          setEditError(null);
                        }}
                        placeholder={isMr ? 'उदा. रिएजंट खर्च वाढल्याने नवीन दर लागू' : 'e.g. Reagent price revision effective today'}
                        className="w-full min-h-[40px] px-3 py-1.5 bg-white border border-amber-400 rounded-lg text-sm font-semibold"
                      />
                    </div>
                  );
                })()}

                {editError && (
                  <div className="col-span-1 sm:col-span-2 p-3 bg-[#FEE2E2] border border-red-300 rounded-xl text-sm font-bold text-[#B91C1C] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{editError}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'किमान नॉर्मल व्हॅल्यू (Min Normal)' : 'Min Numeric Threshold'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingTest.minNormal ?? ''}
                    onChange={(e) =>
                      setEditingTest({ ...editingTest, minNormal: e.target.value === '' ? undefined : parseFloat(e.target.value) })
                    }
                    placeholder="e.g. 30"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746] font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'कमाल नॉर्मल व्हॅल्यू (Max Normal)' : 'Max Numeric Threshold'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingTest.maxNormal ?? ''}
                    onChange={(e) =>
                      setEditingTest({ ...editingTest, maxNormal: e.target.value === '' ? undefined : parseFloat(e.target.value) })
                    }
                    placeholder="e.g. 300"
                    className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-[#263746] font-mono"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E9EEF2] space-y-3">
                <h4 className="font-extrabold text-[#263746] text-base">
                  {isMr
                    ? 'क्लिनिकल इंडिकेशन्स व वैद्यकीय नोंदी (Clinical Indications):'
                    : 'Clinical Indications & Diagnostic Notes:'}
                </h4>

                <div className="space-y-1">
                  <label className="font-bold text-[#B91C1C] text-[15px]">
                    {isMr ? 'जास्त असल्यास लक्षणे (High Indications - Marathi):' : 'High Indications (Marathi):'}
                  </label>
                  <textarea
                    rows={3}
                    value={editingTest.indicationsHighMarathi}
                    onChange={(e) => setEditingTest({ ...editingTest, indicationsHighMarathi: e.target.value })}
                    placeholder="उदा. शरीरात लोह साचणे, हेमोक्रोमॅटोसिस, जुनाट सूज..."
                    className="w-full min-h-[84px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#92400E] text-[15px]">
                    {isMr ? 'कमी असल्यास लक्षणे (Low Indications - Marathi):' : 'Low Indications (Marathi):'}
                  </label>
                  <textarea
                    rows={3}
                    value={editingTest.indicationsLowMarathi}
                    onChange={(e) => setEditingTest({ ...editingTest, indicationsLowMarathi: e.target.value })}
                    placeholder="उदा. लोहाची तीव्र कमतरता, रक्तक्षय (ॲनिमिया), अशक्तपणा..."
                    className="w-full min-h-[84px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#263746] text-[15px]">
                    {isMr ? 'क्लिनिकल माहिती व शेरा (Clinical Notes):' : 'General Clinical Notes:'}
                  </label>
                  <textarea
                    rows={3}
                    value={editingTest.clinicalNotesMarathi}
                    onChange={(e) => setEditingTest({ ...editingTest, clinicalNotesMarathi: e.target.value })}
                    placeholder="उदा. शरीरातील साठवलेल्या लोहाचे अचूक मापक..."
                    className="w-full min-h-[84px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                  />
                </div>
              </div>

              {!isCreatingNew && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-sm font-bold text-emerald-950">
                    <input
                      type="checkbox"
                      checked={syncProfilesOnEdit}
                      onChange={(e) => setSyncProfilesOnEdit(e.target.checked)}
                      className="w-4 h-4 accent-emerald-700 rounded"
                    />
                    <span>
                      {isMr
                        ? 'संबंधित Profile Packages मधील दर व माहिती सिंक करा (फक्त नवीन/सक्रिय प्रोफाइल्स)'
                        : 'Sync updated fee & metadata to matching active Profile Packages'}
                    </span>
                  </label>
                  <p className="text-xs font-semibold text-emerald-800">
                    {isMr
                      ? 'जुन्या सेव्ह केलेल्या रिपोर्ट्समधील जुनी Reference Range व जुने बिल कधीही बदलले जाणार नाही.'
                      : 'Existing saved reports & bills preserve their original Reference Range & rate snapshot untouched.'}
                  </p>
                </div>
              )}

              <div className="pt-4 border-t border-[#E9EEF2] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setEditingTest(null)}
                  className="min-h-[44px] px-4 py-2 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] font-bold text-sm rounded-xl border border-[#FCA5A5] transition cursor-pointer"
                >
                  {isMr ? '← मागे जा / बंद करा' : '← Back / Close'}
                </button>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-base rounded-xl shadow-md transition cursor-pointer"
                >
                  {isMr ? '✓ जतन करा (Save Changes)' : 'Save Test'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rate History Modal */}
      {historyModalTest && (
        <div
          onClick={() => setHistoryModalTest(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-[#D4DEE6] overflow-hidden text-base"
          >
            <div className="bg-[#17324D] text-white p-4 flex items-center justify-between border-b border-[#102438]">
              <div className="font-extrabold text-base sm:text-lg">
                📜 {isMr ? `दर बदल इतिहास: ${historyModalTest.name}` : `Rate History: ${historyModalTest.name}`}
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalTest(null)}
                className="min-h-[38px] px-3 bg-[#B91C1C] text-white rounded-xl font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-2.5 max-h-80 overflow-y-auto">
              {(historyModalTest.rateHistory || []).map((rh, i) => (
                <div key={i} className="p-3 bg-[#F3F6F8] border border-[#D4DEE6] rounded-xl space-y-1">
                  <div className="flex items-center justify-between font-bold text-[#263746]">
                    <span>
                      Fee: ₹{rh.oldFee} → ₹{rh.newFee}
                    </span>
                    <span className="text-sm font-mono text-[#4B5563]">{new Date(rh.changedAt).toLocaleString()}</span>
                  </div>
                  <div className="text-sm text-[#92400E] font-semibold">
                    Cost: ₹{rh.oldCost ?? 0} → ₹{rh.newCost ?? 0} • By: {rh.changedBy}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
