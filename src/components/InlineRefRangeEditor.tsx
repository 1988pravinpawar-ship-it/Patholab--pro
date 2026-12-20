import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Eraser, X } from 'lucide-react';
import { TestParameter } from '../types/pathology';

export interface RangeSyncPayload {
  generalRange: string;
  maleRange: string;
  femaleRange: string;
  childrenRange: string;
  ageSpecific?: Array<{
    label: string;
    minAgeYears: number;
    maxAgeYears: number;
    range: string;
    min?: number;
    max?: number;
  }>;
  isBlank: boolean;
}

interface InlineRefRangeEditorProps {
  displayValue: string;
  testName: string;
  master?: TestParameter;
  isBlank: boolean;
  missingConfig?: boolean;
  isMr?: boolean;
  onSave: (payload: RangeSyncPayload) => void;
}

export const InlineRefRangeEditor: React.FC<InlineRefRangeEditorProps> = ({
  displayValue,
  testName,
  master,
  isBlank,
  missingConfig = false,
  isMr = false,
  onSave,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [generalRange, setGeneralRange] = useState('');
  const [maleRange, setMaleRange] = useState('');
  const [femaleRange, setFemaleRange] = useState('');
  const [childrenRange, setChildrenRange] = useState('');
  const [ageDrafts, setAgeDrafts] = useState<
    Array<{
      label: string;
      minAgeYears: number;
      maxAgeYears: number;
      range: string;
      min?: number;
      max?: number;
    }>
  >([]);
  const [pendingAction, setPendingAction] = useState<'save' | 'clear' | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const loadDraftFromMaster = () => {
    const mBlank = Boolean(master?.normalRangeBlank);
    if (mBlank && isBlank) {
      setGeneralRange('');
      setMaleRange('');
      setFemaleRange('');
      setChildrenRange('');
      setAgeDrafts(
        Array.isArray(master?.ageSpecific)
          ? master.ageSpecific.map((a) => ({ ...a, range: '' }))
          : []
      );
      return;
    }
    const baseGeneral = isBlank ? '' : (master?.normalRange ?? displayValue ?? '');
    setGeneralRange(baseGeneral);
    setMaleRange(master?.genderSpecific?.male?.range ?? '');
    setFemaleRange(master?.genderSpecific?.female?.range ?? '');
    setChildrenRange(master?.genderSpecific?.children?.range ?? '');
    setAgeDrafts(
      Array.isArray(master?.ageSpecific) ? master.ageSpecific.map((a) => ({ ...a })) : []
    );
  };

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const estHeight = ageDrafts.length > 0 ? 330 : 265;
    const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(420, openUp ? spaceAbove : spaceBelow));
    const top = openUp
      ? Math.max(8, rect.top - Math.min(estHeight, maxHeight) - 4)
      : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    setCoords({ top, left, width, maxHeight });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    computePosition();
    const onReposition = () => computePosition();
    window.addEventListener('scroll', onReposition, true);
    window.addEventListener('resize', onReposition);
    return () => {
      window.removeEventListener('scroll', onReposition, true);
      window.removeEventListener('resize', onReposition);
    };
  }, [isOpen, ageDrafts.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  const openEditor = () => {
    loadDraftFromMaster();
    setPendingAction(null);
    setIsOpen(true);
    setTimeout(() => computePosition(), 0);
  };

  const executeSave = () => {
    const g = generalRange.trim();
    const m = maleRange.trim();
    const f = femaleRange.trim();
    const c = childrenRange.trim();
    const cleanedAge = ageDrafts.map((a) => ({ ...a, range: a.range.trim() }));
    const allBlank =
      g === '' && m === '' && f === '' && c === '' && cleanedAge.every((a) => a.range === '');

    onSave({
      generalRange: g,
      maleRange: m,
      femaleRange: f,
      childrenRange: c,
      ageSpecific: ageDrafts.length > 0 ? cleanedAge : undefined,
      isBlank: allBlank,
    });
    setPendingAction(null);
    setIsOpen(false);
  };

  const executeClearAll = () => {
    setGeneralRange('');
    setMaleRange('');
    setFemaleRange('');
    setChildrenRange('');
    setAgeDrafts((prev) => prev.map((a) => ({ ...a, range: '' })));
    onSave({
      generalRange: '',
      maleRange: '',
      femaleRange: '',
      childrenRange: '',
      ageSpecific: ageDrafts.length > 0 ? ageDrafts.map((a) => ({ ...a, range: '' })) : undefined,
      isBlank: true,
    });
    setPendingAction(null);
    setIsOpen(false);
  };

  const commitSave = () => {
    setPendingAction('save');
  };

  const commitClearAll = () => {
    setPendingAction('clear');
  };

  const handleFieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const hasMultiRanges = Boolean(
    master?.genderSpecific?.male?.range ||
      master?.genderSpecific?.female?.range ||
      master?.genderSpecific?.children?.range ||
      (master?.ageSpecific && master.ageSpecific.length > 0)
  );

  return (
    <div className="space-y-0.5">
      <button
        ref={triggerRef}
        type="button"
        tabIndex={-1}
        onClick={() => (isOpen ? setIsOpen(false) : openEditor())}
        className={`pl-compact-input w-full min-w-[195px] min-h-[30px] px-2 py-1 rounded text-left text-xs font-semibold flex items-center justify-between gap-1.5 border transition cursor-pointer ${
          isOpen
            ? 'bg-[#FFFBEB] border-[#D97706] ring-2 ring-[#D97706]/40 text-[#17324D]'
            : 'bg-transparent border-transparent hover:bg-white hover:border-[#CBD5E1] text-[#263746]'
        }`}
        title={
          isMr
            ? 'Male / Female / Child / General सर्व रेफरन्स रेंज एकत्र एडिट करण्यासाठी क्लिक करा'
            : 'Click to edit Male / Female / Child / General reference ranges'
        }
      >
        <span className={`whitespace-normal break-words leading-snug ${!displayValue && isBlank ? 'text-slate-400 italic font-normal' : ''}`}>
          {displayValue ? displayValue : isBlank ? (isMr ? '(रिकामी)' : '(blank)') : isMr ? 'रेंज सेट करा' : 'Set range'}
        </span>
        <ChevronDown
          className={`w-3 h-3 shrink-0 transition-transform ${
            isOpen ? 'rotate-180 text-[#D97706]' : hasMultiRanges ? 'text-[#1D4ED8]' : 'text-slate-400'
          }`}
        />
      </button>

      {missingConfig && (
        <div className="text-[10px] font-bold text-[#92400E] bg-[#FEF3C7] px-1 py-0 rounded border border-amber-300 leading-tight w-fit">
          {isMr ? 'रेंज सेट करा' : 'Set range'}
        </div>
      )}

      {isOpen &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className="flex flex-col bg-white border-2 border-[#17324D] rounded-xl shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-3 py-2 bg-[#17324D] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <div className="font-bold text-xs truncate">
                  {isMr ? 'रेफरन्स रेंज एडिट' : 'Edit Reference Ranges'}
                </div>
                <div className="text-[10px] text-sky-200 truncate">{testName}</div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-0.5 rounded hover:bg-white/20 text-white cursor-pointer shrink-0"
                title={isMr ? 'बंद करा' : 'Close'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2.5 space-y-2 overflow-y-auto flex-1 bg-[#F8FAFC]">
              <div className="grid grid-cols-[92px_1fr] items-center gap-1.5">
                <label className="text-[11px] font-bold text-[#1D4ED8]">
                  {isMr ? 'पुरुष (Male):' : 'Male:'}
                </label>
                <input
                  type="text"
                  autoFocus
                  value={maleRange}
                  onChange={(e) => setMaleRange(e.target.value)}
                  onKeyDown={handleFieldKeyDown}
                  placeholder={isMr ? 'उदा. 13.0 - 17.0' : 'e.g. 13.0 - 17.0'}
                  className="h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] focus:ring-1 focus:ring-[#D97706] rounded font-mono font-semibold text-xs text-[#17324D] focus:outline-none"
                />

                <label className="text-[11px] font-bold text-[#BE185D]">
                  {isMr ? 'स्त्री (Female):' : 'Female:'}
                </label>
                <input
                  type="text"
                  value={femaleRange}
                  onChange={(e) => setFemaleRange(e.target.value)}
                  onKeyDown={handleFieldKeyDown}
                  placeholder={isMr ? 'उदा. 12.0 - 15.5' : 'e.g. 12.0 - 15.5'}
                  className="h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] focus:ring-1 focus:ring-[#D97706] rounded font-mono font-semibold text-xs text-[#17324D] focus:outline-none"
                />

                <label className="text-[11px] font-bold text-[#0F766E]">
                  {isMr ? 'मुले (Child):' : 'Children:'}
                </label>
                <input
                  type="text"
                  value={childrenRange}
                  onChange={(e) => setChildrenRange(e.target.value)}
                  onKeyDown={handleFieldKeyDown}
                  placeholder={isMr ? 'उदा. 11.0 - 14.0' : 'e.g. 11.0 - 14.0'}
                  className="h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] focus:ring-1 focus:ring-[#D97706] rounded font-mono font-semibold text-xs text-[#17324D] focus:outline-none"
                />

                <label className="text-[11px] font-bold text-[#475569]">
                  {isMr ? 'सामान्य (All):' : 'General:'}
                </label>
                <input
                  type="text"
                  value={generalRange}
                  onChange={(e) => setGeneralRange(e.target.value)}
                  onKeyDown={handleFieldKeyDown}
                  placeholder={isMr ? 'उदा. 4,000 - 11,000' : 'e.g. 4,000 - 11,000'}
                  className="h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] focus:ring-1 focus:ring-[#D97706] rounded font-mono font-semibold text-xs text-[#17324D] focus:outline-none"
                />
              </div>

              {ageDrafts.length > 0 && (
                <div className="pt-1.5 border-t border-[#CBD5E1] space-y-1.5">
                  <div className="text-[10px] font-bold text-[#475569] uppercase tracking-wider">
                    {isMr ? 'वयानुसार रेंज (Age Specific)' : 'Age-Specific Ranges'}
                  </div>
                  {ageDrafts.map((bracket, bIdx) => (
                    <div key={`${bracket.label}-${bIdx}`} className="grid grid-cols-[110px_1fr] items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-[#334155] truncate" title={bracket.label}>
                        {bracket.label}
                      </span>
                      <input
                        type="text"
                        value={bracket.range}
                        onChange={(e) =>
                          setAgeDrafts((prev) =>
                            prev.map((item, i) =>
                              i === bIdx ? { ...item, range: e.target.value } : item
                            )
                          )
                        }
                        onKeyDown={handleFieldKeyDown}
                        className="h-6 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] rounded font-mono text-[11px] text-[#17324D] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="text-[10px] text-[#475569] bg-[#EFF6FF] border border-blue-200 rounded px-2 py-1 leading-snug">
                {isMr
                  ? 'सेव्ह केल्यावर या टेस्टच्या सर्व रिपोर्ट्समध्ये ही रेंज आपोआप अपडेट होईल.'
                  : 'Saving syncs these ranges across Test Master & all saved reports for this test.'}
              </div>
            </div>

            {pendingAction ? (
              <div className="px-2.5 py-2 bg-[#FFFBEB] border-t-2 border-[#D97706] flex items-center justify-between gap-2 shrink-0">
                <span className="text-[11px] font-bold text-[#92400E] leading-tight">
                  {pendingAction === 'clear'
                    ? isMr
                      ? 'सर्व रेंज रिकाम्या करायच्या का?'
                      : 'Clear all ranges to blank?'
                    : isMr
                    ? 'हे बदल सेव्ह करायचे का?'
                    : 'Save these changes?'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="h-6 px-2 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'नाही' : 'No'}
                  </button>
                  <button
                    type="button"
                    onClick={() => (pendingAction === 'clear' ? executeClearAll() : executeSave())}
                    className="h-6 px-2.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'हो, सेव्ह' : 'Yes, Save'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-2.5 py-2 bg-[#F1F5F9] border-t border-[#CBD5E1] flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={commitClearAll}
                  className="h-7 px-2 inline-flex items-center gap-1 rounded bg-white hover:bg-[#FEE2E2] text-[#B91C1C] border border-red-200 text-[11px] font-bold cursor-pointer"
                  title={isMr ? 'सर्व रेंज रिकाम्या ठेवा' : 'Clear all ranges to blank'}
                >
                  <Eraser className="w-3 h-3" />
                  <span>{isMr ? 'रिकामी ठेवा' : 'Blank'}</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="h-7 px-2.5 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'रद्द' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={commitSave}
                    className="h-7 px-3 inline-flex items-center gap-1 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isMr ? 'सेव्ह (सर्वत्र)' : 'Save All'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
