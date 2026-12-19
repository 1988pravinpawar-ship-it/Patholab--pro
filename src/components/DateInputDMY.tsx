import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

type Segment = 'day' | 'month' | 'year';

export function formatIsoToDMY(iso?: string | null): string {
  if (!iso) return '';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(year, month1To12, 0).getDate();
}

function parseIsoParts(iso?: string | null): { day: string; month: string; year: string } {
  if (!iso) return { day: '', month: '', year: '' };
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return { day: '', month: '', year: '' };
  return { year: m[1], month: m[2], day: m[3] };
}

function buildIso(day: string, month: string, year: string): string {
  const y = parseInt(year, 10);
  const mo = parseInt(month, 10);
  const d = parseInt(day, 10);
  if (!Number.isFinite(y) || y < 1900 || y > 2100) return '';
  if (!Number.isFinite(mo) || mo < 1 || mo > 12) return '';
  if (!Number.isFinite(d) || d < 1) return '';
  const maxD = getDaysInMonth(y, mo);
  const clampedD = Math.min(d, maxD);
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(clampedD).padStart(2, '0')}`;
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_MR = ['जाने', 'फेब्रु', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'];
const WEEKDAYS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEKDAYS_MR = ['र', 'सो', 'मं', 'बु', 'गु', 'शु', 'श'];

interface DateInputDMYProps {
  id?: string;
  value: string; // canonical YYYY-MM-DD (or '')
  onChange: (nextIso: string) => void;
  onEnterOrAdvance?: () => void;
  className?: string;
  title?: string;
  language?: 'mr' | 'en';
  compact?: boolean;
  allowClear?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * Locale-independent DD-MM-YYYY date input:
 * - Always renders & edits in Day - Month - Year order regardless of OS/browser locale.
 * - Tab / Shift+Tab ALWAYS shifts directly out to the next/previous form field.
 * - ArrowLeft / ArrowRight moves between Day / Month / Year segments.
 * - ArrowUp / ArrowDown increments / decrements the active segment.
 * - Typing digits fills the active segment and auto-advances DD -> MM -> YYYY.
 * - Calendar icon opens a clean inline DD-MM-YYYY popup calendar.
 */
export const DateInputDMY: React.FC<DateInputDMYProps> = ({
  id,
  value,
  onChange,
  onEnterOrAdvance,
  className = '',
  title,
  language = 'en',
  compact = false,
  allowClear = false,
  disabled = false,
  ariaLabel,
}) => {
  const isMr = language === 'mr';
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLDivElement>(null);

  const [focused, setFocused] = useState(false);
  const [segment, setSegment] = useState<Segment>('day');
  const [digitBuf, setDigitBuf] = useState('');
  const [openCal, setOpenCal] = useState(false);

  const parts = useMemo(() => parseIsoParts(value), [value]);
  const [draft, setDraft] = useState(parts);

  useEffect(() => {
    setDraft(parts);
  }, [parts.day, parts.month, parts.year]);

  const today = useMemo(() => {
    const d = new Date();
    return {
      y: d.getFullYear(),
      m: d.getMonth() + 1,
      d: d.getDate(),
      iso: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    };
  }, []);

  const [viewYear, setViewYear] = useState<number>(() => parseInt(parts.year, 10) || today.y);
  const [viewMonth, setViewMonth] = useState<number>(() => parseInt(parts.month, 10) || today.m);

  useEffect(() => {
    if (openCal) {
      setViewYear(parseInt(parts.year, 10) || today.y);
      setViewMonth(parseInt(parts.month, 10) || today.m);
    }
  }, [openCal, parts.year, parts.month, today.y, today.m]);

  useEffect(() => {
    if (!openCal) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpenCal(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openCal]);

  const commitDraft = (next: { day: string; month: string; year: string }) => {
    setDraft(next);
    if (!next.day && !next.month && !next.year) {
      onChange('');
      return;
    }
    const iso = buildIso(next.day, next.month, next.year);
    if (iso) {
      onChange(iso);
    }
  };

  const stepSegment = (delta: number) => {
    const baseY = parseInt(draft.year, 10) || today.y;
    const baseM = parseInt(draft.month, 10) || today.m;
    const baseD = parseInt(draft.day, 10) || today.d;

    if (segment === 'day') {
      const maxD = getDaysInMonth(baseY, baseM);
      let nextD = baseD + delta;
      if (nextD > maxD) nextD = 1;
      if (nextD < 1) nextD = maxD;
      commitDraft({
        day: String(nextD).padStart(2, '0'),
        month: String(baseM).padStart(2, '0'),
        year: String(baseY).padStart(4, '0'),
      });
    } else if (segment === 'month') {
      let nextM = baseM + delta;
      if (nextM > 12) nextM = 1;
      if (nextM < 1) nextM = 12;
      const maxD = getDaysInMonth(baseY, nextM);
      const clampedD = Math.min(baseD, maxD);
      commitDraft({
        day: String(clampedD).padStart(2, '0'),
        month: String(nextM).padStart(2, '0'),
        year: String(baseY).padStart(4, '0'),
      });
    } else {
      const nextY = Math.max(1900, Math.min(2100, baseY + delta));
      const maxD = getDaysInMonth(nextY, baseM);
      const clampedD = Math.min(baseD, maxD);
      commitDraft({
        day: String(clampedD).padStart(2, '0'),
        month: String(baseM).padStart(2, '0'),
        year: String(nextY).padStart(4, '0'),
      });
    }
    setDigitBuf('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    // CRITICAL: NEVER preventDefault on Tab or Shift+Tab so focus shifts directly out of the date field!
    if (e.key === 'Tab') {
      setDigitBuf('');
      setOpenCal(false);
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setDigitBuf('');
      setSegment((prev) => (prev === 'day' ? 'month' : prev === 'month' ? 'year' : 'year'));
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setDigitBuf('');
      setSegment((prev) => (prev === 'year' ? 'month' : prev === 'month' ? 'day' : 'day'));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepSegment(1);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepSegment(-1);
      return;
    }
    if (e.key === 'Escape') {
      setOpenCal(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      setOpenCal(false);
      onEnterOrAdvance?.();
      return;
    }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      setDigitBuf('');
      const next = { ...draft, [segment]: '' };
      commitDraft(next);
      return;
    }
    if (/^\d$/.test(e.key)) {
      e.preventDefault();
      const d = e.key;
      if (segment === 'day') {
        const nextBuf = (digitBuf + d).slice(-2);
        const num = parseInt(nextBuf, 10);
        if (nextBuf.length === 1 && num > 3) {
          commitDraft({ ...draft, day: String(num).padStart(2, '0') });
          setDigitBuf('');
          setSegment('month');
        } else if (nextBuf.length === 2) {
          const clamped = Math.max(1, Math.min(31, num));
          commitDraft({ ...draft, day: String(clamped).padStart(2, '0') });
          setDigitBuf('');
          setSegment('month');
        } else {
          setDraft({ ...draft, day: nextBuf.padStart(2, '0') });
          setDigitBuf(nextBuf);
        }
      } else if (segment === 'month') {
        const nextBuf = (digitBuf + d).slice(-2);
        const num = parseInt(nextBuf, 10);
        if (nextBuf.length === 1 && num > 1) {
          commitDraft({ ...draft, month: String(num).padStart(2, '0') });
          setDigitBuf('');
          setSegment('year');
        } else if (nextBuf.length === 2) {
          const clamped = Math.max(1, Math.min(12, num));
          commitDraft({ ...draft, month: String(clamped).padStart(2, '0') });
          setDigitBuf('');
          setSegment('year');
        } else {
          setDraft({ ...draft, month: nextBuf.padStart(2, '0') });
          setDigitBuf(nextBuf);
        }
      } else {
        const nextBuf = (digitBuf + d).slice(-4);
        if (nextBuf.length === 4) {
          commitDraft({ ...draft, year: nextBuf });
          setDigitBuf('');
        } else {
          setDraft({ ...draft, year: nextBuf });
          setDigitBuf(nextBuf);
        }
      }
    }
  };

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const totalDays = getDaysInMonth(viewYear, viewMonth);
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const segCls = (seg: Segment) =>
    `px-0.5 rounded transition select-none cursor-pointer ${
      focused && segment === seg
        ? 'bg-[#1D4ED8] text-white font-bold'
        : 'hover:bg-slate-200/70'
    }`;

  const isEmpty = !draft.day && !draft.month && !draft.year;

  return (
    <div ref={wrapRef} className={`relative inline-flex items-center ${className.includes('w-') ? '' : 'w-full'}`}>
      <div
        ref={inputRef}
        id={id}
        role="group"
        aria-label={ariaLabel || title || (isMr ? 'तारीख (दिवस-महिना-वर्ष)' : 'Date (DD-MM-YYYY)')}
        tabIndex={disabled ? -1 : 0}
        title={
          title ||
          (isMr
            ? 'DD-MM-YYYY (←/→ दिवस/महिना/वर्ष • ↑/↓ बदला • Tab पुढे जा)'
            : 'DD-MM-YYYY (←/→ segment • ↑/↓ adjust • Tab next field)')
        }
        onFocus={() => {
          setFocused(true);
          setDigitBuf('');
        }}
        onBlur={() => {
          setFocused(false);
          setDigitBuf('');
          // Restore committed value if partially typed
          setDraft(parts);
        }}
        onKeyDown={handleKeyDown}
        className={`flex items-center justify-between gap-1 bg-white border border-[#CBD5E1] font-mono text-[#263746] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8] ${
          compact ? 'min-h-[34px] px-2 py-1 text-xs rounded-lg' : 'min-h-[42px] px-2.5 py-1.5 text-sm sm:text-base rounded-xl'
        } ${disabled ? 'opacity-60 pointer-events-none' : 'cursor-text'} ${className}`}
      >
        <div className="flex items-center whitespace-nowrap tabular-nums">
          <span
            className={`${segCls('day')} ${isEmpty && !focused ? 'text-slate-400 font-normal' : 'font-semibold'}`}
            onMouseDown={(e) => {
              e.preventDefault();
              inputRef.current?.focus();
              setSegment('day');
              setDigitBuf('');
            }}
          >
            {draft.day || 'DD'}
          </span>
          <span className="text-slate-400 font-normal">-</span>
          <span
            className={`${segCls('month')} ${isEmpty && !focused ? 'text-slate-400 font-normal' : 'font-semibold'}`}
            onMouseDown={(e) => {
              e.preventDefault();
              inputRef.current?.focus();
              setSegment('month');
              setDigitBuf('');
            }}
          >
            {draft.month || 'MM'}
          </span>
          <span className="text-slate-400 font-normal">-</span>
          <span
            className={`${segCls('year')} ${isEmpty && !focused ? 'text-slate-400 font-normal' : 'font-semibold'}`}
            onMouseDown={(e) => {
              e.preventDefault();
              inputRef.current?.focus();
              setSegment('year');
              setDigitBuf('');
            }}
          >
            {draft.year || 'YYYY'}
          </span>
        </div>

        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => setOpenCal((prev) => !prev)}
          className="p-0.5 rounded hover:bg-slate-100 text-[#4B5563] hover:text-[#17324D] cursor-pointer shrink-0"
          title={isMr ? 'कॅलेंडर उघडा' : 'Open calendar'}
        >
          <Calendar className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        </button>
      </div>

      {openCal && (
        <div
          className="absolute right-0 top-full mt-1 z-50 w-64 bg-white border-2 border-[#17324D] rounded-xl shadow-2xl p-2.5 text-[#263746] animate-in fade-in"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-1 mb-2">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                if (viewMonth === 1) {
                  setViewMonth(12);
                  setViewYear((y) => y - 1);
                } else {
                  setViewMonth((m) => m - 1);
                }
              }}
              className="p-1 rounded hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1 text-xs font-extrabold">
              <span>{(isMr ? MONTHS_MR : MONTHS_EN)[viewMonth - 1]}</span>
              <input
                type="number"
                value={viewYear}
                onChange={(e) => {
                  const y = parseInt(e.target.value, 10);
                  if (y >= 1900 && y <= 2100) setViewYear(y);
                }}
                className="w-16 px-1 py-0.5 text-center border border-[#CBD5E1] rounded text-xs font-mono font-bold pl-compact-input"
              />
            </div>
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                if (viewMonth === 12) {
                  setViewMonth(1);
                  setViewYear((y) => y + 1);
                } else {
                  setViewMonth((m) => m + 1);
                }
              }}
              className="p-1 rounded hover:bg-slate-100 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold text-[#64748B] mb-1">
            {(isMr ? WEEKDAYS_MR : WEEKDAYS_EN).map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {calendarCells.map((dayNum, idx) => {
              if (dayNum === null) return <div key={`empty-${idx}`} />;
              const cellIso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const isSelected = cellIso === value;
              const isToday = cellIso === today.iso;
              return (
                <button
                  key={cellIso}
                  type="button"
                  tabIndex={-1}
                  onClick={() => {
                    onChange(cellIso);
                    setOpenCal(false);
                    inputRef.current?.focus();
                  }}
                  className={`h-7 rounded-md font-mono font-bold cursor-pointer transition ${
                    isSelected
                      ? 'bg-[#1D4ED8] text-white'
                      : isToday
                      ? 'bg-[#FEF3C7] text-[#92400E] border border-[#D97706]'
                      : 'hover:bg-[#E6F4F1] text-[#263746]'
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                onChange(today.iso);
                setOpenCal(false);
                inputRef.current?.focus();
              }}
              className="px-2 py-1 rounded-md bg-[#0F766E] hover:bg-[#115E59] text-white font-bold cursor-pointer"
            >
              {isMr ? `आज (${formatIsoToDMY(today.iso)})` : `Today (${formatIsoToDMY(today.iso)})`}
            </button>
            {allowClear && (
              <button
                type="button"
                tabIndex={-1}
                onClick={() => {
                  onChange('');
                  setOpenCal(false);
                }}
                className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
              >
                {isMr ? 'काढा' : 'Clear'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
