import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Pencil, Plus, Trash2, Check, X } from 'lucide-react';

interface InlineOptionComboboxProps {
  id?: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  onSelectOption: (value: string) => void;
  onUpdateOptions: (nextOptions: string[]) => void;
  onAdvanceNext?: () => void;
  onAdvancePrev?: () => void;
  onFocusScroll?: (el: HTMLElement | null) => void;
  autoOpenOnFocus?: boolean;
  placeholder?: string;
  inputClassName?: string;
  isMr?: boolean;
  isNumeric?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  title?: string;
  rightAdornment?: React.ReactNode;
  allowTextEdit?: boolean;
}

export const InlineOptionCombobox: React.FC<InlineOptionComboboxProps> = ({
  id,
  value,
  options,
  onChange,
  onSelectOption,
  onUpdateOptions,
  onAdvanceNext,
  onAdvancePrev,
  onFocusScroll,
  autoOpenOnFocus = true,
  placeholder,
  inputClassName = '',
  isMr = false,
  isNumeric = false,
  inputMode,
  title,
  rightAdornment,
  allowTextEdit = true,
}) => {
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(-1);
  const [newOptText, setNewOptText] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const [pendingOptChange, setPendingOptChange] = useState<{
    label: string;
    nextOptions: string[];
    highlightAfter?: number;
    replaceValue?: { from: string; to: string };
  } | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUp: boolean;
  } | null>(null);

  const isInteractingInsideRef = useRef(false);
  const isMultiline = !isNumeric;

  // Auto-grow textarea height whenever text changes so morphology/long findings are always 100% visible
  useLayoutEffect(() => {
    if (!isMultiline) return;
    const el = inputRef.current as HTMLTextAreaElement | null;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(30, Math.min(200, el.scrollHeight + 2))}px`;
  }, [value, isMultiline]);

  const computePosition = () => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const desiredHeight = 290;
    const openUp = spaceBelow < 185 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(desiredHeight, openUp ? spaceAbove : spaceBelow));
    const longestTextLen = Math.max(
      String(value || '').length,
      ...options.map((o) => String(o || '').length),
      26
    );
    const adaptiveWidth = Math.min(
      Math.max(rect.width, 280, Math.min(460, longestTextLen * 7.2 + 76)),
      window.innerWidth - 16
    );
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - adaptiveWidth - 8));
    setCoords({
      top: openUp ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4,
      left,
      width: adaptiveWidth,
      maxHeight,
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (!isOpen) return;
    computePosition();
    const handleReposition = () => computePosition();
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen, options.length, editingIdx]);

  useEffect(() => {
    if (!isOpen) return;
    const idx = options.findIndex((o) => o === value);
    setHighlightIdx(idx >= 0 ? idx : options.length > 0 ? 0 : -1);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || highlightIdx < 0 || !listRef.current) return;
    const activeItem = listRef.current.querySelector<HTMLElement>(
      `[data-opt-idx="${highlightIdx}"]`
    );
    if (activeItem && typeof activeItem.scrollIntoView === 'function') {
      activeItem.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIdx, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        inputRef.current?.contains(target) ||
        popupRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
      setEditingIdx(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleOpen = () => {
    setIsOpen(true);
    setTimeout(() => computePosition(), 0);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    onFocusScroll?.(e.currentTarget);
    if (isNumeric) {
      e.target.select();
    }
    if (autoOpenOnFocus && options.length > 0) {
      handleOpen();
    }
  };

  const handleBlur = () => {
    window.setTimeout(() => {
      if (isInteractingInsideRef.current) {
        isInteractingInsideRef.current = false;
        return;
      }
      const active = document.activeElement;
      if (popupRef.current?.contains(active) || inputRef.current === active) {
        return;
      }
      setIsOpen(false);
      setEditingIdx(null);
    }, 120);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setEditingIdx(null);
      }
      return;
    }

    // Shift+Enter or Alt+Enter inside qualitative/morphology textarea inserts a newline (preserved verbatim on print!)
    if (isMultiline && (e.key === 'Enter' || e.code === 'NumpadEnter') && (e.shiftKey || e.altKey)) {
      return;
    }

    if (e.key === 'ArrowDown') {
      if (isOpen && options.length > 0) {
        e.preventDefault();
        setHighlightIdx((prev) => (prev < options.length - 1 ? prev + 1 : 0));
        return;
      }
      if (!isOpen && options.length > 0 && e.altKey) {
        e.preventDefault();
        handleOpen();
        return;
      }
      e.preventDefault();
      onAdvanceNext?.();
      return;
    }

    if (e.key === 'ArrowUp') {
      if (isOpen && options.length > 0) {
        e.preventDefault();
        setHighlightIdx((prev) => (prev > 0 ? prev - 1 : options.length - 1));
        return;
      }
      e.preventDefault();
      onAdvancePrev?.();
      return;
    }

    if (e.key === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (isOpen && options.length > 0 && highlightIdx >= 0 && options[highlightIdx] !== undefined) {
        const picked = options[highlightIdx];
        setIsOpen(false);
        setEditingIdx(null);
        onSelectOption(picked);
        return;
      }
      setIsOpen(false);
      onAdvanceNext?.();
      return;
    }

    if (e.key === 'Tab') {
      setIsOpen(false);
      setEditingIdx(null);
      e.preventDefault();
      if (e.shiftKey) {
        onAdvancePrev?.();
      } else {
        onAdvanceNext?.();
      }
    }
  };

  const handleAddOption = () => {
    const trimmed = newOptText.trim();
    if (!trimmed) return;
    if (options.some((o) => o.toLowerCase() === trimmed.toLowerCase())) {
      setNewOptText('');
      return;
    }
    const next = [...options, trimmed];
    setPendingOptChange({
      label: isMr ? `"${trimmed}" जोडायचा का?` : `Add "${trimmed}"?`,
      nextOptions: next,
      highlightAfter: next.length - 1,
    });
  };

  const handleSaveEdit = (idx: number) => {
    const trimmed = editingText.trim();
    if (!trimmed) return;
    const next = options.map((opt, i) => (i === idx ? trimmed : opt));
    setPendingOptChange({
      label: isMr ? `हा बदल सेव्ह करायचा का?` : `Save this edit?`,
      nextOptions: next,
      replaceValue: value === options[idx] ? { from: options[idx], to: trimmed } : undefined,
    });
  };

  const handleDeleteOption = (idx: number) => {
    const target = options[idx];
    const next = options.filter((_, i) => i !== idx);
    setPendingOptChange({
      label: isMr ? `"${target}" हटवायचा का?` : `Delete "${target}"?`,
      nextOptions: next,
      highlightAfter: Math.min(highlightIdx, next.length - 1),
    });
  };

  const confirmPendingOptionChange = () => {
    if (!pendingOptChange) return;
    onUpdateOptions(pendingOptChange.nextOptions);
    if (pendingOptChange.replaceValue && value === pendingOptChange.replaceValue.from) {
      onChange(pendingOptChange.replaceValue.to);
    }
    if (pendingOptChange.highlightAfter !== undefined) {
      setHighlightIdx(pendingOptChange.highlightAfter);
    }
    setPendingOptChange(null);
    setNewOptText('');
    setEditingIdx(null);
    setEditingText('');
    inputRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="relative inline-flex items-start w-full max-w-full">
      <div className="relative inline-flex items-start w-full max-w-full">
        {isMultiline ? (
          <textarea
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            id={id}
            rows={Math.max(1, String(value || '').split('\n').length)}
            autoComplete="off"
            value={value}
            readOnly={!allowTextEdit}
            placeholder={placeholder}
            title={
              title ||
              (isMr
                ? 'एकाखाली एक लिहिण्यासाठी Shift+Enter दाबा (प्रिंटमध्ये तसेच दिसेल)'
                : 'Press Shift+Enter for a new line (preserved verbatim when printing)')
            }
            onChange={(e) => {
              if (allowTextEdit) {
                onChange(e.target.value);
              }
            }}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onClick={() => {
              if (options.length > 0 && !isOpen) {
                handleOpen();
              }
            }}
            className={`${inputClassName} ${rightAdornment ? 'pr-11' : 'pr-6'} resize-y leading-snug py-1 whitespace-pre-wrap break-words min-h-[30px] overflow-hidden`}
          />
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            id={id}
            type="text"
            autoComplete="off"
            inputMode={inputMode}
            value={value}
            readOnly={!allowTextEdit}
            placeholder={placeholder}
            title={title}
            onChange={(e) => {
              if (allowTextEdit) {
                onChange(e.target.value);
              }
            }}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onClick={() => {
              if (options.length > 0 && !isOpen) {
                handleOpen();
              }
            }}
            className={`${inputClassName} ${rightAdornment ? 'pr-11' : 'pr-6'}`}
          />
        )}
        {rightAdornment && (
          <span className="absolute right-6 top-1/2 -translate-y-1/2 pointer-events-none flex items-center">
            {rightAdornment}
          </span>
        )}
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            isInteractingInsideRef.current = true;
          }}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setEditingIdx(null);
            } else {
              handleOpen();
              inputRef.current?.focus({ preventScroll: true });
            }
          }}
          title={
            options.length > 0
              ? isMr
                ? 'पर्याय यादी उघडा / एडिट करा'
                : 'Open / Edit options list'
              : isMr
              ? 'या चाचणीसाठी पर्याय जोडा'
              : 'Add selectable options for this test'
          }
          className={`absolute right-0.5 top-1/2 -translate-y-1/2 h-6 w-5 flex items-center justify-center rounded transition cursor-pointer ${
            options.length > 0
              ? 'text-[#1D4ED8] hover:bg-[#EFF6FF]'
              : 'text-slate-400 hover:text-[#1D4ED8] hover:bg-slate-100'
          }`}
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {isOpen &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popupRef}
            onMouseDown={() => {
              isInteractingInsideRef.current = true;
            }}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className="flex flex-col bg-white border-2 border-[#17324D] rounded-lg shadow-2xl overflow-hidden text-xs"
          >
            <div
              ref={listRef}
              className="flex-1 overflow-y-auto divide-y divide-slate-100 py-0.5"
            >
              {options.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-slate-500 italic">
                  {isMr
                    ? 'अजून कोणतेही पर्याय नाहीत. खाली नवीन पर्याय जोडा.'
                    : 'No options yet. Add one below.'}
                </div>
              ) : (
                options.map((opt, idx) => {
                  const isHighlighted = idx === highlightIdx;
                  const isSelected = opt === value;
                  const isEditingThis = editingIdx === idx;

                  if (isEditingThis) {
                    return (
                      <div
                        key={`edit-${idx}`}
                        className="flex items-center gap-1 px-1.5 py-1 bg-[#EFF6FF]"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEdit(idx);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingIdx(null);
                            }
                          }}
                          className="flex-1 min-w-0 h-6 px-1.5 text-xs bg-white border border-[#1D4ED8] rounded font-medium text-[#17324D] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(idx)}
                          className="h-6 w-6 flex items-center justify-center rounded bg-[#0F766E] text-white hover:bg-[#115E59] cursor-pointer shrink-0"
                          title={isMr ? 'जतन करा' : 'Save'}
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIdx(null)}
                          className="h-6 w-6 flex items-center justify-center rounded bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer shrink-0"
                          title={isMr ? 'रद्द करा' : 'Cancel'}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={`${opt}-${idx}`}
                      data-opt-idx={idx}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      className={`group flex items-center justify-between gap-1 px-2 py-1 transition cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#1D4ED8] text-white'
                          : isSelected
                          ? 'bg-[#DCFCE7] text-[#166534] font-bold'
                          : 'text-[#1E293B] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          setEditingIdx(null);
                          onSelectOption(opt);
                        }}
                        className="flex-1 text-left font-semibold cursor-pointer py-1 flex items-start gap-1.5 min-w-0"
                      >
                        {isSelected ? (
                          <Check
                            className={`w-3 h-3 shrink-0 mt-0.5 ${
                              isHighlighted ? 'text-emerald-200' : 'text-[#166534]'
                            }`}
                          />
                        ) : (
                          <span className="w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span className="whitespace-pre-wrap break-words leading-snug">{opt}</span>
                      </button>
                      <span className="inline-flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingIdx(idx);
                            setEditingText(opt);
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            isHighlighted
                              ? 'text-white/90 hover:bg-white/20'
                              : 'text-slate-400 hover:text-[#1D4ED8] hover:bg-blue-50'
                          }`}
                          title={isMr ? 'पर्याय बदला' : 'Edit option'}
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteOption(idx);
                          }}
                          className={`p-1 rounded cursor-pointer ${
                            isHighlighted
                              ? 'text-white/90 hover:bg-red-500/80'
                              : 'text-slate-400 hover:text-[#B91C1C] hover:bg-red-50'
                          }`}
                          title={isMr ? 'पर्याय हटवा' : 'Delete option'}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            {pendingOptChange ? (
              <div className="px-2 py-2 bg-[#FFFBEB] border-t-2 border-[#D97706] flex items-center justify-between gap-1.5 shrink-0">
                <span className="text-[11px] font-bold text-[#92400E] truncate">
                  {pendingOptChange.label}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPendingOptChange(null)}
                    className="h-6 px-2 rounded bg-white hover:bg-slate-100 text-[#475569] border border-[#CBD5E1] text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'नाही' : 'No'}
                  </button>
                  <button
                    type="button"
                    onClick={confirmPendingOptionChange}
                    className="h-6 px-2 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer"
                  >
                    {isMr ? 'हो' : 'Yes'}
                  </button>
                </div>
              </div>
            ) : (
              /* Inline Add Option bar right inside the dropdown popup */
              <div className="p-1.5 bg-[#F1F5F9] border-t border-[#CBD5E1] flex items-center gap-1 shrink-0">
                <input
                  type="text"
                  value={newOptText}
                  onChange={(e) => setNewOptText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleAddOption();
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setIsOpen(false);
                      inputRef.current?.focus({ preventScroll: true });
                    }
                  }}
                  placeholder={isMr ? '+ नवीन पर्याय जोडा...' : '+ Add option...'}
                  className="flex-1 min-w-0 h-6 px-1.5 bg-white border border-[#94A3B8] rounded text-[11px] font-medium text-[#17324D] focus:outline-none focus:border-[#1D4ED8]"
                />
                <button
                  type="button"
                  onClick={handleAddOption}
                  className="h-6 px-2 inline-flex items-center gap-0.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-bold cursor-pointer shrink-0"
                  title={isMr ? 'पर्याय जोडा' : 'Add option'}
                >
                  <Plus className="w-3 h-3" />
                  <span>{isMr ? 'जोडा' : 'Add'}</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
