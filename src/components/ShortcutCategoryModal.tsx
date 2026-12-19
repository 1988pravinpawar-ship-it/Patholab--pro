import React, { useMemo, useState } from 'react';
import { X, Search, Check, RotateCcw, FolderCog } from 'lucide-react';
import { TestParameter } from '../types/pathology';
import {
  SHORTCUT_CATEGORIES,
  ShortcutCategoryId,
  CustomShortcutMap,
  getTestIdsForShortcut,
  testMatchesDefaultShortcut,
} from '../utils/shortcutCategories';
import { getDisplayTestName, matchesTestSearch } from '../utils/testDisplay';

interface ShortcutCategoryModalProps {
  initialCategory: ShortcutCategoryId;
  tests: TestParameter[];
  customMap: CustomShortcutMap;
  language: 'mr' | 'en';
  useShortTestNames?: boolean;
  onSaveMap: (nextMap: CustomShortcutMap) => void;
  onClose: () => void;
}

export const ShortcutCategoryModal: React.FC<ShortcutCategoryModalProps> = ({
  initialCategory,
  tests,
  customMap,
  language,
  useShortTestNames = true,
  onSaveMap,
  onClose,
}) => {
  const isMr = language === 'mr';
  const editableCategories = SHORTCUT_CATEGORIES.filter((c) => c.editable);
  const defaultCat: ShortcutCategoryId = editableCategories.some((c) => c.id === initialCategory)
    ? initialCategory
    : 'hematology';

  const [activeCat, setActiveCat] = useState<ShortcutCategoryId>(defaultCat);
  const [search, setSearch] = useState('');
  const [draftIds, setDraftIds] = useState<string[]>(() =>
    getTestIdsForShortcut(tests, defaultCat, customMap)
  );
  const [pendingAction, setPendingAction] = useState<'save' | 'reset' | null>(null);

  const switchCategory = (catId: ShortcutCategoryId) => {
    setActiveCat(catId);
    setPendingAction(null);
    setDraftIds(getTestIdsForShortcut(tests, catId, customMap));
  };

  const filteredTests = useMemo(() => {
    return tests.filter((t) => matchesTestSearch(t, search));
  }, [tests, search]);

  const activeMeta = SHORTCUT_CATEGORIES.find((c) => c.id === activeCat);

  const handleToggleTest = (testId: string) => {
    setDraftIds((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
    );
  };

  const executeSave = () => {
    onSaveMap({
      ...customMap,
      [activeCat]: draftIds,
    });
    setPendingAction(null);
  };

  const executeReset = () => {
    const next = { ...customMap };
    delete next[activeCat];
    onSaveMap(next);
    setDraftIds(tests.filter((t) => testMatchesDefaultShortcut(t, activeCat)).map((t) => t.id));
    setPendingAction(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] shadow-2xl border-2 border-[#17324D] overflow-hidden flex flex-col text-[#263746]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#17324D] text-white p-3.5 sm:p-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <FolderCog className="w-5 h-5 text-teal-300 shrink-0" />
            <div>
              <h3 className="font-extrabold text-base sm:text-lg leading-tight">
                {isMr ? 'शॉर्टकट गटातील टेस्ट बदला' : 'Customize Test Shortcuts'}
              </h3>
              <p className="text-xs text-slate-200">
                {isMr
                  ? 'प्रत्येक शॉर्टकट गटात कोणती टेस्ट दिसेल ते निवडा किंवा काढा'
                  : 'Add or remove tests shown inside each shortcut group'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-3 py-1 bg-[#B91C1C] hover:bg-red-700 text-white rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{isMr ? 'बंद' : 'Close'}</span>
          </button>
        </div>

        {/* Category Pills */}
        <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-[#CBD5E1] flex flex-wrap gap-1.5 shrink-0">
          {editableCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => switchCategory(c.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                activeCat === c.id
                  ? 'bg-[#0F766E] text-white border-[#0F766E]'
                  : 'bg-white text-[#263746] border-[#CBD5E1] hover:bg-slate-100'
              }`}
            >
              {isMr ? c.labelMr : c.labelEn}
            </button>
          ))}
        </div>

        {/* Search & Count */}
        <div className="px-3.5 py-2.5 bg-white border-b border-[#E9EEF2] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isMr ? 'टेस्ट शोधा...' : 'Search tests...'}
              className="w-full min-h-[34px] pl-8 pr-3 py-1 bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-xs font-semibold text-[#263746] focus:bg-white focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
          <span className="text-xs font-extrabold text-[#166534] bg-[#DCFCE7] border border-[#166534]/30 px-2.5 py-1 rounded-lg">
            {isMr
              ? `${activeMeta?.labelMr}: ${draftIds.length} टेस्ट`
              : `${activeMeta?.labelEn}: ${draftIds.length} tests`}
          </span>
        </div>

        {/* Checkbox List */}
        <div className="flex-1 overflow-y-auto p-3.5 bg-[#F8FAFC] grid grid-cols-1 sm:grid-cols-2 gap-1.5 content-start">
          {filteredTests.map((t) => {
            const checked = draftIds.includes(t.id);
            return (
              <label
                key={t.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs cursor-pointer transition ${
                  checked
                    ? 'bg-[#DCFCE7] border-[#166534]/50 text-[#166534] font-bold'
                    : 'bg-white border-[#CBD5E1] text-[#263746] hover:bg-slate-50 font-medium'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleTest(t.id)}
                    className="rounded cursor-pointer shrink-0"
                  />
                  <span className="truncate">
                    {useShortTestNames
                      ? getDisplayTestName(t.id, t.name, true)
                      : isMr
                      ? t.marathiName || t.name
                      : t.name}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                  {t.category.split(' ')[0]}
                </span>
              </label>
            );
          })}
        </div>

        {/* Yes/No Confirmation Strip */}
        {pendingAction && (
          <div className="px-4 py-2.5 bg-[#FFFBEB] border-t border-[#D97706] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-bold text-[#92400E]">
              {pendingAction === 'save'
                ? isMr
                  ? `"${activeMeta?.labelMr}" मधील बदल सेव्ह करायचे का?`
                  : `Save changes to "${activeMeta?.labelEn}"?`
                : isMr
                ? `"${activeMeta?.labelMr}" डीफॉल्ट यादीवर रिसेट करायचे का?`
                : `Reset "${activeMeta?.labelEn}" to default tests?`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={pendingAction === 'save' ? executeSave : executeReset}
                className="px-3 py-1 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-black cursor-pointer"
              >
                {isMr ? 'हो, सेव्ह' : 'Yes, Save'}
              </button>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[#263746] font-bold cursor-pointer"
              >
                {isMr ? 'नाही' : 'No'}
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="p-3 bg-white border-t border-[#CBD5E1] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setPendingAction('reset')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F1F5F9] hover:bg-slate-200 text-[#475569] font-bold text-xs flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isMr ? 'डीफॉल्ट रिसेट' : 'Reset Default'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-[#263746] font-bold text-xs cursor-pointer"
            >
              {isMr ? 'बंद करा' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={() => setPendingAction('save')}
              className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-black text-xs flex items-center gap-1 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isMr ? 'सेव्ह करा' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
