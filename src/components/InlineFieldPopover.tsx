import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react';

const CUSTOM_UNITS_STORAGE_KEY = 'patholab_custom_unit_options_v1';

const DEFAULT_LAB_UNITS = [
  'g/dL',
  '%',
  'mg/dL',
  'million/cumm',
  '/cumm',
  'cells/cumm',
  'lakhs/cumm',
  'fL',
  'pg',
  'IU/L',
  'U/L',
  'mEq/L',
  'mmol/L',
  'µIU/mL',
  'ng/mL',
  'ng/dL',
  'pg/mL',
  'mm/hr',
  '/HPF',
  '/LPF',
  'sec',
  'min',
  'Ratio',
  'g/L',
  'µg/dL',
];

function loadSavedUnitOptions(): string[] {
  if (typeof window === 'undefined') return DEFAULT_LAB_UNITS;
  try {
    const raw = window.localStorage.getItem(CUSTOM_UNITS_STORAGE_KEY);
    if (!raw) return DEFAULT_LAB_UNITS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LAB_UNITS;
}

function persistUnitOptions(list: string[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CUSTOM_UNITS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

interface InlineUnitEditorProps {
  value: string;
  testName: string;
  isMr?: boolean;
  onSave: (newUnit: string) => void;
}

export const InlineUnitEditor: React.FC<InlineUnitEditorProps> = ({
  value,
  testName,
  isMr = false,
  onSave,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [unitList, setUnitList] = useState<string[]>(loadSavedUnitOptions);
  const [newUnitInput, setNewUnitInput] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [pendingUnitValue, setPendingUnitValue] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = 230;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(150, Math.min(310, openUp ? spaceAbove : spaceBelow));
    const top = openUp
      ? Math.max(8, rect.top - Math.min(280, maxHeight) - 4)
      : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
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
  }, [isOpen, unitList.length, editingIdx]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setIsOpen(false);
      setEditingIdx(null);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setEditingIdx(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [isOpen]);

  const applyAndSave = (nextUnit: string) => {
    setPendingUnitValue(nextUnit.trim());
  };

  const executeUnitSave = () => {
    if (pendingUnitValue === null) return;
    onSave(pendingUnitValue);
    setPendingUnitValue(null);
    setIsOpen(false);
    setEditingIdx(null);
  };

  const handleAddUnit = () => {
    const t = newUnitInput.trim();
    if (!t) return;
    if (!unitList.some((u) => u.toLowerCase() === t.toLowerCase())) {
      const next = [t, ...unitList];
      setUnitList(next);
      persistUnitOptions(next);
    }
    setDraft(t);
    setNewUnitInput('');
  };

  const handleSaveEditUnit = (idx: number) => {
    const t = editingText.trim();
    if (!t) return;
    const next = unitList.map((u, i) => (i === idx ? t : u));
    setUnitList(next);
    persistUnitOptions(next);
    setEditingIdx(null);
  };

  const handleDeleteUnit = (idx: number) => {
    const next = unitList.filter((_, i) => i !== idx);
    setUnitList(next);
    persistUnitOptions(next);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        tabIndex={-1}
        onClick={() => {
          setDraft(value);
          setUnitList(loadSavedUnitOptions());
          setIsOpen((prev) => !prev);
          setTimeout(() => computePosition(), 0);
        }}
        className={`pl-compact-input w-full max-w-[78px] min-h-[28px] px-1 py-0.5 rounded text-left font-mono text-xs font-semibold flex items-center justify-between gap-0.5 border transition cursor-pointer ${
          isOpen
            ? 'bg-[#FFFBEB] border-[#D97706] ring-2 ring-[#D97706]/40 text-[#17324D]'
            : 'bg-transparent border-transparent hover:bg-white hover:border-[#CBD5E1] text-[#263746]'
        }`}
        title={isMr ? 'एकक (Unit) एडिट करा — सर्व रिपोर्ट्समध्ये अपडेट होईल' : 'Edit unit (syncs across all reports)'}
      >
        <span className={`truncate ${!value ? 'text-slate-400 italic font-normal' : ''}`}>
          {value || '—'}
        </span>
        <ChevronDown
          className={`w-3 h-3 shrink-0 ${isOpen ? 'rotate-180 text-[#D97706]' : 'text-slate-400'}`}
        />
      </button>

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
            <div className="px-2.5 py-1.5 bg-[#17324D] text-white flex items-center justify-between gap-1 shrink-0">
              <div className="min-w-0">
                <div className="font-bold text-[11px] truncate">
                  {isMr ? 'युनिट एडिट (सर्वत्र अपडेट)' : 'Edit Unit (Sync All)'}
                </div>
                <div className="text-[10px] text-sky-200 truncate">{testName}</div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2 bg-[#F8FAFC] border-b border-[#CBD5E1] flex items-center gap-1 shrink-0">
              <input
                type="text"
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    applyAndSave(draft);
                  }
                }}
                placeholder={isMr ? 'रिकामे किंवा युनिट...' : 'Blank or unit...'}
                className="flex-1 min-w-0 h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] rounded font-mono font-bold text-xs text-[#17324D] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => applyAndSave(draft)}
                className="h-7 px-2 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer shrink-0 inline-flex items-center gap-0.5"
                title={isMr ? 'सेव्ह करा' : 'Save'}
              >
                <Check className="w-3 h-3" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 py-0.5">
              <button
                type="button"
                onClick={() => applyAndSave('')}
                className={`w-full text-left px-2.5 py-1 text-[11px] italic cursor-pointer transition ${
                  draft === ''
                    ? 'bg-[#DCFCE7] text-[#166534] font-bold'
                    : 'text-slate-500 hover:bg-[#EFF6FF]'
                }`}
              >
                {isMr ? '(रिकामे ठेवा / Blank)' : '(Leave Blank)'}
              </button>
              {unitList.map((u, idx) => {
                const isSelected = u === value;
                if (editingIdx === idx) {
                  return (
                    <div key={`edit-u-${idx}`} className="flex items-center gap-1 px-1.5 py-1 bg-[#EFF6FF]">
                      <input
                        type="text"
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEditUnit(idx);
                          } else if (e.key === 'Escape') {
                            setEditingIdx(null);
                          }
                        }}
                        className="flex-1 min-w-0 h-6 px-1.5 bg-white border border-[#1D4ED8] rounded font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEditUnit(idx)}
                        className="h-6 w-6 flex items-center justify-center rounded bg-[#0F766E] text-white cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>
                  );
                }
                return (
                  <div
                    key={`${u}-${idx}`}
                    className={`flex items-center justify-between px-2 py-0.5 text-xs transition ${
                      isSelected
                        ? 'bg-[#DCFCE7] text-[#166534] font-bold'
                        : 'text-[#1E293B] hover:bg-[#1D4ED8] hover:text-white group'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => applyAndSave(u)}
                      className="flex-1 text-left font-mono font-semibold py-0.5 cursor-pointer flex items-center gap-1"
                    >
                      {isSelected && <Check className="w-3 h-3 shrink-0" />}
                      <span>{u}</span>
                    </button>
                    <span className="inline-flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingIdx(idx);
                          setEditingText(u);
                        }}
                        className={`p-0.5 rounded cursor-pointer ${
                          isSelected
                            ? 'text-[#166534] hover:bg-emerald-200'
                            : 'text-slate-400 group-hover:text-white/90 hover:bg-white/20'
                        }`}
                      >
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteUnit(idx);
                        }}
                        className={`p-0.5 rounded cursor-pointer ${
                          isSelected
                            ? 'text-[#B91C1C] hover:bg-red-100'
                            : 'text-slate-400 group-hover:text-white/90 hover:bg-red-500/80'
                        }`}
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>

            {pendingUnitValue !== null ? (
              <div className="px-2 py-2 bg-[#FFFBEB] border-t-2 border-[#D97706] flex items-center justify-between gap-1.5 shrink-0">
                <span className="text-[11px] font-bold text-[#92400E] leading-tight">
                  {isMr ? 'हा बदल सेव्ह करायचा का?' : 'Save this change?'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingUnitValue(null)}
                    className="h-6 px-2 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'नाही' : 'No'}
                  </button>
                  <button
                    type="button"
                    onClick={executeUnitSave}
                    className="h-6 px-2 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'हो' : 'Yes'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-1.5 bg-[#F1F5F9] border-t border-[#CBD5E1] flex items-center gap-1 shrink-0">
                <input
                  type="text"
                  value={newUnitInput}
                  onChange={(e) => setNewUnitInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUnit();
                    }
                  }}
                  placeholder={isMr ? '+ नवीन युनिट...' : '+ Add unit...'}
                  className="flex-1 min-w-0 h-6 px-1.5 bg-white border border-[#94A3B8] rounded text-[11px] font-mono text-[#17324D] focus:outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  onClick={handleAddUnit}
                  className="h-6 px-1.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};

interface InlineTestNameEditorProps {
  displayName: string;
  fullName: string;
  marathiName: string;
  isMr?: boolean;
  onSave: (newName: string, newMarathiName: string) => void;
}

export const InlineTestNameEditor: React.FC<InlineTestNameEditorProps> = ({
  displayName,
  fullName,
  marathiName,
  isMr = false,
  onSave,
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [marathiDraft, setMarathiDraft] = useState(marathiName);
  const [pendingSave, setPendingSave] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);

  const computePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.min(310, window.innerWidth - 16);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const openUp = spaceBelow < 190 && rect.top > spaceBelow;
    const top = openUp ? Math.max(8, rect.top - 188) : rect.bottom + 4;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setCoords({ top, left, width });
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
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [isOpen]);

  const commit = () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    setPendingSave(true);
  };

  const executeNameSave = () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    onSave(clean, marathiDraft.trim() || clean);
    setPendingSave(false);
    setIsOpen(false);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        tabIndex={-1}
        onClick={() => {
          setNameDraft(displayName || fullName);
          setMarathiDraft(marathiName || displayName || fullName);
          setIsOpen((prev) => !prev);
          setTimeout(() => computePosition(), 0);
        }}
        className={`group/tname w-full text-left font-bold text-xs sm:text-sm px-1 py-0 rounded flex items-center justify-between gap-1 border transition cursor-pointer leading-tight min-h-[24px] ${
          isOpen
            ? 'bg-[#FFFBEB] border-[#D97706] ring-2 ring-[#D97706]/40 text-[#17324D]'
            : 'bg-transparent border-transparent hover:bg-white hover:border-[#CBD5E1] text-[#263746]'
        }`}
        title={
          isMr
            ? 'टेस्टचे नाव एडिट करण्यासाठी क्लिक करा (सर्व रिपोर्ट्समध्ये अपडेट होईल)'
            : 'Click to edit test name (syncs across all reports)'
        }
      >
        <span className="truncate">{displayName}</span>
        <Pencil
          className={`w-3 h-3 shrink-0 transition ${
            isOpen
              ? 'text-[#D97706] opacity-100'
              : 'text-slate-400 opacity-0 group-hover/tname:opacity-100'
          }`}
        />
      </button>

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
              zIndex: 9999,
            }}
            className="flex flex-col bg-white border-2 border-[#17324D] rounded-xl shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-3 py-1.5 bg-[#17324D] text-white flex items-center justify-between gap-2">
              <span className="font-bold text-xs">
                {isMr ? 'टेस्ट नाव एडिट (सर्वत्र अपडेट)' : 'Edit Test Name (Sync All)'}
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-0.5 hover:bg-white/20 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-2.5 space-y-2 bg-[#F8FAFC]">
              <div className="space-y-0.5">
                <label className="text-[11px] font-bold text-[#334155]">
                  {isMr ? 'टेस्ट नाव (रिपोर्ट व स्क्रीन):' : 'Test Name (Report & Screen):'}
                </label>
                <input
                  type="text"
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commit();
                    }
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] rounded font-bold text-xs text-[#17324D] focus:outline-none"
                />
              </div>

              <div className="space-y-0.5">
                <label className="text-[11px] font-bold text-[#475569]">
                  {isMr ? 'मराठी नाव (पर्यायी):' : 'Marathi Name (Optional):'}
                </label>
                <input
                  type="text"
                  value={marathiDraft}
                  onChange={(e) => setMarathiDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commit();
                    }
                  }}
                  className="w-full h-7 px-2 bg-white border border-[#CBD5E1] focus:border-[#D97706] rounded text-xs text-[#17324D] focus:outline-none"
                />
              </div>
            </div>

            {pendingSave ? (
              <div className="px-2.5 py-2 bg-[#FFFBEB] border-t-2 border-[#D97706] flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[#92400E]">
                  {isMr ? 'हे बदल सेव्ह करायचे का?' : 'Save these changes?'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingSave(false)}
                    className="h-6 px-2 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'नाही' : 'No'}
                  </button>
                  <button
                    type="button"
                    onClick={executeNameSave}
                    className="h-6 px-2.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'हो, सेव्ह' : 'Yes, Save'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="px-2.5 py-1.5 bg-[#F1F5F9] border-t border-[#CBD5E1] flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="h-7 px-2.5 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                >
                  {isMr ? 'रद्द' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={commit}
                  className="h-7 px-3 inline-flex items-center gap-1 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isMr ? 'सेव्ह (सर्वत्र)' : 'Save All'}</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
